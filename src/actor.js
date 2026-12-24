// A player on the pitch. All motion is a function of time: live play and slow-motion replay evaluate the same code.
import * as THREE from 'three';
import { Pose, clips, commit, fk, handRot, ik, initRig, lift, look, lowest, place } from './anim.js';
import { G, clamp, handsAt, lerp } from '../shared/sim.js';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }; export const smooth = sm;
const wrap = a => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1), a1 = new V3(), a2 = new V3(), a3 = new V3(), a4 = new V3(), q1 = new Q4(), q2 = new Q4(), q3 = new Q4();
const env = (o, t) => sm((t - o.t0) / (o.in ?? 0.25)) * (1 - sm((t - o.t1) / (o.out ?? 0.3)));
const sides = [['Left', 1], ['Right', -1]];

function toPose(rig, pose) { for (let j = 0; j < 22; j++) { const p = rig.par[j]; (p < 0 ? q1.copy(rig.W[j]) : q1.copy(rig.W[p]).invert().multiply(rig.W[j])).toArray(pose.q, j * 4); } pose.p[0] = 0; pose.p[1] = rig.X[0].y / rig.hipH; pose.p[2] = 0; }

export class Actor {
  constructor(h) { this.h = h; this.rig = h.rig; initRig(h.rig); this.group = h.group; this.clear(); this.pool = Array.from({ length: 6 }, () => new Pose()); this.root = { x: 0, z: 0, yaw: 0 }; this.scale = h.rig.hipH / 0.95; this.footC = {}; }
  clear() { this.segs = []; this.over = []; this.face = []; this.looks = []; this.tells = []; return this; }
  // ---- timeline authoring
  add(s) { while (this.segs.length && this.segs.at(-1).t0 >= s.t0) this.segs.pop(); this.segs.push({ fade: 0.25, rate: 1, off: 0, x: 0, z: 0, yaw: 0, ...s }); return this; }
  clip(t0, name, o = {}) { const r = o.at || (this.segs.length ? this.facing(t0) : { x: 0, z: 0, yaw: 0 }); return this.add({ t0, clip: name, x: r.x, z: r.z, yaw: o.yaw ?? r.yaw, ...o }); }
  run(t0, to, o = {}) { // travel to a point with a gait matched to the ground speed
    const r = this.facing(t0), d = Math.hypot(to.x - r.x, to.z - r.z), v = o.speed || 5.2, name = o.clip || (v > 4.6 ? 'run' : v > 2.2 ? 'jog' : 'walk'), sp = clips[name].speed * this.scale; return this.add({ t0, clip: name, rate: v / sp, x: r.x, z: r.z, tx: to.x, tz: to.z, dur: d / v, yaw: Math.atan2(to.x - r.x, to.z - r.z), fade: o.fade ?? 0.3, travel: true });
  }
  endOf(i = -1) { const s = this.segs.at(i); return s.t0 + (s.dur ?? (clips[s.clip]?.dur ?? 1) / s.rate); }
  hands(kind, t0, t1, o = {}) { this.over.push({ kind, t0, t1, ...o }); return this; }
  mood(t0, w, fade = 0.25) { while (this.face.length && this.face.at(-1).t0 >= t0) this.face.pop(); this.face.push({ t0, w, fade }); return this; }
  lookAt(t0, t1, f, w = 0.8) { this.looks.push({ t0, t1, f, w, in: 0.3, out: 0.4 }); return this; }
  // ---- evaluation
  seg(i, t, out, depth = 0) {
    const s = this.segs[i], root = { x: s.x, z: s.z, yaw: s.yaw, g: s.air ? 0 : 1, free: s.free ? 1 : 0 }; let lt = Math.max(0, (t - s.t0)) * s.rate; if (s.warp) lt = s.warp(lt); lt += s.off;
    if (s.fn) s.fn(t, this, out, root); else {
      out.sample(s.clip, lt); const c = Math.cos(s.yaw), n = Math.sin(s.yaw), k = this.scale * (s.motion ?? 1), px = out.p[0] * k, pz = out.p[2] * k; root.x += px * c + pz * n; root.z += -px * n + pz * c; out.p[0] = out.p[2] = 0;
      if (s.travel) { const u = clamp((t - s.t0) / s.dur, 0, 1), e = u; root.x += (s.tx - s.x) * e; root.z += (s.tz - s.z) * e; }
    }
    if (i > 0 && t < s.t0 + s.fade && depth < 4) { const w = sm((t - s.t0) / s.fade), o = this.pool[depth], r = this.seg(i - 1, t, o, depth + 1); o.mix(out, w); out.copy(o); root.x = lerp(r.x, root.x, w); root.z = lerp(r.z, root.z, w); root.yaw = r.yaw + wrap(root.yaw - r.yaw) * w; root.g = lerp(r.g, root.g, w); root.free = lerp(r.free, root.free, w); }
    return root;
  }
  index(t) { let i = this.segs.length - 1; while (i > 0 && this.segs[i].t0 > t) i--; return i; }
  facing(t) { const p = this.pool[5], r = this.seg(this.index(t), t, p); q1.set(p.q[0], p.q[1], p.q[2], p.q[3]); a1.set(0, 0, 1).applyQuaternion(q1); return { x: r.x, z: r.z, yaw: r.yaw + Math.atan2(a1.x, a1.z) }; }
  footAt(clip, t) { const k = clip + t; if (!this.footC[k]) { const p = new Pose().sample(clip, t); fk(this.rig, p); const f = this.rig.X[this.rig.ix.RightToeBase]; this.footC[k] = { x: f.x, z: f.z, y: f.y }; } return this.footC[k]; }
  update(t) {
    if (!this.segs.length || !this.group.visible) return; const rig = this.rig, p = this.P || (this.P = new Pose()), root = this.root = this.seg(this.index(t), t, p);
    for (const l of this.tells) { const w = env(l, t); if (w > 0) { p.rot(1, 0.04 * w, 0.1 * l.dir * w, -0.07 * l.dir * w).rot(2, l.high ? -0.09 * w : 0.05 * w, 0.1 * l.dir * w, -0.06 * l.dir * w); } }
    for (const o of this.over) if (o.kind === 'slump') { const w = env(o, t) * (o.w ?? 1) * 0.6; p.rot(1, 0.16 * w, 0, 0).rot(2, 0.18 * w, 0, 0).rot(4, 0.22 * w, 0, 0).rot(5, 0.24 * w, 0, 0); } else if (o.kind === 'shake') { const w = env(o, t); p.rot(5, 0, Math.sin((t - o.t0) * 7.5) * 0.32 * w, 0); } else if (o.kind === 'bow') { const w = env(o, t); p.rot(1, 0.42 * w, 0, 0).rot(2, 0.34 * w, 0, 0).rot(5, 0.25 * w, 0, 0); }
    fk(rig, p); const low = lowest(rig); if (root.free < 0.99) lift(rig, -(low < 0 ? low : low * root.g) * (1 - root.free));
    this.breathe(t); this.tuck();
    for (const l of this.looks) { const w = env(l, t) * l.w; if (w > 0) { const g = l.f(t); if (g) look(rig, this.local(g, a4), w); } }
    rig.curl.Left = rig.curl.Right = this.h.keeper ? 0.12 : 0.3; rig.spread = this.h.keeper ? 0.7 : 0;
    for (const o of this.over) if (HANDS[o.kind]) { const w = env(o, t) * (o.w ?? 1); if (w > 0) HANDS[o.kind](rig, w, o, t, this); }
    commit(rig); this.group.position.set(root.x, 0, root.z); this.group.rotation.y = root.yaw; this.expr(t);
  }
  tuck() { const r = this.rig, f = q1.copy(r.W[3]); a1.set(0, 0, 1).applyQuaternion(f); let any = 0; for (const [S, s] of sides) { const a = r.ix[S + 'Arm'], b = r.ix[S + 'ForeArm']; a2.copy(r.X[b]).sub(r.X[a]).normalize().applyQuaternion(q2.copy(f).invert()); const k = sm((-a2.y - 0.62) / 0.3) * clamp(a2.x * s * 1.1, 0, 0.3); if (k < 0.01) continue; any = 1; q3.setFromAxisAngle(a1, -s * k); for (let j = a; j < a + 3; j++) r.W[j].premultiply(q3); } if (any) place(r); } // relaxed arms hang closer than the capture suit allowed
  breathe(t) { const k = Math.sin(t * 2.1 + this.h.height * 40) * 0.012; q1.setFromAxisAngle(a1.set(1, 0, 0).applyQuaternion(this.rig.W[0]), -k); for (const j of [2, 3, 4, 5, 6, 7, 8, 9, 14, 15, 16, 17]) this.rig.W[j].premultiply(q1); place(this.rig); }
  expr(t) { const w = {}; for (let i = 0; i < this.face.length; i++) { const f = this.face[i]; if (t < f.t0) break; const k = sm((t - f.t0) / f.fade); for (const n in w) w[n] *= 1 - k; for (const n in f.w) w[n] = (w[n] || 0) + f.w[n] * k; } const s = this.h.height * 97, b = (t * 0.31 + s) % 1, c = Math.floor(t * 0.31 + s); if (b < 0.055 && c % 5) w.blink = Math.max(w.blink || 0, Math.sin(b / 0.055 * Math.PI) * (1 - Math.min(0.8, (w.anguish || 0)))); this.h.setFace(w); }
  local(g, out) { const r = this.root, c = Math.cos(-r.yaw), n = Math.sin(-r.yaw), x = g.x - r.x, z = g.z - r.z; return out.set(x * c + z * n, g.y, -x * n + z * c); }
  world(j, out = new V3()) { return this.rig.bones[this.rig.map[this.rig.ix[j]]].getWorldPosition(out); }
}

