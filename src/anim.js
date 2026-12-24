// Clip evaluation, retargeting and IK. Everything is a pure function of time so replays are exact.
import * as THREE from 'three';
import { gunzip } from './human.js';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion; let D, N;
export const clips = {};
export async function loadAnim() { D = await gunzip('assets/anim.bin'); N = D.h.joints.length; for (const k in D.h.clips) { const c = D.h.clips[k]; clips[k] = { ...c, name: k, dur: (c.n - 1) / 30, Q: new Int16Array(D.buf, D.off + c.q, c.n * N * 4), P: new Float32Array(D.buf, D.off + c.p, c.n * 3) }; } return D; }
export class Pose {
  constructor() { this.q = new Float32Array(22 * 4); this.p = new Float32Array(3); for (let i = 0; i < 22; i++) this.q[i * 4 + 3] = 1; this.p[1] = 1; }
  copy(o) { this.q.set(o.q); this.p.set(o.p); return this; }
  sample(name, t) {
    const c = clips[name]; let f = t * 30; const L = c.n - 1; if (c.loop) f = ((f % L) + L) % L; else f = Math.min(L - 1e-4, Math.max(0, f)); const i = Math.floor(f), u = f - i, Q = c.Q, a = i * 88, b = Math.min(i + 1, L) * 88, q = this.q;
    for (let j = 0; j < 88; j += 4) { let d = 0; for (let k = 0; k < 4; k++) d += Q[a + j + k] * Q[b + j + k]; const s = d < 0 ? -u : u; let l = 0; for (let k = 0; k < 4; k++) { const v = Q[a + j + k] * (1 - u) + Q[b + j + k] * s; q[j + k] = v; l += v * v; } l = 1 / Math.sqrt(l); for (let k = 0; k < 4; k++) q[j + k] *= l; }
    for (let k = 0; k < 3; k++) this.p[k] = c.P[i * 3 + k] * (1 - u) + c.P[Math.min(i + 1, L) * 3 + k] * u; return this;
  }
  mix(o, w, mask) { if (w <= 0) return this; const q = this.q, r = o.q; for (let n = 0; n < 22; n++) { const ww = mask ? w * mask[n] : w; if (!ww) continue; const j = n * 4; let d = 0; for (let k = 0; k < 4; k++) d += q[j + k] * r[j + k]; const s = d < 0 ? -ww : ww; let l = 0; for (let k = 0; k < 4; k++) { const v = q[j + k] * (1 - ww) + r[j + k] * s; q[j + k] = v; l += v * v; } l = 1 / Math.sqrt(l || 1); for (let k = 0; k < 4; k++) q[j + k] *= l; } if (!mask) for (let k = 0; k < 3; k++) this.p[k] += (o.p[k] - this.p[k]) * w; return this; }
  rot(j, x, y, z) { eu.set(x, y, z, 'YXZ'); qa.setFromEuler(eu); const q = this.q; qb.set(q[j * 4], q[j * 4 + 1], q[j * 4 + 2], q[j * 4 + 3]).multiply(qa); qb.toArray(q, j * 4); return this; } // extra local twist
  set(j, x, y, z) { eu.set(x, y, z, 'YXZ'); qa.setFromEuler(eu).toArray(this.q, j * 4); return this; }
}
const eu = new THREE.Euler(), qa = new Q4(), qb = new Q4(), qc = new Q4(), v1 = new V3(), v2 = new V3(), v3 = new V3(), v4 = new V3(), v5 = new V3(), UP = new V3(0, 1, 0);
// forward kinematics in character space (facing +Z)
export function fk(rig, pose, y = null) {
  const s = rig.hipH, X = rig.X, B = rig.B; X[0].set(pose.p[0] * s / 0.95, y ?? pose.p[1] * s, pose.p[2] * s / 0.95);
  for (let j = 0; j < 22; j++) { const p = rig.par[j]; qa.set(pose.q[j * 4], pose.q[j * 4 + 1], pose.q[j * 4 + 2], pose.q[j * 4 + 3]); if (p < 0) rig.W0.copy(qa); rig.W[j].copy(p < 0 ? qa : qb.copy(rig.W[p]).multiply(qa)); }
  place(rig);
}
export function place(rig) { for (let j = 0; j < 22; j++) { rig.B[j].copy(rig.W[j]).multiply(rig.A[j]); const p = rig.par[j]; if (p >= 0) rig.X[j].copy(rig.off[j]).applyQuaternion(rig.B[p]).add(rig.X[p]); } }
export function lowest(rig) { let m = 9; for (const S of ['Left', 'Right']) { const f = rig.ix[S + 'Foot'], t = rig.ix[S + 'ToeBase']; m = Math.min(m, rig.X[f].y - rig.footH * 0.93, rig.X[t].y - rig.toeH); v1.set(0, -rig.footH, -0.045).applyQuaternion(rig.B[f]).add(rig.X[f]); m = Math.min(m, v1.y); } return m; }
export const lift = (rig, dy) => { for (const x of rig.X) x.y += dy; };
// two-bone IK on joints a->b->c; target & pole in character space; w blends
export function ik(rig, a, b, c, target, pole, w = 1, hand = null) {
  if (w <= 0) return; const X = rig.X, W = rig.W, l1 = v1.copy(X[b]).sub(X[a]).length(), l2 = v2.copy(X[c]).sub(X[b]).length();
  const T = v5.copy(X[c]).lerp(target, w), d = v3.copy(T).sub(X[a]); let L = d.length(); L = Math.min(L, (l1 + l2) * 0.998); L = Math.max(L, Math.abs(l1 - l2) * 1.05 + 0.02); d.normalize();
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const cur = v4.copy(X[b]).sub(X[a]); cur.addScaledVector(d, -cur.dot(d)).normalize(); const pl = v2.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(); cur.lerp(pl, w).addScaledVector(d, -cur.dot(d)).normalize(); if (!Number.isFinite(cur.x) || cur.lengthSq() < 0.5) cur.copy(pl);
  const E = v4.copy(cur).multiplyScalar(h).addScaledVector(d, x).add(X[a]), end = d.multiplyScalar(L).add(X[a]);
  v1.copy(X[b]).sub(X[a]).normalize(); v2.copy(E).sub(X[a]).normalize(); qa.setFromUnitVectors(v1, v2); const kids = [c]; W[a].premultiply(qa);
  v1.copy(X[c]).sub(X[b]).normalize().applyQuaternion(qa); W[b].premultiply(qa); v2.copy(end).sub(E).normalize(); qb.setFromUnitVectors(v1, v2); W[b].premultiply(qb);
  if (hand) W[c].slerp(hand, w); else { W[c].premultiply(qa).premultiply(qb); }
  X[b].copy(E); X[c].copy(end); for (let j = c + 1; j < 22; j++) if (rig.par[j] === c) { if (!hand) W[j].premultiply(qa).premultiply(qb); }
}
// world rotation that points a hand's fingers along fwd with the palm facing palm
const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), va = new V3(), vb = new V3(), vc = new V3();
export function handRot(rig, S, fwd, palm, out = new Q4()) {
  const f0 = va.copy(rig[S + 'Fwd']), p0 = vb.copy(rig[S + 'Palm']); m1.makeBasis(f0, p0, vc.crossVectors(f0, p0)); const f = va.copy(fwd).normalize(), p = vb.copy(palm).addScaledVector(f, -palm.dot(f)).normalize(); m2.makeBasis(f, p, vc.crossVectors(f, p)); m2.multiply(m1.transpose()); out.setFromRotationMatrix(m2); return out.multiply(qc.copy(rig.A[rig.ix[S + 'Hand']]).invert()); // W such that W*A = wanted
}
export function look(rig, target, w, max = 0.95) { // turn neck + head toward a character-space point
  const h = rig.ix.Head, n = rig.ix.Neck; if (w <= 0) return; v1.set(0, 0.06, 0.02).applyQuaternion(rig.W[h]).add(rig.X[h]); v2.copy(target).sub(v1).normalize(); v3.set(0, 0, 1).applyQuaternion(rig.W[h]); qa.setFromUnitVectors(v3, v2); let a = 2 * Math.acos(Math.min(1, Math.abs(qa.w))); const k = w * Math.min(1, max / Math.max(1e-3, a)); qb.identity().slerp(qa, k * 0.45); qc.identity().slerp(qa, k * 0.55);
  rig.W[n].premultiply(qb); rig.W[h].premultiply(qb).premultiply(qc); rig.X[h].copy(rig.off[h]).applyQuaternion(qa.copy(rig.W[n]).multiply(rig.A[n])).add(rig.X[n]);
}
export function commit(rig) { // write bones
  const B = rig.B; for (let j = 0; j < 22; j++) B[j].copy(rig.W[j]).multiply(rig.A[j]); rig.bones[0].position.copy(rig.X[0]);
  for (let j = 0; j < 22; j++) { const p = rig.par[j], b = rig.bones[rig.map[j]]; if (p < 0) b.quaternion.copy(B[j]); else b.quaternion.copy(qa.copy(B[p]).invert()).multiply(B[j]); }
  for (const f of rig.fing) { const c = rig.curl[f.S], sp = rig.spread || 0; const a = f.f === 'Thumb' ? c * 0.35 : c * (f.k === 1 ? 1.1 : f.k === 2 ? 1.5 : 1) + (f.f === 'Pinky' ? c * 0.1 : 0); qa.setFromAxisAngle(f.ax, a); if (sp && f.k === 1) { const o = { Thumb: 0.5, Index: 0.14, Middle: 0, Ring: -0.12, Pinky: -0.26 }[f.f]; qb.setFromAxisAngle(f.sp, -o * sp); qa.premultiply(qb); } rig.bones[f.i].quaternion.copy(qa); }
}
export function initRig(rig) { rig.W = rig.B.map(() => new Q4()); rig.W0 = new Q4(); }
