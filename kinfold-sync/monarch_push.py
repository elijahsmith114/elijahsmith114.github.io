#!/usr/bin/env python3
"""Put Monarch's budget and recent transactions into Kinfold's family data.

Used by the scheduled Kinfold Monarch sync: Claude reads Monarch (GetBudget for this month with actuals,
GetTransactions for the last 35 days) and saves each tool result to a file, then runs

  python3 kinfold-sync/monarch_push.py --budget budget.json --tx tx1.json [tx2.json ...]

It does the same as Link Monarch in the app (kinfold/index.html, mnPull): budget lines keep the choices made
in Kinfold, transfers and empty lines are left out, and grocery orders are matched to their charges.
It reads the family data, changes only the budget part, and saves it on top of the latest version (retrying
if a phone saved in between). The family code comes from the request header the environment adds; it is never
printed. Only counts are printed.
"""
import argparse, json, re, secrets, sys, time, urllib.request, urllib.error
from datetime import datetime, date
from zoneinfo import ZoneInfo

URL = 'https://kinfold-sync.elijah-h-smith114.workers.dev/v1/data'
AUTH = 'Bearer proxy-injected-placeholder'
TR = re.compile(r'^(transfer|credit card payment|balance adjustments?|buy|sell)$', re.I)


def load(path):
    with open(path) as f:
        j = json.load(f)
    if isinstance(j, dict) and isinstance(j.get('result'), str):
        if j['result'].startswith('ERROR'):
            sys.exit('Monarch returned an error: ' + j['result'][:200])
        j = json.loads(j['result'])
    return j


def nn(s):
    s = re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9 ]', ' ', str(s or '').lower())).strip()
    s = re.sub(r'ies$', 'y', s); s = re.sub(r'oes$', 'o', s); s = re.sub(r'([^s])s$', r'\1', s)
    return s


def r2(x):
    return round(float(x) * 100) / 100


def cat_map(n):
    if re.search(r'grocer', n, re.I): return 'groceries'
    if re.search(r'restaurant|bar\b|bars\b|coffee|fast food|takeout|food delivery|dining', n, re.I): return 'takeout'
    if re.search(r'service|cleaning|lawn|childcare|babysit', n, re.I): return 'services'
    return ''


def lines_from(bud, old_lines):
    old = {nn(l.get('n')): l for l in old_lines or []}
    out = []
    for x in bud.get('data') or []:
        n = 'Flexible spending' if x.get('is_flex_budget') else str(x.get('category') or '').strip()
        if not n or x.get('category_type') == 'transfer' or TR.match(n):
            continue
        lim, sp = float(x.get('budget_amount') or 0), float(x.get('actual_amount') or 0)
        if not lim and not sp:
            continue
        kind = 'income' if x.get('category_type') == 'income' else 'spending' if x.get('is_flex_budget') else 'bills' if x.get('variability') == 'fixed' else 'spending'
        o = old.get(nn(n)) or {}
        out.append({'id': o.get('id') or 'mn' + secrets.token_hex(5), 'n': n, 'kind': kind, 'lim': lim or '', 'spent': r2(max(0, sp)),
                    'map': o['map'] if o.get('src') == 'monarch' and o.get('map') is not None else cat_map(n),
                    'inc': 0 if o.get('inc') == 0 else 1, 'avg': None, 'grp': x.get('category_group') or '',
                    'flex': 1 if x.get('is_flex_allocation') else 0, 'src': 'monarch'})
    return out


def tx_from(t):
    a = str(t.get('account') or '')
    m = re.search(r'\((?:\.\.\.)?(\d{3,4})\)', a)
    return {'id': str(t.get('id')), 'd': t.get('date'), 'm': str(t.get('merchant') or '').strip() or 'Unknown', 'amt': float(t.get('amount') or 0),
            'cat': str(t.get('category') or ''), 'acct': re.sub(r'\s*\(.*\)\s*$', '', a)[:40], 'l4': m.group(1) if m else '', 'pend': 1 if t.get('pending') else 0}


def toks(s):
    return [w for w in nn(s).split(' ') if len(w) > 2 and w not in ('the', 'inc', 'llc', 'com', 'www', 'store', 'market', 'supermarket')]


def days(a, b):
    return abs((date.fromisoformat(a) - date.fromisoformat(b)).days)


