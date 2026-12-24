// Checks a running server over real sockets: node tools/live-check.mjs wss://host/api/ws [seconds]
// Plays private matches with scripted clients, drops one socket, hands both over like the game does, compares every result.
import WebSocket from 'ws';
const url = process.argv[2], max = +(process.argv[3] || 60), T0 = Date.now(), sleep = ms => new Promise(r => setTimeout(r, ms)), el = () => ((Date.now() - T0) / 1000).toFixed(1) + 's', log = (...a) => console.log(el(), ...a);
const open = () => new Promise((res, rej) => { const ws = new WebSocket(url), to = setTimeout(() => { ws.terminate(); rej(Error('timeout')); }, 9000); ws.on('error', e => { clearTimeout(to); rej(e); }); ws.on('message', function f(d) { const m = JSON.parse(d); if (m.t === 'hi') { ws.off('message', f); clearTimeout(to); ws.inst = m.inst; ws.born = Date.now(); res(ws); } }); });
class P {
  constructor(n) { this.n = n; this.res = new Map(); this.ends = 0; this.closes = []; this.tries = []; this.rtts = []; }
  use(ws) { const old = this.ws; this.ws = ws; if (old && old !== ws) { old.removeAllListeners('close'); old.close(); } ws.on('message', d => this.on(JSON.parse(d), ws)); ws.on('close', c => { if (this.ws !== ws) return; this.closes.push([c, Math.round((Date.now() - ws.born) / 1000)]); log(this.n, 'socket closed', c, 'after', Math.round((Date.now() - ws.born) / 1000) + 's'); if (!this.done) this.back(); }); }
  send(m) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  async back() { const t = Date.now(); for (let i = 1; Date.now() - t < 32000; i++) { if (await this.resume()) { this.tries.push(i); log(this.n, 'resumed, try', i, (Date.now() - t) + 'ms'); return; } await sleep(300); } this.lost = true; log(this.n, 'SEAT LOST'); }
  async resume() { let ws; try { ws = await open(); } catch { return false; } return new Promise(r => { ws.once('message', d => { const m = JSON.parse(d); if (m.t === 'resumed') { this.use(ws); r(true); } else { ws.close(); r(false); } }); ws.send(JSON.stringify({ t: 'resume', token: this.token })); }); }
  on(m, ws) {
    if (m.t === 'sp') return ws.send(JSON.stringify(m)); if (m.t === 'pong') return void this.rtts.push(Date.now() - m.c);
    if (m.t === 'match') { this.slot = m.slot; this.token = m.token; } if (m.t === 'state') { this.st = m; if (m.phase === 'select') this.send({ t: 'team', team: {} }); if (m.phase === 'intro') this.send({ t: 'skip' }); if (m.phase === 'end') { this.ends++; this.last = [m.winner, m.score]; this.send({ t: 'again' }); } }
    if (m.t === 'aim' && this.st.shooter === this.slot) { this.send({ t: 'charge', seq: m.seq }); setTimeout(() => { for (let i = 0; i < 3; i++) this.send({ t: 'shoot', seq: m.seq, ax: this.slot ? 9 : 2, ay: 1, power: 0.6, type: 'normal' }); }, 500); }
    if (m.t === 'result') { const k = this.ends + ':' + m.seq, v = JSON.stringify([m.outcome, m.score, m.path]); if (this.res.has(k) && this.res.get(k) !== v) this.bad = k; this.res.set(k, v); const wait = Math.max(0, (m.strike + m.tArr) * 1000 + 3500 - Date.now()); for (let i = 0; i < 5; i++) setTimeout(() => this.send({ t: 'skip' }), wait + i * 700); }
  }
}
const seen = {}; await Promise.all(Array.from({ length: 30 }, async () => { const w = await open(); seen[w.inst] = (seen[w.inst] || 0) + 1; await sleep(1500); w.close(); })); log('30 sockets at once, by instance', seen);
const q1 = new P('q1'), q2 = new P('q2'); q1.done = q2.done = true; for (const q of [q1, q2]) { q.use(await open()); q.send({ t: 'queue', name: q.n }); } await sleep(1500); log('matchmaking', q1.token && q2.token ? 'paired' : 'NOT paired', q1.ws.inst, q2.ws.inst); q1.ws.close(); q2.ws.close();
const a = new P('A'), b = new P('B'); a.use(await open()); let code; a.ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'room') code = m.code; }); a.send({ t: 'create', name: 'A' }); while (!code) await sleep(20);
for (let i = 1; !b.token && i <= 12; i++) { b.use(await open()); b.send({ t: 'join', code, name: 'B' }); await sleep(600); if (b.token) log('joined room, try', i); else { b.ws.removeAllListeners('close'); b.ws.close(); } }
if (!b.token) { log('JOIN FAILED'); process.exit(1); }
let dropped = false, tick = setInterval(() => { for (const p of [a, b]) p.send({ t: 'ping', c: Date.now() }); }, 1000);
while ((Date.now() - T0) / 1000 < max && !a.lost && !b.lost) { await sleep(500); if (a.res.size === 1 && !dropped) { dropped = true; log('dropping B'); b.ws.terminate(); } for (const p of [a, b]) if (Date.now() - p.ws.born > 200e3 && !p.busy) { p.busy = true; const ok = await p.resume(); log(p.n, 'handover at 200s', ok ? 'ok' : 'missed'); if (ok) p.busy = false; else setTimeout(() => { p.busy = false; }, 5000); } }
clearInterval(tick); a.done = b.done = true; const both = [...a.res.keys()].filter(k => b.res.has(k)), diff = both.filter(k => a.res.get(k) !== b.res.get(k)), md = p => p.rtts.sort((x, y) => x - y)[p.rtts.length >> 1];
log('kicks seen by A', a.res.size, 'B', b.res.size, 'both', both.length, 'different', diff.length, 'repeats changed', a.bad || b.bad || 'none', '| matches finished', a.ends, b.ends, 'last', JSON.stringify(a.last), JSON.stringify(b.last), '| rtt ms', md(a), md(b), '| lost', !!a.lost, !!b.lost); process.exit(diff.length || a.lost || b.lost ? 1 : 0);
