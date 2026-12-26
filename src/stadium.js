import * as THREE from 'three';
import { G } from '../shared/sim.js';
const V3 = THREE.Vector3, canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const R = (() => { let s = 7; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 1013904223 | 0) >>> 0) / 4294967296; })();
export const FONT = '"Sofia Sans Extra Condensed", "Arial Narrow", sans-serif';

// rounded rectangle around the pitch, offset d metres outward; u in 0..1
const HX = 42, HZ = 62.5, CZ = 53, RAD = 16;
function ringPoint(u, d) {
  const sx = HX - RAD, sz = HZ - RAD, r = RAD + d, arc = Math.PI / 2 * RAD, per = 4 * (sx + sz) + 4 * arc; let s = ((u % 1) + 1) % 1 * per; // start: middle of the goal end, going +x
  const seg = [[sx, 0], [arc, 1], [2 * sz, 0], [arc, 1], [2 * sx, 0], [arc, 1], [2 * sz, 0], [arc, 1], [sx, 0]]; let a = -Math.PI / 2, x = 0, z = -sz - r;
  for (const [l, c] of seg) { const k = Math.min(s, l), nx = Math.cos(a), nz = Math.sin(a); if (!c) { x += -nz * k; z += nx * k; if (s <= l) return { x, z: z + CZ, nx, nz }; } else { const cx = x - nx * r, cz = z - nz * r, b = a + k / RAD; x = cx + Math.cos(b) * r; z = cz + Math.sin(b) * r; if (s <= l) return { x, z: z + CZ, nx: Math.cos(b), nz: Math.sin(b) }; a = b; } s -= l; }
  return { x, z: z + CZ, nx: 0, nz: -1 };
}
function loft(profile, n = 120) { const p = [], ix = [], uv = []; const m = profile.length; for (let i = 0; i <= n; i++) profile.forEach(([d, h], k) => { const q = ringPoint(i / n, d); p.push(q.x, h, q.z); uv.push(i / n, k / (m - 1)); }); for (let i = 0; i < n; i++) for (let k = 0; k < m - 1; k++) { const a = i * m + k, b = a + m; ix.push(a, a + 1, b, b, a + 1, b + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g.toNonIndexed(); }

const NOISE = `float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}`;
const TURF = `${NOISE}
 float ln(float d,float w){float a=fwidth(d)*.75+.004;return 1.-smoothstep(w-a,w+a,abs(d));}
 vec3 turf(vec2 p,out float line,float near){ float sw=5.5; float s=smoothstep(-.35,.35,sin((p.y+.4)*3.14159/sw)); vec3 a=vec3(.040,.155,.005),b=vec3(.098,.275,.008); vec3 c=mix(a,b,s);
  float big=n2(p*.35)*.5+n2(p*1.7)*.3+n2(p*6.)*.2; c*=.82+.36*big; c=mix(c,vec3(.20,.30,.03),smoothstep(.55,.95,n2(p*1.1+9.))*.12);
  float wear=smoothstep(1.3,.1,length((p-vec2(0.,11.35))*vec2(1.,.7)))*.25+smoothstep(2.6,.3,length((p-vec2(0.,.7))*vec2(1.,2.2)))*.2; c=mix(c,vec3(.165,.125,.062),wear*(.45+.55*n2(p*9.)));
  float fine=n2(p*vec2(95.,60.)); float finer=n2(p*vec2(260.,170.)); c*=mix(1.,.62+.5*fine+.3*finer,near);
  vec2 q=vec2(abs(p.x),p.y); line=0.; float in1=step(q.x,34.06)*step(-.06,p.y);
  line=max(line,ln(p.y,.06)*step(q.x,34.06)); line=max(line,ln(q.x-34.,.06)*in1);
  line=max(line,ln(p.y-16.5,.06)*step(q.x,20.22)); line=max(line,ln(q.x-20.16,.06)*step(p.y,16.56)*in1);
  line=max(line,ln(p.y-5.5,.06)*step(q.x,9.22)); line=max(line,ln(q.x-9.16,.06)*step(p.y,5.56)*in1);
  float d=length(p-vec2(0.,11.)); line=max(line,1.-smoothstep(.10,.12,d)); line=max(line,ln(d-9.15,.06)*step(16.5,p.y));
  line=max(line,ln(p.y-52.5,.06)*in1); line=max(line,ln(length(p-vec2(0.,52.5))-9.15,.06)); line=max(line,ln(p.y-105.,.06)*step(q.x,34.06));
  line*=.78+.22*n2(p*40.); return c; }`;

export class Stadium {
  constructor(scene, q) {
    this.scene = scene; this.q = q; this.t = 0; const S = this.root = new THREE.Group(); scene.add(S);
    // ---- sky
    S.add(new THREE.Mesh(new THREE.SphereGeometry(400, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 v;void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 v;${NOISE}void main(){float h=clamp(v.y,0.,1.);vec3 c=mix(vec3(.42,.56,.70),vec3(.055,.17,.42),pow(h,.55));c=mix(c,vec3(.80,.84,.88),smoothstep(.45,.8,n2(v.xz/(.25+h)*1.6)*.6+n2(v.xz/(.25+h)*5.)*.4)*.55*smoothstep(.02,.25,h));gl_FragColor=vec4(c,1.);\n#include <colorspace_fragment>\n}` })));
    // ---- grass
    const gm = new THREE.MeshStandardMaterial({ roughness: 0.94, metalness: 0, envMapIntensity: 0.25 });
    gm.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;\n' + TURF).replace('#include <map_fragment>', `float gl0; float dist=length(vViewPosition); vec3 tc=turf(vW.xz,gl0,smoothstep(26.,4.,dist)); vec2 q=vec2(abs(vW.x),vW.z); float out1=max(smoothstep(37.,37.4,q.x),smoothstep(3.4,3.8,-vW.z)); tc=mix(tc,vec3(.028,.034,.042)*(1.+.3*n2(vW.xz*4.)),out1); diffuseColor.rgb=mix(tc,vec3(.80),gl0*(1.-out1));`); };
    const ground = this.ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 180).rotateX(-Math.PI / 2).translate(0, 0, 53), gm); ground.receiveShadow = true; S.add(ground);
    if (q.blades) this.blades(q.blades);
    // ---- goals
    this.goal = this.makeGoal(true); S.add(this.goal); const far = this.makeGoal(false); far.rotation.y = Math.PI; far.position.z = 105; S.add(far);
    // ---- stands
    const conc = new THREE.MeshStandardMaterial({ color: '#2b3037', roughness: 0.95, side: THREE.DoubleSide, envMapIntensity: 0.4 }), dark = new THREE.MeshStandardMaterial({ color: '#141a24', roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.5 });
    const steps = (d0, h0, rows, dd, dh) => { const p = []; for (let i = 0; i < rows; i++) p.push([d0 + i * dd, h0 + i * dh], [d0 + (i + 1) * dd, h0 + i * dh]); p.push([d0 + rows * dd, h0 + rows * dh]); return p; };
    const T1 = [0, 1.5, 19, 0.82, 0.44], T2 = [13.5, 12.6, 20, 0.8, 0.6]; const add = (g, m) => { const o = new THREE.Mesh(g, m); S.add(o); return o; };
    this.front = [add(loft([[0, 0], [0, 2.1], [0.12, 2.1], [0.12, 1.5]]), new THREE.MeshStandardMaterial({ color: '#d9dbd4', roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.6 }))]; add(loft(steps(...T1)), conc); add(loft([[13.5, 10.4], [13.5, 13.5], [13.62, 13.5]]), dark); add(loft(steps(...T2)), conc); add(loft([[15.6, 9.9], [13.5, 10.4]]), dark); add(loft([[29.5, 24.6], [30, 33], [12, 36.5], [3, 34], [3, 33.2], [12, 35.2], [30, 32]]), dark);
    this.ribbon = this.led(11, 0.9, ['PENALTY CLASH', 'VOLTA', 'NORTHLINE', 'ONE KICK', 'KESTREL AIR', 'HALDEN'], 13.44, 11.4, 160); this.boards(); this.lights(); this.screens();
    this.seats(T1, T2);
    const near = new Set([this.ground, this.blade, this.goal, ...this.front]); for (const o of S.children) { if (o.isLight) o.layers.enable(1); else if (!near.has(o)) o.traverse(q => q.layers.set(1)); } // layer 1 = everything far away, drawn out of focus during play
  }
  blades(n) { // grass tufts around the box, shaded like the turf below them
    const g = new THREE.BufferGeometry(), p = [], b = []; for (let k = 0; k < 5; k++) { const a = k * 2.39, r = 0.008 + 0.022 * (k / 5), x = Math.cos(a) * r, z = Math.sin(a) * r, w = 0.0035, dx = Math.sin(a) * w, dz = -Math.cos(a) * w, lx = Math.cos(a) * 0.014, lz = Math.sin(a) * 0.014; p.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x + lx, 1, z + lz); b.push(0, 0, 1); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('b', new THREE.Float32BufferAttribute(b, 1)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const m = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.3 }); const U = this.bladeU = { value: new V3() };
    m.onBeforeCompile = s => { s.uniforms.uC = U; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float b; uniform vec3 uC; varying vec3 vW; varying float vB; float hh(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}').replace('#include <begin_vertex>', `vec2 cell=instanceMatrix[3].xz; float SZ=9.; vec2 w=cell+floor((uC.xz-cell)/SZ+.5)*SZ; float rr=hh(floor(w*37.)); float fade=1.-smoothstep(SZ*.3,SZ*.5,length(w-uC.xz)); vec3 transformed=position; float hgt=(.022+.016*rr)*fade; if(fade<.12) transformed*=0.; transformed.y*=hgt; float c1=cos(rr*6.28),s1=sin(rr*6.28); transformed.xz=mat2(c1,s1,-s1,c1)*transformed.xz; vB=b; vW=vec3(w.x+transformed.x,0.,w.y+transformed.z);`).replace('#include <project_vertex>', 'vec4 mvPosition=viewMatrix*vec4(vW.x,transformed.y,vW.z,1.); gl_Position=projectionMatrix*mvPosition;').replace('#include <worldpos_vertex>', 'vec4 worldPosition=vec4(vW.x,transformed.y,vW.z,1.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying float vB;\n' + TURF).replace('#include <map_fragment>', 'float gl0; vec3 tc=turf(vW.xz,gl0,.0); diffuseColor.rgb=mix(tc*(.55+.95*vB),vec3(.8),gl0*.9);').replace('#include <normal_fragment_begin>', 'vec3 normal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz); vec3 nonPerturbedNormal=normal;'); };
    const I = this.blade = new THREE.InstancedMesh(g, m, n), M = new THREE.Matrix4(); for (let i = 0; i < n; i++) { M.makeTranslation(R() * 9, 0, R() * 9); I.setMatrixAt(i, M); } I.frustumCulled = false; I.receiveShadow = true; this.root.add(I);
  }
  makeGoal(sim) {
    const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: '#f6f7f8', roughness: 0.3, metalness: 0.05 }), rod = (a, b, r, mat = m) => { const d = new V3().subVectors(b, a), c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 14), mat); c.position.copy(a).addScaledVector(d, 0.5); c.quaternion.setFromUnitVectors(new V3(0, 1, 0), d.normalize()); c.castShadow = true; c.receiveShadow = true; g.add(c); return c; };
    const X = G.HW + G.PR, Y = G.H + G.PR; rod(new V3(-X, 0, 0), new V3(-X, Y + G.PR, 0), G.PR); rod(new V3(X, 0, 0), new V3(X, Y + G.PR, 0), G.PR); this[sim ? 'bar' : 'bar2'] = rod(new V3(-X, Y, 0), new V3(X, Y, 0), G.PR);
    const gm = new THREE.MeshStandardMaterial({ color: '#9aa1a8', roughness: 0.5 }); for (const s of [-1, 1]) { rod(new V3(s * X, 0.03, 0), new V3(s * X, 0.03, -G.NET), 0.022, gm); rod(new V3(s * X, Y, 0), new V3(s * X, Y - 0.05, -1.32), 0.018, gm); rod(new V3(s * X, Y - 0.05, -1.32), new V3(s * X, 0.03, -G.NET), 0.018, gm); } rod(new V3(-X, 0.03, -G.NET), new V3(X, 0.03, -G.NET), 0.022, gm);
    const net = new Net(); g.add(net.mesh); if (sim) this.net = net; return g;
  }
  led(id, h, words, d, y, n) { const [c, x] = canvas(2048, 64), cols = [['#0b1f6b', '#fff'], ['#e8112d', '#fff'], ['#101418', '#e8ff3a'], ['#ffffff', '#0b1f6b'], ['#00a884', '#fff'], ['#ff7a00', '#111']]; words.forEach((w, i) => { const W = 2048 / words.length; x.fillStyle = cols[i % 6][0]; x.fillRect(i * W, 0, W + 1, 64); x.fillStyle = cols[i % 6][1]; x.font = `900 52px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(w, i * W + W / 2, 34); }); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.x = 8; t.anisotropy = 8; const m = new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide, color: '#b9b9b9' }); const o = new THREE.Mesh(loft([[d, y], [d, y + h]], n), m); this.root.add(o); return t; }
  boards() {
    const W = 2048, H = 128, [c, x] = canvas(W, H); this.adC = c; this.adX = x; const t = this.adT = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; this.ad('idle');
    const m = new THREE.MeshBasicMaterial({ map: t, color: '#c4c4c4' }), box = new THREE.MeshStandardMaterial({ color: '#10141a' }); const mk = (w, px, pz, ry) => { const g = new THREE.PlaneGeometry(w, 0.95); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * w / 15.2); const o = new THREE.Mesh(g, m); o.position.set(px, 0.52, pz); o.rotation.y = ry; this.root.add(o); const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.98, 0.16), box); this.front.push(o, b); b.position.set(px - Math.sin(ry) * 0.09, 0.5, pz - Math.cos(ry) * 0.09); b.rotation.y = ry; this.root.add(b); }; // front face is on +z before rotation
    mk(74, 0, -9.35, 0); mk(108, -38, 45, Math.PI / 2); mk(108, 38, 45, -Math.PI / 2);
  }
  ad(kind, a = '#1246c4', word = 'GOAL') {
    const x = this.adX, W = 2048, H = 128; x.textBaseline = 'middle'; x.textAlign = 'center';
    if (kind === 'goal') { x.fillStyle = a; x.fillRect(0, 0, W, H); x.font = `900 ${word.length > 6 ? 84 : 118}px ${FONT}`; for (let i = 0; i < 6; i++) { x.fillStyle = i % 2 ? '#fff' : '#ffffff'; x.fillText(word, (i + 0.5) * W / 6, H / 2 + 6); } }
    else [['VOLTA', '#eceee8', '#9aa49c'], ['NORTHLINE', '#e4e7e2', '#8f9ba8'], ['KESTREL AIR', '#eceee8', '#8fa0b8'], ['HALDEN', '#e4e7e2', '#8fae9c'], ['PENALTY CLASH', '#eceee8', '#7f8a94']].forEach(([w, bg, fg], i) => { const q = W / 5; x.fillStyle = bg; x.fillRect(i * q, 0, q + 1, H); x.fillStyle = fg; x.font = `900 ${w.length > 9 ? 74 : 96}px ${FONT}`; x.fillText(w, i * q + q / 2, H / 2 + 5); });
    this.adT.needsUpdate = true; this.adMode = kind;
  }
  lights() {
    const S = this.root, q = this.q; this.hemi = new THREE.HemisphereLight('#cfe0f5', '#4d6a24', 0.95); S.add(this.hemi);
    const key = this.key = new THREE.DirectionalLight('#fff1d6', 3.1); key.castShadow = !!q.shadow; key.shadow.mapSize.set(q.shadow || 512, q.shadow || 512); key.shadow.bias = -0.0002; key.shadow.normalBias = 0.022; key.shadow.radius = 3; Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 10, far: 90 }); S.add(key, key.target);
    const b = this.key2 = new THREE.DirectionalLight('#dfeaff', 1.25); if (q.shadow2) { b.castShadow = true; b.shadow.mapSize.set(1024, 1024); b.shadow.bias = -0.0003; b.shadow.normalBias = 0.03; Object.assign(b.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 10, far: 90 }); } S.add(b, b.target); this.fill = new THREE.DirectionalLight('#f3f1ff', 0); S.add(this.fill, this.fill.target); const c = new THREE.DirectionalLight('#e9efff', 0.8); c.position.set(10, 28, -40); S.add(c);
    this.focus(new V3(0, 0, 5));
    const [cv, x] = canvas(128, 128), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, 'rgba(235,243,255,.75)'); gr.addColorStop(0.4, 'rgba(170,200,255,.16)'); gr.addColorStop(1, 'rgba(120,160,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); const gt = new THREE.CanvasTexture(cv);
    const pts = [], lamp = [], M = new THREE.Matrix4(), g = new THREE.BoxGeometry(2.6, 0.9, 0.3), inst = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5.2, 5.6) }), 44); for (let i = 0; i < 44; i++) { const p = ringPoint(i / 44, 3.2); pts.push(p.x, 33.4, p.z); M.lookAt(new V3(p.x, 33.4, p.z), new V3(0, 0, 45), new V3(0, 1, 0)); M.setPosition(p.x, 33.4, p.z); inst.setMatrixAt(i, M); lamp.push(1); } S.add(inst);
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); S.add(new THREE.Points(pg, new THREE.PointsMaterial({ map: gt, size: 17, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#fff4dc', opacity: 0.35 })));
  }
  focus(p) { const t = 1 / 128; const x = Math.round(p.x / t) * t, z = Math.round(p.z / t) * t; this.key.target.position.set(x, 0, z); this.key.position.set(x + 17, 33, z + 22); this.key2.target.position.set(x, 0, z); this.key2.position.set(x - 24, 30, z + 14); if (this.bladeU) this.bladeU.value.set(p.x, 0, p.z); }
  screens() { const [c, x] = canvas(768, 384); this.scC = c; this.scX = x; const t = this.scT = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.MeshBasicMaterial({ map: t, color: '#d8d8d8' }), fr = new THREE.MeshStandardMaterial({ color: '#0b0e13' }); for (const [px, pz] of [[-33, -20], [33, -20], [0, 128]]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(17, 8.5), m); o.position.set(px, 28.6, pz); o.lookAt(px * 0.2, 6, 40); const b = new THREE.Mesh(new THREE.BoxGeometry(17.8, 9.3, 0.6), fr); b.position.copy(o.position); b.quaternion.copy(o.quaternion); b.translateZ(-0.4); this.root.add(o, b); } this.screen(null); }
  screen(s) { const x = this.scX; x.fillStyle = '#080b14'; x.fillRect(0, 0, 768, 384); x.textAlign = 'center'; x.textBaseline = 'middle'; if (!s) { x.fillStyle = '#fff'; x.font = `900 150px ${FONT}`; x.fillText('PENALTY', 384, 125); x.fillStyle = '#e8ff3a'; x.fillText('CLASH', 384, 262); } else { [0, 1].forEach(i => { const X = i ? 576 : 192; x.fillStyle = s.cols[i]; x.fillRect(i ? 392 : 8, 8, 368, 92); x.fillStyle = s.inks[i]; x.font = `900 66px ${FONT}`; x.fillText(s.names[i].toUpperCase(), X, 58, 350); x.fillStyle = '#fff'; x.font = `900 230px ${FONT}`; x.fillText(s.score[i], X, 225); }); x.fillStyle = '#e8ff3a'; x.font = `700 44px ${FONT}`; x.fillText(s.label, 384, 350); } this.scT.needsUpdate = true; }
  seats(T1, T2) { this.spots = []; const q = this.q; for (const [d0, h0, rows, dd, dh] of [T1, T2]) for (let r = 0; r < rows; r++) { const n = Math.floor(400 / (0.6 / q.crowd)); for (let i = 0; i < n; i++) { if (R() < 0.05) continue; const u = (i + R() * 0.4) / n; const f = (u * 32) % 1; if (f < 0.045) continue; const p = ringPoint(u, d0 + (r + 0.55) * dd); this.spots.push(p.x, h0 + r * dh, p.z, u); } } }
  // atlas: columns = people, rows = pose; second half = shirt mask
  crowd(atlas, cols, rows, colors) {
    this.crowdMesh?.removeFromParent(); const n = this.spots.length / 4, g = new THREE.InstancedBufferGeometry(); g.setIndex([0, 1, 2, 2, 1, 3]); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3)); const o = new Float32Array(n * 3), a = new Float32Array(n * 4), c = new Float32Array(n * 3), C = new THREE.Color();
    for (let i = 0; i < n; i++) { const s = i * 4; for (let k = 0; k < 3; k++) o[i * 3 + k] = this.spots[s + k]; const u = this.spots[s + 3], team = u < 0.5 ? 0 : 1; a[s] = Math.floor(R() * cols); a[s + 1] = R(); a[s + 2] = team; a[s + 3] = 0.93 + R() * 0.12; const r = R(); C.set(r < 0.16 ? colors[team][0] : r < 0.22 ? colors[team][1] : ['#3f8f3a', '#5fae3e', '#2c6b45', '#6b3f8f', '#8a5fb0', '#d9c23c', '#e8e4d2', '#3a4250', '#59616e', '#b5532e'][Math.floor(R() * 10)]); c.set([C.r, C.g, C.b], i * 3); }
    g.setAttribute('o', new THREE.InstancedBufferAttribute(o, 3)); g.setAttribute('a', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('c', new THREE.InstancedBufferAttribute(c, 3)); g.instanceCount = n;
    const U = this.crowdU = { map: { value: atlas }, uT: { value: 0 }, uMood: { value: new THREE.Vector4(0.12, 0.12, 0, 0) }, uFlash: { value: 0.1 }, uGrid: { value: new THREE.Vector2(cols, rows) }, uBlur: { value: 0.5 } }; // mood.xy = joy per side, mood.zw = shock per side
    const m = new THREE.ShaderMaterial({ uniforms: U, vertexShader: `attribute vec3 o,c; attribute vec4 a; uniform float uT,uFlash; uniform vec4 uMood; uniform vec2 uGrid; varying vec2 vU; varying vec3 vC; varying float vF,vL; float h(float x){return fract(sin(x*91.17)*43758.5);}
      void main(){ float joy=a.z<.5?uMood.x:uMood.y, sh=a.z<.5?uMood.z:uMood.w; float f=1.6+a.y*1.1, ph=uT*f+a.y*40.; float act=step(h(a.y*7.+floor(uT*.35+a.y*9.)),joy); float shk=step(h(a.y*3.),sh); float row=shk>.5?3.:act>.5?(fract(ph*.5)<.5||joy>.65?2.:1.):0.;
       float up=act*(1.-shk)*abs(sin(ph*3.1416))*mix(.05,.34,joy); vec2 d=normalize(cameraPosition.xz-o.xz); vec3 r=vec3(d.y,0.,-d.x); float sway=sin(uT*1.1+o.x*.12+a.y)*.05; vec3 p=o+r*(position.x*1.06*a.w+sway)+vec3(0.,position.y*1.72*a.w-.32+up+.32*max(act,shk),0.);
       vU=vec2((a.x+uv0(position.x))/uGrid.x, (row+position.y)/(uGrid.y*2.)); vC=c; vL=clamp(.42+.018*o.y*0.+.25*a.y,0.,1.)*mix(1.,.72,smoothstep(12.,26.,o.y)); vF=step(.9994,h(a.y+floor(uT*9.+a.y*30.)*.013))*uFlash; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`.replace('uv0(position.x)', '(position.x+.5)'),
      fragmentShader: `uniform sampler2D map; uniform float uBlur; varying vec2 vU; varying vec3 vC; varying float vF,vL; void main(){ vec4 t=texture2D(map,vU,uBlur); if(t.a<mix(.5,.3,uBlur/3.)) discard; t.rgb/=max(t.a,.3); float k=clamp(texture2D(map,vU+vec2(0.,.5),uBlur).r/max(t.a,.3),0.,1.); vec3 c=mix(t.rgb,dot(t.rgb,vec3(.33))*vC*1.7,k)*vL*1.25+vF*vec3(6.); gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
    const o2 = this.crowdMesh = new THREE.Mesh(g, m); o2.layers.set(1); o2.frustumCulled = false; this.root.add(o2);
  }
  mood(j0, j1, s0 = 0, s1 = 0, flash = 0.2) { this.want = [j0, j1, s0, s1]; this.flash = flash; }
  update(dt) { this.t += dt; if (this.crowdU) { const u = this.crowdU; u.uT.value = this.t; const w = this.want || [0.12, 0.12, 0, 0], v = u.uMood.value; ['x', 'y', 'z', 'w'].forEach((k, i) => { v[k] += (w[i] - v[k]) * Math.min(1, dt * 5); }); u.uFlash.value += ((this.flash || 0) - u.uFlash.value) * Math.min(1, dt * 3); } this.adT.offset.x = (this.adT.offset.x + dt * (this.adMode === 'goal' ? 0.12 : 0.012)) % 1; this.ribbon.offset.x = (this.ribbon.offset.x - dt * 0.02) % 1; }
}

// ------------------------------------------------------------------ net: damped wave sheet pushed by the ball
class Net {
  constructor() {
    const pos = [], uv = [], ix = [], nb = [], pin = [], nrm = [], key = new Map(), X = G.HW + 0.05, H = G.H + 0.04, back = y => -(G.NET - 0.55 * y / H), st = 0.2;
    const node = (x, y, z, nx, ny, nz, p, u, v) => { const n = pos.length / 3; pos.push(x, y, z); uv.push(u, v); nrm.push(nx, ny, nz); pin.push(p ? 1 : 0); nb.push([]); const k = [x, y, z].map(q => Math.round(q * 200)).join(); if (key.has(k)) { nb[n].twin = key.get(k); } else key.set(k, n); return n; };
    const sheet = (nu, nv, f) => { const id = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) id.push(node(...f(i / nu, j / nv))); for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = id[j * (nu + 1) + i]; if (i < nu) { const b = id[j * (nu + 1) + i + 1]; nb[a].push(b); nb[b].push(a); } if (j < nv) { const b = id[(j + 1) * (nu + 1) + i]; nb[a].push(b); nb[b].push(a); } if (i < nu && j < nv) { const b = a + 1, c = id[(j + 1) * (nu + 1) + i]; ix.push(a, b, c, b, c + 1, c); } } };
    sheet(36, 13, (u, v) => { const y = v * H, x = (u * 2 - 1) * X; return [x, y, back(y), 0, 0.2, -1, v === 0, x, y]; });
    for (const s of [-1, 1]) sheet(9, 13, (u, v) => { const y = v * H, z = u * back(y); return [s * X, y, z, s, 0, 0, u === 0 || v === 0, z, y]; });
    sheet(36, 7, (u, v) => { const x = (u * 2 - 1) * X, z = v * back(H); return [x, H, z, 0, 1, 0, v === 0, x, z]; });
    const n = this.n = pos.length / 3; this.rest = new Float32Array(pos); this.d = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.nb = nb; this.pin = pin; this.nrm = nrm; for (let i = 0; i < n; i++) if (Math.abs(Math.abs(pos[i * 3]) - X) < 1e-3 && (pos[i * 3 + 1] > H - 1e-3)) pin[i] = 1;
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.map(q => q / 0.24), 2)); g.setIndex(ix); g.computeVertexNormals();
    const [c, x] = canvas(256, 256); x.strokeStyle = '#fff'; x.lineWidth = 11; for (const p of [0, 128, 256]) { x.beginPath(); x.moveTo(p, 0); x.lineTo(p, 256); x.moveTo(0, p); x.lineTo(256, p); x.stroke(); } x.fillStyle = '#fff'; for (const a of [0, 128, 256]) for (const b of [0, 128, 256]) { x.beginPath(); x.arc(a, b, 11, 0, 7); x.fill(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; this.mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false, color: '#dfe5ea', opacity: 0.8 }); this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.idle = true; this.sag();
  }
  sag() { const P = this.g.attributes.position.array; for (let i = 0; i < this.n * 3; i++) P[i] = this.rest[i] + this.d[i]; this.g.attributes.position.needsUpdate = true; }
  reset() { this.d.fill(0); this.v.fill(0); this.idle = true; this.sag(); }
  step(dt, ball) {
    const { d, v, rest, nb, pin, nrm, n } = this; let near = ball && ball.z < 0.1 && ball.z > -3 && Math.abs(ball.x) < G.HW + 1 && ball.y < G.H + 1; if (this.idle && !near) return; this.idle = false; const sub = Math.max(1, Math.round(dt / 0.008)), h = Math.min(dt / sub, 0.012); let e = 0;
    for (let s = 0; s < sub; s++) {
      for (let i = 0; i < n; i++) { if (pin[i]) continue; const a = nb[i], q = i * 3, L = a.length; if (a.twin !== undefined) { for (let k = 0; k < 3; k++) { d[q + k] = d[a.twin * 3 + k]; v[q + k] = v[a.twin * 3 + k]; } continue; } for (let k = 0; k < 3; k++) { let m = 0; for (let j = 0; j < L; j++) m += d[a[j] * 3 + k]; v[q + k] += ((m / L - d[q + k]) * 900 - d[q + k] * 26 - v[q + k] * 4.2) * h; } }
      for (let i = 0; i < n * 3; i++) { d[i] += v[i] * h; e = Math.max(e, Math.abs(d[i])); }
      if (near) for (let i = 0; i < n; i++) { if (pin[i]) continue; const q = i * 3, nx = nrm[q], ny = nrm[q + 1], nz = nrm[q + 2], dx = ball.x - rest[q], dy = ball.y - rest[q + 1], dz = ball.z - rest[q + 2], pen = dx * nx + dy * ny + dz * nz + G.BR; if (pen <= 0 || pen > 1.6) continue; const r2 = dx * dx + dy * dy + dz * dz - (pen - G.BR) ** 2; const w = pen * Math.exp(-r2 / (0.05 + pen * 0.42)); if (w < 0.015) continue; const cur = d[q] * nx + d[q + 1] * ny + d[q + 2] * nz; if (cur < w) { const f = w - cur; d[q] += nx * f; d[q + 1] += ny * f; d[q + 2] += nz * f; } }
    }
    if (e < 0.004 && !near) this.idle = true; this.sag();
  }
}