// ------------------------------------------------------------------ hand overlays (character space, IK)
const arm = (rig, S, tgt, pole, w, fwd, palm) => { const i = rig.ix; ik(rig, i[S + 'Arm'], i[S + 'ForeArm'], i[S + 'Hand'], tgt, pole, w, fwd ? handRot(rig, S, fwd, palm, q3) : null); };
const HANDS = {
  head(rig, w, o, t) { const h = rig.ix.Head; for (const [S, s] of sides) { a1.set(s * 0.155, 0.075, 0.01).applyQuaternion(rig.W[h]).add(rig.X[h]); a2.set(s * 1, 0.35, -0.15).applyQuaternion(rig.W[3]); arm(rig, S, a1, a2, w, a3.set(-s * 0.5, 0.8, -0.3).applyQuaternion(rig.W[h]), a4.set(-s * 0.9, -0.4, 0).applyQuaternion(rig.W[h])); } },
  face(rig, w) { const h = rig.ix.Head; for (const [S, s] of sides) { a1.set(s * 0.058, 0.0, 0.135).applyQuaternion(rig.W[h]).add(rig.X[h]); a2.set(s * 0.6, -0.8, 0.35).applyQuaternion(rig.W[3]); arm(rig, S, a1, a2, w, a3.set(-s * 0.22, 1, -0.12).applyQuaternion(rig.W[h]), a4.set(0, 0, -1).applyQuaternion(rig.W[h])); } },
  hips(rig, w) { for (const [S, s] of sides) { a1.set(s * 0.215, 0.115, -0.02).applyQuaternion(rig.W[0]).add(rig.X[0]); a2.set(s * 0.8, 0, -0.75).applyQuaternion(rig.W[3]); arm(rig, S, a1, a2, w, a3.set(-s * 0.35, -0.5, 0.85).applyQuaternion(rig.W[0]), a4.set(-s, -0.1, -0.2).applyQuaternion(rig.W[0])); } },
  up(rig, w, o, t) { for (const [S, s] of sides) { if (o.one && s < 0) continue; const sh = rig.ix[S + 'Arm']; a1.set(s * 0.2 + Math.sin(t * 9 + s) * 0.03, 0.5 + Math.sin(t * 11) * 0.02, 0.06).applyQuaternion(rig.W[3]).add(rig.X[sh]); a2.set(s * 0.5, -0.1, -0.8).applyQuaternion(rig.W[3]); arm(rig, S, a1, a2, w); rig.curl[S] = lerp(rig.curl[S], o.fist ? 1 : 0.1, w); } },
  wide(rig, w, o, t) { for (const [S, s] of sides) { const sh = rig.ix[S + 'Arm']; a1.set(s * 0.5, (o.y ?? 0.05) + Math.sin(t * 5 + s) * 0.03, 0.12).applyQuaternion(rig.W[3]).add(rig.X[sh]); a2.set(0, -0.5, -0.8).applyQuaternion(rig.W[3]); arm(rig, S, a1, a2, w); } },
  fists(rig, w, o, t) { for (const [S, s] of sides) { const k = Math.abs(Math.sin((t - o.t0) * 6.5)) * 0.12; a1.set(s * 0.17, -0.06 + k, 0.36).applyQuaternion(rig.W[3]).add(rig.X[rig.ix[S + 'Arm']]); a2.set(s * 0.6, -0.8, -0.2).applyQuaternion(rig.W[3]); arm(rig, S, a1, a2, w); rig.curl[S] = 1; } },
  hold(rig, w, o, t, me) { const b = o.ball(t); if (!b) return; me.local(b, a4); const c = a4.clone(); for (const [S, s] of sides) { a1.copy(c).add(a3.set(s * 0.105, -0.01, -0.05)); a2.set(s * 0.8, -0.6, -0.2); arm(rig, S, a1, a2, w, a3.set(-s * 0.15, 0.6, 0.6), a4.set(-s, 0, 0.25)); rig.curl[S] = lerp(rig.curl[S], 0.35, w); } },
  hug(rig, w, o, t, me) { const g = me.local(o.who.world('Neck', new V3()), new V3()); for (const [S, s] of sides) { a1.copy(g).add(a3.set(s * 0.16, s * 0.06, 0.1)); a2.set(s, -0.4, 0); arm(rig, S, a1, a2, w * 0.9); } },
};

