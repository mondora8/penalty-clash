// Turns server messages into pictures, sound and HUD, and player intent into messages.
import * as THREE from 'three';
import { byId } from '../shared/roster.js';
import { AIM, CHARGE, G, RUNUP, VIEW_DELAY, clamp, lerp, makeDive, powerAt } from '../shared/sim.js';
const TYPES = ['normal', 'power', 'curve'];
export class Match {
  constructor(world, audio, input, ui, session, opts) { Object.assign(this, { w: world, a: audio, inp: input, ui, s: session, opts }); this.me = 0; this.phase = 'lobby'; this.q = []; this.type = 0; this.shown = [0, 0]; this.hist = [[], []]; this.aim = { x: 0, y: 1.1 }; this.kx = 0; this.ray = new THREE.Raycaster(); this.v2 = new THREE.Vector2(); world.on = (k, d) => this.event(k, d); input.on = (k, d) => this.intent(k, d); this.log = []; }
  now() { return this.s.now(); }
  vt() { return this.now() - VIEW_DELAY; }
  get shooting() { return this.st?.shooter === this.me; }
  names() { return this.st.players.map(p => p?.user || '…'); }
  // ------------------------------------------------------------ incoming
  recv(m) { if (this.busy) return this.q.push(m); this.handle(m); }
  drain() { while (!this.busy && this.q.length) this.handle(this.q.shift()); }
  handle(m) {
    const w = this.w, ui = this.ui; switch (m.t) {
      case 'match': this.me = m.slot; this.code = m.code; break;
      case 'resumed': this.me = m.slot; break;
      case 'state': this.state(m); break;
      case 'ready': if (this.st) { this.st.players[m.slot].team = m.team; this.st.players[m.slot].ready = true; ui.ready(m.slot === this.me); } break;
      case 'aim': this.phase = 'aim'; this.seq = m.seq; this.deadline = m.deadline; this.a.whistle(0.35); this.a.level(0.12, 1.2); this.role(); if (this.shooting) { this.sent = false; this.charge = null; } break;
      case 'clock': this.deadline = m.deadline; if (this.st) this.st.deadline = m.deadline; break;
      case 'charging': this.oppCharge = true; ui.note('They are charging the shot'); break;
      case 'runup': this.phase = 'runup'; this.strike = m.strike; w.runup(m.strike); ui.phase('runup', this.shooting); for (let i = 0; i < 3; i++) this.a.heart(i * 0.55); break;
      case 'gk': w.gkMove(m.x, m.at); if (!this.shooting) { this.srvKx = m.x; if (!this.inp.x) this.kx += (m.x - this.kx) * 0.12; } break;
      case 'tell': w.tell(m); break;
      case 'strike': this.phase = 'flight'; this.strike = m.strike; w.strike(m); break;
      case 'dive': w.dive(m.dive); break;
      case 'result': this.phase = 'react'; this.res = m; this.log.push({ slot: m.slot, out: m.outcome }); w.result(m); break;
      case 'peer': ui.peer(m.on, m.grace); break;
      case 'again': ui.again(m.slot === this.me); break;
      case 'emote': ui.emote(m.i, m.slot === this.me); break;
    }
  }
  async state(m) {
    const was = this.phase; this.st = m; this.phase = m.phase; this.deadline = m.deadline; const w = this.w, ui = this.ui;
    if (['select', 'lobby'].includes(m.phase)) { this.loaded = null; this.shown = [0, 0]; this.hist = [[], []]; this.log = []; if (m.phase === 'select') { w.unload(); ui.select(m, this.me); } return; }
    const key = JSON.stringify(m.players.map(p => p.team)); if (this.loaded !== key) { this.busy = true; ui.loading(true); await w.setTeams(m.players.map(p => p.team), p => ui.loading(true, p)); this.loaded = key; this.busy = false; ui.loading(false); }
    if (m.phase === 'intro') { const t = Math.max(this.vt(), m.deadline - 9); w.intro(t, Math.max(3, m.deadline - t)); ui.intro(m, this.me); this.a.music(null); this.a.level(0.4); this.a.chant(); }
    else if (m.phase === 'end') { this.deadline = m.deadline; this.syncScore(m); this.log = m.log || this.log; w.victory(m.winner, this.vt()); ui.end(m, this.me, this.log); this.a.crowd('goal'); this.a.whistle(0.25); this.a.whistle(0.25, 0.35); this.a.whistle(0.8, 0.7); setTimeout(() => this.a.music('win'), 1500); }
    else { // a penalty, possibly joined half way through after a reconnect
      this.seq = m.seq; this.kx = m.cur.kx || 0; this.charge = null; this.sent = false; this.dived = false; this.res = null; this.aim = { x: 0, y: 1.1 }; this.bend = null; const late = !!m.cur.result || (m.phase !== 'setup'); const h = m.cur.result ? m.hist.map((a, i) => (i === m.shooter ? a.slice(0, -1) : a)) : m.hist; this.syncScore({ hist: h }); this.a.music(null);
      w.setup(m, this.me, m.cur.start); ui.kick(m, this.me); this.screen(); if (!late) { this.a.level(0.3); this.a.chant(); setTimeout(() => this.role(), 2400); this.s.refresh(); } else this.role(); if (m.cur.strike && ['runup', 'flight', 'react'].includes(m.phase)) { this.strike = m.cur.strike; w.runup(m.cur.strike); } if (m.cur.result) { this.res = m.cur.result; w.result(m.cur.result); }
    } void was; this.drain();
  }
  role() { this.ui.role(this.shooting, this.phase); }
  syncScore(m) { this.hist = m.hist.map(h => [...h]); this.shown = this.hist.map(h => h.filter(Boolean).length); this.ui.score(this.shown, this.hist); }
  screen() { const m = this.st, r = m.round; const T = m.players.map(p => p.team); this.w.st.screen({ cols: T.map(t => t.kit.a), inks: T.map(t => ink(t.kit.a)), names: T.map(t => t.name), score: this.shown, label: m.sudden ? 'SUDDEN DEATH' : `ROUND ${r} OF 5` }); }
  // ------------------------------------------------------------ world events (at the moment they are seen)
  event(k, d) {
    const a = this.a, ui = this.ui; if (k === 'kick') { a.kick(clamp(((d.speed || 24) - 14) / 20, 0.2, 1)); this.buzz(18); }
    else if (k === 'rkick') a.kick(0.35); else if (k === 'ball') { const e = d; if (e.k === 'post' || e.k === 'bar') { a.post(e.v); this.buzz([30, 40, 30]); } else if (e.k === 'net') a.net(); else if (e.k === 'bounce') a.bounce(e.v); else if (e.k === 'catch') a.slap(1); else if (e.k === 'punch') { a.slap(1.2); this.buzz(30); } else if (e.k === 'tip') a.slap(0.6); }
    else if (k === 'outcome') {
      const r = d, mine = r.slot === this.me, goal = r.outcome === 'goal'; this.hist = r.hist.map(h => [...h]); this.shown = [...r.score]; ui.score(this.shown, this.hist, r.slot); this.screen(); if (goal) a.crowd('goal'); else if (r.outcome === 'save') { a.crowd('save'); setTimeout(() => a.crowd('goal'), 350); } else a.crowd('ooh'); if (r.dive?.kind === 'dive') setTimeout(() => a.thud(), 260); const big = r.ev.find(e => e.k === 'bar') ? 'OFF THE BAR' : r.outcome === 'post' ? 'OFF THE POST' : null;
      ui.outcome(goal ? 'GOAL' : r.outcome === 'save' ? (r.held ? 'CAUGHT' : 'SAVED') : big || 'WIDE', goal === mine, this.caption(r)); if (goal) this.buzz(120); ui.phase('react');
    } else if (k === 'cut') { ui.cut(d); if (d === 'play') this.role(); }
  }
  caption(r) { const st = this.st, sh = byId[st.cur.sh], gk = byId[st.cur.gk], v = Math.round(r.speed * 3.6); if (r.outcome === 'goal') return `${sh.name} · ${v} km/h`; if (r.outcome === 'save') return `${gk.name} denies ${sh.name}`; if (r.outcome === 'post') return `${sh.name} · ${v} km/h`; return `${sh.name} misses the target`; }
  buzz(p) { if (this.opts.vibrate && this.inp.device === 'touch') navigator.vibrate?.(p); }
  // ------------------------------------------------------------ outgoing
  intent(k, d) {
    if (k === 'device') return this.ui.device(d); if (!this.st) return; const live = this.phase;
    if (live === 'react' && (k === 'down' || k === 'mdown')) { if (this.res && this.now() > this.res.strike + this.res.tArr + 1.4) { this.s.send({ t: 'skip' }); this.ui.skipped(); } return; } if (live === 'intro' && (k === 'down' || k === 'mdown')) { this.s.send({ t: 'skip' }); this.ui.skipped(); return; }
    if (this.shooting) {
      if (k === 'type' && ['setup', 'aim'].includes(live) && !this.sent) { this.type = d ?? (this.type + 1) % 3; this.ui.type(this.type); this.a.ui(0); }
      if (live !== 'aim' || this.sent) return; if (k === 'mouse') this.point(d);
      if (k === 'down' || (k === 'mdown' && d === 0)) { if (this.charge) { if (this.latched) this.shoot(); } else { this.charge = this.now(); this.latched = false; this.s.send({ t: 'charge', seq: this.seq }); } }
      if ((k === 'up' || (k === 'mup' && d === 0)) && this.charge && !this.latched) { if (this.now() - this.charge < 0.18) this.latched = true; else this.shoot(); }
    } else {
      if (!['runup', 'flight'].includes(live) || this.dived) return; const x = this.inp.x, y = this.inp.y;
      if (k === 'catch' || (k === 'down' && d !== 'space')) this.dive(-x, y, true); else if (k === 'down') this.dive(0, 1, false); else if (k === 'punch') this.dive(-x, y, false); else if (k === 'dive') { const up = Math.abs(y) > 0.3 ? Math.sign(y) : 0; this.dive(-d * (up ? 0.74 : 1), up * 0.67, false); } else if (k === 'flick' && this.opts.flick) this.dive(-d.x, d.y, false); else if (k === 'mdown') this.divePoint(d !== 2);
    }
  }
  plane(z) { const m = this.inp.mouse; if (!m) return null; this.v2.set(m.x / innerWidth * 2 - 1, 1 - m.y / innerHeight * 2); this.ray.setFromCamera(this.v2, this.w.cam); const o = this.ray.ray.origin, d = this.ray.ray.direction, t = (z - o.z) / d.z; return t > 0 ? { x: o.x + d.x * t, y: o.y + d.y * t } : null; }
  point() { const p = this.plane(0); if (p) { this.aim.x = clamp(p.x, -AIM.X, AIM.X); this.aim.y = clamp(p.y, AIM.Y0, AIM.Y1); } }
  divePoint(grab) { const p = this.plane(G.KZ); if (!p) return; const k = byId[this.st.cur.gk], R = lerp(2.2, 2.8, clamp((k.reach - 70) / 30, 0, 1)), D = Math.abs(p.x - this.kx), s = Math.sign(p.x - this.kx); if (D < 0.6) return this.dive(clamp(p.x - this.kx, -0.25, 0.25), p.y > 1.8 ? 1 : p.y < 0.7 ? -0.9 : 0, grab); const m = clamp((D - 0.95) / (R - 0.95), 0, 1), a = 0.3 + 0.5 * m, h = p.y > 0.98 ? Math.min(1, (p.y - 0.98) / 1.18) : -Math.min(1, (0.98 - p.y) / 0.78); this.dive(s * a, Math.sign(h) * Math.max(0.19, Math.abs(h)) * Math.sqrt(1 - a * a), grab); }
  dive(dx, dy, grab) { const at = this.w.vt ?? this.vt(); this.dived = true; this.s.send({ t: 'dive', seq: this.seq, dx, dy, grab, at }); if (!this.w.kick?.dived) this.w.dive(makeDive({ dx, dy, grab, t: Math.max(-0.22, at - this.strike) }, this.kx, byId[this.st.cur.gk]), true); this.ui.phase('dived'); this.buzz(20); }
  shoot() { if (this.sent || !this.charge) return; const power = Math.max(0.12, powerAt(this.now() - this.charge)), type = TYPES[this.type]; this.sent = true; this.bend = type === 'curve' ? -Math.sign(this.aim.x || 1) * 0.85 : 0; this.power = power; this.s.send({ t: 'shoot', seq: this.seq, type, ax: this.aim.x, ay: this.aim.y, power, bend: this.bend }); this.ui.power(power, true); this.w.aim(null); }
  // ------------------------------------------------------------ per frame
  frame(dt) {
    const i = this.inp; i.enabled = !!this.st && ['intro', 'setup', 'aim', 'runup', 'flight', 'react'].includes(this.phase) && !this.ui.modal; i.poll(); const ph = this.phase, k = this.w.kick;
    if (k && this.st && this.shooting && ['setup', 'aim'].includes(ph) && this.w.curCut?.tag === 'play') {
      if (!this.sent) { const f = i.digital ? 0.75 : 1; if (i.x || i.y) { this.aim.x = clamp(this.aim.x + i.x * 4.4 * f * dt, -AIM.X, AIM.X); this.aim.y = clamp(this.aim.y + i.y * 2.9 * f * dt, AIM.Y0, AIM.Y1); } const ty = TYPES[this.type], p = this.charge ? powerAt(this.now() - this.charge) : 0, acc = byId[this.st.cur.sh].accuracy; const over = Math.max(0, p - CHARGE.SWEET[1]); this.w.aim({ x: this.aim.x, y: this.aim.y, charging: !!this.charge, spread: (0.2 + (100 - acc) * 0.006) * (ty === 'power' ? 1.35 : 1) * (1 + over * 3), bend: ty === 'curve' ? -Math.sign(this.aim.x || 1) * 0.55 : 0, loft: ty === 'power' ? 0.05 : ty === 'curve' ? 0.4 : 0.2 }); this.ui.power(p, false); if (this.charge && this.now() - this.charge > CHARGE.MAX) this.shoot(); }
    } else this.w.aim(null);
    if (this.shooting && ph === 'runup' && this.sent && this.type === 2 && Math.abs(i.x) > 0.25) { const b = clamp(this.bend + i.x * dt * 2.2, -1, 1); if (Math.abs(b - (this.sentBend ?? this.bend)) > 0.12) { this.sentBend = b; this.s.send({ t: 'bend', seq: this.seq, v: b }); } this.bend = b; }
    if (k && this.st && !this.shooting && ['setup', 'aim', 'runup'].includes(ph) && !this.dived) { const ax = Math.abs(i.x) > 0.2 ? -i.x : 0, q = Math.round(ax * 10) / 10; if (q !== this.axis || (q && this.now() - this.axAt > 0.25)) { this.axis = q; this.axAt = this.now(); this.s.send({ t: 'move', x: q }); } if (ax) this.kx = clamp(this.kx + ax * 1.7 * dt, -1.1, 1.1); if (!k.pred && !k.res) { k.predT = 0; k.pred = () => this.kx; } }
    if (this.deadline && ['aim', 'select'].includes(ph)) this.ui.timer(Math.max(0, this.deadline - this.now()), ph); else this.ui.timer(null);
    this.w.frame(this.vt(), dt);
  }
}
const ink = c => { const n = parseInt(c.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) > 140 ? '#10131a' : '#ffffff'; };
void RUNUP;
