// Deterministic penalty simulation. The server is the only place whose result counts; clients
// use the same constants and helpers to draw what the server decided.
// Axes: goal line z = 0, penalty spot z = 11, +x = shooter's right, +y up. Metres, seconds.
export const G = { HW: 3.66, H: 2.44, PR: 0.06, BR: 0.11, SPOT: 11, NET: 1.9, KZ: 0.45, FPS: 60 };
export const AIM = { X: 4.0, Y0: 0.11, Y1: 2.75 };
export const VIEW_DELAY = 0.12;          // clients draw the world this far behind server time
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
const stat = v => clamp((v - 50) / 50, 0, 1);
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const gauss = r => Math.sqrt(-2 * Math.log(1 - r() * 0.9999)) * Math.cos(6.283185 * r());

export const SHOTS = ['normal', 'power', 'curve'];
// seconds from "release" to foot-on-ball. Matches the mocap run-ups (30 fps contact frames).
export const RUNUP = { kickA: 55 / 30, kickB: 42 / 30, kickC: 50 / 30 };
export const CHARGE = { FULL: 1.15, MAX: 1.45, SWEET: [0.62, 0.86] };
export const powerAt = held => clamp(held / CHARGE.FULL, 0, 1.12);

export function shotSpeed(type, power, p) {
  const s = stat(p.power), q = clamp(power, 0, 1.12);
  if (type === 'power') return lerp(19, lerp(29, 35, s), q);
  if (type === 'curve') return lerp(15, lerp(22, 25.5, s), q);
  return lerp(15, lerp(25, 29.5, s), q);
}
const DRAG = 0.0085, GR = 9.81;
function step(b, dt) {
  const sp = Math.hypot(b.vx, b.vy, b.vz), d = DRAG * sp;
  // Magnus: side spin bends across the direction of travel, top spin dips the ball
  const hs = Math.hypot(b.vx, b.vz) || 1, m = b.side * sp * 0.042, tx = -b.vz / hs, tz = b.vx / hs;
  b.vx += (-d * b.vx + m * tx) * dt; b.vz += (-d * b.vz + m * tz) * dt;
  b.vy += (-d * b.vy - GR - b.top * sp * 0.012) * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.side *= 1 - 0.25 * dt;
}
const fresh = (vx, vy, vz, side, top) => ({ x: 0, y: G.BR, z: G.SPOT, vx, vy, vz, side, top });

// Turn a request {type, ax, ay, power, bend} into launch conditions. Error is server-side randomness.
export function launch(req, p, seed) {
  const r = rng(seed), type = SHOTS.includes(req.type) ? req.type : 'normal', power = clamp(+req.power || 0, 0.12, 1.12);
  const acc = stat(p.accuracy), comp = stat(p.composure);
  const ax = clamp(+req.ax || 0, -AIM.X, AIM.X), ay = clamp(+req.ay || 0, AIM.Y0, AIM.Y1), bend = clamp(+req.bend || 0, -1, 1);
  let sig = lerp(0.34, 0.075, acc) * (type === 'power' ? 1.45 : type === 'curve' ? 1.12 : 1);
  const over = Math.max(0, power - CHARGE.SWEET[1]), under = Math.max(0, 0.35 - power);
  sig *= 1 + over * lerp(9, 4.5, comp) + under * 0.8;
  const tx = ax + gauss(r) * sig, ty = Math.max(G.BR, ay + gauss(r) * sig * 0.72 + over * lerp(3.4, 1.7, comp) * r());
  const speed = shotSpeed(type, power, p), cv = stat(p.curve);
  const side = bend * (type === 'curve' ? lerp(5.5, 9.5, cv) : type === 'power' ? 0.8 : 2.2), top = type === 'curve' ? 2.2 : type === 'power' ? -0.4 : 0.6;
  // solve the launch direction that crosses the goal line at (tx, ty)
  let dx = tx, dy = ty - G.BR + 0.6, b;
  for (let i = 0; i < 9; i++) {
    const l = Math.hypot(dx, dy, G.SPOT), v = fresh(dx / l * speed, dy / l * speed, -G.SPOT / l * speed, side, top); b = { ...v };
    for (let n = 0; n < 400 && b.z > 0; n++) { step(b, 1 / 240); if (b.y < G.BR && b.vy < 0) { b.y = G.BR; b.vy *= -0.5; } }
    dx += (tx - b.x) * 0.95; dy += (ty - b.y) * 0.9;
    if (dy < -0.2) dy = -0.2;
    b = v;
  }
  return { ...b, type, power, speed, bend, tx, ty, seed };
}