// ------------------------------------------------------------------ authored full-body motion
const foot = (rig, S, tgt, pole, w, rot) => { const i = rig.ix; ik(rig, i[S + 'UpLeg'], i[S + 'Leg'], i[S + 'Foot'], tgt, pole, w, rot); if (rot) rig.W[i[S + 'ToeBase']].slerp(rot, w); };
export const kneel = (at, t0, lean = 1) => (t, me, out, root) => {
  const rig = me.rig, k = sm((t - t0) / 0.55), s = me.scale; out.sample('sad', 0.2); out.set(0, 0.1 + 0.04 * lean, 0, 0); out.rot(1, 0.12 * lean, 0, 0).rot(2, 0.2 * lean, 0, 0).rot(5, 0.3 * lean, 0, 0); fk(rig, out, lerp(rig.hipH * 0.95, 0.5 * s, k)); root.x = at.x; root.z = at.z; root.yaw = at.yaw;
  rig.X[0].z += -0.05 * k; place(rig); for (const [S, d] of sides) foot(rig, S, a1.set(d * 0.13 * s, lerp(rig.footH, 0.075, k), lerp(0, -0.4 * s, k)), a2.set(d * 0.12, -0.1, 1), 1, q2.setFromAxisAngle(X, 1.35 * k)); toPose(rig, out); root.g = 0; root.free = 1;
};
// goalkeeper on the line: mocap ready loop + side steps planted on the grass + a hop as the ball is struck
export const guard = (kx, z, strikeAt) => (t, me, out, root) => {
  const rig = me.rig, x = kx(t), s = me.scale, st = strikeAt(); out.sample('ready', t); const hop = st ? Math.exp(-(((t - st + 0.16) / 0.075) ** 2)) * 0.05 - Math.exp(-(((t - st - 0.01) / 0.1) ** 2)) * 0.1 : 0; const v = (kx(t + 0.05) - kx(t - 0.05)) * 10; out.rot(1, 0.05, 0, -v * 0.035);
  fk(rig, out); lift(rig, -lowest(rig) + hop); root.x = x; root.z = z; root.yaw = 0; const L = 0.34;
  sides.forEach(([S, d], i) => { const ph = x / L + i * 0.5, n = Math.floor(ph), f = ph - n, go = sm((f - 0.45) / 0.55), px = (n + go - i * 0.5 + 0.22) * L - x, up = Math.sin(clamp((f - 0.45) / 0.55, 0, 1) * Math.PI) * 0.07; const fj = rig.ix[S + 'Foot']; a1.copy(rig.X[fj]); a1.x += clamp(px, -0.2, 0.2) * 0.8; a1.y = Math.max(rig.footH * 0.97, rig.footH + up + Math.max(0, hop)); a2.set(d * 0.35, 0, 1); q2.copy(rig.W[fj]); foot(rig, S, a1.clone(), a2, 1, q2.clone()); }); toPose(rig, out); root.g = 0; root.free = 1;
};
// the save itself: gloves follow handsAt(), i.e. exactly what the server tested
export const save = (d, z, kx, strike) => (tt, me, out, root) => {
  const rig = me.rig, t = tt - strike, s = me.scale, h = handsAt(d, t), e = h.e, over = Math.max(0, t - d.t0 - d.dur - 0.04), load = sm((t - d.t0 + 0.13) / 0.13) * (1 - sm((e - 0.05) / 0.3)), side = d.side || 0;
  root.x = 0; root.z = z; root.yaw = 0; root.g = 0; root.free = 1; for (let i = 0; i < 88; i++) out.q[i] = i % 4 === 3 ? 1 : 0; const feet = rig.footH, hip0 = rig.hipH * 0.84;
  if (d.kind === 'dive') {
    const land = sm(over / 0.32), hi = clamp((d.hy - 0.98) / 1.2, 0, 1), lo = clamp((0.98 - d.hy) / 0.78, 0, 1); let phi = lerp(1.05, lerp(0.2 + hi * 0.52, 0.02, lo), Math.min(1, d.m + 0.25)); phi *= 1 - land; const reach = 1.12 * s, eh = Math.pow(e, 1.12);
    const hx = d.hx - side * Math.cos(phi) * reach, hyT = Math.max(0.2, d.hy - Math.sin(phi) * reach * 0.9); let hy = lerp(hip0 - load * 0.16, hyT, eh); hy += Math.sin(eh * Math.PI) * 0.06 * (1 - lo); hy = Math.max(0.17 * s, hy - (4.9 * 1.25 * over * over + over * 0.35)); const slide = side * Math.min(0.28, over * 0.8);
    const x = lerp(d.kx, hx, eh) + slide, roll = sm(Math.min(1, eh * 1.25)); a1.set(side * Math.cos(phi), Math.sin(phi), 0.06).normalize(); q1.setFromUnitVectors(Y, a1); q2.identity().slerp(q1, roll); q2.multiply(q1.setFromAxisAngle(Y, -side * 0.28 * roll)); // chest opens to the ball
    q2.toArray(out.q, 0); const near = side > 0 ? 'Left' : 'Right', far = side > 0 ? 'Right' : 'Left', i = rig.ix; out.rot(i.Spine1, 0.05 - 0.12 * roll, 0, -side * 0.1 * roll).rot(i.Spine2, -0.1 * roll, 0, -side * 0.12 * roll).rot(i.Neck, -0.1 * roll, side * 0.1, -side * 0.12 * roll);
    const flight = sm((e - 0.25) / 0.5); out.set(i[near + 'UpLeg'], lerp(-0.7, 0.12, flight) - 0.45 * land, 0, side * lerp(0.25, 0.1, flight)); out.set(i[near + 'Leg'], lerp(1.0, 0.28, flight) + 0.55 * land, 0, 0); out.set(i[far + 'UpLeg'], lerp(-0.5, -0.95 + 0.5 * hi, flight) + 0.25 * land, 0, -side * lerp(0.35, 0.22, flight)); out.set(i[far + 'Leg'], lerp(0.8, 1.3 - 0.45 * hi, flight), 0, 0); for (const S of ['Left', 'Right']) out.set(i[S + 'Foot'], 0.55 * flight, 0, 0);
    fk(rig, out, hy); rig.X[0].x = 0; place(rig);
    const pw = 1 - sm((e - 0.12) / 0.4), pushX = d.kx + side * 0.34 - x; if (pw > 0) foot(rig, near, a1.set(pushX, feet, 0.04), a2.set(side * 0.35, 0, 1), pw, q3.identity()); const fw = 1 - sm((e - 0.02) / 0.22); if (fw > 0) foot(rig, far, a1.set(d.kx - side * 0.24 - x, feet, 0), a2.set(-side * 0.35, 0, 1), fw, q3.identity());
    const gx = h.x - x, bw = sm((e - 0.02) / 0.3), sp = d.grab ? 0.1 : 0.05; // both gloves arrive together, slightly apart
    for (const [S, sd] of sides) { const lead = S === near ? 1 : -1; a3.set(-Math.sin(phi) * side, Math.cos(phi), 0); a1.set(gx, h.y, G.KZ - z + 0.02).addScaledVector(a3, -lead * sp); a1.x += (lead < 0 ? -side * 0.04 : 0); const idle = a4.set(sd * 0.42, hy + 0.32, 0.36); a1.lerpVectors(idle, a1, bw); a2.set(-side * 0.2, 0.4, 0.8); arm(rig, S, a1.clone(), a2, 1, new V3(side * Math.cos(phi), Math.sin(phi) + 0.15, 0.25), new V3(0, lead * (d.grab ? 0.5 : 0.1), 1)); }
    root.x = x;
  } else {
    const jump = d.kind === 'jump', low = d.kind === 'low', air = Math.max(0, h.y - 1.0) * (jump ? 0.42 : 0), sq = low ? e : 0; let hy = hip0 - load * 0.14 + (jump ? e * 0.12 + air * 0.62 : 0) - sq * 0.36 * s; const rec = sm(over / 0.6); hy = lerp(hy, hip0, low ? 0 : rec * 0.8); const x = lerp(d.kx, h.x * 0.6 + d.kx * 0.4, e);
    q1.setFromAxisAngle(X, low ? 0.55 * e : jump ? -0.08 * e : 0.1).toArray(out.q, 0); out.rot(1, low ? 0.35 * e : 0.05, 0, 0).rot(2, low ? 0.3 * e : jump ? -0.1 * e : 0.05, 0, 0); fk(rig, out, hy); const fy = jump ? feet + Math.max(0, hy - hip0) * 0.9 : feet;
    for (const [S, sd] of sides) { const kn = low && sd > 0; foot(rig, S, a1.set(sd * lerp(0.24, 0.17, sq) + d.kx - x, kn ? lerp(feet, 0.09, sq) : fy, kn ? -0.32 * sq : 0.05 * sq), a2.set(sd * 0.35, 0, 1), 1, q3.setFromAxisAngle(X, kn ? 1.2 * sq : jump ? 0.6 * clamp((fy - feet) * 5, 0, 1) : 0)); a1.set(h.x - x + sd * (jump ? 0.13 : 0.12), h.y, G.KZ - z + (low ? 0.05 : 0)); a4.set(sd * 0.42, hy + 0.32, 0.36); a1.lerpVectors(a4, a1, sm(e / 0.4)); arm(rig, S, a1.clone(), a2.set(sd, low ? 0.2 : -0.6, 0), 1, new V3(-sd * 0.1, low ? -1 : 1, 0.25), new V3(low ? 0 : -sd * 0.15, 0, 1)); }
    root.x = x;
  }
  toPose(rig, out);
};