// ------------------------------------------------------------------ ball
export function makeBall() {
  const W = 1024, H = 512, [c, x] = canvas(W, H), im = x.createImageData(W, H), f = (1 + Math.sqrt(5)) / 2, V = [], F = []; for (const s of [-1, 1]) for (const t of [-f, f]) { V.push([0, s, t], [s, t, 0], [t, 0, s]); } const nv = V.map(v => { const l = Math.hypot(...v); return v.map(q => q / l); });
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) { const d = (a, b) => nv[a][0] * nv[b][0] + nv[a][1] * nv[b][1] + nv[a][2] * nv[b][2]; if (d(i, j) > 0.4 && d(j, k) > 0.4 && d(i, k) > 0.4) { const m = [0, 1, 2].map(q => nv[i][q] + nv[j][q] + nv[k][q]), l = Math.hypot(...m); F.push(m.map(q => q / l)); } }
  const all = [...nv.map(v => [v, 0.952]), ...F.map(v => [v, 0.98])]; const [bc, bx] = canvas(W, H), bi = bx.createImageData(W, H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const th = (j + 0.5) / H * Math.PI, ph = (i + 0.5) / W * Math.PI * 2, p = [-Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th)]; let a = -9, b = -9, w = 0; for (let k = 0; k < 32; k++) { const v = all[k][0], q = (v[0] * p[0] + v[1] * p[1] + v[2] * p[2]) + (k < 12 ? 0 : 0.0136); if (q > a) { b = a; a = q; w = k; } else if (q > b) b = q; } const e = a - b, seam = Math.min(1, e / 0.012), o = (j * W + i) * 4; let col = w < 12 ? [18, 24, 44] : [243, 244, 246];  const s = 0.35 + 0.65 * seam; for (let k = 0; k < 3; k++) { im.data[o + k] = col[k] * s; bi.data[o + k] = 255 * Math.min(1, e / 0.03); } im.data[o + 3] = bi.data[o + 3] = 255; }
  x.putImageData(im, 0, 0); bx.putImageData(bi, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.SphereGeometry(G.BR, 40, 28), new THREE.MeshPhysicalMaterial({ map: t, bumpMap: new THREE.CanvasTexture(bc), bumpScale: 0.6, roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.3 })); m.castShadow = true; m.receiveShadow = true; return m;
}
export function stadiumEnv(renderer) { // image-based light: dark bowl, bright floodlight ring, green bounce
  const s = new THREE.Scene(), b = (w, h, d, x, y, z, c, k = 1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); s.add(m); return m; }; b(40, 20, 40, 0, 6, 0, '#7d93b3', 0.9); b(40, 0.1, 40, 0, -3.5, 0, '#4f8a24', 0.9); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; const q = b(3, 0.9, 0.2, Math.cos(a) * 15, 9, Math.sin(a) * 15, '#fffaf0', 22); q.lookAt(0, 0, 0); } b(38, 3, 0.1, 0, 0, 19, '#4a4f63'); b(38, 3, 0.1, 0, 0, -19, '#4a4f63');
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, 0.02).texture; p.dispose(); return t;
}
