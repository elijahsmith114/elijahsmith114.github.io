// Run with: node --test nexus/test/*.js
const test = require('node:test'), assert = require('node:assert/strict'), C = require('../core.js');
const T = '2026-06-01';
function mk(names) { const u = C.newUniverse('U', 'Me', 1), id = { Me: u.meId }; for (const n of names.split(' ')) id[n] = C.put(u, 'people', { name: n }, 1); const mo = (date, who, type = 'food', t = 1) => C.put(u, 'moments', { name: 'M', type, date, who: who.split(' ').map(n => id[n]) }, t); return { u, id, mo }; }

test('strength grows with moments, fades with time, and small gatherings count for more', () => {
  const { u, id, mo } = mk('A B C D E'); mo(T, 'Me A'); mo(T, 'Me B C D E'); mo('2025-01-01', 'B C');
  const g = C.graph(u, { at: T }), s = (a, b) => g.get(id[a], id[b]).strength;
  assert.ok(s('Me', 'A') > s('Me', 'B')); assert.ok(C.graph(u, { at: '2027-06-01' }).get(id.Me, id.A).strength < s('Me', 'A') / 2);
  u.fade = 'never'; assert.equal(C.graph(u, { at: '2027-06-01' }).get(id.Me, id.A).strength, s('Me', 'A'));
});
test('editing or deleting a moment changes the links', () => {
  const { u, id, mo } = mk('A B'), m = mo(T, 'Me A B'); C.put(u, 'moments', { id: m, who: [id.Me, id.A] }); let g = C.graph(u, { at: T }); assert.ok(g.get(id.Me, id.A)); assert.equal(g.get(id.A, id.B), undefined);
  C.del(u, 'moments', m); assert.equal(C.graph(u, { at: T }).edges.size, 0);
});
test('future moments do not count yet, and filters and past dates work', () => {
  const { u, id, mo } = mk('A B'); mo('2026-07-01', 'Me A'); mo('2026-01-01', 'Me B', 'music'); assert.equal(C.graph(u, { at: T }).get(id.Me, id.A), undefined);
  assert.equal(C.graph(u, { at: '2025-12-31' }).edges.size, 0); assert.equal(C.graph(u, { at: T, types: new Set(['food']) }).edges.size, 0);
});
test('removing a person cleans up; you cannot remove yourself', () => {
  const { u, id, mo } = mk('A B'), m = mo(T, 'Me A B'); C.put(u, 'ties', { a: id.A, b: id.B, type: 'work', close: 2 }); C.del(u, 'people', id.A);
  assert.deepEqual(u.moments[m].who, [id.Me, id.B]); assert.equal(Object.keys(u.ties).length, 0); assert.throws(() => C.del(u, 'people', u.meId));
});
test('path takes the fewest steps, then the strongest links', () => {
  const { u, id, mo } = mk('A B C X'); mo('2025-01-01', 'Me A'); mo(T, 'Me B'); mo(T, 'A C'); mo(T, 'B C'); const g = C.graph(u, { at: T });
  assert.deepEqual(C.path(g, id.Me, id.C), [id.Me, id.B, id.C]); assert.equal(C.path(g, id.Me, id.X), null); assert.deepEqual(C.path(g, id.A, id.A), [id.A]);
});
test('two separate friend groups are found, and the person joining them is the bridge', () => {
  const { u, id, mo } = mk('A B C D E F'); for (const p of ['A B', 'B C', 'A C', 'D E', 'E F', 'D F', 'A B', 'D E', 'C D']) mo(T, p); mo(T, 'Me A');
  const g = C.graph(u, { at: T }), c = C.circles(g, u.meId).map(l => l.slice().sort()); assert.equal(c.length, 2); assert.ok(c.some(l => l.join() === [id.A, id.B, id.C].sort().join()));
  assert.deepEqual(C.bridges(g, u.meId).slice(0, 2).map(x => x.id).sort(), [id.C, id.D].sort());
});
test('catch up respects a chosen rhythm, the usual gap and plans', () => {
  const { u, id, mo } = mk('A B C D'); mo('2026-05-01', 'Me A'); C.put(u, 'people', { id: id.A, every: 30 }); mo('2026-05-20', 'Me B'); mo('2025-06-01', 'Me C'); mo('2025-06-01', 'Me D'); mo('2026-06-09', 'Me D');
  assert.deepEqual(C.catchUp(u, T).map(x => x.id).sort(), [id.A, id.C].sort());
});
test('introductions never suggest people who already know each other', () => {
  const { u, mo } = mk('A B C'); mo(T, 'Me A'); mo(T, 'Me B'); mo(T, 'Me C'); mo(T, 'A C'); mo(T, 'B C'); const g = C.graph(u, { at: T }), r = C.introductions(u, g);
  assert.equal(r.length, 1); assert.equal(g.get(r[0].a, r[0].b), undefined); assert.equal(r[0].mutual.length, 1);
});
test('pasting names cleans bullets and skips repeats', () => {
  const { u } = mk('Ana'), r = C.addNames(u, '1. Bo Li\n- Çem\nana, Dee;Dee\n\n', { type: 'work', close: 1 });
  assert.deepEqual(r.added.map(i => u.people[i].name), ['Bo Li', 'Çem', 'Dee']); assert.deepEqual(r.skipped, ['ana', 'Dee']); assert.equal(Object.keys(u.ties).length, 3);
});
test('sharing leaves out notes and photos, and merging back does not erase them', async () => {
  const { u, id } = mk('A'); C.put(u, 'people', { id: id.A, note: 'secret', photo: 'data:image/png;base64,AAAA' }, 5);
  const link = await C.pack(C.forSharing(u)), got = C.clean(await C.unpack(link)); assert.ok(!JSON.stringify(got).includes('secret')); assert.equal(got.people[id.A].photo, undefined);
  C.put(got, 'people', { id: id.A, name: 'Anna' }, 9); const m = C.merge(u, got); assert.equal(m.u.people[id.A].name, 'Anna'); assert.equal(m.u.people[id.A].note, 'secret'); assert.equal(m.n.changed, 1);
});
test('merging carries deletes, keeps newer edits and keeps who you are', () => {
  const { u, id } = mk('A B'), v = JSON.parse(JSON.stringify(u)); v.meId = id.B; C.del(v, 'people', id.A, 50); C.del(v, 'people', id.Me, 50); const m = C.merge(u, v).u; assert.equal(m.people[id.A], undefined); assert.equal(m.meId, id.Me); assert.ok(m.people[id.Me]);
  C.put(u, 'people', { id: id.A, name: 'Kept' }, 99); assert.equal(C.merge(u, v).u.people[id.A].name, 'Kept');
});
test('an undone delete stays undone after a merge', () => {
  const { u, id } = mk('A'), before = JSON.parse(JSON.stringify(u)); C.del(u, 'people', id.A, 50); const other = JSON.parse(JSON.stringify(u)), back = C.restore(u, before, 60);
  assert.ok(back.people[id.A]); assert.ok(C.merge(back, other).u.people[id.A]); assert.ok(C.merge(other, back).u.people[id.A]);
});
test('bad files are refused or cleaned', () => {
  assert.throws(() => C.clean(null)); assert.throws(() => C.clean({ id: 'abcdef', people: {} }));
  const x = C.clean(JSON.parse('{"id":"abcdef1","fade":"toString","people":{"a":{"id":"aaaaaa1","name":"<b>","photo":"javascript:x"},"__proto__":{"id":"__proto__","name":"x"},"c":{"id":"constructor","name":"x"}},"moments":{"m":{"id":"mmmmmm1","date":"2026-02-31","who":[]},"n":{"id":"nnnnnn1","date":"2026-02-01","type":"zzz","who":["aaaaaa1","gone123"]}},"ties":{"t":{"id":"tttttt1","a":"aaaaaa1","b":"nobody1"}}}'));
  assert.equal(x.fade, 'normal'); assert.deepEqual(Object.keys(x.people), ['aaaaaa1']); assert.equal(x.people.aaaaaa1.photo, undefined); assert.deepEqual(Object.keys(x.moments), ['nnnnnn1']); assert.deepEqual(x.moments.nnnnnn1.who, ['aaaaaa1']); assert.equal(Object.keys(x.ties).length, 0); assert.equal(x.meId, null);
});
test('the example survives its own save format', () => { const u = C.example(T); assert.deepEqual(C.clean(JSON.parse(JSON.stringify(u))), u); assert.ok(C.catchUp(u, T).length > 1); });
test('three hundred people stay quick', () => {
  const u = C.newUniverse('U', 'Me', 1), ids = [u.meId]; for (let i = 0; i < 300; i++) ids.push(C.put(u, 'people', { name: 'P' + i })); for (let i = 0; i < 400; i++) C.put(u, 'moments', { name: 'M', type: 'food', date: '2026-01-01', who: Array.from({ length: 6 }, (_, j) => ids[(i * 7 + j * j * 3) % 301]) });
  const s = Date.now(), g = C.graph(u, { at: T }); C.layout(g, u.meId); C.bridges(g, u.meId); C.introductions(u, g); assert.ok(Date.now() - s < 2500);
});
