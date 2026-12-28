// Goalkeeper motion: ready stance, side steps, dives, blocks, landing, holding the ball and standing up again.
// Every pose is a pelvis, a spine, two feet and two gloves; the solvers in body.js turn that into joints.
import * as THREE from 'three';
import { G, clamp, handsAt, lerp } from '../shared/sim.js';
import { Pose } from './anim.js';
import { arm, armLen, chest, flat, ground, joint, leg, put, quat, relax, sides, sm, start, toPose, v } from './body.js';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, AZ = v(0, 0, 1), AY = v(0, 1, 0), FEET = 0.225;
export const GETUP = 1.2;
const foot = (x, y, z, q) => ({ p: v(x, y, z), q });
// A foot is either standing on its spot or in the air on its way to the next one: up is how far it must clear the grass.
const lifted = (u, h = 0.05) => h * sm(u / 0.15) * sm((1 - u) / 0.15), stepTo = (f, g, u, h) => { u = clamp(u, 0, 1); if (u <= 0) return { ...f, p: f.p.clone(), q: f.q.clone() }; const m = sm((u - 0.12) / 0.76); return { p: f.p.clone().lerp(g.p, m), q: f.q.clone().slerp(g.q, m), air: (f.air || 0) * (1 - m), up: Math.max(lifted(u, h), (f.up || 0) * (1 - sm(u / 0.9))) }; };
// a foot given by where its toes stand, so that it can tip up on them without moving
const onToes = (rig, S, x, z, q) => ({ p: v(x, rig.toeH, z).sub(rig.off[rig.ix[S + 'ToeBase']].clone().applyQuaternion(q)), q });
const mixPose = (a, b, w) => { if (w <= 0) return a; a.hip.lerp(b.hip, w); a.q.slerp(b.q, w); a.sp = a.sp.map((x, i) => lerp(x, b.sp[i], w)); for (const S of ['Left', 'Right']) { a[S].p.lerp(b[S].p, w); a[S].q.slerp(b[S].q, w); a[S].air = (a[S].air || 0) * (1 - w); } return a; };
const readyPose = (rig, x, z) => ({ hip: v(x, rig.hipH * 0.885, z - 0.07), q: quat(0.2), sp: [0.07, 0.08, 0.06, -0.1, -0.12, 0], Left: foot(x + FEET, rig.footH, z, flat(0.24)), Right: foot(x - FEET, rig.footH, z, flat(-0.24)) });
export const standPose = (rig, x, z) => ({ hip: v(x, rig.hipH * 0.984, z), q: quat(0.02), sp: [0.01, 0.015, 0.02, 0.02, -0.03, 0], Left: foot(x + 0.118, rig.footH, z - 0.008, flat(0.16)), Right: foot(x - 0.118, rig.footH, z - 0.008, flat(-0.16)) });
function solve(me, out, root, P) { // root follows the pelvis, so whatever comes next starts exactly here
  const rig = me.rig; root.x = P.hip.x; root.z = P.hip.z; root.yaw = 0; root.g = 0; root.free = 1; start(rig, out, P.q, P.sp, v(0, P.hip.y, 0));
  for (const [S] of sides) { const f = { a: P[S].p.clone().sub(v(root.x, 0, root.z)), q: P[S].q.clone() }; const o = { foot: lerp(0.75, 0.25, P[S].air || 0), pole: P[S].pole, pw: P[S].pw }; ground(rig, f, S, P[S].up || 0);
    const h = joint(rig, S + 'UpLeg'), min = 0.37 * (rig.off[rig.ix[S + 'Leg']].length() + rig.off[rig.ix[S + 'Foot']].length()), dy = f.a.y - h.y, dx = f.a.x - h.x, dz = f.a.z - h.z, xz = Math.hypot(dx, dz), need = Math.sqrt(Math.max(0, min * min - dy * dy)); // a leg folds only so far: the foot then goes outwards, never through the grass
    if (xz < need && f.a.y < 0.24) { const n = xz > 1e-4 ? need / xz : 0; f.a.x = h.x + dx * n; f.a.z = n ? h.z + dz * n : h.z - need; } o.hold = 1 - (P[S].air || 0); if (o.hold < 0.01) leg(rig, S, f.a, f.q, o); else put(rig, S, f, o); }
}
const loc = (root, p) => v(p.x - root.x, p.y, p.z - root.z);
// place the surface of a palm on a point
export function palm(rig, S, at, fwd, normal, pole, w = 1) { const f = fwd.clone().normalize(), n = normal.clone().addScaledVector(f, -normal.dot(f)).normalize(); arm(rig, S, at.clone().addScaledVector(f, -0.092).addScaledVector(n, -0.034), pole, w, f, n); }
// both hands wrapped round a ball at c (character space), fingers closing on it
export function wrap(rig, c, w = 1, up = null) {
  const q = rig.W[3], back = v(0, 0, -1).applyQuaternion(q); for (const [S, s] of sides) { const n = v(-s * 0.92, 0.3, -0.42).applyQuaternion(q).normalize(), f = v(-s * 0.34, up ? 0.9 : 0.42, up ? 0.1 : 0.86).applyQuaternion(q); palm(rig, S, c.clone().addScaledVector(n, -G.BR), f, n, v(s * 0.75, -0.75, -0.35).applyQuaternion(q), w); rig.curl[S] = lerp(rig.curl[S], 0.42, w); } void back;
}
export const chestBall = rig => chest(rig, 0, -0.03, 0.285);
const readyHands = (rig, w = 1) => { const q = rig.W[0], h = rig.X[0]; for (const [S, s] of sides) { palm(rig, S, v(s * 0.33, 0.13, 0.36).add(h), v(s * 0.22, 0.62, 0.62), v(-s * 0.3, -0.5, 0.8), v(s * 0.42, -1, -0.45), w); rig.curl[S] = lerp(rig.curl[S], 0.08, w); } void q; };

