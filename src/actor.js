// A player on the pitch. All motion is a function of time: live play and slow-motion replay evaluate the same code.
import * as THREE from 'three';
import { Pose, clips, commit, fk, initRig, lift, look, lowest, place } from './anim.js';
import { arm, flat, ground, leg, plant, put, quat, reach, stand, start, toPose, v } from './body.js';
import { chestBall, wrap as wrapBall } from './keeper.js';
import { clamp, lerp } from '../shared/sim.js';
export { guard, save, GETUP } from './keeper.js';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }; export const smooth = sm;
const wrap = a => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1), a1 = new V3(), a2 = new V3(), a3 = new V3(), a4 = new V3(), q1 = new Q4(), q2 = new Q4(), q3 = new Q4();
const env = (o, t) => sm((t - o.t0) / (o.in ?? 0.25)) * (1 - sm((t - o.t1) / (o.out ?? 0.3)));
const sides = [['Left', 1], ['Right', -1]];

// a run gathers speed, holds it and slows down again
export const pace = (d, v) => { const ramp = 0.6, top = Math.min(v, d / ramp || 0.01); return { v: top, ramp, dur: d / top + ramp }; };
export const gone = (s, t) => { t = clamp(t, 0, s.dur); const { v, ramp: r, dur: T } = s; return t < r ? v * t * t / (2 * r) : t < T - r ? v * (t - r / 2) : s.d - v * (T - t) ** 2 / (2 * r); };

