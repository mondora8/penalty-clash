// Connections, matchmaking, private rooms and reconnection. Game rules live in shared/room.js.
import { randomUUID, randomInt } from 'node:crypto';
import { Room } from '../shared/room.js';
export const INSTANCE = randomUUID().slice(0, 8);
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', now = () => Date.now() / 1000;
const rooms = new Map(), tokens = new Map(), queue = [], conns = new Set(); // code->Room, token->{room,slot,c}
let timer = null;
const code = () => { let c; do c = Array.from({ length: 5 }, () => ALPHA[randomInt(ALPHA.length)]).join(''); while (rooms.has(c)); return c; };
const cleanName = v => (typeof v === 'string' ? v.replace(/[^\p{L}\p{N} ._'-]/gu, '').trim().slice(0, 16) : '') || 'Player ' + randomInt(100, 999);
const tx = (c, m) => { if (c && c.ws.readyState === 1) c.ws.send(typeof m === 'string' ? m : JSON.stringify(m)); };

function pump() { // runs only while someone is connected
  if (timer) return; let n = 0;
  timer = setInterval(() => {
    for (const r of rooms.values()) try { r.tick(); } catch (e) { console.error('room', r.code, e); r.phase = 'closed'; close(r); }
    if (++n % 60 === 0) { const t = now(); for (const c of conns) { if (t - c.seen > 14) { c.ws.terminate(); continue; } c.sp = t; tx(c, { t: 'sp', i: t }); } }
    if (!conns.size && !rooms.size) { clearInterval(timer); timer = null; }
  }, 1000 / 30);
}
function close(r) { rooms.delete(r.code); for (const s of r.seats) if (s) { tokens.delete(s.token); if (s.c) s.c.seat = null; } }
function open(isPrivate) {
  const seats = [null, null], k = code();
  const r = new Room({ code: k, isPrivate, now, random: () => randomInt(2 ** 32) / 2 ** 32, send: (i, m) => tx(seats[i]?.c, m), onEmpty: close });
  r.seats = seats; rooms.set(k, r); return r;
}
function sit(r, slot, c) {
  const token = randomUUID(); r.seats[slot] = { token, room: r, slot, c }; tokens.set(token, r.seats[slot]); c.seat = r.seats[slot];
  tx(c, { t: 'match', slot, token, code: r.code, priv: r.isPrivate }); r.join(slot, { user: c.name, rtt: c.rtt });
}
const unqueue = c => { const i = queue.indexOf(c); if (i >= 0) queue.splice(i, 1); };
function vacate(c) { unqueue(c); if (c.seat) { const s = c.seat; c.seat = null; s.c = null; s.room.leave(s.slot); if (s.room.phase === 'lobby' || s.room.phase === 'closed') { s.room.phase = 'closed'; close(s.room); } } }

export function attach(ws) {
  const c = { ws, name: 'Player', seat: null, rtt: 80, seen: now(), budget: 90, at: now() }; conns.add(c); pump();
  tx(c, { t: 'hi', now: now(), inst: INSTANCE, online: conns.size });
  ws.on('message', (data, bin) => {
    const t = now(); c.seen = t; c.budget = Math.min(90, c.budget + (t - c.at) * 60) - 1; c.at = t; if (c.budget < 0) { if (c.budget < -200) ws.close(1008, 'rate'); return; }
    if (bin || data.length > 4096) return; let m; try { m = JSON.parse(data); } catch { return; } if (!m || typeof m !== 'object' || Array.isArray(m)) return;
    switch (m.t) {
      case 'ping': return tx(c, { t: 'pong', c: m.c, now: now(), online: conns.size, q: queue.length });
      case 'sp': if (m.i === c.sp) { c.rtt = c.rtt * 0.6 + (t - c.sp) * 1000 * 0.4; c.sp = null; if (c.seat) c.seat.room.players[c.seat.slot].rtt = c.rtt; } return;
      case 'name': c.name = cleanName(m.name); return;
      case 'queue': { vacate(c); c.name = cleanName(m.name); const o = queue.shift(); if (o && o !== c) { const r = open(false), k = randomInt(2); sit(r, k, o); sit(r, 1 - k, c); } else { queue.push(c); tx(c, { t: 'queued' }); } return; }
      case 'cancel': return vacate(c);
      case 'create': { vacate(c); c.name = cleanName(m.name); const r = open(true); sit(r, 0, c); return tx(c, { t: 'room', code: r.code }); }
      case 'join': { const k = String(m.code || '').toUpperCase().slice(0, 5), r = rooms.get(k); if (!r || !r.isPrivate) return tx(c, { t: 'err', e: 'noroom', inst: INSTANCE }); if (c.seat?.room === r) return; if (r.players[1]) return tx(c, { t: 'err', e: 'full' }); vacate(c); c.name = cleanName(m.name); return sit(r, 1, c); }
      case 'resume': { const s = tokens.get(m.token); if (!s) return tx(c, { t: 'err', e: 'noresume', inst: INSTANCE }); if (s.c && s.c !== c) { s.c.seat = null; s.c.ws.close(4001, 'moved'); } s.c = c; c.seat = s; tx(c, { t: 'resumed', slot: s.slot, code: s.room.code }); return s.room.back(s.slot); }
      default: if (c.seat) c.seat.room.msg(c.seat.slot, m);
    }
  });
  ws.on('close', () => { conns.delete(c); unqueue(c); const s = c.seat; if (s && s.c === c) { s.c = null; s.room.offline(s.slot); } });
  ws.on('error', () => {});
}
export const stats = () => ({ inst: INSTANCE, conns: conns.size, rooms: rooms.size, queue: queue.length });
