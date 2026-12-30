// Anatomy: hinge-correct legs and arms, joint limits, planted feet and the still standing pose shared by every player.
// All of it works in character space (facing +z) and depends only on time, so live play and replays match exactly.
import * as THREE from 'three';
import { Pose, clips, fk, handRot, place } from './anim.js';
import { clamp, lerp } from '../shared/sim.js';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion; export const sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const v = (x, y, z) => new V3(x, y, z), sides = [['Left', 1], ['Right', -1]]; const AX = v(1, 0, 0), AY = v(0, 1, 0), AZ = v(0, 0, 1), m = new THREE.Matrix4(), eu = new THREE.Euler();
export const quat = (x, y = 0, z = 0) => new Q4().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
const basis = (x, y, z, out) => out.setFromRotationMatrix(m.makeBasis(x, y, z));
const ax = [0, 1, 2].map(() => new V3()), t1 = new V3(), t2 = new V3(), t3 = new V3(), t4 = new V3(), t5 = new V3(), q1 = new Q4(), q2 = new Q4();
const DEG = Math.PI / 180;

// swing the ankle back inside what a real one can do, relative to the shin
function ankle(shin, foot) { q1.copy(shin).invert().multiply(foot); eu.setFromQuaternion(q1, 'YXZ'); eu.set(clamp(eu.x, -38 * DEG, 52 * DEG), clamp(eu.y, -28 * DEG, 28 * DEG), clamp(eu.z, -20 * DEG, 20 * DEG)); return foot.copy(shin).multiply(q1.setFromEuler(eu)); }
// Leg as thigh + shin sharing one knee axis: the knee can only fold backwards, whatever the target.
export function leg(rig, S, target, footQ, o = {}) {
  const i = rig.ix, a = i[S + 'UpLeg'], b = i[S + 'Leg'], c = i[S + 'Foot'], e = i[S + 'ToeBase'], X = rig.X, W = rig.W, l1 = rig.off[b].length(), l2 = rig.off[c].length();
  const d = t1.copy(target).sub(X[a]); const L = clamp(d.length(), 0.36 * (l1 + l2), (l1 + l2) * 0.9985); d.normalize(); const A = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - A * A));
  const fwd = t2.set(0, 0, 1).applyQuaternion(footQ).multiplyScalar(o.foot ?? 0.75).add(t3.set(0, 0, 1).applyQuaternion(W[0]).multiplyScalar(0.7)); if (o.pole) fwd.lerp(o.pole, o.pw ?? 1); fwd.addScaledVector(d, -fwd.dot(d));
  if (o.keep) { t3.copy(X[b]).sub(X[a]); t3.addScaledVector(d, -t3.dot(d)); const n = t3.length(); if (n > 0.02) { t3.divideScalar(n); fwd.normalize(); const k = o.keep * sm(t3.dot(fwd) * 1.6) * sm((n - 0.02) / 0.05); fwd.lerp(t3, k); fwd.addScaledVector(d, -fwd.dot(d)); } }
  if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, 1).applyQuaternion(W[0]).addScaledVector(d, -d.z); fwd.normalize();
  const knee = t4.copy(X[a]).addScaledVector(d, A).addScaledVector(fwd, h), end = t5.copy(X[a]).addScaledVector(d, L), hinge = ax[0].copy(d).negate().cross(fwd).normalize();
  ax[1].copy(X[a]).sub(knee).normalize(); basis(hinge, ax[1], ax[2].crossVectors(hinge, ax[1]), W[a]); ax[1].copy(knee).sub(end).normalize(); basis(hinge, ax[1], ax[2].crossVectors(hinge, ax[1]), W[b]);
  X[b].copy(knee); X[c].copy(end); ankle(W[b], W[c].copy(footQ)); W[e].copy(W[c]); if (o.toe) W[e].multiply(q1.setFromAxisAngle(AX, -clamp(o.toe, 0, 0.7))); rig.B[c].copy(W[c]).multiply(rig.A[c]); X[e].copy(rig.off[e]).applyQuaternion(rig.B[c]).add(X[c]);
}
export const armLen = (rig, S) => rig.off[rig.ix[S + 'ForeArm']].length() + rig.off[rig.ix[S + 'Hand']].length();
// Arm: the elbow folds in one plane only, the forearm shares the hand's roll, the wrist stays within its range.
export function arm(rig, S, target, pole, w = 1, fwd = null, palm = null) {
  if (w <= 0.001) return; const s = S === 'Left' ? 1 : -1, i = rig.ix, a = i[S + 'Arm'], b = i[S + 'ForeArm'], c = i[S + 'Hand'], X = rig.X, W = rig.W, l1 = rig.off[b].length(), l2 = rig.off[c].length(), T = t1.copy(X[c]).lerp(target, w), wa = W[a].clone(), wb = W[b].clone(), wc = W[c].clone();
  if (w > 0.5) { // the collarbone follows a high or long reach a little, as it does on a person
    const j = i[S + 'Shoulder'], d0 = t2.copy(X[a]).sub(X[j]), d1 = t3.copy(T).sub(X[j]), far = sm((d1.length() - 0.42) / 0.25) * (w - 0.5) * 2; q1.setFromUnitVectors(d0.normalize(), d1.normalize()); const an = 2 * Math.acos(Math.min(1, Math.abs(q1.w))); if (an > 1e-3) { q2.identity().slerp(q1, Math.min(0.3, 0.34 / an) * far); W[j].premultiply(q2); rig.B[j].copy(W[j]).multiply(rig.A[j]); X[a].copy(rig.off[a]).applyQuaternion(rig.B[j]).add(X[j]); } }
  const d = t2.copy(T).sub(X[a]), L = clamp(d.length(), 0.3 * (l1 + l2), (l1 + l2) * 0.997); d.normalize(); const A = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - A * A)), p = t3.copy(pole).addScaledVector(d, -pole.dot(d));
  if (w < 1) { t4.copy(X[b]).sub(X[a]); t4.addScaledVector(d, -t4.dot(d)); if (t4.lengthSq() > 1e-4) p.normalize().lerp(t4.normalize(), 1 - w); p.addScaledVector(d, -p.dot(d)); } if (p.lengthSq() < 1e-6) p.set(0, -1, -0.5).addScaledVector(d, d.y + 0.5 * d.z); p.normalize();
  const el = t4.copy(X[a]).addScaledVector(d, A).addScaledVector(p, h), end = t5.copy(X[a]).addScaledVector(d, L), hinge = ax[1].copy(p).negate().cross(d).multiplyScalar(s).normalize(); // elbow axis
  ax[0].copy(el).sub(X[a]).normalize().multiplyScalar(s); basis(ax[0], hinge, ax[2].crossVectors(ax[0], hinge), W[a]); ax[0].copy(end).sub(el).normalize().multiplyScalar(s); basis(ax[0], hinge, ax[2].crossVectors(ax[0], hinge), W[b]); X[b].copy(el); X[c].copy(end);
  if (fwd) handRot(rig, S, fwd, palm, W[c]); else W[c].copy(wb).invert().multiply(wc).premultiply(W[b]);
  if (w < 1) { W[a].copy(wa.slerp(W[a], sm(w * 1.4))); if (fwd) W[c].copy(wc.slerp(W[c], w)); }
  q1.copy(W[b]).invert().multiply(W[c]); let tw = 2 * Math.atan2(q1.x, q1.w); if (tw > Math.PI) tw -= 2 * Math.PI; if (tw < -Math.PI) tw += 2 * Math.PI; tw = clamp(tw, -2.4, 2.4); W[b].multiply(q2.setFromAxisAngle(AX, tw * 0.6)); // pronation is shared along the forearm
  q1.copy(W[b]).invert().multiply(W[c]); const an = 2 * Math.acos(Math.min(1, Math.abs(q1.w))), lim = 72 * DEG; if (an > lim) { q2.identity().slerp(q1, lim / an); W[c].copy(W[b]).multiply(q2); }
}
export const flat = (yaw = 0, pitch = 0) => quat(pitch, yaw); // foot orientation on the grass
export const joint = (rig, n) => rig.X[rig.ix[n]];
export const chest = (rig, x, y, z, out = new V3()) => out.set(x, y, z).applyQuaternion(rig.W[3]).add(rig.X[3]);
export function relax(rig, S, s, w = 1, o = {}) { // arm hanging naturally beside the body, elbow soft, palm to the thigh
  const L = armLen(rig, S), W = rig.W[0], sh = joint(rig, S + 'Arm'); arm(rig, S, t(s * (o.out ?? 0.085), -L * 0.965, 0.075, W).add(sh), t(s * 0.35, 0, -1, W), w, t(-s * 0.05, -1, 0.16, W), t(-s, 0, -0.12, W)); rig.curl[S] = lerp(rig.curl[S], 0.42, w);
}
const t = (x, y, z, q) => { const o = v(x, y, z); return q ? o.applyQuaternion(q) : o; };
export function start(rig, out, pelvis, spine, X0) { // set pelvis and spine, leave limbs for the solvers
  for (let i = 0; i < 88; i++) out.q[i] = i % 4 === 3 ? 1 : 0; pelvis.toArray(out.q, 0); const [a = 0, b = 0, c = 0, n = 0, hd = 0] = spine; out.set(1, a, 0, spine[5] || 0).set(2, b, 0, spine[5] || 0).set(3, c, 0, spine[5] || 0).set(4, n, 0, 0).set(5, hd, 0, 0); fk(rig, out, X0.y); rig.X[0].copy(X0); place(rig);
}
export function toPose(rig, pose) { for (let j = 0; j < 22; j++) { const p = rig.par[j]; (p < 0 ? q1.copy(rig.W[j]) : q1.copy(rig.W[p]).invert().multiply(rig.W[j])).toArray(pose.q, j * 4); } const k = 0.95 / rig.hipH; pose.p[0] = rig.X[0].x * k; pose.p[1] = rig.X[0].y / rig.hipH; pose.p[2] = rig.X[0].z * k; }
// upright and completely still; only the ribcage breathes (see Actor.breathe)
export function stand(rig, out, two) {
  const h = rig.hipH; start(rig, out, quat(0.02, 0, 0), [0.01, 0.015, 0.02, 0.02, -0.03], v(two ? 0.012 : 0, h * 0.984, -0.004));
  for (const [S, s] of sides) leg(rig, S, v(s * 0.118 + (two && s < 0 ? -0.02 : 0), rig.footH, two && s < 0 ? 0.045 : -0.012), flat(s * 0.16)); for (const [S, s] of sides) relax(rig, S, s); toPose(rig, out);
}

