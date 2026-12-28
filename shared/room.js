// Authoritative match. Transport-agnostic: the online server and the offline practice mode both run it.
// Clients only ever send intentions; every phase, trajectory, save and score is decided here.
import { awayKit, byId, cleanTeam } from './roster.js';
import { AIM, CHARGE, RUNUP, SHOTS, VIEW_DELAY, clamp, flight, launch, makeDive, powerAt, rng } from './sim.js';

export const ROUNDS = 5;
export const T = { SELECT: 90, INTRO: 9, SETUP: 3.4, AIM: 12, REACT_GOAL: 9.2, REACT: 8.2, GRACE: 30, REMATCH: 60 };
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function decide(hist) { // hist[slot] = [true|false,...]; returns winner slot or -1
  const [a, b] = hist, n = Math.min(a.length, b.length), g = h => h.slice(0, n).filter(Boolean).length;
  if (a.length !== b.length || n < ROUNDS) return -1;            // both must have had the same number of kicks
  const d = g(a) - g(b); return d > 0 ? 0 : d < 0 ? 1 : -1;      // level => sudden death continues
}

export class Room {
  constructor({ code, isPrivate = false, send, now, onEmpty = () => {}, random = Math.random }) {
    Object.assign(this, { code, isPrivate, sendTo: send, now, onEmpty, random });
    this.players = [null, null]; this.phase = 'lobby'; this.seq = 0; this.deadline = Infinity; this.created = now(); this.reset();
  }
  reset() { this.hist = [[], []]; this.kick = 0; this.first = this.random() < 0.5 ? 0 : 1; this.log = []; this.winner = -1; this.cur = null; this.paused = null; }
  get shooter() { return (this.kick + this.first) % 2; }
  get round() { return Math.floor(this.kick / 2) + 1; }
  get sudden() { return this.round > ROUNDS; }
  score() { return this.hist.map(h => h.filter(Boolean).length); }
  all(m) { this.sendTo(0, m); this.sendTo(1, m); }
  // ------------------------------------------------------------ membership
  join(slot, p) { this.players[slot] = { ...p, online: true, team: null, ready: false, rtt: p.rtt ?? 80, again: false }; if (this.players[0] && this.players[1] && this.phase === 'lobby') this.toSelect(); }
  toSelect() { this.phase = 'select'; this.deadline = this.now() + T.SELECT; this.players.forEach(p => { p.ready = false; p.again = false; }); this.all(this.state()); }
  offline(slot) {
    const p = this.players[slot]; if (!p || !p.online) return; p.online = false; p.lost = this.now();
    this.sendTo(1 - slot, { t: 'peer', on: false, grace: T.GRACE });
    if (!this.players.some(q => q && q.online)) p.allGone = this.now();
  }
  back(slot) { const p = this.players[slot]; if (!p) return; const was = p.online; p.online = true; p.lost = 0; p.left = false; if (!was) this.sendTo(1 - slot, { t: 'peer', on: true }); this.sendTo(slot, this.state()); }
  leave(slot) {
    const p = this.players[slot]; if (!p) return;
    if (['lobby', 'end'].includes(this.phase)) { this.sendTo(1 - slot, { t: 'gone' }); this.phase = 'closed'; this.onEmpty(this); return; }
    this.finish(1 - slot, 'left'); p.online = false; p.left = true;
  }
  // ------------------------------------------------------------ snapshots
  state() {
    const c = this.cur;
    return { t: 'state', phase: this.phase, now: this.now(), deadline: this.deadline === Infinity ? null : this.deadline, seq: this.seq, code: this.code, priv: this.isPrivate, first: this.first, kick: this.kick, round: this.round, sudden: this.sudden, shooter: this.shooter, hist: this.hist, score: this.score(), winner: this.winner, why: this.why,
      players: this.players.map(p => p && { user: p.user, online: p.online, ready: p.ready, team: p.team, again: p.again }),
      cur: c && { sh: c.sh, gk: c.gk, start: c.start, kx: c.kx, strike: c.strike ?? null, result: c.result ? this.resultMsg() : null } };
  }
  // ------------------------------------------------------------ input
  msg(slot, m) {
    const p = this.players[slot]; if (!p || !m || typeof m !== 'object') return; const now = this.now();
    switch (m.t) {
      case 'team': if (this.phase === 'select' && !p.ready) { p.team = cleanTeam({ ...m.team, user: p.user }, slot); p.ready = true; this.all({ t: 'ready', slot, team: p.team }); if (this.players.every(q => q.ready)) this.toIntro(); } break;
      case 'skip': if (this.phase === 'intro' || (this.phase === 'react' && now > this.cur.tEnd)) { p.skip = this.seq + ':' + this.phase; if (this.players.every(q => q.skip === p.skip || !q.online)) this.deadline = Math.min(this.deadline, now + 0.15); } break;
      case 'move': if (this.cur && slot !== this.shooter && ['setup', 'aim', 'runup'].includes(this.phase)) this.cur.axis = clamp(num(m.x), -1, 1); break;
      case 'charge': if (this.phase === 'aim' && slot === this.shooter && !this.cur.charge && m.seq === this.seq) { this.cur.charge = now; this.sendTo(1 - slot, { t: 'charging' }); } break;
      case 'shoot': this.shoot(slot, m, now); break;
      case 'bend': if (this.phase === 'runup' && slot === this.shooter && m.seq === this.seq && now < this.cur.strike - 0.25) this.cur.req.bend = clamp(num(m.v), -1, 1); break;
      case 'dive': this.dive(slot, m, now); break;
      case 'again': if (this.phase === 'end') { p.again = true; this.all({ t: 'again', slot }); if (this.players.every(q => q.again && q.online)) { this.reset(); this.toSelect(); } } break;
      case 'emote': if (now - (p.em ?? -9) > 1.5 && [0, 1, 2, 3, 4, 5].includes(m.i)) { p.em = now; this.all({ t: 'emote', slot, i: m.i }); } break;
      case 'leave': this.leave(slot); break;
    }
  }
  shoot(slot, m, now) {
    const c = this.cur; if (this.phase !== 'aim' || slot !== this.shooter || c.req || m.seq !== this.seq) return; // one shot per kick, only by the shooter, only now
    const p = this.players[slot], held = c.charge ? now - c.charge : 0; let power = clamp(num(m.power), 0.12, 1.12);
    const seen = powerAt(held), slack = 0.16 + Math.min(0.2, p.rtt / 1000); if (Math.abs(seen - power) > slack) power = clamp(power, seen - slack, seen + slack); // meter is checked against our own clock
    this.release({ type: SHOTS.includes(m.type) ? m.type : 'normal', ax: clamp(num(m.ax), -AIM.X, AIM.X), ay: clamp(num(m.ay), AIM.Y0, AIM.Y1), power: clamp(power, 0.12, 1.12), bend: clamp(num(m.bend), -1, 1) }, now);
  }
  release(req, now) {
    const c = this.cur; c.req = req; c.strike = now + RUNUP[byId[c.sh].kick] + 0.12; this.phase = 'runup'; this.deadline = c.strike; c.told = false;
    this.all({ t: 'runup', seq: this.seq, strike: c.strike, now });          // no aim, power or type in here: the keeper must read the body
  }
  dive(slot, m, now) {
    const c = this.cur; if (!c || slot === this.shooter || c.dive || c.result || m.seq !== this.seq || !['runup', 'flight'].includes(this.phase)) return;
    const p = this.players[slot], back = VIEW_DELAY + Math.min(0.25, p.rtt / 1000) + 0.06;
    const at = clamp(num(m.at) || now, now - back, now);                      // lag compensation, bounded by measured latency
    const cmd = { dx: clamp(num(m.dx), -1, 1), dy: clamp(num(m.dy), -1, 1), grab: !!m.grab, t: Math.max(-0.22, at - c.strike) };
    c.dive = makeDive(cmd, c.kx, byId[c.gk]); this.all({ t: 'dive', seq: this.seq, dive: c.dive });
    if (this.phase === 'flight') this.resolve(now);
  }
  // ------------------------------------------------------------ flow
  toIntro() { this.players[1].team = awayKit(this.players[0].team, this.players[1].team); this.phase = 'intro'; this.deadline = this.now() + T.INTRO; this.all(this.state()); }
  toSetup() {
    const s = this.shooter, now = this.now(); this.seq++; this.phase = 'setup'; this.deadline = now + T.SETUP;
    const st = this.players[s].team, kt = this.players[1 - s].team;
    this.cur = { sh: st.shooters[this.hist[s].length % 3], gk: kt.keeper, start: now, kx: 0, axis: 0, seed: (this.random() * 4294967295) >>> 0 }; this.all(this.state());
  }
  strike(now) {
    const c = this.cur, s = byId[c.sh]; c.shot = launch(c.req, s, c.seed); c.free = flight(c.shot, null, 99, byId[c.gk], 1.6); this.phase = 'flight';
    this.deadline = c.strike + c.free.tArr + VIEW_DELAY + 0.06 + Math.min(0.25, this.players[1 - this.shooter].rtt / 1000);
    this.all({ t: 'strike', seq: this.seq, strike: c.strike, path: c.free.path, tArr: c.free.tArr, speed: c.shot.speed, type: c.req.type, kx: c.kx, now });
    if (c.dive) this.resolve(now);
  }
  resolve(now) {
    const c = this.cur, s = this.shooter; if (c.result) return;               // scored exactly once
    c.result = flight(c.shot, c.dive ?? null, c.kx, byId[c.gk]); const goal = c.result.outcome === 'goal';
    this.hist[s].push(goal); this.log.push({ round: this.round, slot: s, sh: c.sh, gk: c.gk, out: c.result.outcome, v: Math.round(c.shot.speed * 3.6) });
    this.winner = decide(this.hist); c.tEnd = c.strike + c.result.tArr + 1.3; this.phase = 'react'; this.deadline = c.strike + c.result.tArr + (goal ? T.REACT_GOAL : T.REACT);
    this.all(this.resultMsg());
  }
  resultMsg() { const c = this.cur, r = c.result; return { t: 'result', seq: this.seq, strike: c.strike, outcome: r.outcome, path: r.path, ev: r.ev, tArr: r.tArr, held: r.held, con: r.con, dive: c.dive ?? null, kx: c.kx, speed: c.shot.speed, type: c.req.type, score: this.score(), hist: this.hist, winner: this.winner, slot: this.shooter, until: this.deadline, now: this.now() }; }
  next() {
    if (this.winner >= 0) return this.finish(this.winner, 'score');
    this.kick++; this.toSetup();
  }
  finish(w, why) { this.phase = 'end'; this.winner = w; this.why = why; this.deadline = this.now() + T.REMATCH; this.players.forEach(p => { p.again = false; }); this.all({ ...this.state(), log: this.log }); }
  tick() {
    const now = this.now(), dt = clamp(now - (this.last ?? now), 0, 0.2); this.last = now; if (this.phase === 'closed') return;
    // disconnections: hold the clock while nobody can lose anything, forfeit after the grace period
    const lost = this.players.findIndex(p => p && !p.online && !p.left);
    if (lost >= 0 && this.phase !== 'lobby') {
      const p = this.players[lost], o = this.players[1 - lost];
      if (now - p.lost > T.GRACE) { if (this.phase === 'end' || !o?.online) { this.phase = 'closed'; this.sendTo(1 - lost, { t: 'gone' }); return this.onEmpty(this); } p.left = true; return this.finish(1 - lost, 'disconnect'); }
      if (['select', 'setup', 'aim', 'intro'].includes(this.phase) && this.deadline !== Infinity) { this.deadline += dt; if (this.cur?.charge) this.cur.charge += dt; if (now - (this.heldAt ?? 0) > 1) { this.heldAt = now; this.all({ t: 'clock', deadline: this.deadline, now }); } return; }
    }
    if (this.phase === 'lobby') { if (now - this.created > 900 || (this.players[0] && !this.players[0].online && now - this.players[0].lost > T.GRACE)) { this.phase = 'closed'; this.onEmpty(this); } return; }
    const c = this.cur;
    if (c && ['setup', 'aim', 'runup'].includes(this.phase) && !c.dive) {
      c.kx = clamp(c.kx + c.axis * 1.7 * dt, -1.1, 1.1); if (c.kx !== c.sent && now - (c.sentAt ?? 0) > 0.045) { c.sent = c.kx; c.sentAt = now; this.all({ t: 'gk', x: +c.kx.toFixed(3), at: now }); }
    }
    if (this.phase === 'runup' && !c.told && now >= c.strike - 0.62) { // the body language both players see; composed shooters hide it better
      c.told = true; const r = rng(c.seed ^ 77), truth = Math.abs(c.req.ax) < 0.9 ? 0 : Math.sign(c.req.ax), honest = r() < 0.92 - clamp((byId[c.sh].composure - 70) / 30, 0, 1) * 0.3;
      this.all({ t: 'tell', seq: this.seq, dir: honest ? truth : [-1, 0, 1][Math.floor(r() * 3)], high: honest && c.req.ay > 1.35 });
    }
    if (now < this.deadline) return;
    switch (this.phase) {
      case 'select': this.players.forEach((p, i) => { if (!p.ready) { p.team = cleanTeam({ user: p.user }, i); p.ready = true; this.all({ t: 'ready', slot: i, team: p.team }); } }); this.toIntro(); break;
      case 'intro': this.toSetup(); break;
      case 'setup': this.phase = 'aim'; this.deadline = now + T.AIM; this.all({ t: 'aim', seq: this.seq, deadline: this.deadline, now }); break;
      case 'aim': { const h = c.charge ? powerAt(now - c.charge) : 0.5; this.release({ type: 'normal', ax: (this.random() * 2 - 1) * 1.6, ay: 0.7, power: h, bend: 0 }, now); break; } // hesitated too long: scuffed shot
      case 'runup': this.strike(now); break;
      case 'flight': this.resolve(now); break;
      case 'react': this.next(); break;
      case 'end': this.phase = 'closed'; this.all({ t: 'gone' }); this.onEmpty(this); break;
    }
  }
}
export { CHARGE };