// ---------------------------------------------------------------- goalkeeper kinematics
export function makeDive(cmd, kx, k) {
  // cmd: {dx, dy, grab, t}; dx,dy in the unit disc (stick), t = seconds relative to the strike
  let dx = clamp(+cmd.dx || 0, -1, 1), dy = clamp(+cmd.dy || 0, -1, 1); const mag = Math.hypot(dx, dy); if (mag > 1) { dx /= mag; dy /= mag; }
  const R = lerp(2.2, 2.8, clamp((k.reach - 70) / 30, 0, 1)), agile = clamp((k.diving - 70) / 30, 0, 1), ref = clamp((k.reflexes - 70) / 30, 0, 1);
  const delay = lerp(0.1, 0.045, ref), t0 = +cmd.t || 0, s = Math.sign(dx), a = Math.abs(dx);
  if (a >= 0.3) {
    const m = clamp((a - 0.3) / 0.5, 0, 1), v = clamp(dy / Math.max(0.35, Math.sqrt(1 - Math.min(0.98, dx * dx))), -1, 1) * (Math.abs(dy) < 0.18 ? 0.35 : 1);
    return { kind: 'dive', side: s, kx, grab: !!cmd.grab, t0: t0 + delay, dur: lerp(0.57, 0.42, agile) * lerp(0.6, 1, m), hx: kx + s * lerp(0.95, R, m), hy: v < 0 ? lerp(0.98, 0.2, -v) : lerp(0.98, 2.16, v), v, m };
  }
  if (dy > 0.4) return { kind: 'jump', side: 0, kx, grab: !!cmd.grab, t0: t0 + delay, dur: lerp(0.42, 0.34, agile), hx: kx + dx, hy: 2.62, v: 1, m: 0 };
  if (dy < -0.4) return { kind: 'low', side: 0, kx, grab: !!cmd.grab, t0: t0 + delay, dur: 0.24, hx: kx + dx * 0.8, hy: 0.25, v: -1, m: 0 };
  return { kind: 'stay', side: 0, kx, grab: !!cmd.grab, t0: t0 + delay, dur: 0.14, hx: kx + dx * 0.8, hy: 1.15, v: 0, m: 0 };
}
const READY_Y = 1.0;
// Where the gloves are at time t, plus 0..1 extension. Shared by the save test and the animation.
export function handsAt(d, t) {
  const u = clamp((t - d.t0) / d.dur, 0, 1), e = Math.pow(Math.sin(u * Math.PI / 2), 1.15), over = Math.max(0, t - d.t0 - d.dur - 0.04);
  let y = lerp(READY_Y, d.hy, e); if (d.kind === 'dive' || d.kind === 'jump') y = Math.max(d.kind === 'jump' ? READY_Y : 0.2, y - 4.9 * over * over * 1.25 - over * 0.35);
  return { x: lerp(d.kx, d.hx + (d.kind === 'dive' ? d.side * Math.min(0.25, over * 0.9) : 0), e), y, e };
}
const segDist = (px, py, ax, ay, bx, by) => { const vx = bx - ax, vy = by - ay, l = vx * vx + vy * vy, u = l ? clamp(((px - ax) * vx + (py - ay) * vy) / l, 0, 1) : 0; return [Math.hypot(px - ax - vx * u, py - ay - vy * u), u]; };
export const TOUCH = G.BR + 0.1; // ball radius + half a glove: closer than this, leather meets latex
// Collision of the ball with the goalkeeper at the moment it reaches the gloves' plane. The gloves (or the trailing leg)
// steer from where the dive carries them toward the ball, as far as the keeper's arms allow; only a real overlap counts.
// Returns the glove position the players see, and hit = true when it met the ball.
export function saveTest(d, k, kx, bx, by, t) {
  const hand = clamp((k.handling - 70) / 30, 0, 1), ref = clamp((k.reflexes - 70) / 30, 0, 1); let best = null;
  const limb = (part, ax, ay, ex, ey, r0, r1, u1) => {
    const [q, u] = segDist(bx, by, ax, ay, ex, ey), r = lerp(r0, r1, u), px = lerp(ax, ex, u), py = lerp(ay, ey, u), go = q > 1e-6 ? Math.min(1, Math.max(0, r - TOUCH) / q) : 1;
    const x = lerp(px, bx, go), y = lerp(py, by, go), hit = Math.hypot(bx - x, by - y) < Math.min(TOUCH, r), m = 1 - q / r;
    if (!best || m > best.m) best = { hit, part, m, u: u1 ?? u, x, y, leg: part === 'leg' };
  };
  if (!d || t < d.t0) { limb(by < 0.5 ? 'leg' : 'body', kx, 0.2, kx, 1.65, 0.27, 0.27, 0.6); best.leg = false; return best; }
  const h = handsAt(d, t), assist = lerp(0.16, 0.34, ref) * h.e; h.y += clamp(by - h.y, -assist, assist); if (d.kind !== 'dive') h.x += clamp(bx - h.x, -0.3, 0.3) * h.e;
  const cx = d.kind === 'dive' ? lerp(kx, h.x, 0.52) : lerp(kx, h.x, 0.4), cy = d.kind === 'dive' ? lerp(0.95, clamp(h.y * 0.8, 0.3, 1.5), h.e) : d.kind === 'low' ? 0.5 : d.kind === 'jump' ? 1.2 : 0.95;
  limb('hands', cx, cy, h.x, h.y, 0.27, lerp(0.35, 0.42, hand) + (d.grab ? -0.03 : 0.02));
  limb('leg', cx, cy, lerp(kx, h.x, 0.14), 0.16, 0.2, 0.2, 0);
  if (d.kind !== 'dive') { const x = h.x * 0.5 + kx * 0.5; limb('body', x, 0.2, x, 1.7, 0.33, 0.33, 0.8); }
  return best;
}