// Waiting on the line. Upright first, then a balanced crouch; feet stay nailed to the grass and move one at a time when he shuffles.
export const guard = (kx, z, strikeAt, settle) => {
  const SL = 0.13, P = new Map(); let last = null;
  const want = (n, i) => { const t = n * SL, x = kx(t), vx = clamp((x - kx(t - 0.06)) / 0.06, -1.8, 1.8); return x + vx * SL * 1.6 + (i ? -FEET : FEET); };
  const spot = n => { const i = ((n % 2) + 2) % 2; if (P.has(n)) return P.get(n); let m = n; while (n - m < 60 && !P.has(m - 2)) m -= 2; let x = P.has(m - 2) ? P.get(m - 2) : want(m - 2, i); for (; m <= n; m += 2) { const g = want(m, i); if (Math.abs(g - x) > 0.03) x = g; P.set(m, x); } if (P.size > 4000) P.clear(); return x; };
  void last; return (t, me, out, root) => {
    const rig = me.rig, x = kx(t), w = sm((t - settle) / 0.7), P0 = standPose(rig, x, z), R = readyPose(rig, x, z), st = strikeAt(), n = Math.floor(t / SL), u = t / SL - n; if (st) R.hip.y -= Math.exp(-(((t - st - 0.02) / 0.13) ** 2)) * 0.045;
    [0, 1].forEach(i => { const S = i ? 'Right' : 'Left', mine = (((n % 2) + 2) % 2) === i, to = spot(mine ? n : n - 1), from = mine ? spot(n - 2) : to, k = mine ? sm(u) : 1; R[S].p.x = lerp(from, to, k); R[S].p.y += Math.sin(Math.PI * (mine ? u : 0)) * Math.min(0.045, Math.abs(to - from) * 0.25); });
    mixPose(P0, R, w); if (w > 0 && w < 1) P0.Right.p.y += Math.sin(Math.PI * w) * 0.02; solve(me, out, root, P0); for (const [S, s] of sides) relax(rig, S, s); readyHands(rig, w); toPose(rig, out); me.fingers = null;
  };
};

