import test from 'node:test'; import assert from 'node:assert';
import { Room, decide, ROUNDS } from '../shared/room.js'; import { flight, launch, makeDive } from '../shared/sim.js'; import { DEFAULT_KITS, byId, cleanTeam, sameKit } from '../shared/roster.js';
function mk(script = () => ({})) {
  let t = 0; const sent = [[], []]; const room = new Room({ code: 'ABCDE', now: () => t, send: (s, m) => sent[s].push(structuredClone(m)) });
  room.join(0, { user: 'Ann', rtt: 60 }); room.join(1, { user: 'Bob', rtt: 60 });
  const run = (until, max = 4000) => { while (!until() && max-- > 0) { t += 1 / 30; room.tick(); script(room, t); } assert.ok(max > 0, 'timed out in ' + room.phase); };
  return { room, sent, run, time: () => t, adv: d => { const e = t + d; while (t < e) { t += 1 / 30; room.tick(); } } };
}
const start = x => { x.room.msg(0, { t: 'team', team: {} }); x.room.msg(1, { t: 'team', team: {} }); x.run(() => x.room.phase === 'aim'); };
test('level scores never produce a winner', () => {
  assert.equal(decide([[true, true, true, true, true], [true, true, true, true, true]]), -1);
  assert.equal(decide([[true, true, true, true, true], [true, true, true, true]]), -1);
  assert.equal(decide([[true, false, true, true, true], [true, true, true, false, false]]), 0);
  assert.equal(decide([[1, 1, 1, 1, 1, 1].map(Boolean), [1, 1, 1, 1, 1, 0].map(Boolean)]), 0);
  assert.equal(decide([[1, 1, 1, 0, 1, 0].map(Boolean), [1, 1, 1, 1, 0, 0].map(Boolean)]), -1);
});
test('early leads do not end the match before both take five', () => { assert.equal(decide([[true, true, true, true], [false, false, false, false]]), -1); assert.equal(ROUNDS, 5); });
test('full match alternates roles, five each, then ends with unequal scores', () => {
  const x = mk(); start(x); const order = []; let last = -1;
  x.run(() => { const r = x.room; if (r.phase === 'aim' && r.seq !== last) { last = r.seq; order.push(r.shooter); r.msg(r.shooter, { t: 'shoot', seq: r.seq, ax: Math.random() < .6 ? 2 : 4, ay: 1, power: .5, type: 'normal' }); } return r.phase === 'end'; }, 200000);
  const s = x.room.score(); assert.notEqual(s[0], s[1]); assert.ok(x.room.hist[0].length >= 5 && x.room.hist[0].length === x.room.hist[1].length);
  order.forEach((o, i) => i && assert.notEqual(o, order[i - 1])); assert.equal(s[x.room.winner] > s[1 - x.room.winner], true);
});
test('duplicate, stale, out-of-turn and forged messages change nothing', () => {
  const x = mk(); start(x); const r = x.room, s = r.shooter;
  r.msg(1 - s, { t: 'shoot', seq: r.seq, ax: 0, ay: 1, power: 1 }); assert.equal(r.phase, 'aim');
  r.msg(s, { t: 'shoot', seq: r.seq - 1, ax: 0, ay: 1, power: 1 }); assert.equal(r.phase, 'aim');
  r.msg(s, { t: 'shoot', seq: r.seq, ax: 1e9, ay: NaN, power: 'x', type: 'laser' }); assert.equal(r.phase, 'runup'); assert.ok(r.cur.req.ax <= 4 && r.cur.req.type === 'normal');
  const q = r.cur.req; r.msg(s, { t: 'shoot', seq: r.seq, ax: -3, ay: 1, power: 1 }); assert.equal(r.cur.req, q);
  for (const m of [{ t: 'result', outcome: 'goal' }, { t: 'state', score: [9, 0] }, null, 5, { t: 'score' }]) r.msg(s, m);
  x.run(() => r.phase === 'react'); assert.equal(r.hist[s].length, 1); r.resolve(x.time()); assert.equal(r.hist[s].length, 1);
});
test('keeper client is not told the aim before the strike', () => {
  const x = mk(); start(x); const r = x.room, s = r.shooter; r.msg(s, { t: 'shoot', seq: r.seq, ax: 3, ay: 2, power: .7, type: 'power' }); x.run(() => r.phase === 'flight' || r.phase === 'react');
  const pre = x.sent[1 - s].slice(0, x.sent[1 - s].findIndex(m => m.t === 'strike')); assert.ok(!JSON.stringify(pre).match(/"(ax|ay|power|req|shot)"/));
});
test('meter power is checked against the server clock', () => { const x = mk(); start(x); const r = x.room, s = r.shooter; r.msg(s, { t: 'charge', seq: r.seq }); x.adv(1); r.msg(s, { t: 'shoot', seq: r.seq, ax: 0, ay: 1, power: .2 }); assert.ok(r.cur.req.power > .6); });
test('disconnect pauses, reconnect resumes, long absence forfeits', () => {
  const x = mk(); start(x); const r = x.room; r.offline(1); x.adv(20); assert.equal(r.phase, 'aim'); r.back(1); assert.equal(x.sent[1].at(-1).t, 'state'); r.offline(1); x.adv(32); assert.equal(r.phase, 'end'); assert.equal(r.winner, 0); assert.equal(r.why, 'disconnect');
});
test('both players receive the identical trajectory and outcome', () => { const x = mk(); start(x); const r = x.room; r.msg(r.shooter, { t: 'shoot', seq: r.seq, ax: -2, ay: .5, power: .7, type: 'curve', bend: 1 }); x.run(() => r.phase === 'react'); const f = s => x.sent[s].find(m => m.t === 'result'); assert.deepEqual(f(0), f(1)); });
test('sim is deterministic; parried and caught balls never cross the line', () => {
  const k = byId.mokoena; let saves = 0; for (let i = 0; i < 4000; i++) { const s = byId[['adisa', 'varga', 'brandt'][i % 3]], L = launch({ type: ['normal', 'power', 'curve'][i % 3], ax: (i % 7) - 3, ay: (i % 5) * .5 + .2, power: .8, bend: 1 }, s, i * 7919), d = makeDive({ dx: ((i % 7) - 3) / 2.8, dy: (i % 5) * .5 - 1, t: -.1, grab: i % 2 }, 0, k), f = flight(L, d, 0, k);
    if (i < 50) assert.deepEqual(f, flight(L, d, 0, k)); if (f.touched) { saves++; assert.equal(f.outcome, 'save', 'touched ball went in at ' + i); for (let q = 2; q < f.path.length; q += 3) assert.ok(!(f.path[q] < -200 && Math.abs(f.path[q - 2]) < 3500 && f.path[q - 1] < 2300 && f.path[q] > -1700), 'saved ball inside net ' + i); } } assert.ok(saves > 500);
});
test('team input is sanitised', () => { const t = cleanTeam({ user: '<img src=x>', shooters: ['adisa', 'adisa', 'nope'], keeper: 'x', kit: { a: 'red', pattern: 7 }, hair: { adisa: 'curl', __proto__: 'x' } }, 0); assert.equal(t.shooters.length, 3); assert.equal(new Set(t.shooters).size, 3); assert.ok(!/[<>]/.test(t.user)); assert.match(t.kit.a, /^#/); });

test('matching kits: the second team gets an away shirt, and only then', () => {
  const play = (a, b) => { const x = mk(); x.room.msg(0, { t: 'team', team: a }); x.room.msg(1, { t: 'team', team: b }); const st = x.sent[1].findLast(m => m.t === 'state'); assert.equal(st.phase, 'intro'); assert.deepEqual(st.players, x.sent[0].findLast(m => m.t === 'state').players); return st.players.map(p => p.team); };
  const home = { name: 'Team Blue', kit: DEFAULT_KITS[0] }, red = { name: 'Reds', kit: { ...DEFAULT_KITS[1], gk: '#e84393', boots: '#25e0ff' } };
  let [a, b] = play(home, home); assert.equal(a.kit.a, DEFAULT_KITS[0].a); assert.equal(b.kit.a, DEFAULT_KITS[1].a); assert.equal(b.name, 'Team Red'); assert.ok(b.away && !a.away); assert.equal(b.kit.boots, DEFAULT_KITS[0].boots);
  [a, b] = play(red, red); assert.equal(b.kit.a, DEFAULT_KITS[0].a); assert.equal(b.kit.gk, '#e84393'); assert.equal(b.name, 'Reds');
  [a, b] = play(home, red); assert.deepEqual(b.kit, red.kit); assert.ok(!b.away);
  const k = (a, b, pattern) => ({ a, b, pattern }); assert.ok(sameKit(k('#2146b0', '#0b0d14', 'stripes'), k('#101317', '#1246c4', 'halves'))); assert.ok(!sameKit(k('#ffffff', '#c8102e', 'plain'), k('#ffffff', '#c8102e', 'stripes'))); assert.ok(!sameKit(k('#0c7c59', '#ffffff', 'hoops'), k('#1246c4', '#ffffff', 'hoops')));
});
test('a rematch starts again from the kit the player picked', () => { const x = mk(); for (const i of [0, 1]) x.room.msg(i, { t: 'team', team: { kit: DEFAULT_KITS[0] } }); assert.ok(x.room.players[1].team.away); x.room.toSelect(); x.room.msg(0, { t: 'team', team: { kit: DEFAULT_KITS[1] } }); x.room.msg(1, { t: 'team', team: { kit: DEFAULT_KITS[0] } }); assert.ok(!x.room.players[1].team.away); assert.equal(x.room.players[1].team.kit.a, DEFAULT_KITS[0].a); });
