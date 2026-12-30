// Renderer, actors and the match director (cameras, choreography, replays).
import { place, track, SPEED } from './space.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Stadium, makeBall, stadiumEnv, FONT } from './stadium.js';
import { buildHuman, loadHuman } from './human.js';
import { Pose, clips, commit, fk, initRig, lift, loadAnim, lowest } from './anim.js';
import { Actor, GETUP, guard, kneel, save, smooth } from './actor.js';
import { ink } from './kit.js';
import { DEFAULT_KITS, SHOOTERS, byId } from '../shared/roster.js';
import { G, RUNUP, at, clamp, lerp, saveTest } from '../shared/sim.js';
import { clean } from './body.js';
const V3 = THREE.Vector3, v = (x, y, z) => new V3(x, y, z), noise = t => Math.sin(t * 1.3) * 0.5 + Math.sin(t * 2.17 + 1) * 0.3 + Math.sin(t * 3.71 + 2) * 0.2;
export const TIERS = {
  low: { shadow: 1024, shadow2: false, blades: 0, crowd: 0.3, post: false, dpr: 1.25, hd: false },
  medium: { shadow: 1536, shadow2: false, blades: 9000, crowd: 0.55, post: false, dpr: 1.6, hd: false },
  high: { shadow: 2048, shadow2: true, blades: 42000, crowd: 1, post: true, dpr: 2, hd: true },
};
export const autoTier = () => { const m = matchMedia('(pointer: coarse)').matches, c = navigator.hardwareConcurrency || 4, d = navigator.deviceMemory || 4; return m ? (c >= 8 && d >= 6 ? 'medium' : 'low') : c >= 6 ? 'high' : 'medium'; };

