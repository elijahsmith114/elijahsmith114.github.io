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