// ------------------------------------------------------------------ motion capture clean-up
export function clean() { // remove capture noise once, at load
  for (const k in clips) {
    const c = clips[k], kick = /^kick/.test(k), sig = kick ? 0.8 : /flip|wheel|leap/.test(k) ? 0.9 : 1.5, R = 4, g = []; for (let i = -R; i <= R; i++) g.push(Math.exp(-i * i / (2 * sig * sig))); const n = c.n, Q = new Int16Array(c.Q.length), P = new Float32Array(c.P.length), ix = i => (c.loop ? ((i % (n - 1)) + n - 1) % (n - 1) : clamp(i, 0, n - 1));
    for (let i = 0; i < n; i++) { for (let j = 0; j < 88; j += 4) { const a = [0, 0, 0, 0]; for (let r = -R; r <= R; r++) { const o = ix(i + r) * 88 + j; let d = 0; for (let e = 0; e < 4; e++) d += c.Q[o + e] * c.Q[i * 88 + j + e]; const w = g[r + R] * (d < 0 ? -1 : 1); for (let e = 0; e < 4; e++) a[e] += c.Q[o + e] * w; } const l = Math.hypot(...a) || 1; for (let e = 0; e < 4; e++) Q[i * 88 + j + e] = Math.round(a[e] / l * 32767); } let W = 0; for (let r = -R; r <= R; r++) { const o = ix(i + r) * 3; W += g[r + R]; for (let e = 0; e < 3; e++) P[i * 3 + e] += c.P[o + e] * g[r + R]; } for (let e = 0; e < 3; e++) P[i * 3 + e] /= W; }
    c.Q = Q; c.P = P; c.plants = null;
  }
}
const tmpP = new Pose();
const yawOf = q => Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
const toes = (rig, name, tt) => { const keep = [rig.X, rig.W, rig.B].map(l => l.map(x => x.clone())); /* the live pose is put back afterwards */ tmpP.sample(name, tt); const k = rig.hipH / 0.95, px = tmpP.p[0] * k, pz = tmpP.p[2] * k; tmpP.p[0] = tmpP.p[2] = 0; fk(rig, tmpP); const r = sides.map(([S]) => { const q = joint(rig, S + 'ToeBase'); return [q.x, q.y, q.z, px, pz, yawOf(rig.W[rig.ix[S + 'Foot']])]; }); [rig.X, rig.W, rig.B].forEach((l, i) => l.forEach((x, j) => x.copy(keep[i][j]))); return r; };
function plantsOf(rig, name) { // when each foot carries weight: slow and low
  const c = clips[name]; if (c.plants) return c.plants; const n = c.loop ? (c.n - 1) * 2 : c.n, k = rig.hipH / 0.95, sp = c.speed || 0, F = []; for (let i = 0; i < n; i++) F.push(toes(rig, name, i / 30)); c.plants = [0, 1].map(f => {
    const pos = i => { const q = F[clamp(i, 0, n - 1)][f]; return [q[0] / k + q[3] / k, q[1] / k, q[2] / k + q[4] / k + sp * i / 30]; }; const ys = F.map(q => q[f][1] / k).sort((a, b) => a - b), low = ys[Math.floor(n * 0.08)], on = [], sp2 = []; for (let i = 0; i < n; i++) { const a = pos(i - 1), b = pos(i + 1), dt = (Math.min(i + 1, n - 1) - Math.max(i - 1, 0)) / 30; const hs = Math.hypot(b[0] - a[0], b[2] - a[2]) / dt; sp2.push(hs); const vy = Math.abs(b[1] - a[1]) / dt; on.push((hs < 0.75 && vy < 0.6 && pos(i)[1] < low + 0.055) || (hs < 0.3 && vy < 0.25 && pos(i)[1] < low + 0.11)); } // a foot that hardly moves is standing, even where the capture floor drifted a little
    // running and skipping: a footfall is where a swinging foot brakes sharply next to the grass
    for (let i = 1; i < n - 1; i++) { const m = sp2[i], pk = Math.min(Math.max(...sp2.slice(Math.max(0, i - 7), i + 1)), Math.max(...sp2.slice(i, i + 8))); if (m > sp2[i - 1] || m > sp2[i + 1] || pk < 2 || m > pk * 0.45 || pos(i)[1] > low + (m < 0.6 ? 0.11 : 0.06)) continue; const lim = Math.max(low + 0.075, pos(i)[1] + 0.015), top = m + (pk - m) * 0.3, ok = j => j >= 0 && j < n && sp2[j] < top && pos(j)[1] < lim; on[i] = true; for (const d of [-1, 1]) for (let j = i + d; Math.abs(j - i) <= 3 && ok(j); j += d) on[j] = true; if (!on[i - 1] && !on[i + 1]) on[sp2[i - 1] < sp2[i + 1] ? i - 1 : i + 1] = true; }
    for (let i = 1; i < n - 2; i++) if (on[i - 1] && !on[i] && (on[i + 1] || on[i + 2])) on[i] = true; const r = []; for (let i = 0; i < n; i++) if (on[i]) { let e = i; while (e + 1 < n && on[e + 1]) e++; if (e - i >= 1 && !(c.loop && (i === 0 || i >= c.n - 1))) r.push([i / 30, e / 30]); i = e; } r.low = low; r.turn = F.map((q, i) => { const a = F[Math.max(0, i - 1)][f][5], b = F[Math.min(n - 1, i + 1)][f][5]; return Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) * 15; }); r.turn = r.turn.map((_, i) => Math.max(...r.turn.slice(Math.max(0, i - 2), i + 3))); return r; }); c.plants.low = Math.min(c.plants[0].low, c.plants[1].low); return c.plants;
}
// Feet for a captured clip: each planted foot is pinned to one spot on the grass until it lifts again. Expects fk() to have run.
export function plant(rig, name, lt, cache, motion = 1) {
  const c = clips[name], P = plantsOf(rig, name), Lp = (c.n - 1) / 30, k = rig.hipH / 0.95, sp = (c.speed || 0) * k; let tt = c.loop ? ((lt % Lp) + Lp) % Lp : clamp(lt, 0, Lp);
  tmpP.sample(name, tt); const px = tmpP.p[0] * k * motion, pz = tmpP.p[2] * k * motion;
  const drop = clamp(P.low * k - rig.toeH, -0.06, 0.09); for (const x of rig.X) x.y -= drop; // one constant offset per clip: the body never bobs to chase its feet
  return sides.map(([S], f) => {
    const a = joint(rig, S + 'Foot'), e = joint(rig, S + 'ToeBase'), q = rig.W[rig.ix[S + 'Foot']].clone(), o = { a: a.clone(), q, on: 0 };
    for (const iv of P[f]) for (const u of c.loop ? [tt, tt + Lp] : [tt]) if (u >= iv[0] && u <= iv[1]) {
      const mid = (iv[0] + iv[1]) / 2, id = name + f + mid; cache[id] ??= toes(rig, name, mid)[f];
      const l = cache[id], ez = Math.min(0.07, (iv[1] - iv[0]) * 0.28), w = sm((u - iv[0]) / ez + (iv[0] === 0 ? 1 : 0)) * sm((iv[1] - u) / ez + (iv[1] >= Lp && !c.loop ? 1 : 0)); o.a.x += (l[0] + l[3] * motion - px - e.x) * w; o.a.z += (l[2] + l[4] * motion + sp * (mid - u) - pz - e.z) * w; o.on = w; o.a.y += (rig.toeH - e.y) * w;
    }
    const fr = clamp(tt * 30, 0, P[f].turn.length - 1.001), i0 = Math.floor(fr), spin = sm((lerp(P[f].turn[i0], P[f].turn[i0 + 1], fr - i0) - 0.5) / 0.9) * o.on; // a foot that turns while it stands pivots on the ball, heel up
    if (o.on > 0) { const off = rig.off[rig.ix[S + 'ToeBase']], up = t1.copy(off).applyQuaternion(o.q).y - rig.toeH - t2.set(0, -rig.footH, -0.045).applyQuaternion(o.q).y; // a standing foot lies flat: it never rocks back on its heel
      if (up > 0) { o.a.add(t1.copy(off).applyQuaternion(o.q)); o.q.multiply(q1.setFromAxisAngle(AX, Math.min(0.6, up / (off.z + 0.045)) * o.on)); o.a.sub(t1.copy(off).applyQuaternion(o.q)); } }
    if (spin > 0) { const off = rig.off[rig.ix[S + 'ToeBase']]; o.a.add(t1.copy(off).applyQuaternion(o.q)); o.q.multiply(q1.setFromAxisAngle(AX, 0.13 * spin)); o.a.sub(t1.copy(off).applyQuaternion(o.q)); }
    ground(rig, o, S, 0.032 * sm((1 - o.on) * 7)); return o; // a foot is either pinned or clear of the grass, never skimming it
  });
}
// Put a foot exactly where it belongs. When the leg is too short for a flat foot the heel peels up while the toes stay down;
// if the ankle limit turned the boot, the ankle moves so that the toes still land on their spot.
const tilt = new THREE.Quaternion();
export function put(rig, S, f, o = { keep: 1 }) {
  const e = rig.ix[S + 'ToeBase'], a = rig.ix[S + 'Foot'], off = rig.off[e], q = f.q.clone(), want = off.clone().applyQuaternion(rig.B[a].copy(q).multiply(rig.A[a])).add(f.a), goal = f.a.clone(), hip = joint(rig, S + 'UpLeg'), R = (rig.off[rig.ix[S + 'Leg']].length() + rig.off[a].length()) * 0.996;
  const hold = o.hold ?? 1, at = th => /* hold fades out as a foot leaves the grass */ { q.copy(f.q).multiply(tilt.setFromAxisAngle(AX, th)); goal.copy(off).applyQuaternion(rig.B[a].copy(q).multiply(rig.A[a])).negate().add(want); return goal.distanceTo(hip) <= R; };
  if (goal.distanceTo(hip) > R) { let lo = 0, hi = 0.95; if (at(hi)) for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (at(m)) hi = m; else lo = m; } at(hi * hold); }
  leg(rig, S, goal, q, o); for (let i = 0; i < 9; i++) { const d = want.clone().sub(rig.X[e]); if (d.lengthSq() < 1e-6) break; goal.addScaledVector(d, hold); leg(rig, S, goal, q, o); }
}
// Lower the hips just enough for both legs to reach their feet, so that a standing foot is never dragged along.
export function reach(rig, fs) {
  let drop = 0; for (const [i, [S]] of sides.entries()) { const h = joint(rig, S + 'UpLeg'), f = fs[i].a, R = (rig.off[rig.ix[S + 'Leg']].length() + rig.off[rig.ix[S + 'Foot']].length()) * 0.992, xz = Math.hypot(h.x - f.x, h.z - f.z); drop = Math.max(drop, h.y - f.y - Math.sqrt(Math.max(0, R * R - xz * xz))); }
  drop = Math.min(drop, 0.04); // the heel does the rest
  if (drop > 0) for (const x of rig.X) x.y -= drop;
}
export function ground(rig, o, S, clear = 0) { // neither heel nor toes may go under the grass
  const e = rig.ix[S + 'ToeBase']; t1.copy(rig.off[e]).applyQuaternion(o.q); t2.set(0, -rig.footH, -0.045).applyQuaternion(o.q); const lo = Math.min(o.a.y + t1.y - rig.toeH, o.a.y + t2.y); if (lo < clear) o.a.y += clear - lo; o.a.y = Math.max(0.055, o.a.y);
}
