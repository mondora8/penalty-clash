// Connections, matchmaking, private rooms and reconnection. Game rules live in shared/room.js.
// One instance runs each match. Players whose socket is on another instance reach it through the bus as "remote" connections.
import { randomUUID, randomInt } from 'node:crypto';
import { Room } from '../shared/room.js';
import { connectBus } from './bus.js';
export const INSTANCE = randomUUID().slice(0, 8);
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', now = () => Date.now() / 1000;
const rooms = new Map(), tokens = new Map(), waiting = new Map(), conns = new Map(), remotes = new Map(), taking = new Map(); // code->Room, token->{room,slot,c}, id->conn ...
const bus = connectBus(INSTANCE, m => { onBus(m).catch(e => console.error('bus', e)); });
let timer = null, online = 0, seenAt = 0, checked = 0;
const code = () => { let c; do c = Array.from({ length: 5 }, () => ALPHA[randomInt(ALPHA.length)]).join(''); while (rooms.has(c)); return c; };
const cleanName = v => (typeof v === 'string' ? v.replace(/[^\p{L}\p{N} ._'-]/gu, '').trim().slice(0, 16) : '') || 'Player ' + randomInt(100, 999);
const tx = (c, m) => { if (c && c.ws.readyState === 1) c.ws.send(typeof m === 'string' ? m : JSON.stringify(m)); };
const count = () => Math.max(online, conns.size), warn = e => console.error('hub', e.message);

// ------------------------------------------------------------ clock
function pump() { // runs only while someone is connected
  if (timer) return; let n = 0; checked = now();
  timer = setInterval(() => {
    const t = now(), gap = t - checked; checked = t;
    if (bus && gap > 2.5) for (const r of rooms.values()) verify(r);           // this instance was frozen: another may have taken over
    for (const r of [...rooms.values()]) if (!r.unsure) try { r.tick(); save(r); } catch (e) { console.error('room', r.code, e); r.phase = 'closed'; close(r); }
    if (++n % 60 === 0) {
      for (const c of [...conns.values(), ...remotes.values()]) {
        if (t - c.seen > 14) { c.ws.terminate(); continue; }
        if (c.link) { if (c.link.ok && t - c.link.seen > 5) lostOwner(c); continue; }
        c.sp = t; tx(c, { t: 'sp', i: t });
      }
      if (bus) for (const r of [...rooms.values()]) home(r);
      if (n % 120 === 0) for (const c of waiting.values()) seek(c);
    }
    if (bus && t - seenAt > 10 && conns.size) { seenAt = t; bus.presence(conns.size).then(k => { online = k; }, () => { online = 0; }); }
    if (!conns.size && !remotes.size && !rooms.size) { clearInterval(timer); timer = null; }
  }, 1000 / 30);
}

// ------------------------------------------------------------ matches
function forget(r) { rooms.delete(r.code); for (const s of r.seats) if (s) { tokens.delete(s.token); if (s.c) s.c.seat = null; } }
function close(r) { forget(r); if (bus) bus.drop(r.code, r.seats.filter(Boolean).map(s => s.token)); }
function make(k, isPrivate) {
  const seats = [null, null], r = new Room({ code: k, isPrivate, now, random: () => randomInt(2 ** 32) / 2 ** 32, send: (i, m) => tx(seats[i]?.c, m), onEmpty: close });
  r.seats = seats; rooms.set(k, r); return r;
}
function sit(r, slot, c) {
  const token = randomUUID(); r.seats[slot] = { token, room: r, slot, c }; tokens.set(token, r.seats[slot]); c.seat = r.seats[slot]; if (bus) bus.token(token, r.code).catch(warn);
  tx(c, { t: 'match', slot, token, code: r.code, priv: r.isPrivate }); r.join(slot, { user: c.name, rtt: c.rtt });
}
function start(a, b) { waiting.delete(a.id); waiting.delete(b.id); const r = make(code(), false), k = randomInt(2); sit(r, k, a); sit(r, 1 - k, b); publish(r); }
const SKIP = new Set(['sendTo', 'now', 'onEmpty', 'random', 'seats', 'mark', 'unsure', 'last']);
const pack = r => { const o = {}; for (const k of Object.keys(r)) if (!SKIP.has(k)) o[k] = r[k]; return JSON.stringify({ at: now(), toks: r.seats.map(s => s && s.token), room: { ...o, deadline: r.deadline === Infinity ? null : r.deadline } }); };
const mark = r => r.phase + r.seq + r.players.map(p => (p ? p.user + p.ready + p.again + !!p.left : '-')) + !!r.cur?.charge;
function publish(r) { if (!bus) return; r.mark = mark(r); bus.open(r.code, pack(r)).catch(warn); }
function save(r) { if (!bus || r.phase === 'closed' || r.mark === mark(r)) return; r.mark = mark(r); bus.save(r.code, pack(r)).then(ok => { if (!ok) usurped(r); }, warn); }
function verify(r) { r.unsure = true; bus.owner(r.code).then(o => { if (o && o !== INSTANCE) usurped(r); r.unsure = false; }, () => { r.unsure = false; }); }
function usurped(r) { // someone else runs this match now: step aside, our players rejoin it by themselves
  if (rooms.get(r.code) !== r) return; const cs = r.seats.map(s => s && s.c); forget(r); r.phase = 'closed'; for (const c of cs) if (c) { if (c.from) { remotes.delete(c.id); c.ws.readyState = 3; } else c.ws.close(4002, 'moved'); }
}
function home(r) { // a match must run where one of its players is really connected, otherwise the platform may freeze it
  if (r.phase === 'closed' || r.unsure || rooms.get(r.code) !== r) return; const cs = r.seats.filter(s => s && s.c).map(s => ({ c: s.c, token: s.token })); if (!cs.length || cs.some(x => !x.c.from)) return;
  const s = pack(r); forget(r); r.phase = 'closed'; for (const { c } of cs) { remotes.delete(c.id); c.ws.readyState = 3; }
  bus.release(r.code, s).then(() => { for (const { c, token } of cs) bus.send(c.from, { k: 'moved', cid: c.cid, token }); }, warn);
}
function revive(k, s) {
  const d = JSON.parse(s), r = make(k, d.room.isPrivate), t = now(), gap = Math.max(0, t - d.at); Object.assign(r, d.room, { deadline: d.room.deadline ?? Infinity });
  d.toks.forEach((token, slot) => { if (token) { r.seats[slot] = { token, room: r, slot, c: null }; tokens.set(token, r.seats[slot]); } });
  r.players.forEach(p => { if (p && !p.left) { p.online = false; p.lost = t; } }); if (r.deadline !== Infinity) r.deadline += gap; if (r.cur?.charge) r.cur.charge += gap;
  if (['runup', 'flight'].includes(r.phase) && gap > 0.6) r.toSetup();         // nobody could play that kick: take it again
  if (r.phase === 'react') { r.deadline -= gap; } r.mark = mark(r); pump(); return r;
}

// ------------------------------------------------------------ other instances
const alive = c => c.ws.readyState === 1;
async function link(c, to, m) { // hand this player's messages to the instance that runs the match
  await bus.ready(); const l = c.link = { to, ok: null, seen: now(), token: m.token }; const wait = new Promise(r => { l.done = r; setTimeout(() => r('late'), 1300); });
  if (!(await bus.send(to, { k: 'link', from: INSTANCE, cid: c.id, name: c.name, rtt: c.rtt, m }))) l.done('gone');
  const res = await wait; if (c.link !== l) return 'cancel'; if (res === 'ok') return 'ok'; c.link = null; if (res === 'late') bus.send(to, { k: 'bye', from: INSTANCE, cid: c.id }); return res;
}
function unlink(c, leave) { if (c.link) { bus.send(c.link.to, { k: 'bye', from: INSTANCE, cid: c.id, leave }); c.link = null; } }
// reach a match wherever it runs, taking it over if its instance no longer answers; 'here' | 'ok' | 'no'
async function reach(c, k, m, dead) {
  for (let i = 0; i < 4 && alive(c); i++) {
    if (rooms.has(k)) return 'here'; if (taking.has(k)) { await taking.get(k); continue; }
    const o = await bus.owner(k); if (o && o !== INSTANCE && o !== dead) { const r = await link(c, o, m); if (r === 'ok') return 'ok'; if (r === 'no' || r === 'cancel') return 'no'; }
    if (rooms.has(k)) return 'here'; if (taking.has(k)) continue;
    const p = bus.take(k, o).then(s => { if (s) { if (o && o !== INSTANCE) bus.send(o, { k: 'taken', code: k }); if (!rooms.has(k)) revive(k, s); } return s; }).finally(() => taking.delete(k)); taking.set(k, p.catch(() => {})); if (!(await p) && !(await bus.owner(k))) return 'no'; dead = null;
  }
  return rooms.has(k) ? 'here' : 'no';
}
async function lostOwner(c) { const { to, token } = c.link; c.link = null; await rejoin(c, token, to); }
async function rejoin(c, token, dead) { const ok = token && await resume(c, token, dead, true).catch(() => false); if (!ok && alive(c)) c.ws.close(1012, 'retry'); }
async function onBus(m) {
  if (m.k === 'link') {
    const id = m.from + '|' + m.cid, old = remotes.get(id); if (old) remotes.delete(id);
    const ws = { readyState: 1, send: d => bus.send(m.from, { k: 'd', cid: m.cid, d }), close(code) { if (this.readyState !== 1) return; bus.send(m.from, { k: 'shut', cid: m.cid, code }); gone(c); }, terminate() { this.close(1012); } };
    const c = { id, cid: m.cid, from: m.from, ws, name: m.name, seat: null, rtt: m.rtt || 80, seen: now(), op: 0 }, no = () => bus.send(m.from, { k: 'no', cid: m.cid }); await Promise.all(taking.values());
    const a = m.m; let ok = false; if (a.t === 'pair') { const o = waiting.get(a.w); ok = !!o && alive(o) && !o.seat && !o.link; } else if (a.t === 'join') ok = rooms.has(a.code); else if (a.t === 'resume') ok = tokens.has(a.token);
    if (!ok) return no(); remotes.set(id, c); pump(); bus.send(m.from, { k: 'ok', cid: m.cid });
    if (a.t === 'pair') start(waiting.get(a.w), c); else if (a.t === 'join') enter(c, a.code); else sitBack(c, a.token, a.quiet); return;
  }
  if (m.k === 'taken') { const r = rooms.get(m.code); if (r) usurped(r); return; }
  if (m.k === 'm') { const c = remotes.get(m.from + '|' + m.cid); if (c) { c.seen = now(); play(c, m.m); } return; }
  if (m.k === 'bye') { const c = remotes.get(m.from + '|' + m.cid); if (c) { if (m.leave) vacate(c); gone(c); } return; }
  const c = conns.get(m.cid); if (!c || !c.link) return;
  if (m.k === 'ok' || m.k === 'no') { if (m.k === 'ok') c.link.ok = true; c.link.done(m.k); } else if (m.k === 'd') { c.link.seen = now(); if (!c.link.token && m.d.startsWith('{"t":"match"')) c.link.token = JSON.parse(m.d).token; tx(c, m.d); }
  else if (m.k === 'shut') { c.link = null; c.ws.close(m.code, 'moved'); } else if (m.k === 'moved') { const to = c.link.to; c.link = null; await rejoin(c, m.token, to); }
}

// ------------------------------------------------------------ what players ask for
function vacate(c) {
  c.op++; if (waiting.delete(c.id) && bus) bus.unqueue(c.id); unlink(c, true);
  if (c.seat) { const s = c.seat; c.seat = null; s.c = null; s.room.leave(s.slot); if (s.room.phase === 'lobby' || s.room.phase === 'closed') { s.room.phase = 'closed'; if (rooms.has(s.room.code)) close(s.room); } }
}
function enter(c, k) { const r = rooms.get(k); if (!r || !r.isPrivate) return tx(c, { t: 'err', e: 'noroom', inst: INSTANCE }); if (c.seat?.room === r) return; if (r.players[1]) return tx(c, { t: 'err', e: 'full' }); if (!c.from) vacate(c); sit(r, 1, c); }
function sitBack(c, token, quiet) {
  const s = tokens.get(token); if (!s) { if (!quiet) tx(c, { t: 'err', e: 'noresume', inst: INSTANCE }); return false; } const o = s.c; s.c = c; c.seat = s; if (o && o !== c) { o.seat = null; o.ws.close(4001, 'moved'); }
  if (!quiet) tx(c, { t: 'resumed', slot: s.slot, code: s.room.code }); s.room.back(s.slot); return true;
}
async function resume(c, token, dead, quiet) {
  token = String(token || '').slice(0, 40); if (bus && !tokens.has(token)) { const k = await bus.codeOf(token).catch(() => null); if (k && !tokens.has(token)) { const r = await reach(c, k, { t: 'resume', token, quiet }, dead); if (r === 'ok') return true; } }
  return alive(c) && sitBack(c, token, quiet);
}
function find(c) { vacate(c); waiting.set(c.id, c); tx(c, { t: 'queued' }); return seek(c); }
async function seek(c) { // runs again every few seconds while waiting, so a lost queue entry never strands anyone
  if (c.seeking) return; c.seeking = true; const op = c.op, idle = () => c.op === op && alive(c) && !c.seat && !c.link && waiting.has(c.id);
  const alone = () => { for (const o of waiting.values()) if (o !== c && alive(o) && !o.seat && !o.link) return start(o, c); };
  try {
    if (!bus) return alone(); await bus.ready();
    for (let i = 0; i < 25 && idle(); i++) {
      const e = await bus.pair(c.id); if (!idle()) { if (e) bus.requeue(e); else if (!waiting.has(c.id)) bus.unqueue(c.id); return; } if (!e) return;
      const [inst, id] = e.split('|'), o = waiting.get(id); if (inst === INSTANCE) { if (o && o !== c && alive(o) && !o.seat && !o.link) return start(o, c); continue; }
      if ((await link(c, inst, { t: 'pair', w: id })) === 'ok') { if (c.op === op) waiting.delete(c.id); return; }
    }
  } catch (e) { warn(e); if (idle()) alone(); } finally { c.seeking = false; if (c.op !== op && waiting.has(c.id)) setTimeout(seek, 50, c); }
}
function play(c, m) {
  switch (m.t) {
    case 'ping': return tx(c, { t: 'pong', c: m.c, now: now(), online: count(), q: waiting.size });
    case 'sp': if (m.i === c.sp) { c.rtt = c.rtt * 0.6 + (now() - c.sp) * 1000 * 0.4; c.sp = null; if (c.seat) c.seat.room.players[c.seat.slot].rtt = c.rtt; } return;
    default: if (c.seat && !c.seat.room.unsure) c.seat.room.msg(c.seat.slot, m);
  }
}
function gone(c) { if (c.ws.readyState === 1 && c.from) c.ws.readyState = 3; (c.from ? remotes : conns).delete(c.id); c.op++; if (waiting.delete(c.id) && bus) bus.unqueue(c.id); unlink(c); const s = c.seat; c.seat = null; if (s && s.c === c) { s.c = null; s.room.offline(s.slot); } if (bus) setImmediate(() => { for (const r of [...rooms.values()]) home(r); }); }

export function attach(ws) {
  const c = { id: randomUUID().slice(0, 12), ws, name: 'Player', seat: null, rtt: 80, seen: now(), budget: 90, at: now(), op: 0 }; conns.set(c.id, c); pump();
  tx(c, { t: 'hi', now: now(), inst: INSTANCE, online: count(), shared: !!bus });
  ws.on('message', (data, bin) => {
    const t = now(); c.seen = t; c.budget = Math.min(90, c.budget + (t - c.at) * 60) - 1; c.at = t; if (c.budget < 0) { if (c.budget < -200) ws.close(1008, 'rate'); return; }
    if (bin || data.length > 4096) return; let m; try { m = JSON.parse(data); } catch { return; } if (!m || typeof m !== 'object' || Array.isArray(m)) return;
    const fail = e => { warn(e); tx(c, { t: 'err', e: m.t === 'join' ? 'noroom' : 'noresume', inst: INSTANCE }); };
    switch (m.t) {
      case 'name': c.name = cleanName(m.name); return;
      case 'queue': c.name = cleanName(m.name); find(c); return;
      case 'cancel': return vacate(c);
      case 'create': { vacate(c); c.name = cleanName(m.name); const r = make(code(), true); sit(r, 0, c); publish(r); return tx(c, { t: 'room', code: r.code }); }
      case 'join': { const k = String(m.code || '').toUpperCase().slice(0, 5); if (c.seat?.room.code === k) return; c.name = cleanName(m.name); if (rooms.has(k) || !bus) return enter(c, k); vacate(c); const op = c.op; reach(c, k, { t: 'join', code: k }).then(r => { if (r !== 'ok' && c.op === op) enter(c, k); }, fail); return; }
      case 'resume': if (c.busy) return; c.busy = true; resume(c, m.token).catch(fail).finally(() => { c.busy = false; }); return;
      default: if (c.link) bus.send(c.link.to, { k: 'm', from: INSTANCE, cid: c.id, m }); else play(c, m);
    }
  });
  ws.on('close', () => gone(c));
  ws.on('error', () => {});
}
export const stats = () => ({ inst: INSTANCE, conns: conns.size, rooms: rooms.size, queue: waiting.size, shared: !!bus });
