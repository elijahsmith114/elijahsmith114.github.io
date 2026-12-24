// Run with: node --test flowops-sync/worker.test.mjs   (uses Node's built-in SQLite in place of D1)
import test from 'node:test'; import assert from 'node:assert/strict'; import { DatabaseSync } from 'node:sqlite'; import { createRequire } from 'node:module';
import worker, { merge } from './worker.js'; const Core = createRequire(import.meta.url)('../flowops/core.js');
export function d1() { const db = new DatabaseSync(':memory:'), stmt = (sql, a = []) => ({ bind: (...x) => stmt(sql, x), all: async () => ({ results: db.prepare(sql).all(...a) }), run() { return { results: db.prepare(sql).all(...a) }; } }); return { prepare: s => stmt(s), batch: async l => { db.exec('BEGIN'); try { const r = l.map(s => s.run()); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } } }; }
const env = { DB: d1(), TEAM_CODE: 'test-code-test-code-1234' }, call = async (body, code = env.TEAM_CODE) => { const r = await worker.fetch(new Request('https://x/sync', { method: 'POST', headers: { Authorization: 'Bearer ' + code }, body: JSON.stringify(body) }), env); return { status: r.status, body: await r.json() }; };
test('sync', async t => {
  await t.test('wrong or missing code is refused', async () => { assert.equal((await call({ since: 0, changes: [] }, 'nope')).status, 401); const r = await worker.fetch(new Request('https://x/sync', { method: 'POST', headers: { Authorization: 'Bearer ' }, body: '{}' }), { DB: env.DB }); assert.equal(r.status, 401); });
  await t.test('edits to one record from two devices merge', async () => {
    const base = Core.patch(null, 'j', { a: 1, b: 1 }, 10); await call({ since: 0, changes: [['jobs/j', base]] });
    await Promise.all([call({ since: 0, changes: [['jobs/j', Core.patch(base, 'j', { a: 2 }, 20)]] }), call({ since: 0, changes: [['jobs/j', Core.patch(base, 'j', { b: 3 }, 21)]] })]);
    const r = (await call({ since: 0, changes: [] })).body.rows.find(x => x[0] === 'jobs/j')[1]; assert.deepEqual([r.a, r.b], [2, 3]);
  });
  await t.test('junk is ignored and wrong clocks are capped', async () => {
    await call({ since: 0, changes: [['evil/x', { id: 'x', _t: { a: 1 } }], ['jobs/y', { id: 'z', _t: {} }], ['jobs/f', { id: 'f', v: 1, _t: { v: 9e15 } }], null] }); const rows = (await call({ since: 0, changes: [] })).body.rows;
    assert.deepEqual(rows.map(r => r[0]).sort(), ['jobs/f', 'jobs/j']); assert.ok(rows.find(r => r[0] === 'jobs/f')[1]._t.v < Date.now() + 6e5);
  });
  await t.test('paging returns every record exactly once', async () => {
    for (let b = 0; b < 7; b++) await call({ since: 1e9, changes: Array.from({ length: 190 }, (_, i) => ['moves/' + b + '-' + i, Core.patch(null, b + '-' + i, { q: i }, 5)]) });
    let since = 0, more = true, got = []; while (more) { const r = (await call({ since, changes: [] })).body; got.push(...r.rows.map(x => x[0])); since = r.since; more = r.more; } assert.equal(got.filter(k => k.startsWith('moves/')).length, 1330); assert.equal(new Set(got).size, got.length);
  });
  await t.test('repeating a save changes nothing', async () => { const a = (await call({ since: 1e9, changes: [] })).body; const s = (await call({ since: 0, changes: [] })); const rec = s.body.rows[0]; let top = 0, m = true; while (m) { const r = (await call({ since: top, changes: [] })).body; top = r.since; m = r.more; } assert.equal((await call({ since: top, changes: [rec] })).body.rows.length, 0); assert.ok(a); });
  await t.test('merge matches the app', () => { const a = Core.patch(null, 'x', { p: 1, q: 'b' }, 5), b = Core.patch(null, 'x', { p: 2, q: 'a' }, 5); assert.deepEqual(merge(a, b), Core.merge(a, b)); assert.deepEqual(merge(b, a), Core.merge(b, a)); });
});