export class Actor {
  constructor(h) { this.h = h; this.rig = h.rig; initRig(h.rig); this.group = h.group; this.clear(); this.pool = Array.from({ length: 6 }, () => new Pose()); this.root = { x: 0, z: 0, yaw: 0 }; this.scale = h.rig.hipH / 0.95; this.footC = {}; this.pins = {}; this.ballC = null; this.ballW = new V3(); }
  clear() { this.segs = []; this.over = []; this.face = []; this.looks = []; this.tells = []; return this; }
  // ---- timeline authoring
  add(s) { while (this.segs.length && this.segs.at(-1).t0 >= s.t0) this.segs.pop(); this.segs.push({ fade: 0.25, rate: 1, off: 0, x: 0, z: 0, yaw: 0, ...s }); return this; }
  clip(t0, name, o = {}) { const r = o.at || (this.segs.length ? this.facing(t0) : { x: 0, z: 0, yaw: 0 }); return this.add({ t0, clip: name, x: r.x, z: r.z, yaw: o.yaw ?? r.yaw, ...o }); }
  run(t0, to, o = {}) { // travel to a point with a gait matched to the ground speed
    const r = this.facing(t0), d = Math.hypot(to.x - r.x, to.z - r.z), v = o.speed || 5.2, name = o.clip || (v > 4.6 ? 'run' : v > 2.2 ? 'jog' : 'walk'), sp = clips[name].speed * this.scale; return this.add({ t0, clip: name, rate: v / sp, x: r.x, z: r.z, tx: to.x, tz: to.z, d, ...pace(d, v), stride: sp, yaw: Math.atan2(to.x - r.x, to.z - r.z), fade: o.fade ?? 0.3, travel: true });
  }
  endOf(i = -1) { const s = this.segs.at(i); return s.t0 + (s.dur ?? (clips[s.clip]?.dur ?? 1) / s.rate); }
  hands(kind, t0, t1, o = {}) { this.over.push({ kind, t0, t1, ...o }); return this; }
  mood(t0, w, fade = 0.25) { while (this.face.length && this.face.at(-1).t0 >= t0) this.face.pop(); this.face.push({ t0, w, fade }); return this; }
  lookAt(t0, t1, f, w = 0.8) { this.looks.push({ t0, t1, f, w, in: 0.3, out: 0.4 }); return this; }
  // ---- evaluation
  seg(i, t, out, depth = 0) {
    const s = this.segs[i], root = { x: s.x, z: s.z, yaw: s.yaw, g: s.air ? 0 : 1, free: s.free ? 1 : 0 }; let lt = Math.max(0, (t - s.t0)) * s.rate; if (s.travel) lt = gone(s, t - s.t0) / s.stride; if (s.warp) lt = s.warp(lt); lt += s.off; // strides follow the ground covered
    if (s.fn) s.fn(t, this, out, root); else {
      out.sample(s.clip, lt); const c = Math.cos(s.yaw), n = Math.sin(s.yaw), k = /^idle/.test(s.clip) ? 0 : this.scale * (s.motion ?? 1), px = out.p[0] * k, pz = out.p[2] * k; root.x += px * c + pz * n; root.z += -px * n + pz * c; out.p[0] = out.p[2] = 0;
      const rig = this.rig; if (/^idle/.test(s.clip)) { stand(rig, out, s.clip === 'idle2'); root.g = 0; root.free = 1; }
      else { fk(rig, out); this.tuck(); if (s.air) lift(rig, Math.max(0, -lowest(rig))); else { const F = plant(rig, s.clip, lt, this.pins, s.motion ?? 1); reach(rig, F.map((f, i) => f.on > 0 ? f : F[1 - i])); F.forEach((f, i) => put(rig, sides[i][0], f, { keep: 1 - f.on * 0.9 })); } /* the knee of a standing leg points where its foot points */ toPose(rig, out); root.g = 0; root.free = 1; }
      if (s.travel) { const e = s.d ? gone(s, t - s.t0) / s.d : 1; root.x += (s.tx - s.x) * e; root.z += (s.tz - s.z) * e; }
    }
    if (i > 0 && t < s.t0 + s.fade && depth < 4) { const w = sm((t - s.t0) / s.fade), o = this.pool[depth], r = this.seg(i - 1, t, o, depth + 1), step = !s.air && !s.dive && s.fade >= 0.2, A = step && this.feet(o, r), B = step && this.feet(out, root); o.mix(out, w); out.copy(o); root.x = lerp(r.x, root.x, w); root.z = lerp(r.z, root.z, w); root.yaw = r.yaw + wrap(root.yaw - r.yaw) * w; root.g = lerp(r.g, root.g, w); root.free = lerp(r.free, root.free, w); if (step) this.restep(out, root, A, B, w); }
    return root;
  }
  // Changing from one movement to the next moves the feet by stepping, left then right, never by sliding both across the grass.
  feet(pose, r) { const rig = this.rig; fk(rig, pose, pose.p[1] * rig.hipH); q2.setFromAxisAngle(Y, r.yaw); return sides.map(([S]) => { const j = rig.ix[S + 'Foot']; return { p: rig.X[j].clone().applyQuaternion(q2).add(a1.set(r.x, 0, r.z)), q: rig.W[j].clone().premultiply(q2) }; }); }
  restep(out, root, A, B, w) {
    const rig = this.rig; fk(rig, out, out.p[1] * rig.hipH); const inv = new Q4().setFromAxisAngle(Y, -root.yaw), F = []; for (const [i, [S]] of sides.entries()) { const l = clamp(i ? (w - 0.4) / 0.6 : w / 0.6, 0, 1), u = sm((l - 0.15) / 0.7), far = Math.hypot(A[i].p.x - B[i].p.x, A[i].p.z - B[i].p.z), f = { a: A[i].p.clone().lerp(B[i].p, u), q: A[i].q.clone().slerp(B[i].q, u) }; const up = Math.min(0.07, 0.03 + far * 0.2) * sm(far / 0.03) * sm(l / 0.15) * sm((1 - l) / 0.15); f.a.x -= root.x; f.a.z -= root.z; f.a.applyQuaternion(inv); f.q.premultiply(inv); ground(rig, f, S, up); F.push(f); } reach(rig, F); F.forEach((f, i) => put(rig, sides[i][0], f)); toPose(rig, out);
  }
  index(t) { let i = this.segs.length - 1; while (i > 0 && this.segs[i].t0 > t) i--; return i; }
  facing(t) { const p = this.pool[5], r = this.seg(this.index(t), t, p); q1.set(p.q[0], p.q[1], p.q[2], p.q[3]); a1.set(0, 0, 1).applyQuaternion(q1); return { x: r.x, z: r.z, yaw: r.yaw + Math.atan2(a1.x, a1.z) }; }
  footAt(clip, t) { const k = clip + t; if (!this.footC[k]) { const p = new Pose().sample(clip, t); fk(this.rig, p); const f = this.rig.X[this.rig.ix.RightToeBase]; const n = this.rig.X[this.rig.ix.RightFoot]; this.footC[k] = { x: f.x, z: f.z, y: f.y, a: n.clone(), t: f.clone() }; } return this.footC[k]; }
  update(t) {
    if (!this.segs.length || !this.group.visible) return; const rig = this.rig, p = this.P || (this.P = new Pose()); this.ballC = null; const root = this.root = this.seg(this.index(t), t, p);
    for (const l of this.tells) { const w = env(l, t); if (w > 0) { p.rot(1, 0.04 * w, 0.1 * l.dir * w, -0.07 * l.dir * w).rot(2, l.high ? -0.09 * w : 0.05 * w, 0.1 * l.dir * w, -0.06 * l.dir * w); } }
    for (const o of this.over) if (o.kind === 'slump') { const w = env(o, t) * (o.w ?? 1) * 0.6; p.rot(1, 0.16 * w, 0, 0).rot(2, 0.18 * w, 0, 0).rot(4, 0.22 * w, 0, 0).rot(5, 0.24 * w, 0, 0); } else if (o.kind === 'shake') { const w = env(o, t); p.rot(5, 0, Math.sin((t - o.t0) * 7.5) * 0.32 * w, 0); } else if (o.kind === 'bow') { const w = env(o, t); p.rot(1, 0.42 * w, 0, 0).rot(2, 0.34 * w, 0, 0).rot(5, 0.25 * w, 0, 0); }
    fk(rig, p, p.p[1] * rig.hipH); this.breathe(t);
    for (const l of this.looks) { const w = env(l, t) * l.w; if (w > 0) { const g = l.f(t); if (g) look(rig, this.local(g, a4), w); } }
    rig.curl.Left = rig.curl.Right = this.h.keeper ? 0.12 : 0.3; rig.spread = this.h.keeper ? 0.7 : 0;
    for (const o of this.over) if (HANDS[o.kind]) { const w = env(o, t) * (o.w ?? 1); if (w > 0) HANDS[o.kind](rig, w, o, t, this); }
    if (this.ballC) { const c = Math.cos(root.yaw), n = Math.sin(root.yaw), b = this.ballC; this.ballW.set(root.x + b.x * c + b.z * n, b.y, root.z - b.x * n + b.z * c); }
    commit(rig); this.group.position.set(root.x, 0, root.z); this.group.rotation.y = root.yaw; this.expr(t);
  }
  tuck() { const r = this.rig, f = q1.copy(r.W[3]); a1.set(0, 0, 1).applyQuaternion(f); let any = 0; for (const [S, s] of sides) { const a = r.ix[S + 'Arm'], b = r.ix[S + 'ForeArm']; a2.copy(r.X[b]).sub(r.X[a]).normalize().applyQuaternion(q2.copy(f).invert()); const k = sm((-a2.y - 0.62) / 0.3) * clamp(a2.x * s * 1.1, 0, 0.3); if (k < 0.01) continue; any = 1; q3.setFromAxisAngle(a1, -s * k); for (let j = a; j < a + 3; j++) r.W[j].premultiply(q3); } if (any) place(r); } // relaxed arms hang closer than the capture suit allowed
  breathe(t) { const k = Math.sin(t * 1.7 + this.h.height * 40) * 0.006, r = this.rig; q1.setFromAxisAngle(a1.set(1, 0, 0).applyQuaternion(r.W[3]), -k); r.W[3].premultiply(q1); place(r); } // only the ribcage moves
  expr(t) { const w = {}; for (let i = 0; i < this.face.length; i++) { const f = this.face[i]; if (t < f.t0) break; const k = sm((t - f.t0) / f.fade); for (const n in w) w[n] *= 1 - k; for (const n in f.w) w[n] = (w[n] || 0) + f.w[n] * k; } const s = this.h.height * 97, b = (t * 0.31 + s) % 1, c = Math.floor(t * 0.31 + s); if (b < 0.055 && c % 5) w.blink = Math.max(w.blink || 0, Math.sin(b / 0.055 * Math.PI) * (1 - Math.min(0.8, (w.anguish || 0)))); this.h.setFace(w); }
  local(g, out) { const r = this.root, c = Math.cos(-r.yaw), n = Math.sin(-r.yaw), x = g.x - r.x, z = g.z - r.z; return out.set(x * c + z * n, g.y, -x * n + z * c); }
  world(j, out = new V3()) { return this.rig.bones[this.rig.map[this.rig.ix[j]]].getWorldPosition(out); }
}

