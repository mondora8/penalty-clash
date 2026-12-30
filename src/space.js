// Where team-mates run to when they celebrate: every one gets a path and a spot of their own.
// Tracks are positions sampled every STEP seconds from the start of the run.
import { pace, gone } from './actor.js';
export const STEP = 0.15, SPAN = 9.5, SPEED = 5.9;
const N = Math.ceil(SPAN / STEP) + 1, TAU = Math.PI * 2;
const skipped = u => Math.min(1.75, Math.max(0, u - 0.3) * 0.56); // metres the skipping clip travels towards the player it faces

export const track = (a, t) => Array.from({ length: N }, (_, i) => { const f = a.facing(t + i * STEP); return [f.x, f.z]; });

// hero: the track of the player they run to; others: tracks of everyone else to keep clear of, each with its own `room`
export function place(hero, others, { skip = false, dur = 3, side = 1, yaw = 0 } = {}) {
  const end = hero[N - 1], d0 = SPEED * dur; let best = { cost: 1e9, x: end[0] + side * 1.9, z: Math.max(1, end[1]), sx: end[0] + side * (1.9 + 0.45 * d0), sz: end[1] + 0.8 * d0, yaw: -side * Math.PI / 2 }; // a plain spot at the side, if nothing better turns up
  const room = skip ? 1.45 : 1.25;
  for (let ai = 0; ai < 28; ai++) for (const r of skip ? [2.9, 3.2, 3.5] : [1.3, 1.5, 1.75, 2.05, 2.4]) {
    const a = ai / 28 * TAU, x = end[0] + Math.sin(a) * r, z = end[1] + Math.cos(a) * r; if (z < 1) continue; // never in the goal or its posts
    const fx = -Math.sin(a), fz = -Math.cos(a), last = skip ? 1.75 : 0, ex = x + fx * last, ez = z + fz * last; if (ez < 0.9) continue;
    const open = Math.max(0, Math.cos(a - 0.2) - 0.35) * 9, look = Math.abs(Math.cos(a - yaw)) * 0.25; // leave the view from the front free, stand at the sides
    for (const k of [-0.75, -0.45, -0.15, 0.15, 0.45, 0.75]) {
      const d = SPEED * dur, sx = x + k * d, sz = z + d * 0.8, len = Math.hypot(sx - x, sz - z), run = { d: len, ...pace(len, SPEED) }; let cost = open + look + (r - last) * 0.5 + (k * side < 0 ? 0.35 : 0) + Math.abs(Math.abs(k) - 0.45) * 0.5;
      for (let i = 0; i < N; i++) {
        const u = i * STEP, w = gone(run, u) / len, s = skip ? skipped(u - run.dur) : 0, px = sx + (x - sx) * w + fx * s, pz = sz + (z - sz) * w + fz * s;
        const near = (q, need) => { const g = need - Math.hypot(px - q[0], pz - q[1]); if (g > 0) cost += g * g * 12 + g * 2; };
        near(hero[i], room); for (const o of others) near(o.at[i], Math.max(o.room, w < 1 ? 1.1 : room));
        if (cost > best.cost) break;
      }
      if (cost < best.cost) best = { cost, x, z, sx, sz, yaw: Math.atan2(fx, fz) };
    }
  }
  return best;
}