export class World {
  constructor(canvas, tier) {
    this.tier = tier; const q = this.q = TIERS[tier]; const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: !q.post, powerPreference: 'high-performance', preserveDrawingBuffer: !!globalThis.__shot }); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.06; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.info.autoReset = false;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(35, 1, 0.08, 700); this.scene.fog = new THREE.Fog('#93a6b8', 90, 420); this.dpr = Math.min(devicePixelRatio || 1, q.dpr); this.actors = [{}, {}]; this.cuts = []; this.slow = 0; this.last = 0; this.frames = []; this.on = () => {}; this.tmp = new V3(); this.fr = new THREE.Frustum(); this.m4 = new THREE.Matrix4();
  }
  async load(progress) {
    progress(0.05, 'Opening the stadium'); const [, anim] = await Promise.all([loadHuman(), loadAnim(), document.fonts.load(`900 40px ${FONT}`), document.fonts.load(`700 40px ${FONT}`)]); clean(); this.anim = anim; progress(0.4, 'Rolling the pitch'); await tick();
    this.scene.environment = stadiumEnv(this.r); this.scene.environmentIntensity = 0.62; this.st = new Stadium(this.scene, this.q); progress(0.6, 'Filling the stands'); await tick();
    this.ball = makeBall(); this.ball.position.set(0, G.BR, G.SPOT); this.scene.add(this.ball); this.marker(); this.streak(); this.confetti(); await this.crowdAtlas(); this.st.crowd(this.atlas.texture, 8, 4, DEFAULT_KITS.map(k => [k.a, k.b])); progress(0.85, 'Warming up the players'); await tick();
    if (this.q.post) { const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); const c = this.comp = new EffectComposer(this.r, rt); c.addPass(new RenderPass(this.scene, this.cam)); this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.32, 0.55, 1.05); c.addPass(this.bloom); c.addPass(new OutputPass()); c.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null }, uV: { value: 1 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform sampler2D tDiffuse;uniform float uV;varying vec2 u;void main(){vec4 c=texture2D(tDiffuse,u);vec2 d=u-.5;float g=dot(c.rgb,vec3(.3,.59,.11));c.rgb=mix(vec3(g),c.rgb,1.2);c.rgb=(c.rgb-.5)*1.08+.5;c.rgb*=1.-dot(d,d)*.8*uV;gl_FragColor=c;}' })); }
    this.resize(); progress(1, 'Ready');
  }
  resize() { const w = innerWidth, h = innerHeight; this.r.setPixelRatio(this.dpr); this.r.setSize(w, h, false); if (this.comp) { this.comp.setPixelRatio(this.dpr); this.comp.setSize(w, h); } this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  async crowdAtlas() {
    const CW = 96, CH = 160, rt = this.atlas = new THREE.WebGLRenderTarget(CW * 8, CH * 8, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-0.53, 0.53, 1.72 + 0.3, 0.3, 0.1, 10); s.environment = this.scene.environment; s.environmentIntensity = 0.9; const d = new THREE.DirectionalLight('#fff', 2); d.position.set(1, 3, 4); s.add(d); cam.position.set(0, 0, 5); const kit = { ...DEFAULT_KITS[0], a: '#e9e9e9', b: '#dddddd', pattern: 'plain', shorts: '#2b3348', socks: '#2b3348' }, tm = this.r.toneMapping; this.r.toneMapping = THREE.NoToneMapping; const black = new THREE.MeshBasicMaterial({ color: 0 }), white = new THREE.MeshBasicMaterial({ color: 0xffffff }); this.r.setRenderTarget(rt); this.r.setClearColor(0, 0); this.r.clear(); this.r.autoClear = false; rt.scissorTest = true;
    for (let c = 0; c < 8; c++) {
      const h = buildHuman(SHOOTERS[c].id, { kit, anim: this.anim, lite: true }); initRig(h.rig); s.add(h.group); const a = new Actor(h); await this.texturesReady(h.group);
      for (let r = 0; r < 4; r++) { a.clear(); a.clip(0, 'idle', { at: { x: 0, z: 0, yaw: (c % 3 - 1) * 0.3 } }); if (r === 1) a.hands('fists', -1, 9); if (r === 2) a.hands('up', -1, 9, { fist: c % 2 }); if (r === 3) a.hands('head', -1, 9); a.update(0.4 + c * 0.1); for (const m of [0, 1]) { const y = (r + m * 4) * CH; rt.viewport.set(c * CW, y, CW, CH); rt.scissor.set(c * CW, y, CW, CH); const keep = []; if (m) h.group.traverse(o => { if (o.isMesh) { keep.push([o, o.material]); o.material = o.name === 'shirt' ? white : black; } }); this.r.setRenderTarget(rt); this.r.render(s, cam); keep.forEach(([o, mm]) => { o.material = mm; }); } }
      s.remove(h.group); h.dispose(); await tick();
    }
    rt.viewport.set(0, 0, CW * 8, CH * 8); rt.scissorTest = false; this.r.setRenderTarget(null); this.r.autoClear = true; this.r.toneMapping = tm;
  }
  texturesReady(g) { const w = []; g.traverse(o => { if (o.isMesh) for (const k of ['map', 'normalMap']) { const t = o.material[k]; if (t && !t.isCanvasTexture) w.push(t); } }); return new Promise(res => { const t0 = performance.now(), f = () => (w.every(t => t.image && (t.image.complete ?? true) && t.image.width) || performance.now() - t0 > 6000 ? res() : setTimeout(f, 30)); f(); }); }
  marker() { // aim reticle and shot preview, only ever shown to the shooter
    const g = this.ret = new THREE.Group(); const mk = (r0, r1, c, o) => new THREE.Mesh(new THREE.RingGeometry(r0, r1, 48), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false, toneMapped: false })); this.ret1 = mk(0.86, 1, '#ffffff', 0.95); this.ret2 = mk(0, 0.1, '#e8ff3a', 1); this.ret2.scale.setScalar(0.55); g.add(this.ret1, this.ret2); g.renderOrder = 9; g.traverse(o => { o.renderOrder = 9; }); g.visible = false; g.position.z = 0.1; this.scene.add(g);
    this.arc = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(26 * 3), 3)), new THREE.PointsMaterial({ color: '#e8ff3a', size: 0.075, transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false })); this.arc.frustumCulled = false; this.arc.visible = false; this.scene.add(this.arc);
  }
  aim(o) { this.ret.visible = this.arc.visible = !!o; if (!o) return; this.ret.position.set(o.x, o.y, 0.12); const s = o.spread; this.ret1.scale.setScalar(s); this.ret1.material.color.set(o.charging ? '#e8ff3a' : '#ffffff'); const P = this.arc.geometry.attributes.position; for (let i = 0; i < 26; i++) { const u = (i + 2) / 28; P.setXYZ(i, o.x * u - o.bend * 4 * u * (1 - u), G.BR + (o.y - G.BR) * u + 4 * u * (1 - u) * o.loft, G.SPOT * (1 - u)); } P.needsUpdate = true; }
  streak() { // white ribbon drawn along the flight of the ball
    const N = this.trN = 48, g = new THREE.BufferGeometry(), ix = [], a = new Float32Array(N * 2); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3)); g.setAttribute('a', new THREE.BufferAttribute(a, 1)); const e = new Float32Array(N * 2); for (let i = 0; i < N; i++) { e[i * 2] = -1; e[i * 2 + 1] = 1; if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); } g.setAttribute('e', new THREE.BufferAttribute(e, 1)); g.setIndex(ix);
    const m = this.trM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uO: { value: 0 } }, vertexShader: 'attribute float a,e;varying float vA,vE;void main(){vA=a;vE=e;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: 'uniform float uO;varying float vA,vE;void main(){float s=abs(vE);gl_FragColor=vec4(1.,1.,1.,uO*vA*(.62+.38*smoothstep(.55,.95,s))*(1.-smoothstep(.94,1.,s)));}' });
    const o = this.trail = new THREE.Mesh(g, m); o.frustumCulled = false; o.visible = false; o.renderOrder = 4; this.scene.add(o);
  }
  streakAt(t) {
    const k = this.kick, o = this.trail; if (!k || !k.path || t <= k.strike + 0.02) { o.visible = false; return; } const end = Math.min(t, k.strike + k.tArr), T = end - k.strike, own = this.cam.position.z > 0, span = own ? T : Math.min(T, 0.22), fade = clamp(1 - (t - k.strike - k.tArr - 0.25) / 0.6, 0, 1); if (!fade) { o.visible = false; return; }
    const P = o.geometry.attributes.position, A = o.geometry.attributes.a, p = new V3(), q = new V3(), d = new V3(), w = new V3(), N = this.trN; for (let i = 0; i < N; i++) { const u = i / (N - 1), tt = end - span * (1 - u); this.ballAt(tt, p); this.ballAt(tt + 0.012, q); d.subVectors(q, p); if (d.lengthSq() < 1e-8) d.set(0, 0, -1); w.subVectors(this.cam.position, p).cross(d).normalize().multiplyScalar(G.BR * (0.62 + 0.3 * u)); P.setXYZ(i * 2, p.x - w.x, p.y - w.y, p.z - w.z); P.setXYZ(i * 2 + 1, p.x + w.x, p.y + w.y, p.z + w.z); A.setX(i * 2, smooth(u * 2.4) * (0.45 + 0.55 * u)); A.setX(i * 2 + 1, smooth(u * 2.4) * (0.45 + 0.55 * u)); }
    P.needsUpdate = A.needsUpdate = true; this.trM.uniforms.uO.value = (own ? 0.5 : 0.28) * fade; o.visible = true;
  }
  confetti() { const n = 900, g = new THREE.PlaneGeometry(0.07, 0.045), m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.4 }); const c = this.conf = new THREE.InstancedMesh(g, m, n); c.frustumCulled = false; c.visible = false; this.cs = Array.from({ length: n }, () => [Math.random(), Math.random(), Math.random(), Math.random()]); this.scene.add(c); }
  confettiStart(t, cols, p) { this.conf.visible = true; this.confT = t; this.confP = p; const c = new THREE.Color(); this.cs.forEach((s, i) => this.conf.setColorAt(i, c.set(i % 5 === 4 ? '#ffffff' : cols[i % cols.length]))); this.conf.instanceColor.needsUpdate = true; }
  confettiAt(t) { const m = this.m4, e = new THREE.Euler(), q = new THREE.Quaternion(), p = this.tmp, one = v(1, 1, 1); this.cs.forEach((s, i) => { const l = (t - this.confT - s[3] * 5); const y = l < 0 ? -5 : Math.max(0.02, 8 + s[2] * 5 - l * (1.1 + s[0] * 0.5)); p.set(this.confP.x + (s[0] - 0.5) * 16 + Math.sin(l * 1.7 + s[1] * 9) * 0.4, y, this.confP.z + (s[1] - 0.5) * 14 + Math.cos(l * 1.3 + s[2] * 9) * 0.4); const g = y > 0.03 ? 1 : 0; e.set(l * 4 * s[1] * g + (1 - g) * 1.57, l * 3 * s[2], l * 5 * s[0] * g); m.compose(p, q.setFromEuler(e), one); this.conf.setMatrixAt(i, m); }); this.conf.instanceMatrix.needsUpdate = true; }

  // ---------------------------------------------------------------- teams
  async setTeams(teams, progress = () => {}) {
    this.unload(); this.teams = teams; this.side = [0, 1]; let n = 0; for (const s of [0, 1]) for (const id of [...teams[s].shooters, teams[s].keeper]) { const h = buildHuman(id, { kit: teams[s].kit, hair: teams[s].hair[id], keeper: id === teams[s].keeper, anim: this.anim, hd: this.q.hd }); this.scene.add(h.group); const a = new Actor(h); a.team = s; h.group.visible = false; this.actors[s][id] = a; progress(++n / 8); await tick(); }
    this.st.crowd(this.atlas.texture, 8, 4, teams.map(t => [t.kit.a, t.kit.b]));
  }
  unload() { this.hideShow(); for (const s of [0, 1]) { for (const k in this.actors[s]) this.actors[s][k].h.dispose(); this.actors[s] = {}; } this.kick = null; this.cuts = []; this.conf.visible = false; }
  all(s) { return s === undefined ? [...Object.values(this.actors[0]), ...Object.values(this.actors[1])] : Object.values(this.actors[s]); }
  showcase(id, o) { // team selection and menu hero
    const k = id + JSON.stringify(o); if (this.showKey === k) return; this.showKey = k; const old = this.show; const h = buildHuman(id, { ...o, anim: this.anim, hd: this.q.hd || !matchMedia('(pointer: coarse)').matches }); this.scene.add(h.group); const a = new Actor(h); a.group.visible = false; const p = byId[id], same = old && old.h.id === id; this.show = a; a.clip(0, p.idle === 'ready' ? 'idle' : p.idle, { at: { x: 0, z: 8.6, yaw: 0 } }); a.mood(0, { smile: 0.35, focus: 0.3 }); if (h.keeper) a.hands('hips', 0, 1e9); a.lookAt(0, 1e9, () => this.cam.position, 0.6); if (old) { old.h.dispose(); } a.fresh = performance.now(); a.since = same ? old.since : performance.now(); a.group.visible = true;
  }
  hideShow() { this.show?.h.dispose(); this.show = null; this.showKey = null; }

  // ---------------------------------------------------------------- director
  cut(t0, cam, o = {}) { this.cuts = this.cuts.filter(c => c.t0 < t0); this.cuts.push({ t0, cam, ...o }); }
  fit(base, half, dist) { return Math.min(78, Math.max(base, 2 * Math.atan(half / dist / this.cam.aspect) * 180 / Math.PI)); }
  get tall() { return this.cam.aspect < 0.9; }
  park(t) { for (const s of [0, 1]) this.all(s).forEach((a, i) => { a.clear(); a.group.visible = true; a.clip(t - 5, i % 2 ? 'idle' : 'idle2', { at: { x: (s ? 1 : -1) * (1.2 + i * 1.05), z: 50.5, yaw: Math.PI }, off: i * 0.7 }); a.mood(0, {}); }); }
  intro(t, dur) {
    this.park(t); const L = [this.all(0), this.all(1)]; L.forEach((l, s) => l.forEach((a, i) => { a.clear(); const x = (s ? 1 : -1) * (1.0 + i * 0.95); a.clip(t - 3, i % 2 ? 'idle' : 'idle2', { at: { x, z: 24, yaw: 0 }, off: i * 0.9 }); a.mood(0, i % 2 ? { focus: 0.6 } : { smile: 0.25, focus: 0.2 }); if (a.h.keeper) a.hands('hips', t - 9, t + 99); }));
    this.st.mood(0.45, 0.45, 0, 0, 1); const d = dur / 3; this.cut(t - 9, (k, c) => { const u = smooth((k - t) / d * 0.9); c.position.set(lerp(-46, -18, u), lerp(27, 8, u), lerp(96, 62, u)); c.lookAt(lerp(10, 0, u), 4, lerp(-10, 14, u)); c.fov = this.fit(52, 14, 40); });
    for (const s of [0, 1]) this.cut(t + d * (1 + s) - 0.1, (k, c) => { const u = (k - t - d * (1 + s)) / d, sx = s ? 1 : -1, half = this.tall ? 1.15 : 2.4; const x = sx * lerp(this.tall ? 1.0 : 1.9, this.tall ? 3.9 : 2.9, u); c.fov = this.fit(27, half, 5.6); c.position.set(x + sx * -0.7, 1.45, 24 + 5.6); c.lookAt(x, 1.12, 24); }, { tag: 'team' + s });
    this.focusAt = () => v(0, 0, 24);
  }
  setup(m, me, t) { // m = state.cur snapshot, me = 0|1 slot
    const s = m.shooter, c = m.cur, sh = this.actors[s][c.sh], gk = this.actors[1 - s][c.gk]; this.slow = 0; this.confetti0(); this.st.net.reset(); this.st.ad('idle'); this.st.mood(0.16, 0.16, 0, 0, 0.25); this.park(t);
    const k = this.kick = { s, sh, gk, t, me, pdat: byId[c.sh], gkx: [[-1, c.kx || 0]], strike: null, path: null, ev: [], fired: 0, res: null, seq: m.seq, pred: null }; const clip = k.pdat.kick, T = RUNUP[clip]; k.clip = clip; k.contact = T;
    const f = sh.footAt(clip, clips[clip].contact / 30); k.root = { x: f.x + 0.02, z: G.SPOT + 0.2 + f.z, yaw: Math.PI };
    for (let n = 0; n < 4; n++) { const w = p => v(k.root.x - p.x, p.y, k.root.z - p.z), a = w(f.a), d = w(f.t).sub(a), b = v(0, G.BR, G.SPOT), u = clamp(b.clone().sub(a).dot(d) / d.lengthSq(), 0, 1.35); k.root.z -= a.addScaledVector(d, u).distanceTo(b) - G.BR - 0.05; }
    k.kz = 0.2; // the loop above: stand where the boot meets the ball, whatever the leg length
    sh.clear(); sh.clip(t - 5, k.pdat.idle, { at: { ...k.root } }); sh.mood(0, { focus: 0.55 }); sh.lookAt(t - 5, t + 1.1, () => v(0, 0.1, G.SPOT), 0.8); sh.lookAt(t + 1.1, t + 90, () => gk.world('Head', new V3()), 0.7); 
    gk.clear(); gk.add({ t0: t - 5, fn: guard(q => this.kxAt(q), k.kz, () => k.strike, t + 1.9) }); gk.mood(0, { focus: 0.9 }); gk.lookAt(t - 5, t + 1e4, q => this.ballAt(q, this.tmp), 0.85);
    const first = this.lastSeq === undefined || m.kick === 0; this.lastSeq = m.seq; const a = first ? 1.1 : 0; if (first) this.cut(t - 0.1, (q, cam) => { const u = q - t; cam.position.set(26 - u * 2, 13 - u, 33); cam.lookAt(-2, 1, 4); cam.fov = this.fit(40, 14, 40); }, { tag: 'cut' }); else this.cuts = [];
    this.cut(t + a - (first ? 0 : 0.2), (q, cam) => { const u = q - t, h = sh.h.height, x = k.root.x, z = k.root.z; cam.position.set(x + 0.42 - u * 0.05, h - 0.02, z - 1.75 + u * 0.06); cam.lookAt(x + (this.tall ? 0 : 0.2), h - 0.17, z); cam.fov = this.tall ? 34 : 25; }, { tag: 'shooter' });
    this.cut(t + a + (first ? 1.0 : 1.35), (q, cam) => { const u = q - t; cam.position.set(-0.75 + u * 0.06, 1.35, 3.3 - u * 0.1); cam.lookAt(0.05, 1.22, k.kz); cam.fov = this.tall ? 46 : 32; }, { tag: 'keeper' });
    this.cut(t + 2.75, this.playCam(s === me), { tag: 'play', ease: 0.5 }); this.focusAt = () => null;
  }
  confetti0() { this.conf.visible = false; }
  playCam(shooter) {
    const k = this.kick, sd = k.root.x > 0 ? 1 : -1; return shooter ? (q, c) => { // close behind the taker, waist up, goal filling just over half of the width
      const f = k.strike ? smooth((q - k.strike + k.contact) / (k.contact + 0.25)) : 0, g = k.strike ? smooth((q - k.strike) / 0.7) : 0, b = this.ballAt(q, this.tmp), sw = noise(q * 0.7) * 0.012, tall = this.tall; const px = lerp(k.root.x, sd * 0.42, f), pz = lerp(k.root.z, 10.9, f);
      c.position.set(px - sd * (tall ? 0.5 : lerp(0.72, 0.3, f)) + sw, 1.92, pz + (tall ? 3.3 : 2.75)); const D = c.position.z; c.fov = clamp(2 * Math.atan((tall ? 4.4 : 6.5) / D / c.aspect) * 180 / Math.PI, 27, 66); c.lookAt(lerp(px * 0.25, sd * 0.35, f) + b.x * 0.12 * g, c.position.y - D * Math.tan(c.fov * Math.PI / 360) * (tall ? 0.3 : 0.42), 0); if (this.shake) this.jolt(q, c); }
      : (q, c) => { const x = this.kxAt(q), sw = noise(q * 0.7) * 0.02; const o = this.tall ? 0.7 : 0.95; c.position.set(x * 0.8 + o + sw, this.tall ? 2.5 : 2.35, this.tall ? -6.2 : -4.9); c.lookAt(x * 0.3 + o * 0.42, 1.05, 5); c.fov = this.fit(50, 3.75, this.tall ? 6.4 : 5.1); if (this.shake) this.jolt(q, c); };
  }
  jolt(q, c) { const d = q - this.shake.t; if (d < 0 || d > 0.6) return; const a = this.shake.a * (1 - d / 0.6) ** 2; c.position.x += Math.sin(d * 71) * a; c.position.y += Math.sin(d * 93 + 1) * a; }
  kxAt(t) { const g = this.kick?.gkx; if (!g) return 0; if (this.kick.pred !== null && t >= this.kick.predT) return this.kick.pred(t); let i = g.length - 1; if (t >= g[i][0]) return g[i][1]; while (i > 0 && g[i - 1][0] > t) i--; if (i === 0) return g[0][1]; const [a, x] = g[i - 1], [b, y] = g[i]; return lerp(x, y, clamp((t - a) / Math.max(0.001, b - a), 0, 1)); }
  gkMove(x, at) { const k = this.kick; if (!k) return; const l = k.gkx.at(-1); if (at - l[0] > 0.09) k.gkx.push([at - 0.05, l[1]]); k.gkx.push([at, x]); }
  runup(strike) { const k = this.kick; if (!k) return; k.strike = strike; const kind = k.pdat.runup, T = k.contact, am = { stutter: 0.055, smooth: 0.012, power: -0.02, quick: -0.035 }[kind] || 0; k.sh.add({ t0: strike - T, clip: k.clip, at: k.root, x: k.root.x, z: k.root.z, yaw: Math.PI, fade: 0.32, warp: l => (l < T ? T * (l / T + am * Math.sin(l / T * Math.PI * 2 * (kind === 'stutter' ? 2 : 1)) * (l / T < 0.86 ? 1 : (1 - l / T) / 0.14)) : l) }); k.sh.mood(strike - T, { focus: 1 }); k.sh.mood(strike - 0.12, { focus: 0.8, anguish: 0.25 }, 0.1); k.sh.looks.forEach(l => { l.t1 = Math.min(l.t1, strike - T + 0.2); }); k.sh.lookAt(strike - T + 0.4, strike + 0.1, () => v(0, 0.1, G.SPOT), 0.7); this.st.mood(0.05, 0.05); }
  tell(m) { const k = this.kick; if (k && k.seq === m.seq && k.strike) k.sh.tells.push({ t0: k.strike - 0.5, t1: k.strike - 0.02, in: 0.2, out: 0.1, dir: m.dir, high: m.high }); }
  strike(m) { const k = this.kick; if (!k || k.res) return; k.strike = m.strike; this.setPath(m.path); k.speed = m.speed; k.type = m.type; k.tArr = m.tArr; k.pred = null; k.gkx.push([m.strike, m.kx]); this.touch(); }
  setPath(p) { const k = this.kick; k.path = p; const n = p.length / 3, q = k.spin = [new THREE.Quaternion()], d = new V3(), ax = new V3(), dq = new THREE.Quaternion(); let sp = 0; for (let i = 1; i < n; i++) { d.set(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2], p[i * 3 + 2] - p[i * 3 - 1]).multiplyScalar(0.001); const l = d.length(), roll = p[i * 3 + 1] < 130 && i > 3; sp = roll ? l / G.BR : Math.min(l / G.BR * 0.42, 0.62); ax.set(d.z, k.type === 'curve' ? 0.25 : 0, -d.x); if (ax.lengthSq() < 1e-9) ax.set(1, 0, 0); q.push(q[i - 1].clone().premultiply(dq.setFromAxisAngle(ax.normalize(), sp))); } }
  ballAt(t, out) { const k = this.kick; if (!k || !k.path || t <= k.strike) return out.set(0, G.BR, G.SPOT); const u = t - k.strike, c = k.res?.con; if (c?.hit) { // the path is sampled 60 times a second: keep the exact moment the ball meets the glove
      const i = Math.floor(c.t * G.FPS), t0 = i / G.FPS, t1 = t0 + 1 / G.FPS; if (u > t0 && u < t1) { const p = at(k.path, u < c.t ? t0 : t1), w = u < c.t ? (u - t0) / (c.t - t0) : (t1 - u) / (t1 - c.t); return out.set(lerp(p[0], c.x, w), lerp(p[1], c.y, w), lerp(p[2], G.KZ, w)); } }
    const a = at(k.path, u); return out.set(a[0], a[1], a[2]); }
  dive(d, predicted) { const k = this.kick; if (!k || k.dived === 'final') return; k.dive = d; k.dived = predicted ? 'pred' : 'final'; this.touch(); k.gk.mood(k.strike + d.t0, { roar: 0.35, focus: 0.7 }, 0.1); }
  // plays the dive with the collision found by the same test the server runs, so the gloves arrive where the ball does
  touch() {
    const k = this.kick, g = byId[k.gk.h.id], r = k.res; let d = k.dive, con = r ? r.con : null; if (!r && k.path && k.tArr) { const [x, y] = at(k.path, k.tArr); if (Math.abs(x) < G.HW + 0.35 && y < G.H + 0.4) { const c = saveTest(d, g, d ? d.kx : k.gkx.at(-1)[1], x, y, k.tArr); con = { ...c, x: c.hit ? x : c.x, y: c.hit ? y : c.y, t: k.tArr + 1 / 240, bx: x, by: y }; } }
    if (!d) { if (!con?.hit) return; d = { kind: 'stay', side: 0, kx: r ? r.kx : k.gkx.at(-1)[1], t0: con.t - 0.2, dur: 0.18, hx: con.x, hy: con.y, m: 0, v: 0 }; } // shot straight at a keeper who has not moved
    k.sv = { d, z: k.kz, strike: k.strike, con, held: r ? r.held : d.grab && con?.hit, up: k.up ??= {} }; k.gk.segs = k.gk.segs.filter(q => !q.dive); k.gk.add({ t0: k.strike + d.t0 - 0.12, fn: save(k.sv), fade: 0.12, dive: 1 });
  }
  result(r) {
    const k = this.kick; if (!k) return; if (!k.strike) k.strike = r.strike; k.type = r.type; k.speed = r.speed; k.tArr = r.tArr; k.res = r; k.pred = null; this.setPath(r.path); k.ev = r.ev.map(e => ({ ...e })); if (r.dive) { k.dived = null; this.dive(r.dive); } else this.touch(); const T0 = k.strike, T = T0 + r.tArr, goal = r.outcome === 'goal', S = k.s, sh = k.sh, gk = k.gk, p = k.pdat, gp = byId[gk.h.id], win = r.winner >= 0; k.T = T;
    const mates = this.all(S).filter(a => a !== sh && !a.h.keeper), foes = this.all(1 - S).filter(a => a !== gk && !a.h.keeper), dir = gk.root.x > 0 ? -1 : 1, joy = [0, 0], shock = [0, 0]; const landed = r.dive && r.dive.kind === 'dive', gx = landed ? r.dive.hx : k.kxEnd ?? 0; const up = T + (landed ? 1.35 : 0.5);
    const rise = (t, then) => { if (!k.sv) return then(t); k.up.t = t; then(t + (landed ? GETUP : 0.8)); }; // off the grass and upright before anything else starts
    const held = r.held;
    if (goal) {
      joy[S] = 1; shock[1 - S] = 0.55; this.scorer(sh, T + 0.32, p, dir, mates, win); gk.mood(T + 0.25, { anguish: 0.8 }); rise(up + 0.8, t => { gk.clip(t, 'mope', { fade: 0.6 }); gk.hands(gp.despair === 'headhands' ? 'head' : gp.despair === 'face' ? 'face' : 'hips', t + 0.3, t + 9); gk.mood(t, { sad: 0.9 }); });
      if (!landed) gk.looks.push({ t0: T, t1: T + 1.2, f: () => this.ballAt(T + 0.6, new V3()), w: 0.8, in: 0.2, out: 0.3 });
    } else {
      joy[1 - S] = r.outcome === 'save' ? 1 : 0.8; shock[S] = r.outcome === 'post' ? 1 : 0.8; if (r.outcome === 'post') shock[1 - S] = 0.35; this.dejected(sh, T + (r.outcome === 'miss' ? 0.02 : 0.1), p, r.outcome);
      rise(held ? T + (landed ? 1.45 : 0.9) : up, t => this.keeperJoy(gk, Math.max(t, r.outcome === 'save' ? t : T + 0.5), gp, foes, r.outcome, win, held));
    }
    k.reveal = () => { this.st.mood(joy[0], joy[1], shock[0], shock[1], 1); if (goal) this.st.ad('goal', this.teams[S].kit.a, 'GOAL'); }; // nothing may hint at the result before the ball gets there
    // cameras: live beat, reaction, reverse, slow-motion replay
    const f = q => this.follow(q, sh), end = r.until ? r.until - 0.12 : T + (goal ? 9.2 : 8.2), hero = goal ? sh : gk;
    const live = goal ? 0.85 : 1.15; if (goal) this.cut(T + live, (q, c) => { const u = q - T - live, o = this.lead(sh, q, 1.0); c.position.set(o.x + o.dx * (4.4 - u * 0.3) + o.dz * 0.9, 1.15 + u * 0.05, o.z + o.dz * (4.4 - u * 0.3) - o.dx * 0.9); c.lookAt(o.x, 1.18, o.z); c.fov = this.fit(30, 1.25, 4.4); this.hand(q, c); }, { tag: 'react' });
    else this.cut(T + live, (q, c) => { const o = this.lead(sh, q, 0.35), u = q - T - live; const hy = sh.world('Head', this.tmp).y; c.position.set(o.x + 1.0, hy - 0.22, o.z - 2.45 + u * 0.12); c.lookAt(o.x - 0.1, hy - 0.08, o.z); c.fov = this.tall ? 40 : 29; this.hand(q, c); }, { tag: 'react' });
    const t2 = T + (goal ? 3.3 : 2.75); this.cut(t2, (q, c) => { const o = this.lead(hero, q, 0.6), u = q - t2, a = 0.55 + u * 0.16; c.position.set(o.x + Math.sin(a) * 5.2, 1.5, o.z + Math.cos(a) * 5.2); c.lookAt(o.x, 1.12, o.z); c.fov = this.fit(31, 1.5, 5.2); this.hand(q, c); }, { tag: 'react2' });
    const rp = T + (goal ? 5.35 : 5.0), len = end - rp - 0.25, from = T0 - 0.42, to = T + (goal ? 0.75 : 0.85), rate = Math.min(0.75, (to - from) / Math.max(1.2, len)); if (len > 1.2 && !win) this.cut(rp, this.replayCam(r), { tag: 'replay', replay: { from, rate, to } }); if (win) { this.cut(rp, (q, c) => { const o = this.lead(hero, q, 0.6), u = q - rp; c.position.set(o.x + Math.sin(u * 0.2 - 0.6) * 7, 2.2 + u * 0.5, o.z + Math.cos(u * 0.2 - 0.6) * 7); c.lookAt(o.x, 1.2, o.z); c.fov = this.fit(36, 2.6, 7); }, { tag: 'win' }); }
    void f; void gx; if (r.ev.some(e => e.k === 'post' || e.k === 'bar')) this.shake = { t: T0 + r.ev.find(e => e.k === 'post' || e.k === 'bar').t, a: 0.05 }; else this.shake = { t: T, a: goal ? 0.03 : 0.022 };
  }
  hand(q, c) { c.position.x += noise(q * 1.7) * 0.03; c.position.y += noise(q * 2.1 + 5) * 0.022; c.rotateZ(noise(q) * 0.006); }
  follow(q, a) { return a.root; }
  lead(a, q, w) { const r = a.rootNow || a.root, h = a.world('Hips', new V3()), y = Math.max(-1, Math.min(1, w)); const yaw = a.camYaw ?? (a.camYaw = r.yaw); void y; const dx = Math.sin(yaw), dz = Math.cos(yaw); return { x: h.x, z: h.z, dx, dz }; }
  scorer(a, t, p, dir, mates, win) {
    const st = p.celebrate; a.looks.forEach(l => { l.t1 = Math.min(l.t1, t); }); a.mood(t - 0.15, { joy: 1 }, 0.2); a.mood(t + 1.2, { roar: 1 }, 0.3); a.mood(t + 2.6, { joy: 1 }, 0.4); const C = { x: dir * 6.5, z: 9.2 }; let e;
    if (st === 'arms') { a.run(t, { x: dir * 5, z: 9.4 }, { speed: 2.6, fade: 0.4 }); a.hands('wide', t + 0.25, t + 2.5, { y: 0.16 }); a.mood(t - 0.1, { smile: 0.9 }, 0.3); e = a.endOf(); a.clip(e, 'idle2', { fade: 0.35 }); a.hands('up', e, e + 6); a.mood(e, { joy: 0.9 }); }
    else { a.run(t, C, { speed: 5.6 }); a.hands('up', t + 0.15, t + 1.25, { fist: 1, one: st === 'flex' || st === 'leap' }); e = Math.min(a.endOf(), t + (st === 'airplane' ? 0.7 : 1.25)); a.segs.at(-1).x; const go = (n, o) => { a.clip(e, n, { fade: 0.22, ...o }); e = a.endOf(); };
      if (st === 'airplane') { go('airplane'); }
      else if (st === 'backflip') { go('backflip', { air: 1, rate: 1.0 }); go('overhead'); a.hands('up', e - 2.6, e + 3, { fist: 1 }); }
      else if (st === 'cartwheel') { go('cartwheel', { air: 1 }); go('happy'); }
      else if (st === 'leap') { go('leap', { air: 1 }); a.hands('up', e - 1.4, e + 0.2, { one: 1, fist: 1 }); go('happy'); }
      else if (st === 'dance') { go('dance1', { off: 0.6 }); }
      else if (st === 'flex') { go('flex'); }
      else if (st === 'bow') { a.run(t, { x: dir * 4.5, z: 9.6 }, { speed: 3.4 }); a.over = []; e = a.endOf(); go('idle', { fade: 0.4 }); a.hands('wide', e - 1.9, e - 0.6, { y: 0.02 }); a.hands('bow', e - 1.5, e - 0.1, { in: 0.45, out: 0.5 }); a.hands('fists', e + 0.9, e + 6); }
      a.clip(e, 'happy', { fade: 0.4 }); if (win) a.hands('up', e, e + 9, { fist: 1 });
    }
    a.camYaw = undefined; const spot = a.facing(t + 3.2); a.camYaw = Math.atan2(C.x - a.facing(t).x, C.z - a.facing(t).z); this.mob(mates, t + 0.9, spot, a, 3.4 + t, t + 0.51);
  }
  mob(list, t, spot, hero, arrive, tele) {
    const k = this.kick, dur = Math.max(1, arrive - t), h = track(hero, t), others = [k.sh, k.gk].filter(a => a !== hero).map(a => ({ at: track(a, t), room: 1.2 }));
    list.forEach((m, i) => {
      const p = place(h, others, { skip: !i, dur, side: i % 2 ? 1 : -1, yaw: spot.yaw });
      m.clip(tele, 'idle', { at: { x: p.sx, z: p.sz, yaw: Math.atan2(p.x - p.sx, p.z - p.sz) }, fade: 0 }); m.run(t, { x: p.x, z: p.z }, { speed: SPEED }); m.hands('up', t + 0.4, t + 1.7, { one: i === 0, fist: i === 0 }); m.mood(tele, { joy: 1 });
      const e = m.endOf(); m.clip(e - 0.1, i ? 'happy' : 'skipjump', { fade: 0.35, motion: 0.35, yaw: p.yaw }); m.hands(i ? 'up' : 'hug', e, e + (i ? 6 : 1.8), i ? { fist: 1 } : { who: hero }); m.mood(e, { roar: 0.9 }); m.group.visible = true;
      others.push({ at: track(m, t), room: i ? 1.25 : 1.45 });
    });
  }
  dejected(a, t, p, out) {
    a.looks.forEach(l => { l.t1 = Math.min(l.t1, t); }); a.lookAt(t - 0.1, t + 0.9, () => v(0, 1.3, 0), 0.5); a.mood(t - 0.05, { shock: 1 }, 0.12); a.mood(t + 0.7, { anguish: 1 }, 0.4); a.mood(t + 2.6, { sad: 1 }, 0.6); const e = t + 0.15, k = out === 'miss' && p.despair !== 'kneel' ? 'face' : p.despair; a.camYaw = Math.PI;
    if (k === 'kneel') { const f = a.facing(e + 0.35); a.add({ t0: e + 0.35, fn: kneel({ ...f, yaw: Math.PI }, e + 0.35), fade: 0.4, x: f.x, z: f.z, yaw: Math.PI }); a.hands('head', e + 0.1, e + 3.2); a.hands('slump', e + 1.4, e + 9, { w: 0.45 }); a.hands('face', e + 3.3, e + 9); return; }
    a.clip(e + 0.3, k === 'face' ? 'sad' : 'idle2', { fade: 0.5, off: 0.3, yaw: Math.PI }); if (k === 'headhands') { a.hands('head', e, e + 3.4, { in: 0.3 }); a.hands('slump', e + 1.5, e + 9); a.hands('hips', e + 3.6, e + 9); } else if (k === 'face') { a.hands('face', e + 0.1, e + 2.7); a.hands('shake', e + 0.9, e + 3.8); a.hands('slump', e + 0.8, e + 9); } else { a.hands('hips', e + 0.1, e + 9); a.hands('shake', e + 0.8, e + 2.9); a.hands('slump', e + 1.0, e + 9, { w: 0.8 }); }
    const w = e + 3.5; const f = a.facing(w); a.run(w, { x: f.x - 3, z: f.z + 5 }, { speed: 0.95, clip: 'sadwalk', fade: 0.6 });
  }
  keeperJoy(a, t, p, foes, out, win, held) {
    a.looks.forEach(l => { l.t1 = Math.min(l.t1, t); }); a.mood(t - 0.3, { roar: 1 }, 0.25); a.mood(t + 2.2, { joy: 1 }, 0.4); let e = t; const st = p.celebrate, f0 = a.facing(t); a.camYaw = 0; if (held) { a.clip(t, 'happy', { fade: 0.4, yaw: 0 }); a.hands('hold', t - 0.05, t + 60, { in: 0.05 }); } else if (out !== 'save') { a.hands('fists', t, t + 2.2); a.clip(t, 'happy', { fade: 0.35, yaw: 0 }); }
    else if (st === 'jump') { a.clip(t, 'skipjump', { fade: 0.35, yaw: 0, air: 0 }); a.hands('up', t + 0.2, t + 3.6, { fist: 1 }); } else if (st === 'cartwheel') { a.run(t, { x: f0.x * 0.5, z: f0.z + 3.2 }, { speed: 4.6 }); e = a.endOf(); a.clip(e, 'cartwheel', { air: 1, yaw: 0 }); a.clip(a.endOf(), 'happy', { fade: 0.3 }); } else if (st === 'fists') { a.clip(t, 'overhead', { fade: 0.35, yaw: 0 }); a.hands('fists', t + 0.2, t + 4.5); } else { a.clip(t, 'flex', { fade: 0.35, yaw: 0 }); a.hands('up', t + 0.05, t + 0.95, { fist: 1 }); }
    const l = Math.max(a.endOf(), t + 3); if (l < t + 9) a.clip(l, 'happy', { fade: 0.4 }); if (win && !held) a.hands('up', l, l + 9, { fist: 1 }); const spot = a.facing(t + 2.4); this.mob(foes, t + 0.2, spot, a, t + 2.6, Math.max(this.kick.T + 1.13, t - 1));
  }
  victory(w, t) { // final tableau
    const W = this.all(w), L = this.all(1 - w); this.kick = null; this.ball.position.set(0.8, G.BR, 13.4); const D = ['dance1', 'happy', 'skipjump', 'dance2'], c = { x: 0, z: 15 };
    W.forEach((a, i) => { a.clear(); a.group.visible = true; const x = (i - 1.5) * 1.35; a.clip(t - 1, D[i % 4], { at: { x, z: c.z + (i % 2) * 0.5, yaw: 0 }, motion: 0.4, off: i * 0.4 }); let e = a.endOf(); for (let n = 0; n < 12; n++) { a.clip(e - 0.3, ['happy', 'dance1', 'overhead', 'dance2', 'flex'][(n + i) % 5], { fade: 0.35, motion: 0.3, at: { x, z: c.z + (i % 2) * 0.5, yaw: 0 }, yaw: 0 }); e = a.endOf(); } a.hands('up', t, t + 2.4, { fist: i % 2 }); for (let n = 1; n < 9; n++) a.hands('up', t + n * 6 + i, t + n * 6 + 2 + i, { fist: 1, one: i % 2 }); a.mood(t - 1, { joy: 1 }); for (let n = 0; n < 20; n++) a.mood(t + n * 3 + i * 0.6, n % 2 ? { roar: 0.9 } : { joy: 1 }, 0.4); });
    L.forEach((a, i) => { a.clear(); a.group.visible = true; const at = { x: -6.2 - i * 1.3, z: 10 - (i % 2) * 1.3, yaw: 0.6 + i * 0.3 }; if (i === 0) a.add({ t0: t - 1, fn: kneel(at, t - 2), ...at }); else a.clip(t - 1, 'idle2', { at, off: i }); a.hands(['face', 'hips', 'head', 'hips'][i], t - 1, t + 1e4); a.hands('slump', t - 1, t + 1e4); a.mood(t - 1, { sad: 1 }); });
    this.confettiStart(t, [this.teams[w].kit.a, this.teams[w].kit.b], c); this.st.mood(w === 0 ? 1 : 0, w === 1 ? 1 : 0, w === 1 ? 0.5 : 0, w === 0 ? 0.5 : 0, 1); this.st.ad('goal', this.teams[w].kit.a, 'CHAMPIONS'); this.cuts = [];
    const near = (q, cam) => { const u = q - t, a = Math.sin(u * 0.13) * 0.65; const d = this.tall ? 10.5 : 6.6; const ox = this.tall ? 0 : -1.5; cam.position.set(ox + Math.sin(a) * d, 1.35 + Math.sin(u * 0.2) * 0.35, c.z + Math.cos(a) * d); cam.lookAt(ox, this.tall ? 0.2 : 0.75, c.z); cam.fov = this.fit(37, 3.1, d); }; this.cut(t - 0.2, near, { tag: 'end' }); this.focusAt = () => v(0, 0, c.z);
  }
  replayCam(r) {
    const goal = r.outcome === 'goal', x = r.path[Math.min(r.path.length - 3, Math.round(r.tArr * 60) * 3)] / 1000, s = x > 0 ? 1 : -1, b = new V3(), T0 = this.kick.strike;
    if (goal) return (q, c) => { this.ballAt(q, b); const u = smooth((q - T0) / r.tArr); c.position.set(-s * 2.4, 0.75, -3.4); c.lookAt(lerp(0, b.x * 0.75, u), lerp(1.0, Math.max(0.9, b.y * 0.8), u), lerp(6, 0, u)); c.fov = this.fit(40, 2.6, 6); };
    if (r.outcome === 'save') return (q, c) => { this.ballAt(q, b); const u = smooth((q - T0) / r.tArr); c.position.set(s * lerp(5.4, 4.8, u), 1.15, lerp(4.6, 3.6, u)); c.lookAt(lerp(b.x, x * 0.7, u), lerp(1, clamp(b.y, 0.6, 1.8), u), lerp(b.z * 0.5, 0.4, u)); c.fov = this.fit(38, 2.2, 5); };
    return (q, c) => { this.ballAt(q, b); const u = smooth((q - T0) / r.tArr); c.position.set(s * 6.4, 1.5, lerp(9, 5, u)); c.lookAt(lerp(0, s * 3, u), lerp(0.8, 1.6, u), lerp(8, 0, u)); c.fov = this.fit(38, 2.6, 7); };
  }
  // ---------------------------------------------------------------- frame
  frame(t, dt) { // t = view time (server clock, already delayed)
    const k = this.kick, S = this.st; this.rawT = t; if (k && k.path && !k.res) { const lim = k.strike + k.tArr - 0.05, x = t + this.slow; if (x > lim) this.slow = lim + (x - lim) * 0.35 - t > -0.6 ? Math.max(-0.6, -(t - lim) * 0.65) : -0.6; } else if (k && k.res && this.slow < 0) this.slow = Math.min(0, this.slow + dt * 0.4);
    t += this.slow; this.vt = t; let c = null; for (const q of this.cuts) if (q.t0 <= t) c = q; if (c !== this.curCut) { const prev = this.curCut; this.curCut = c; if (c) { c.from = c.ease && prev && this.cam ? null : null; if (c.replay || prev?.replay) S.net.reset(); this.on('cut', c.tag); } }
    let wt = t, wd = dt; const rep = c?.replay; if (rep) { wt = Math.min(rep.to, rep.from + (t - c.t0) * rep.rate); wd = dt * rep.rate; } this.wt = wt; this.isReplay = !!rep;
    this.ballAt(wt, this.ball.position); if (k) { const i = k.spin && wt > k.strike ? Math.min(k.spin.length - 1, Math.floor((wt - k.strike) * 60)) : 0; if (k.spin) this.ball.quaternion.copy(k.spin[i]); S.net.step(wd, k.path && wt > k.strike ? this.ball.position : null); if (k.strike) { if (!k.kicked && t >= k.strike) { k.kicked = 1; this.on('kick', k); } while (k.res && k.fired < k.ev.length && t >= k.strike + k.ev[k.fired].t) this.on('ball', k.ev[k.fired++]); if (k.res && !k.done && t >= k.strike + (k.ev.find(e => ['line', 'post', 'bar', 'catch', 'punch', 'tip'].includes(e.k))?.t ?? k.res.tArr + 0.1)) { k.done = 1; k.reveal(); this.on('outcome', k.res); } if (rep && rep.at !== k && wt >= k.strike) { rep.at = k; this.on('rkick'); } } if (S.key2) S.net.mat.opacity = this.cam.position.z < 0 && !rep ? 0.42 : 0.8; }
    else S.net.step(dt, null);
    if (this.show) { this.show.update((performance.now() - this.show.since) / 1000 + 1); }
    if (c) { this.cam.up.set(0, 1, 0); const o = this.cam.fov; c.cam(rep ? wt : t, this.cam); void o; this.cam.updateProjectionMatrix(); } this.cam.updateMatrixWorld(); this.m4.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.m4);
    for (const s of [0, 1]) for (const id in this.actors[s]) { const a = this.actors[s][id]; if (!a.segs.length) { a.group.visible = false; continue; } const r = a.seg(a.index(wt), wt, a.pool[4]); this.tmp.set(r.x, 1, r.z); const far = this.tmp.distanceTo(this.cam.position); const star = !!k && (a === k.sh || a === k.gk), vis = star || (this.fr.intersectsSphere(SPH.set(this.tmp, 1.7)) || far < 6) && far < (this.q.post ? 120 : 45); a.group.visible = vis; if (star || vis && !(far > 25 && (this.n + a.team) % 2)) a.update(wt); /* the cameras follow these two, so they never go stale out of shot */ }
    if (k && k.res?.held && k.gk.ballC && wt >= k.T) { const w = Math.min(1, (wt - k.T) / 0.05); this.ball.position.lerp(k.gk.ballW, w); } // a caught ball lives in the gloves
    this.streakAt(wt); const soft = !!k && !/cut|end|win/.test(c?.tag || '');
    this.n = (this.n || 0) + 1; const fo = this.focusAt?.(); if (fo) S.focus(fo); else if (this.show && !k) S.focus(v(0, 0, 8.6)); else { const m = this.ball.position, hx = c && /react|win/.test(c.tag) && k ? (k.res?.outcome === 'goal' || c.tag === 'react' ? k.sh : k.gk).root : null; if (hx) S.focus(this.tmp.set(hx.x, 0, hx.z)); else if (c?.tag === 'keeper') S.focus(this.tmp.set(0, 0, 1)); else S.focus(this.tmp.set(0, 0, 6.2)), S.key.shadow.camera.right = 8; void m; }
    { const f = S.fill, want = c && /shooter|keeper|team|react|hero|end|win/.test(c.tag || '') ? 0.95 : 0.3; f.intensity += (want - f.intensity) * (c !== this.fc ? 1 : 0.2); this.fc = c; f.position.copy(this.cam.position); f.position.y += 0.6; this.cam.getWorldDirection(this.tmp); f.target.position.copy(this.cam.position).add(this.tmp); }
    if (this.conf.visible) this.confettiAt(t); S.update(dt); if (this.nodraw) return; this.r.info.reset(); this.stands(soft); if (this.comp) this.comp.render(dt); else this.r.render(this.scene, this.cam); this.adapt(dt);
  }
  stands(soft) { // far stands go through a small blurred buffer that becomes the backdrop, like a long lens focused on the players
    const r = this.r, cam = this.cam, sc = this.scene; if (!soft) { cam.layers.enable(1); sc.background = null; return; }
    const H = 300, W = Math.max(64, Math.round(H * cam.aspect)); if (!this.far) { const o = { type: THREE.HalfFloatType, depthBuffer: false }; this.far = [new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: this.q.post ? 4 : 0 }), new THREE.WebGLRenderTarget(W, H, o), new THREE.WebGLRenderTarget(W, H, o)];
      this.fsq = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform sampler2D t;uniform vec2 d;varying vec2 u;void main(){vec3 c=vec3(0.);float w=0.;for(int i=-6;i<=6;i++){float g=exp(-float(i*i)/14.);c+=min(texture2D(t,u+d*float(i)).rgb,vec3(9.))*g;w+=g;}gl_FragColor=vec4(c/w,1.);}' })); }
    if (this.far[0].width !== W) this.far.forEach(f => f.setSize(W, H)); const [a, b, d] = this.far, au = r.shadowMap.autoUpdate, u = this.fsq.material.uniforms; r.shadowMap.autoUpdate = false; sc.background = null; cam.layers.set(1); r.setRenderTarget(a); r.clear(); r.render(sc, cam); cam.layers.set(0); r.shadowMap.autoUpdate = au;
    u.t.value = a.texture; u.d.value.set(0.92 / W, 0); r.setRenderTarget(b); this.fsq.render(r); u.t.value = b.texture; u.d.value.set(0, 0.92 / H); r.setRenderTarget(d); this.fsq.render(r); r.setRenderTarget(null); sc.background = d.texture;
  }
  adapt(dt) { if (globalThis.__shot || document.hidden) return; const f = this.frames; f.push(dt); if (f.length < 90) return; const s = [...f].sort((a, b) => a - b), m = s[45]; f.length = 0; const top = Math.min(devicePixelRatio || 1, this.q.dpr); if (m > 1 / 42 && this.dpr > 0.7) { this.dpr = Math.max(0.7, this.dpr * 0.85); this.resize(); } else if (m < 1 / 57 && this.dpr < top - 0.01 && !(this.upN > 2)) { this.dpr = Math.min(top, this.dpr * 1.08); this.upN = (this.upN || 0) + 1; this.resize(); } }
}
const SPH = new THREE.Sphere(); const tick = () => new Promise(r => setTimeout(r, 0));
export { ink };