// ------------------------------------------------------------------ saves
// o: {d: dive from the sim, z, strike, con: collision found by the sim, held, up: time to start standing up}
export const save = o => {
  const { d, z, strike } = o, D = d.t0 + d.dur, s = d.side || 1, con = o.con; let fix = null; const T0 = new Pose();
  // Solve the instant of contact once and measure it on the finished skeleton: shift the body until a glove really touches the ball, or, on a miss, until no limb is in its way.
  const settle = me => {
    fix = v(0, 0, 0); if (!con || con.bx === undefined || (con.hit && con.part === 'leg')) return; const rig = me.rig, r = {}, B = v(0, 0, 0), a = v(0, 0, 0), b = v(0, 0, 0), get = (n, q) => q.copy(joint(rig, n)).add(v(r.x, 0, r.z));
    let was = 9; const old = v(0, 0, 0); for (let n = 0; n < 6; n++) {
      if (con.hit) { pose(strike + con.t, me, T0, r); let best = null; for (const [S] of sides) { const f = rig[S + 'Fwd'].clone().applyQuaternion(rig.B[rig.ix[S + 'Hand']]), p = rig[S + 'Palm'].clone().applyQuaternion(rig.B[rig.ix[S + 'Hand']]); get(S + 'Hand', a).addScaledVector(f, 0.092).addScaledVector(p, 0.034); B.set(con.bx, con.by, G.KZ).sub(a); const g = B.length() - G.BR; if (!best || g < best.g) best = { g, d: B.clone() }; } if (best.g > was - 0.004) { fix.copy(old); break; } was = best.g; old.copy(fix); if (best.g < 0.008) break; fix.add(best.d.setZ(0).setLength(Math.min(best.g, Math.max(1e-6, best.d.length())))); }
      else { let push = null, deep = 0.03; for (const dt of [0, 0.012]) { pose(strike + con.t + dt, me, T0, r); for (const [p, q, w] of LIMBS) { get(p, a); get(q, b); a.z = b.z = 0; const e = b.clone().sub(a), l = e.lengthSq(), u = l < 1e-6 ? 0 : clamp(B.set(con.bx, con.by, 0).sub(a).dot(e) / l, 0, 1); a.addScaledVector(e, u); B.set(con.bx, con.by, 0); const g = a.distanceTo(B) - w - G.BR; if (g < deep) { deep = g; push = a.clone().sub(B).setLength(0.035 - g); } } } if (!push) break; if (d.side && push.y < 0 && d.hy < 0.6) push.y *= -0.3; fix.add(push); }
      if (fix.length() > 0.4) fix.setLength(0.4);
    }
  };
  const pose = (tt, me, out, root) => {
    const rig = me.rig, H = rig.hipH, k = H / 0.95, t = tt - strike, tc = con ? con.t : D, held = o.held && con?.hit, h = handsAt(d, t), e = h.e, hc = handsAt(d, tc), after = t - tc;
    const ramp = con ? sm((t - Math.min(d.t0, tc - 0.17)) / Math.max(0.12, tc - Math.min(d.t0, tc - 0.17))) : 0, hand = !con || con.part !== 'leg', ox = con && hand ? (con.x - hc.x) * ramp : 0, oy = con && hand ? (con.y - hc.y) * ramp : 0, T = v(h.x + ox, h.y + oy, G.KZ), fw = con ? ramp * (1 - sm((after - 0.03) / 0.4)) : 0, F = fix.clone().multiplyScalar(fw); if (con && !con.hit) T.add(F);
    const up = o.up?.t ? sm((tt - o.up.t) / GETUP) : 0, r = o.up?.t ? tt - o.up.t : -1; let P;
    if (d.kind === 'dive') {
      const near = s > 0 ? 'Left' : 'Right', far = s > 0 ? 'Right' : 'Left', hi = clamp((d.hy - 0.98) / 1.2, 0, 1), lo = clamp((0.98 - d.hy) / 0.78, 0, 1), over = Math.max(0, t - D - 0.04), R = readyPose(rig, d.kx, z), ground0 = 0.165 * k;
      const eb = Math.pow(e, 1.1), phi0 = lerp(1.0, lerp(0.22 + hi * 0.5, 0.05, lo), Math.min(1, d.m + 0.25)), reach = 1.1 * k, ax = v(s * Math.cos(phi0), Math.sin(phi0), 0), al = ox * ax.x + oy * ax.y, sh = v(ox, oy, 0).addScaledVector(ax, Math.max(0, al) - al); // reach short along the body bends the arms, everything else moves the body
      const top = Math.max(ground0 + 0.02, d.hy - ax.y * reach * 0.92), load = sm((t - d.t0 + 0.12) / 0.12) * (1 - sm(e / 0.3)); let hy = lerp(R.hip.y, top, eb) - load * 0.1 + Math.sin(eb * Math.PI) * 0.05 * (1 - lo) + sh.y; const drop = 0.35 * over + 6.1 * over * over, land = sm(over / Math.max(0.12, (-0.35 + Math.sqrt(0.1225 + 24.4 * Math.max(0, top + sh.y - ground0))) / 12.2)); hy = Math.max(ground0, hy - drop);
      hy = Math.max(ground0, hy + F.y); const x = lerp(d.kx, d.hx - ax.x * reach, eb) + sh.x + F.x + s * 0.26 * (1 - Math.exp(-Math.min(over, o.up?.t ? Math.max(0, o.up.t - strike - D - 0.04) : 9) * 3.2)) /* the skid is over once he starts to get up */, phi = lerp(phi0, 0.03, land), roll = sm(e * 1.2), dir = v(s * Math.cos(phi), Math.sin(phi), 0.05).normalize(), q = new Q4().slerp(new Q4().setFromUnitVectors(AY, dir), roll).multiply(quat(0.2 * (1 - roll), -s * 0.22 * roll * (1 - land * 0.5), 0));
      const gather = held ? sm(after / 0.45) : sm((after - 0.1) / 0.5) * 0.6; P = { hip: v(x, hy, z + 0.03 * roll), q, sp: [lerp(0.07, -0.06, roll) + 0.2 * gather, lerp(0.08, -0.08, roll) + 0.16 * gather, lerp(0.06, -0.05, roll) + 0.1 * gather, -0.1 + 0.05 * gather, -0.1 + 0.1 * gather, -s * 0.07 * roll * (1 - land)], Left: null, Right: null };
      const pel = (a, b, c) => v(a * s, b * k, c).applyQuaternion(q).add(P.hip), toe = q.clone().multiply(quat(0.75)), L = 0.86;
      // the foot on the ball side steps out, drives off the grass and trails; the other leg swings through with a bent knee
      const su0 = clamp((t - d.t0 + 0.12) / 0.16, 0, 1), st = sm((su0 - 0.12) / 0.76), gone = (a, b) => { const u = clamp((e - a) / b, 0, 1); return { up: 0.035 * sm(u / 0.14), go: sm((u - 0.1) / 0.9) }; }, nG = gone(0.33, 0.53), fG = gone(0.02, 0.46), off = nG.go, offF = fG.go, /* a foot is clear of the grass before it travels */ nq = flat(s * 0.24).slerp(quat(0.75, s * 0.3), sm((e - 0.2) / 0.25));
      const nAir = pel(0.1, -L * lerp(0.94, 0.88, land), lerp(-0.1, -0.16, land)), fAir = pel(lerp(-0.12, 0.04, land), -L * lerp(0.74 + hi * 0.1, 0.66, land), lerp(-0.04, 0.2, land));
      const flatQ = flat(s * 0.24), tp = v(d.kx + s * lerp(FEET, 0.34, st), rig.footH, z + 0.03 * st).add(rig.off[rig.ix[near + 'ToeBase']].clone().applyQuaternion(flatQ)), push = onToes(rig, near, tp.x, tp.z, nq); /* the heel comes up over toes that stay put */ P[near] = { p: push.p.lerp(nAir, off), q: nq.slerp(toe, off), air: off, up: Math.max(lifted(su0, 0.04), nG.up) }; P[far] = { p: v(d.kx - s * FEET, rig.footH, z).lerp(fAir, offF), q: flat(-s * 0.24).slerp(toe.clone(), offF), air: offF, up: fG.up };
      if (con?.part === 'leg') { const b = sm((after + 0.16) / 0.16) * (1 - sm((after - 0.04) / 0.3)); if (b > 0) { P[far].p.lerp(v(con.x, Math.max(0.1, con.y), G.KZ - 0.17), b); P[far].q.slerp(quat(-0.2, 0, -s * 0.5), b * 0.6); } }
      if (r > 0) { // roll up onto a knee, plant the other foot, stand
        const X = P.hip.x, xs = X - s * 0.24, zf = z + 0.17, kn = sm(r / 0.5), hk = sm((r - 0.3) / 0.45), su = sm((r - 0.6) / 0.6), end = standPose(rig, xs, zf), knee = onToes(rig, near, xs + s * 0.125, z - 0.37, quat(1.0)), nf = stepTo(stepTo(P[near], knee, r / 0.5, 0.05), end[near], (r - 0.68) / 0.46, 0.06), ff = stepTo(P[far], end[far], r / 0.46, 0.06);
        mixPose(P, { hip: v(X - s * 0.12, 0.585 * k, z + 0.08), q: new Q4().setFromAxisAngle(AZ, -s * 0.5).multiply(quat(0.5)), sp: [0.12, 0.12, 0.1, -0.1, -0.15, 0], Left: end.Left, Right: end.Right }, kn);
        mixPose(P, { hip: v(xs, 0.6 * k, z + 0.08), q: quat(0.32), sp: [0.1, 0.1, 0.08, -0.12, -0.1, 0], Left: end.Left, Right: end.Right }, hk); mixPose(P, end, su); P[near] = nf; P[far] = ff; // the body moves over feet that step to their places one after the other
      }
      solve(me, out, root, P); const b = me.ballC = held && after >= 0 ? v(0, 0, 0) : null, sup = r > 0 ? sm(r / 0.25) * (1 - sm((r - 0.45) / 0.3)) : 0, dn = land * (1 - sm(r / 0.3)); for (const [S, sd] of sides) relax(rig, S, sd); if (land < 1) readyHands(rig, 1 - land); const out1 = sm((t - d.t0) / Math.max(0.1, Math.min(tc - d.t0, d.dur) * 0.8)), axis = dir.clone(), side = v(-axis.y * s, axis.x * s, 0); // side = up, across the body
      if (b) { b.copy(loc(root, v(con.x, con.y, G.KZ))).lerp(chestBall(rig), sm(after / 0.42)); if (r > 0) b.copy(chestBall(rig)); b.y = Math.max(G.BR + 0.075 * sm(after / 0.3), b.y); /* room for the glove underneath */ grip(rig, b, axis, side, near, sm(after / 0.35), 1); }
      else {
        const lead = near, hit = con?.hit && hand, thru = after > 0 ? Math.min(0.14, after * 1.6) : 0, C = loc(root, T), low = armLen(rig, near); void lead; if (after > 0 && hit) C.z += thru; if (after > 0) { C.x = joint(rig, near + 'Arm').x + (C.x - joint(rig, near + 'Arm').x); }
        C.z += 0.22 * Math.sin(Math.PI * out1) * (1 - ramp); if (d.grab && !(after > 0.02)) grip(rig, C, axis, side, near, 0, out1); else for (const [S] of sides) { const n1 = S === near ? 1 : -1, at = C.clone().addScaledVector(side, -n1 * 0.05).addScaledVector(axis, n1 < 0 ? -0.02 : 0); at.z -= G.BR; palm(rig, S, at, axis.clone().addScaledVector(side, n1 * 0.12), v(0, 0, 1).addScaledVector(side, n1 * 0.12), v(-s * 0.1, n1 > 0 ? -0.5 : 0.9, -0.5), out1 * (1 - land * sm((after - 0.12) / 0.3)) * (1 - sm(r / 0.3))); rig.curl[S] = 0.1; }
        const br = dn * sm((after - 0.12) / 0.3); if (br > 0) { const ns = joint(rig, near + 'Arm'), fs = joint(rig, far + 'Arm'); palm(rig, near, v(ns.x + s * low * 0.72, 0.03, ns.z + 0.3), v(s, 0, 0.35), v(0, -1, 0), v(0, 0.4, -1), br); palm(rig, far, v(fs.x + s * 0.16, 0.03, fs.z + 0.4), v(s * 0.5, 0, 1), v(0, -1, 0), v(-s * 0.3, 1, 0), br); }
        if (sup > 0) { const ns = joint(rig, near + 'Arm'); palm(rig, near, v(ns.x + s * 0.12, 0.03, ns.z + 0.12), v(s * 0.6, 0, 0.8), v(0, -1, 0), v(s, 0.2, -0.4), sup); }
      }
    } else { // in front of the body: catch, block, jump or drop
      if (t > tc && con?.hit) T.set(con.x, con.y, G.KZ); else if (t > D) { const q = handsAt(d, D); T.y = con?.hit && hand ? lerp(q.y, con.y, ramp) : q.y + oy; } const w = Math.max(e, ramp), R = readyPose(rig, d.kx, z), dx = clamp(T.x - d.kx, -1.1, 1.1), lowW = clamp((0.85 - T.y) / 0.6, 0, 1), done = sm((after - 0.15) / 0.45), tp = Math.max(d.t0 + 0.2, tc), reachY = 2.0 * k, A = Math.max(d.kind === 'jump' ? 0.12 : 0, T.y - reachY), hang = d.kind === 'jump' || A > 0.02 ? clamp(1 - ((t - tp) / (t < tp ? Math.min(0.26, tp - d.t0) : 0.3)) ** 2, 0, 1) : 0;
      const air = Math.max(0, Math.max(d.kind === 'jump' ? 0.12 : 0, (con ? con.y + (hand ? 0 : 9) * 0 : d.hy) - reachY)) * hang, dip = d.kind === 'jump' ? Math.exp(-(((t - d.t0 + 0.02) / 0.09) ** 2)) * 0.1 + Math.exp(-(((t - tp - 0.36) / 0.1) ** 2)) * 0.12 : 0, tall = d.kind === 'jump' ? hang : clamp((T.y - 1.5) / 0.5, 0, 1) * w, sq = lowW * w * (hand ? 1 : 0.2);
      const hx = d.kx + dx * 0.55 * w + F.x, far = clamp((con ? con.x : d.hx) - d.kx, -1.1, 1.1), ns = Math.abs(far) > 0.12 ? Math.sign(far) : 0; /* the feet are chosen once, by where the save will be */ P = { hip: v(hx, lerp(lerp(R.hip.y, H * 0.985, tall), 0.5 * k, sq) + air - dip + F.y, z - 0.07 - 0.1 * sq), q: quat(lerp(lerp(0.2, -0.02, tall), 0.62, sq), 0, -dx * 0.22 * w), sp: [lerp(0.07, 0.3, sq) - 0.05 * tall, lerp(0.08, 0.3, sq) - 0.06 * tall, lerp(0.06, 0.2, sq) - 0.05 * tall, -0.1 - 0.1 * tall, -0.12, -dx * 0.06 * w], Left: R.Left, Right: R.Right };
      for (const [S, sd] of sides) { const f = P[S], u = clamp((t - d.t0 + 0.05) / 0.18, 0, 1), step = ns === sd ? sm((u - 0.12) / 0.76) * Math.max(0, Math.abs(far) - 0.12) * 0.7 : 0; f.p.x += sd * step; f.p.y += air; f.up = Math.max(ns === sd ? lifted(u, 0.04) : 0, 0.03 * sm(hang * 9)); if (hang) { f.q.multiply(quat(0.7 * hang)); f.p.y += 0.06 * hang; f.p.x -= sd * 0.05 * hang; } const down = clamp((0.85 - (con ? con.y : d.hy)) / 0.6, 0, 1) * (hand ? 1 : 0.2); if (down > 0 && sd === (ns || 1) * -1) { /* one step back to its final spot, then it stays */ const go = down * sm((w - 0.12) / 0.72), g = onToes(rig, S, f.p.x, z - 0.3, quat(1.1)); f.p.lerp(g.p, go); f.q.slerp(g.q, go); f.up = Math.max(f.up, lifted(w, 0.05)); } }
      if (con?.part === 'leg') { const S = con.x > hx ? 'Left' : 'Right', b = sm((after + 0.16) / 0.16) * (1 - sm((after - 0.05) / 0.35)); P[S].p.lerp(v(con.x, Math.max(rig.footH, con.y), G.KZ - 0.17), b); P[S].q.slerp(quat(-0.25, 0), b * 0.7); P[S].up = Math.max(P[S].up || 0, 0.03 * sm(b * 9)); }
      if (r > 0) { const end = standPose(rig, P.hip.x, z), a = ns > 0 ? 'Left' : 'Right', b = a === 'Left' ? 'Right' : 'Left', fa = stepTo(P[a], end[a], r / 0.45, 0.04), fb = stepTo(P[b], end[b], (r - 0.45) / 0.5, 0.05); mixPose(P, end, up); P[a] = fa; P[b] = fb; } else void done;
      solve(me, out, root, P); for (const [S, sd] of sides) relax(rig, S, sd); const free = 1 - sm((after - (con?.hit ? 0.35 : 0.2)) / 0.5); if (!(held && after >= 0)) readyHands(rig, 1 - up); const C = loc(root, T), aw = Math.max(sm(e / 0.45), ramp), f = lowW > 0.4 ? v(0, -1, 0.35) : v(0, 1, 0.12);
      if (held && after >= 0) { const b = me.ballC = loc(root, v(con.x, con.y, G.KZ)).lerp(chestBall(rig), sm(after / 0.4)); if (up > 0) b.copy(chestBall(rig)); front(rig, b, f, 1, 1); wrap(rig, b, sm(after / 0.32)); }
      else if (con?.part === 'leg') readyHands(rig, 1 - up); else { if (after > 0 && con?.hit) C.z += Math.min(0.12, after * 1.5); front(rig, C, f, d.grab && after < 0.02 ? 1 : 0, aw * free); }
    }
    toPose(rig, out);
  };
  return (tt, me, out, root) => { if (!fix) settle(me); pose(tt, me, out, root); };
};
const LIMBS = [['Hips', 'Neck', 0.13], ['Neck', 'Head', 0.1], ['Head', 'Head', 0.13]]; for (const S of ['Left', 'Right']) LIMBS.push([S + 'UpLeg', S + 'Leg', 0.08], [S + 'Leg', S + 'Foot', 0.055], [S + 'Foot', S + 'ToeBase', 0.05], [S + 'Arm', S + 'ForeArm', 0.05], [S + 'ForeArm', S + 'Hand', 0.045]);
// two hands behind and beside the ball in front of the body
function front(rig, C, f, wrapK, w) { for (const [S, s] of sides) { const n = v(-s * lerp(0.25, 0.85, wrapK), 0, lerp(1, 0.55, wrapK)).normalize(), F = f.clone(); F.x -= s * 0.1; palm(rig, S, C.clone().addScaledVector(n, -G.BR).add(v(s * 0.05 * (1 - wrapK), 0, 0)), F, n, v(s, f.y > 0 ? -0.6 : 0.1, -0.2), w); rig.curl[S] = lerp(rig.curl[S], lerp(0.1, 0.4, wrapK), w); } }
// catching at full stretch: one glove under and one over the ball, both a little behind it, then it is drawn into the chest
function grip(rig, C, axis, side, near, inn, w) { const s = near === 'Left' ? 1 : -1; if (inn < 1) for (const [S] of sides) { const u = S === near ? 1 : -1, n = side.clone().multiplyScalar(u * 0.8).add(v(0, 0, 0.62)).normalize(); palm(rig, S, C.clone().addScaledVector(n, -G.BR), axis.clone().add(v(0, 0, 0.3)), n, v(-s * 0.1, u > 0 ? -0.7 : 0.9, -0.4), w); rig.curl[S] = lerp(rig.curl[S], 0.4, w); } if (inn > 0) wrap(rig, C, inn); }
