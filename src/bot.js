// Practice opponent. Uses only the messages a human opponent would receive.
import { HAIR, PATTERNS, SHOOTERS, KEEPERS, byId } from '../shared/roster.js';
import { AIM, CHARGE } from '../shared/sim.js';
const pick = a => a[Math.floor(Math.random() * a.length)], shuffle = a => a.map(v => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(v => v[1]);
export class Bot {
  constructor(send, now, level) { this.send = send; this.now = now; this.level = level; this.q = []; }
  at(t, f) { this.q.push([t, f]); }
  tick() { const n = this.now(); const d = this.q.filter(e => e[0] <= n); if (d.length) { this.q = this.q.filter(e => e[0] > n); d.forEach(e => e[1]()); } }
  on(m) {
    const n = this.now(), L = this.level; if (m.t === 'state') { this.st = m; this.q = [];
      if (m.phase === 'select') { const c = pick([['#6a1fb0', '#f2f2f2', '#6a1fb0'], ['#0c7c59', '#ffffff', '#ffffff'], ['#101317', '#e0a92e', '#101317'], ['#e4572e', '#16202f', '#16202f']]); this.at(n + 1.5, () => this.send({ t: 'team', team: { name: pick(['Rovers', 'Meteors', 'Union 07', 'Harbour']), shooters: shuffle(SHOOTERS.map(s => s.id)).slice(0, 3), keeper: pick(KEEPERS).id, kit: { a: c[0], b: c[1], shorts: c[2], socks: c[0], pattern: pick(PATTERNS), boots: pick(['#ffe14d', '#ff4d6d', '#f5f5f5']), gk: pick(['#e84393', '#2ec4d6', '#f4d35e']), gk2: '#1b1f2a', gloves: '#ffffff' } } })); }
      if (m.phase === 'intro') this.at(n + 0.4, () => this.send({ t: 'skip' })); if (m.phase === 'end') this.at(n + 2.2, () => this.send({ t: 'again' })); }
    const shoot = this.st?.shooter === 1;
    if (m.t === 'aim' && shoot) {
      const t0 = n + 1.3 + Math.random() * 2, p = byId[this.st.cur.sh], s = Math.random() < 0.5 ? -1 : 1, mid = Math.random() < 0.1, type = Math.random() < 0.45 ? 'normal' : p.curve > p.power ? 'curve' : 'power', hi = Math.random() < 0.38; const ax = mid ? 0 : s * (2.35 + Math.random() * 0.85 + (L === 2 ? 0.15 : 0)), ay = hi ? 1.5 + Math.random() * 0.6 : 0.2 + Math.random() * 0.5, pw = CHARGE.SWEET[0] + (L ? 0.04 : -0.05) + Math.random() * [0.36, 0.24, 0.17][L];
      for (let i = 0; i < 4; i++) this.at(n + 0.4 + i * 0.5, () => {}); this.at(t0, () => this.send({ t: 'charge', seq: m.seq })); this.at(t0 + pw * CHARGE.FULL, () => this.send({ t: 'shoot', seq: m.seq, type, ax: Math.max(-AIM.X, Math.min(AIM.X, ax)), ay, power: pw, bend: type === 'curve' ? -Math.sign(ax || 1) * 0.8 : 0 }));
    }
    if (m.t === 'aim' && !shoot) for (let i = 0; i < 6; i++) this.at(n + i * 1.1, () => this.send({ t: 'move', x: pick([-1, 0, 0, 1]) * 0.5 }));
    if (m.t === 'runup' && !shoot) { this.dir = pick([-1, 1, -1, 1, 0]); this.high = Math.random() < 0.35; this.seq = m.seq; const early = [0.14, 0.06, 0.0][L]; this.at(m.strike + early + (Math.random() - 0.5) * 0.14, () => { const dx = this.dir, up = this.high ? 1 : Math.random() < 0.6 ? -1 : 0; this.send({ t: 'dive', seq: m.seq, dx: dx ? dx * (up ? 0.74 : 0.9) : 0, dy: up * 0.67, grab: Math.random() < 0.55, at: this.now() }); }); }
    if (m.t === 'tell' && !shoot && Math.random() < [0.3, 0.52, 0.72][L]) { this.dir = m.dir; if (Math.random() < 0.6) this.high = m.high; }
    if (m.t === 'runup' && shoot) this.at(n + 9, () => this.send({ t: 'skip' })); if (m.t === 'result') this.at(m.strike + m.tArr + 2.6, () => this.send({ t: 'skip' }));
    if (m.t === 'result' && Math.random() < 0.25) this.at(n + 2.5, () => this.send({ t: 'emote', i: m.outcome === 'goal' ? 0 : 3 }));
  }
}
export { HAIR };
