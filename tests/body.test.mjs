// The players' bodies: stillness, joints, feet on the grass, and gloves that really meet the ball.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises';
globalThis.fetch = async u => new Response(await readFile(new URL('../public/' + u, import.meta.url)));
globalThis.document ??= { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) };
const THREE = await import('three'), { loadHuman, buildRig } = await import('../src/human.js'), { loadAnim, clips } = await import('../src/anim.js'), { clean } = await import('../src/body.js'), { Actor, guard, kneel, save } = await import('../src/actor.js');
const { G, RUNUP, SHOTS, TOUCH, flight, launch, makeDive, rng } = await import('../shared/sim.js'), { KEEPERS, SHOOTERS } = await import('../shared/roster.js');
await loadHuman(); const anim = await loadAnim(); clean(); const V = THREE.Vector3;
const make = (id, keeper) => { const rig = buildRig(id, anim), group = new THREE.Group(); group.add(rig.bones[0]); return new Actor({ rig, group, keeper, height: 1.8, setFace() {} }); };
const pose = (a, t) => { a.update(t); a.group.updateMatrixWorld(true); }, at = (a, n) => a.rig.bones[a.rig.names.indexOf(n)].getWorldPosition(new V());
const BONES = ['Hips', 'Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot', 'LeftLeg', 'RightLeg'];
const travel = (a, t0, t1) => { const lo = {}, hi = {}; for (let t = t0; t < t1; t += 1 / 30) { pose(a, t); for (const b of BONES) { const p = at(a, b); (lo[b] ??= p.clone()).min(p); (hi[b] ??= p.clone()).max(p); } } return Math.max(...BONES.map(b => hi[b].distanceTo(lo[b]))); };
const knees = a => { for (const S of ['Left', 'Right']) { const h = at(a, S + 'UpLeg'), k = at(a, S + 'Leg'), f = at(a, S + 'Foot'), toe = at(a, S + 'ToeBase').sub(f).normalize(), th = k.clone().sub(h).normalize(), sh = f.clone().sub(k).normalize(); const fwd = toe.addScaledVector(sh, -toe.dot(sh)); /* forward, square to the shin; no use when the foot is pointed */ if (th.angleTo(sh) > 0.12 && fwd.length() > 0.35) assert.ok(sh.clone().sub(th).dot(fwd.normalize()) < 0.12, S + ' knee folds the wrong way'); assert.ok(k.y > 0.02 && f.y > 0.03, `${S} leg under the grass: knee ${k.y.toFixed(3)} ankle ${f.y.toFixed(3)}`); } };
const palmGap = (a, ball) => Math.min(...['Left', 'Right'].map(S => { const r = a.rig, b = r.bones[r.names.indexOf(S + 'Hand')], q = b.getWorldQuaternion(new THREE.Quaternion()); return b.getWorldPosition(new V()).add(r[S + 'Fwd'].clone().applyQuaternion(q).multiplyScalar(0.092)).add(r[S + 'Palm'].clone().applyQuaternion(q).multiplyScalar(0.034)).distanceTo(ball) - G.BR; }));
const kicks = n => { const r = rng(41), out = []; for (let i = 0; i < n; i++) { const k = KEEPERS[i % KEEPERS.length], ax = (r() * 2 - 1) * 3.4, ay = 0.12 + r() * 2.2, kx = r() * 1.6 - 0.8, sh = launch({ type: SHOTS[i % 3], ax, ay, power: 0.3 + r() * 0.6, bend: 0 }, SHOOTERS[i % 8], i), d = i % 11 ? makeDive({ dx: (ax - kx) / 3 + r() * 0.3 - 0.15, dy: (ay - 1) * 0.8 + r() * 0.4 - 0.2, grab: r() < 0.5, t: -0.12 + r() * 0.17 }, kx, k) : null; out.push({ k, d, kx, f: flight(sh, d, kx, k) }); } return out; };