// ------------------------------------------------------------------ hand overlays (character space, IK)
const HANDS = {
  head(rig, w, o, t) { const h = rig.ix.Head; for (const [S, s] of sides) { a1.set(s * 0.155, 0.075, 0.01).applyQuaternion(rig.W[h]).add(rig.X[h]); a2.set(s * 1, 0.35, -0.15).applyQuaternion(rig.W[3]); arm(rig, S, a1, a2, w, a3.set(-s * 0.5, 0.8, -0.3).applyQuaternion(rig.W[h]), a4.set(-s * 0.9, -0.4, 0).applyQuaternion(rig.W[h])); } },
  face(rig, w) { const h = rig.ix.Head; for (const [S, s] of sides) { a1.set(s * 0.05, -0.045, 0.165).applyQuaternion(rig.W[h]).add(rig.X[h]); a2.set(s * 0.6, -0.8, 0.35).applyQuaternion(rig.W[3]); arm(rig, S, a1, a2, w, a3.set(-s * 0.16, 1, -0.02).applyQuaternion(rig.W[h]), a4.set(0, 0, -1).applyQuaternion(rig.W[h])); } },
  hips(rig, w) { for (const [S, s] of sides) { a1.set(s * 0.215, 0.115, -0.02).applyQuaternion(rig.W[0]).add(rig.X[0]); a2.set(s * 0.8, 0, -0.75).applyQuaternion(rig.W[3]); arm(rig, S, a1, a2, w, a3.set(-s * 0.35, -0.5, 0.85).applyQuaternion(rig.W[0]), a4.set(-s, -0.1, -0.2).applyQuaternion(rig.W[0])); } },
  up(rig, w, o, t) { for (const [S, s] of sides) { if (o.one && s < 0) continue; const sh = rig.ix[S + 'Arm']; a1.set(s * 0.2, 0.5, 0.06).applyQuaternion(rig.W[3]).add(rig.X[sh]); a2.set(s * 0.5, -0.1, -0.8).applyQuaternion(rig.W[3]); arm(rig, S, a1, a2, w); rig.curl[S] = lerp(rig.curl[S], o.fist ? 1 : 0.1, w); } },
  wide(rig, w, o, t) { for (const [S, s] of sides) { const sh = rig.ix[S + 'Arm']; a1.set(s * 0.5, o.y ?? 0.05, 0.12).applyQuaternion(rig.W[3]).add(rig.X[sh]); a2.set(0, -0.5, -0.8).applyQuaternion(rig.W[3]); arm(rig, S, a1, a2, w); } },
  fists(rig, w, o, t) { for (const [S, s] of sides) { const k = Math.abs(Math.sin((t - o.t0) * 6.5)) * 0.12; a1.set(s * 0.17, -0.06 + k, 0.36).applyQuaternion(rig.W[3]).add(rig.X[rig.ix[S + 'Arm']]); a2.set(s * 0.6, -0.8, -0.2).applyQuaternion(rig.W[3]); arm(rig, S, a1, a2, w); rig.curl[S] = 1; } },
  hold(rig, w, o, t, me) { const c = chestBall(rig); if (me.ballC) c.lerp(me.ballC, 1 - w); me.ballC = c; wrapBall(rig, c, w); },
  hug(rig, w, o, t, me) { const g = me.local(o.who.world('Neck', new V3()), new V3()); for (const [S, s] of sides) { a1.copy(g).add(a3.set(s * 0.16, s * 0.06, 0.1)); a2.set(s, -0.4, 0); arm(rig, S, a1, a2, w * 0.9); } },
};