def match_orders(data, tx):
    T = [t for t in tx if t['amt'] < 0 and not TR.match(t['cat'])]
    ids = {t['id'] for t in T}
    orders = data.get('orders') or []
    used = {o['mtx'] for o in orders if o.get('mtx')}
    n = 0
    for o in orders:
        if o.get('mtx') and o['mtx'] in ids:
            continue
        o.pop('mtx', None)
        st = toks(o.get('store') or '')
        if not st or not o.get('ds'):
            continue
        tot = float(o['total']) if o.get('total') and float(o['total']) > 0 else None
        c = [t for t in T if t['id'] not in used and t.get('d') and days(t['d'], o['ds']) <= 4 and any(w in st for w in toks(t['m']))
             and (tot is None or abs(-t['amt'] - tot) <= max(1.5, tot * .03))]
        if not c:
            continue
        c.sort(key=lambda t: days(t['d'], o['ds']))
        t = c[0]; o['mtx'] = t['id']; used.add(t['id'])
        if not tot:
            o['total'] = r2(-t['amt']); o['totSrc'] = 'monarch'
        n += 1
    return n


def apply(data, bud, tx, today):
    b = data.setdefault('bud', {})
    b.setdefault('lines', []); b.setdefault('limits', {})
    mon = b.get('mon') or {}
    if b.get('src') != 'Monarch' and b.get('lines') and not mon.get('on'):
        b['prev'] = {'lines': b['lines'], 'mo': b.get('mo', ''), 'at': b.get('at', ''), 'src': b.get('src', '')}
    mo = today[:7]
    t0 = (bud.get('totals_by_month') or [{}])[0]
    L = lines_from(bud, b.get('lines'))
    b.update({'lines': L, 'mo': mo, 'at': today, 'src': 'Monarch', 'on': 1,
              'tot': {'budget': t0.get('budgeted_expenses') or None, 'spent': t0.get('actual_expenses') or None}})
    b['tx'] = sorted(tx, key=lambda t: t['d'] or '', reverse=True)[:250]
    b['mon'] = {'on': 1, 'at': int(time.time() * 1000), 'by': 'task', 'err': '', 'mo': mo,
                'tot': {'inc': float(t0.get('actual_income') or 0), 'incB': float(t0.get('budgeted_income') or 0),
                        'exp': float(t0.get('actual_expenses') or 0), 'expB': float(t0.get('budgeted_expenses') or 0)}}
    return len(L), match_orders(data, b['tx'])


def req(method, body=None, url=URL):
    r = urllib.request.Request(url, method=method, headers={'Authorization': AUTH, 'Content-Type': 'application/json', 'User-Agent': 'kinfold-sync/1.0'},
                               data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(r, timeout=60) as f:
            return f.status, json.load(f)
    except urllib.error.HTTPError as e:
        raw = e.read() or b'{}'
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, {'error': raw[:80].decode('utf-8', 'replace').strip()}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--budget', required=True)
    ap.add_argument('--tx', nargs='+', required=True)
    ap.add_argument('--url', default=URL)
    a = ap.parse_args()
    bud = load(a.budget)
    if not isinstance(bud, dict) or not isinstance(bud.get('data'), list):
        sys.exit('The budget file is not a GetBudget result.')
    tx, seen = [], set()
    for p in a.tx:
        for t in (load(p) or {}).get('transactions') or []:
            if str(t.get('id')) not in seen:
                seen.add(str(t.get('id'))); tx.append(tx_from(t))
    today = datetime.now(ZoneInfo('America/New_York')).date().isoformat()
    st, cur = req('GET', url=a.url)
    if st != 200 or not isinstance(cur.get('data'), dict):
        sys.exit(f'Could not read the family data (HTTP {st}).')
    for _ in range(5):
        data = cur['data']
        nl, nm = apply(data, bud, tx, today)
        st, res = req('PUT', {'rev': cur['rev'], 'data': data}, url=a.url)
        if st == 200:
            print(f'Saved: {nl} budget lines, {len(tx)} transactions, {nm} orders matched. Family data rev {res.get("rev")}.')
            return
        if st == 409 and isinstance(res.get('data'), dict):
            cur = res; continue
        sys.exit(f'Could not save the family data (HTTP {st}: {res.get("error")}).')
    sys.exit('Gave up after repeated save conflicts.')


if __name__ == '__main__':
    main()