test('roles', async t => {
  const env = { DB: d1(), TEAM_CODE: 'team-code-team-code-1234' }, hit = async (path, body, code = env.TEAM_CODE) => { const r = await worker.fetch(new Request('https://x' + path, { method: 'POST', headers: { Authorization: 'Bearer ' + code }, body: JSON.stringify(body) }), env); return { status: r.status, ...(await r.json()) }; };
  env.old = () => env.DB.batch([env.DB.prepare('UPDATE rec SET made = 1 RETURNING k')]); const now = Date.now(), old = now - 864e5, rec = (id, f, ts = old) => Core.patch(null, id, f, ts), send = (code, ...changes) => hit('/sync', { since: 0, changes }, code), has = (r, k) => r.rows.some(x => x[0] === k), read = async k => ((await send(keys.boss)).rows.find(x => x[0] === k) || [])[1], keys = {};
  await send(undefined, ['people/boss', rec('boss', { name: 'B', roles: ['owner'] })], ['people/pl', rec('pl', { name: 'P', role: 'plumber' })], ['people/cs', rec('cs', { name: 'C', roles: ['service'] })], ['people/bk', rec('bk', { name: 'K', roles: ['books'] })], ['settings/company', rec('company', { name: 'X', cash: 500 })], ['jobs/j', rec('j', { problem: 'a' })], ['invoices/i', rec('i', { num: 1 })], ['bills/b', rec('b', { amount: 1 })], ['sites/s', rec('s', { name: 'S' })], ['guides/g', rec('g', { name: 'G' })]);
  for (const p of ['boss', 'pl', 'cs', 'bk']) keys[p] = (await hit('/key', { pid: p })).code;
  await t.test('the rules are the same in the app', async () => { const { readFileSync } = await import('node:fs'), cut = f => readFileSync(new URL(f, import.meta.url), 'utf8').match(/\/\* -+ who may do what[\s\S]*?end of who may do what -+ \*\//)[0]; assert.equal(cut('./worker.js'), cut('../flowops/core.js')); });
  await t.test('switched off, everyone sees and changes everything, but only owners hand out links', async () => { const r = await send(keys.pl, ['invoices/i', rec('i', { note: 'x' }, now)]); assert.ok(has(r, 'bills/b')); assert.equal(r.denied.length, 0); assert.equal(r.who, 'pl'); assert.equal((await hit('/key', { pid: 'boss' }, keys.pl)).status, 403); assert.equal((await hit('/key', { pid: 'nobody' })).status, 404); });
  await send(keys.boss, ['settings/access', rec('access', { on: true }, now)]); await env.old();
  await t.test('switched on, the shared code stops and RESCUE brings it back', async () => { assert.equal((await send()).status, 401); assert.equal((await hit('/key', { pid: 'boss' })).status, 401); env.RESCUE = 'yes'; assert.equal((await send()).status, 200); delete env.RESCUE; });
  await t.test('each role reads only its areas', async () => { let r = await send(keys.pl); assert.ok(has(r, 'jobs/j') && !has(r, 'invoices/i') && !has(r, 'bills/b')); assert.equal(r.rows.find(x => x[0] === 'settings/company')[1].cash, undefined); r = await send(keys.cs); assert.ok(has(r, 'invoices/i') && !has(r, 'bills/b')); r = await send(keys.bk); assert.ok(has(r, 'bills/b')); assert.equal(r.rows.find(x => x[0] === 'settings/company')[1].cash, 500); });
  await t.test('changes outside the role are refused and the right version comes back', async () => {
    let r = await send(keys.cs, ['invoices/i', rec('i', { num: 9 }, now)], ['jobs/j', rec('j', { problem: 'b' }, now)]); assert.equal(r.denied.length, 1); assert.equal(r.denied[0][1].num, 1); assert.equal((await read('jobs/j')).problem, 'b'); assert.equal((await read('invoices/i')).num, 1);
    r = await send(keys.pl, ['invoices/i', rec('i', { num: 9 }, now)]); assert.deepEqual(r.denied, [['invoices/i', null]]);
  });
  await t.test('nobody can raise their own role or the settings', async () => { for (const k of ['pl', 'cs', 'bk']) { const r = await send(keys[k], ['people/' + k, rec(k, { roles: ['owner'] }, now)], ['settings/access', rec('access', { on: false }, now + 5)]); assert.equal(r.denied.length, 2); } assert.equal((await read('settings/access')).on, true); });
  await t.test('a plumber can still share location and lunch, save a map spot, and undo a fresh entry', async () => {
    let r = await send(keys.pl, ['people/pl', rec('pl', { lat: 1, lng: 2, ateOn: 'x' }, now)], ['sites/s', rec('s', { lat: 3 }, now)], ['jobs/n', rec('n', { a: 1 }, now)]); assert.equal(r.denied.length, 0); r = await send(keys.pl, ['jobs/n', rec('n', { _del: true }, now + 1)]); assert.equal(r.denied.length, 0);
    r = await send(keys.pl, ['jobs/j', rec('j', { _del: true }, now + 1)], ['sites/s', rec('s', { name: 'Z' }, now)]); assert.equal(r.denied.length, 2);
  });
  await t.test('the owner can change what a role may do, and removing a person or link signs them out', async () => {
    const v = (await send(keys.pl)).may; await send(keys.boss, ['settings/access', rec('access', { set: { plumber: { billing: 1 } } }, now)]); const r = await send(keys.pl); assert.ok(has(r, 'invoices/i')); assert.notEqual(r.may, v);
    await hit('/unkey', { pid: 'cs' }, keys.boss); assert.equal((await send(keys.cs)).status, 401); await send(keys.boss, ['people/pl', rec('pl', { _del: true }, now)]); assert.equal((await send(keys.pl)).status, 401);
  });
});