// ------------------------------------------------------------------ authored full-body motion
export const kneel = (at, t0, lean = 1) => (t, me, out, root) => { // sink to both knees and sit back on the heels
  const rig = me.rig, k = sm((t - t0) / 0.7), s = me.scale; root.x = at.x; root.z = at.z; root.yaw = at.yaw; root.g = 0; root.free = 1; start(rig, out, quat(lerp(0.02, 0.1, k) + 0.25 * Math.sin(k * Math.PI)), [0.08 * lean * k, 0.1 * lean * k, 0.08 * lean * k, 0.03 * k, 0.08 * lean * k], v(0, lerp(rig.hipH * 0.984, 0.5 * s, k), 0.34 * s * k)); // the knees come forward to the grass over toes that stay where they were
  for (const [S, d] of sides) { const toe = v(0, 0, 0).copy(rig.off[rig.ix[S + 'ToeBase']]), q = flat(d * 0.16, 1.2 * k), a = v(d * 0.118, rig.footH, -0.012).add(v(0, 0, 0).copy(toe).applyQuaternion(flat(d * 0.16))); a.y = rig.toeH; put(rig, S, { a: a.sub(toe.applyQuaternion(q)), q }); arm(rig, S, v(d * 0.2, rig.X[rig.ix[S + 'Arm']].y - 0.5, 0.12).lerp(v(d * 0.17, 0.6 * s, 0.24 + 0.34 * s), k), v(d, -0.2, -0.6)); } toPose(rig, out);
};