test('a save is always a real collision of the ball with a glove or limb', () => {
  let saves = 0; for (const { f } of kicks(600)) { if (f.outcome === 'save') { saves++; assert.ok(f.con?.hit); for (let i = Math.round(f.con.t * 60); i < f.path.length / 3; i++) { const [x, y, z] = [f.path[i * 3], f.path[i * 3 + 1], f.path[i * 3 + 2]]; assert.ok(!(z < -G.BR * 1000 && z > -G.NET * 1000 && Math.abs(x) < G.HW * 1000 && y < G.H * 1000), 'saved ball ended up in the goal'); } } else if (f.con) assert.equal(f.con.hit, false); }
  assert.ok(saves > 150); assert.ok(TOUCH < 0.25);
});
test('players waiting for the kick stand still, upright and with both feet down', () => {
  for (const s of SHOOTERS) { const a = make(s.id); a.clip(0, s.idle, { at: { x: 0, z: 0, yaw: 0 } }); assert.ok(travel(a, 0, 6) < 0.012, s.id); knees(a); assert.ok(at(a, 'Head').y - at(a, 'Hips').y > 0.5); assert.ok(Math.abs(at(a, 'LeftToeBase').y - at(a, 'RightToeBase').y) < 0.01); }
  for (const s of KEEPERS) { const a = make(s.id, true); a.add({ t0: 0, fn: guard(() => 0.3, 0.2, () => null, 1) }); assert.ok(travel(a, 0, 0.9) < 0.012); assert.ok(travel(a, 2, 6) < 0.012, s.id); knees(a); assert.ok(at(a, 'LeftHand').z > 0.3); }
});
test('side-stepping keeper plants one foot while the other moves', () => {
  const a = make('norgaard', true); a.add({ t0: 0, fn: guard(t => Math.min(1.1, Math.max(0, (t - 2) * 1.7)), 0.2, () => null, 0.2) }); let old = null; for (let t = 1.5; t < 3.5; t += 1 / 60) { pose(a, t); knees(a); const now = ['LeftFoot', 'RightFoot'].map(n => at(a, n)); if (old) assert.ok(Math.min(...now.map((p, i) => Math.hypot(p.x - old[i].x, p.z - old[i].z))) < 0.012, 'both feet slid at ' + t); old = now; }
});
test('gloves meet every ball they save, and no limb is in the way of a goal', () => {
  const men = Object.fromEntries(KEEPERS.map(k => [k.id, make(k.id, true)])); let hand = 0; for (const { k, d, f } of kicks(260)) {
    if (!d || !f.con) continue; const a = men[k.id].clear(), sv = { d, z: 0.2, strike: 10, con: f.con, held: f.held, up: { t: 12 } }; a.add({ t0: 0, fn: guard(() => d.kx, 0.2, () => 10, 1) }).add({ t0: 10 + d.t0 - 0.12, fn: save(sv), fade: 0.12, dive: 1 }); const c = f.con; pose(a, 10 + c.t); const ball = new V(c.bx, c.by, G.KZ);
    if (c.hit && c.part !== 'leg') { hand++; assert.ok(palmGap(a, ball) < 0.045, `${k.id} ${d.kind} glove ${palmGap(a, ball).toFixed(3)} m from the ball`); }
    for (const t of [10, 10 + d.t0 + 0.1, 10 + d.t0 + d.dur, 10 + c.t + 0.3, 11.6, 12.3, 12.6, 13.3]) { pose(a, t); try { knees(a); } catch (e) { e.message += ` ${k.id} ${d.kind} ${JSON.stringify(c)} t ${(t - 10).toFixed(2)}`; throw e; } if (f.held && t > 10 + c.t + 0.05) assert.ok(palmGap(a, a.ballW) < 0.05, `ball slipped at ${(t - 10).toFixed(2)}: ${palmGap(a, a.ballW).toFixed(3)}`); }
    assert.ok(at(a, 'Head').y - at(a, 'LeftFoot').y > 1.3, 'back on his feet'); }
  assert.ok(hand > 60);
});
test('run-up feet do not skate and the boot reaches the ball', () => {
  for (const s of SHOOTERS) { const a = make(s.id), T = RUNUP[s.kick]; a.clip(-5, s.idle, { at: { x: 0, z: 0, yaw: 0 } }); a.add({ t0: 0, clip: s.kick, x: 0, z: 0, yaw: 0, fade: 0.32 }); let old, n = 0, skate = 0; for (let t = 0; t < T; t += 1 / 60) { pose(a, t); knees(a); const now = ['LeftToeBase', 'RightToeBase'].map(b => at(a, b)); if (old) now.forEach((p, i) => { if (Math.max(p.y, old[i].y) < a.rig.toeH + 0.006) { n++; if (Math.hypot(p.x - old[i].x, p.z - old[i].z) * 60 > 0.35) skate++; } }); old = now; } assert.ok(skate / n < 0.16, `${s.id} skates ${skate}/${n}`); }
});
// Speed over the grass of every toe and heel that is touching it, frame by frame.
const slide = (a, t0, t1) => { const rig = a.rig, ix = rig.ix; let old = null, touch = 0, bad = 0, path = 0, under = 0, planted = 0, n = 0; for (let t = t0; t < t1; t += 1 / 60) { pose(a, t); knees(a); const sg = a.segs[a.index(t)]; if (sg.air) { old = null; continue; } const now = ['Left', 'Right'].flatMap(S => { const toe = rig.X[ix[S + 'ToeBase']], heel = new V(0, -rig.footH, -0.045).applyQuaternion(rig.W[ix[S + 'Foot']]).add(rig.X[ix[S + 'Foot']]); return [[a.group.localToWorld(toe.clone()), toe.y - rig.toeH], [a.group.localToWorld(heel.clone()), heel.y]]; }); n++; if (now.some(q => q[1] < 0.01)) planted++; now.forEach(([q, h], j) => { under = Math.min(under, h); if (old && h < 0.01 && old[j][1] < 0.01) { touch++; const v = Math.hypot(q.x - old[j][0].x, q.z - old[j][0].z); if (v * 60 > 0.3) { bad++; path += v; } } }); old = now; } return { touch, bad: bad / Math.max(1, touch), path, under, planted: planted / Math.max(1, n) }; };
test('feet do not slide in follow-throughs, disappointment or celebrations', () => {
  const at0 = { x: 0, z: 0, yaw: 0 }; for (const id of ['varga', 'adisa', 'solheim', 'brandt']) {
    const check = (name, a, t0, t1, planted = 0.3) => { const r = slide(a, t0, t1); assert.ok(r.bad < 0.1 && r.path < 0.25, `${id} ${name}: ${(r.bad * 100).toFixed(1)}% sliding, ${r.path.toFixed(2)} m`); assert.ok(r.under > -0.025, `${id} ${name}: ${r.under.toFixed(3)} m under the grass`); assert.ok(r.planted > planted, `${id} ${name}: feet touch the grass only ${(r.planted * 100).toFixed(0)}% of the time`); };
    for (const kick of ['kickA', 'kickB', 'kickC']) { const end = clips[kick].dur - 0.3, on = clips[kick].contact / 30; for (const [name, next] of [['walks off', a => a.clip(end, 'idle2', { fade: 0.5 }).run(end + 2, { x: -3, z: 5 }, { speed: 0.95, clip: 'sadwalk', fade: 0.6 })], ['sinks to the knees', a => a.add({ t0: end, fn: kneel({ ...a.facing(end), yaw: 0 }, end), fade: 0.4 })], ['runs off', a => a.run(end, { x: 6, z: 6 }, { speed: 5.4 })]]) { const a = make(id); a.clip(0, kick, { at: at0 }); next(a); check(kick + ', ' + name, a, on, end + 4, name === 'runs off' ? 0.2 : 0.3); } }
    { const a = make(id); a.clip(0, 'idle', { at: at0 }).run(0.5, { x: 5, z: 6 }, { speed: 5.9 }); const e = a.endOf() - 0.1; a.clip(e, 'skipjump', { fade: 0.35, motion: 0.35, yaw: 2 }); const r = slide(a, e + 0.35, e + 3.9); assert.ok(r.path < 0.05, `${id} skipping on the spot: feet slide ${r.path.toFixed(2)} m`); check('run into a skip', a, e - 0.3, e + 3.9, 0.2); }
    for (const c of ['dance1', 'flex', 'airplane', 'skipjump', 'overhead', 'sad', 'happy']) { const a = make(id); a.clip(0, c, { at: at0 }); check(c, a, 0, Math.min(8, clips[c].dur - 0.05), 0.2); }
  }
});
test('goalkeeper feet step, plant or leave the grass when he saves, lands and gets up', () => {
  const men = Object.fromEntries(KEEPERS.map(k => [k.id, make(k.id, true)])); let n = 0; for (const { k, d, f } of kicks(110)) {
    if (!d) continue; n++; const a = men[k.id].clear(), t0 = 10 + d.t0; a.add({ t0: 0, fn: guard(() => d.kx, 0.2, () => 10, 1) }).add({ t0: t0 - 0.12, fn: save({ d, z: 0.2, strike: 10, con: f.con, held: f.held, up: { t: 12 } }), fade: 0.12, dive: 1 });
    const who = `${k.id} ${d.kind} #${n}`, go = slide(a, t0 - 0.2, 11.9), up = slide(a, 11.9, 13.5); assert.ok(go.path < 0.05, `${who}: feet slide ${go.path.toFixed(2)} m in the save`); assert.ok(up.path < 0.05, `${who}: feet slide ${up.path.toFixed(2)} m getting up`); assert.ok(Math.min(go.under, up.under) > -0.03, `${who}: foot ${Math.min(go.under, up.under).toFixed(3)} m under the grass`); assert.ok(up.planted > 0.6, who + ': never stands on his feet');
  }
  assert.ok(n > 60);
});
test('team-mates who celebrate together keep clear of each other', async () => {
  const { place, track, SPEED } = await import('../src/space.js'), at = { x: 1, z: 0.3, yaw: 0 }, who = ['varga', 'adisa', 'tanabe'], at0_ = (a, n) => a.rig.bones[a.rig.names.indexOf(n)].getWorldPosition(new V());
  for (const [name, celebrate] of [['keeper on his line', a => a.clip(0, 'idle', { at }).clip(1, 'flex', { fade: 0.35, yaw: 0 }).clip(4, 'happy', { fade: 0.4 })], ['scorer on the run', a => a.clip(0, 'idle', { at: { x: 0, z: 10, yaw: 2 } }).run(0.3, { x: 6.5, z: 9.2 }, { speed: 5.6 }).clip(1.6, 'airplane', { fade: 0.22 }).clip(5, 'happy', { fade: 0.4 })]]) {
    const hero = make('norgaard', true), t = 1.2, all = [hero]; celebrate(hero); const h = track(hero, t), others = [];
    who.forEach((id, i) => { const m = make(id), p = place(h, others, { skip: !i, dur: 2.5, side: i % 2 ? 1 : -1, yaw: 0 }); assert.ok(p.z > 0.8, `${name}: ${id} stands in the goal`); m.clip(0, 'idle', { at: { x: p.sx, z: p.sz, yaw: 0 } }).run(t, { x: p.x, z: p.z }, { speed: SPEED }); m.clip(m.endOf() - 0.1, i ? 'happy' : 'skipjump', { fade: 0.35, motion: 0.35, yaw: p.yaw }); others.push({ at: track(m, t), room: i ? 1.25 : 1.45 }); all.push(m); });
    for (let q = t; q < t + 9; q += 0.1) { const P = all.map(a => { pose(a, q); return BONES.map(b => at0_(a, b)); }); for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) for (const a of P[i]) for (const b of P[j]) assert.ok(a.distanceTo(b) > 0.16, `${name}: players ${i} and ${j} touch at ${q.toFixed(1)} s`); }
  }
  const bad = place([[NaN, 0]].concat(Array(80).fill([0, 5])), [], { dur: NaN }); assert.ok(bad && 'x' in bad); // odd numbers never stop a match
});
