// Sessions: online (WebSocket with resume) and local practice (same Room class, in this tab).
import { Room } from '../shared/room.js';
import { Bot } from './bot.js';
const perf = () => performance.timeOrigin / 1000 + performance.now() / 1000;
export const saved = { get: () => { try { const s = JSON.parse(sessionStorage.getItem('pc-seat')); return s && Date.now() - s.at < 45e3 ? s : null; } catch { return null; } }, set(s) { try { s ? sessionStorage.setItem('pc-seat', JSON.stringify({ ...s, at: Date.now() })) : sessionStorage.removeItem('pc-seat'); } catch {} } };

export class Online {
  constructor(on) { this.on = on; this.off = 0; this.rtt = 0.08; this.samples = []; this.token = null; this.dead = false; this.tries = 0; this.url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/ws'; this.status = 'idle'; this.timer = setInterval(() => this.beat(), 1000); this.wake = () => { if (!document.hidden) this.beat(true); }; document.addEventListener('visibilitychange', this.wake); addEventListener('online', this.wake); }
  now() { return perf() + this.off; }
  open() { // resolves with a socket that has said hello
    return new Promise((res, rej) => { const ws = new WebSocket(this.url), to = setTimeout(() => { ws.close(); rej(Error('timeout')); }, 9000); ws.born = perf(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.t === 'hi') { clearTimeout(to); ws.inst = m.inst; this.shared = m.shared; this.off = this.samples.length ? this.off : m.now - perf(); this.on({ t: 'online', n: m.online }); res(ws); } }; ws.onerror = ws.onclose = () => { clearTimeout(to); rej(Error('closed')); }; });
  }
  use(ws) { const old = this.ws; this.ws = ws; if (old && old !== ws) { old.onclose = old.onmessage = null; old.close(); } this.last = perf(); ws.onmessage = e => this.recv(ws, e.data); ws.onclose = () => { if (this.ws === ws && !this.busy) this.lost(); }; ws.onerror = null; for (let i = 0; i < 5; i++) setTimeout(() => this.ping(), i * 90); }
  async connect() { this.use(await this.open()); this.status = 'open'; }
  recv(ws, d) {
    this.last = perf(); const m = JSON.parse(d); if (m.t === 'sp') return ws.send(d);
    if (m.t === 'pong') { const n = perf(), r = n - m.c; this.samples.push([r, m.now + r / 2 - n]); if (this.samples.length > 12) this.samples.shift(); const b = [...this.samples].sort((a, c) => a[0] - c[0]); this.rtt = b[Math.floor(b.length / 2)][0]; const o = b[0][1]; this.off = Math.abs(o - this.off) > 0.25 || this.samples.length < 6 ? o : this.off + (o - this.off) * 0.2; return this.on({ t: 'online', n: m.online }); }
    if (m.t === 'match') { this.token = m.token; saved.set({ token: m.token, slot: m.slot }); } if (m.t === 'gone' || (m.t === 'state' && m.phase === 'closed')) { this.token = null; saved.set(null); }
    this.on(m);
  }
  ping() { this.raw({ t: 'ping', c: perf() }); }
  raw(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  send(m) { this.raw(m); }
  beat(force) { if (this.dead || !this.ws) return; if (this.token) saved.set({ token: this.token, slot: this.slot }); if (this.ws.readyState === 1) { this.ping(); if (perf() - this.last > (force ? 4 : 7)) { this.ws.onclose = null; this.ws.close(); this.lost(); } } }
  async lost() { if (this.dead || this.status === 'retry') return; if (!this.token) { this.on({ t: 'dropped' }); return; } this.status = 'retry'; this.on({ t: 'link', ok: false }); const until = perf() + 32; let n = 0; while (!this.dead && perf() < until) { if (await this.tryResume()) { this.status = 'open'; this.on({ t: 'link', ok: true }); return; } await new Promise(r => setTimeout(r, Math.min(2500, 250 * 1.6 ** n++))); } if (!this.dead) { this.token = null; saved.set(null); this.on({ t: 'lostmatch' }); } }
  async tryResume() { // a second connection takes over the seat; the old one keeps running until it succeeds
    let ws; try { ws = await this.open(); } catch { return false; }
    return new Promise(res => { const to = setTimeout(() => { ws.close(); res(false); }, 5000), q = []; ws.onmessage = e => { const m = JSON.parse(e.data); if (m.t === 'resumed') { clearTimeout(to); this.slot = m.slot; this.on(m); this.use(ws); res(true); } else if (m.t === 'err') { clearTimeout(to); ws.onclose = null; ws.close(); res(false); } else q.push(m); }; ws.onclose = () => { clearTimeout(to); res(false); }; ws.send(JSON.stringify({ t: 'resume', token: this.token })); });
  }
  refresh(max = 200) { if (this.token && this.status === 'open' && perf() - this.ws.born > max && !this.busy) { this.busy = true; this.tryResume().finally(() => { this.busy = false; if (this.ws.readyState > 1) this.lost(); }); } } // hosts cap how long one connection may live: hand over between kicks
  close(leave = true) { this.dead = true; clearInterval(this.timer); document.removeEventListener('visibilitychange', this.wake); removeEventListener('online', this.wake); if (leave && this.token) this.raw({ t: 'leave' }); saved.set(null); if (this.ws) { this.ws.onclose = null; this.ws.close(); } }
}

export class Local { // practice against the computer: identical rules, no network
  constructor(on, { name, level = 1, clock }) {
    this.on = on; this.clock = clock || perf; this.rtt = 0; this.token = null; this.slot = 0; this.local = true; const bot = this.bot = new Bot(m => this.room.msg(1, m), () => this.now(), level);
    this.room = new Room({ code: 'LOCAL', now: () => this.now(), send: (s, m) => { const c = JSON.parse(JSON.stringify(m)); (s ? () => bot.on(c) : () => on(c))(); } }); this.timer = setInterval(() => this.tick(), 1000 / 60); this.name = name;
  }
  start() { this.on({ t: 'match', slot: 0, code: 'LOCAL' }); this.room.join(0, { user: this.name, rtt: 0 }); this.room.join(1, { user: 'CPU ' + ['Rookie', 'Pro', 'Legend'][this.bot.level], rtt: 0 }); }
  now() { return this.clock(); }
  tick() { if (this.paused) return; this.room.tick(); this.bot.tick(); }
  send(m) { this.room.msg(0, m); }
  refresh() {}
  close() { clearInterval(this.timer); this.room.phase = 'closed'; }
}