// ---------------------------------------------------------------- full flight
function hitPost(b, ev, t) { // vertical posts and the bar, as cylinders
  const R = G.PR + G.BR;
  for (const s of [-1, 1]) {
    const px = s * (G.HW + G.PR), dx = b.x - px, dz = b.z, d = Math.hypot(dx, dz);
    if (b.y < G.H + G.PR * 2 && d < R) { const nx = dx / d, nz = dz / d, vn = b.vx * nx + b.vz * nz; if (vn < 0) { b.vx -= 1.72 * vn * nx; b.vz -= 1.72 * vn * nz; b.x = px + nx * R; b.z = nz * R; b.side *= -0.3; ev.push({ t, k: 'post', x: b.x, y: b.y, z: b.z, v: -vn }); return 1; } }
  }
  const by = G.H + G.PR, dy = b.y - by, dz = b.z, d = Math.hypot(dy, dz);
  if (Math.abs(b.x) < G.HW + G.PR && d < R) { const ny = dy / d, nz = dz / d, vn = b.vy * ny + b.vz * nz; if (vn < 0) { b.vy -= 1.72 * vn * ny; b.vz -= 1.72 * vn * nz; b.y = by + ny * R; b.z = nz * R; ev.push({ t, k: 'bar', x: b.x, y: b.y, z: b.z, v: -vn }); return 1; } }
  return 0;
}
// Runs the whole ball flight. dive may be null (keeper frozen at kx).
export function flight(shot, dive, kx, k, T = 3.2) {
  const r = rng(shot.seed ^ 0x5bd1e995), b = { ...shot }, dt = 1 / 240, every = 240 / G.FPS, path = [], ev = []; let outcome = null, held = null, tArr = null, touched = 0, con = null, inNet = false, bounces = 0;
  const n = Math.round(T / dt);
  for (let i = 0; i <= n; i++) {
    const t = i * dt; if (i % every === 0) path.push(Math.round(b.x * 1000), Math.round(b.y * 1000), Math.round(b.z * 1000));
    if (held) { const h = handsAt(held, t); const rel = Math.max(0, t - held.tc); b.x = lerp(b.x, h.x - (held.side || 0) * 0.12, 0.08); b.y = lerp(b.y, Math.max(0.24, held.kind === 'dive' ? h.y - 0.05 : lerp(h.y, 1.05, clamp(rel * 2, 0, 1))), 0.08); b.z = lerp(b.z, G.KZ + 0.18, 0.06); continue; }
    const pz = b.z; step(b, dt);
    if (tArr === null && pz > G.KZ && b.z <= G.KZ) {
      tArr = t; const s = saveTest(dive, k, kx, b.x, b.y, t);
      const onTarget = Math.abs(b.x) < G.HW + 0.35 && b.y < G.H + 0.4;
      if (onTarget) con = { t: +(t + dt).toFixed(4), x: +(s.hit ? b.x : s.x).toFixed(3), y: +(s.hit ? b.y : s.y).toFixed(3), part: s.part, hit: s.hit, bx: +b.x.toFixed(3), by: +b.y.toFixed(3) };
      if (s.hit && onTarget) {
        touched = 1; const sp = Math.hypot(b.vx, b.vy, b.vz), hold = clamp((k.handling - 60) / 40, 0, 1);
        const grab = dive && dive.grab && !s.leg && s.m > lerp(0.5, 0.12, hold) + Math.max(0, sp - 24) * 0.03 && s.u > 0.35;
        if (grab) { held = { ...dive, tc: t }; ev.push({ t, k: 'catch', x: b.x, y: b.y, z: b.z, v: sp }); outcome = 'save'; }
        else { // parry: always away from goal
          const away = Math.abs(b.x) > 0.5 ? Math.sign(b.x) : r() < 0.5 ? -1 : 1, tip = s.m < 0.22;
          ev.push({ t, k: tip ? 'tip' : 'punch', x: b.x, y: b.y, z: b.z, v: sp }); outcome = 'save'; b.side = 0; b.top = 0;
          if (tip && Math.abs(b.x) > 2.2) { b.vx = away * (6 + 3 * r()) * (1 + (G.HW + 0.6 - Math.abs(b.x))); b.vz = -sp * 0.35; b.vy = 1.5 + r() * 1.5; const need = (G.HW + 0.45 - Math.abs(b.x)) / Math.max(0.01, (G.KZ - 0.1) / Math.abs(b.vz)); if (Math.abs(b.vx) < need) b.vx = away * need; }
          else if (tip && b.y > 1.7) { b.vy = 7 + r() * 2; b.vz = -sp * 0.18; b.vx *= 0.4; const need = (G.H + 0.45 - b.y) / ((G.KZ - 0.1) / Math.abs(b.vz)); if (b.vy < need) b.vy = need; }
          else { b.vx = away * (3 + 5 * r()); b.vz = sp * (0.18 + 0.16 * r()); b.vy = 1.2 + 3.2 * r(); }
        }
      }
    }
    if (hitPost(b, ev, t) && outcome === 'save' && Math.abs(b.x) < G.HW + 0.2) b.vz = Math.abs(b.vz) + 1.5; // a saved ball off the frame stays out
    if (outcome === 'save' && b.z < 0.12 && b.vz < 0 && Math.abs(b.x) < G.HW - 0.05 && b.y < G.H - 0.05) { b.vz = Math.abs(b.vz) * 0.4 + 1; b.vx *= 1.2; }
    if (b.y < G.BR) { if (b.vy < -0.6) { if (b.vy < -1.2) ev.push({ t, k: 'bounce', x: b.x, y: b.y, z: b.z, v: -b.vy }); b.vy *= -0.58; bounces++; } else b.vy = 0; b.y = G.BR; const f = b.vy === 0 ? 1 - 0.55 * dt : 0.88; b.vx *= f; b.vz *= f; b.side *= 0.7; }
    if (!inNet && pz >= -G.BR && b.z < -G.BR && Math.abs(b.x) < G.HW && b.y < G.H) { inNet = true; if (!outcome || outcome === 'post') outcome = 'goal'; ev.push({ t, k: 'line', x: b.x, y: b.y, z: b.z, v: Math.hypot(b.vx, b.vz) }); }
    if (!inNet && b.z < -0.3 && !outcome) outcome = ev.some(e => e.k === 'post' || e.k === 'bar') ? 'post' : 'miss';
    if (inNet) { // soft net box: sags with the ball, then drops it
      const back = -(G.NET - 0.55 * clamp(b.y / G.H, 0, 1)); let hit = 0;
      if (b.z < back) { hit = Math.abs(b.vz); b.vz += (back - b.z) * 420 * dt - b.vz * 16 * dt; b.vx *= 1 - 7 * dt; b.vy *= 1 - 5 * dt; }
      const lim = G.HW - 0.02; if (Math.abs(b.x) > lim) { hit = Math.max(hit, Math.abs(b.vx)); b.vx += (Math.sign(b.x) * lim - b.x) * 420 * dt - b.vx * 16 * dt; }
      const roof = G.H - 0.02; if (b.y > roof && b.z < 0) { hit = Math.max(hit, Math.abs(b.vy)); b.vy += (roof - b.y) * 420 * dt - b.vy * 16 * dt; }
      if (hit > 3 && !ev.some(e => e.k === 'net')) ev.push({ t, k: 'net', x: b.x, y: b.y, z: b.z, v: hit });
      if (b.z > -0.35 && b.vz > 0) b.vz *= -0.1;
    } else if (b.vz > 0 && pz < -G.NET - G.BR && b.z >= -G.NET - G.BR && Math.abs(b.x) < G.HW + 0.1 && b.y < G.H) { b.vz *= -0.1; b.z = pz; // rolling back from the boards: stopped by the outside of the net
    } else if (b.z < -9) { b.vz *= -0.25; b.z = -9; b.vx *= 0.4; }
  }
  if (!outcome) outcome = ev.some(e => e.k === 'post' || e.k === 'bar') ? 'post' : 'miss';
  return { outcome, path, ev, tArr: tArr ?? 0.6, touched, held: !!held, con };
}
export function at(path, t) { // path sample (metres) at time t
  const f = clamp(t * G.FPS, 0, path.length / 3 - 1.001), i = Math.floor(f), u = f - i, q = i * 3;
  return [lerp(path[q], path[q + 3], u) / 1000, lerp(path[q + 1], path[q + 4], u) / 1000, lerp(path[q + 2], path[q + 5], u) / 1000];
}
