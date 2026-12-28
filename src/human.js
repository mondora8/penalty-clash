// Builds skinned football players from the baked CC0 MakeHuman pack.
import * as THREE from 'three';
import { byId } from '../shared/roster.js';
import { drawKit } from './kit.js';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
const TA = { u8: Uint8Array, u16: Uint16Array, i16: Int16Array, f32: Float32Array };
export async function gunzip(url) {
  const r = await fetch(url); if (!r.ok) throw Error(url + ' ' + r.status); let b = await r.arrayBuffer();
  if (new Uint8Array(b, 0, 2)[0] === 0x1f) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(b).getUint32(0, true); return { h: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), buf: b, off: 4 + n };
}
let H, D; const get = r => new TA[r[0]](D.buf, D.off + r[1], r[2]);
const texs = new Map(), loader = new THREE.TextureLoader();
export const tex = (name, srgb = true, wrap = false) => { const k = name + srgb; let t = texs.get(k); if (!t) { t = loader.load(`assets/tex/${name}.webp`); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; texs.set(k, t); } return t; };
export async function loadHuman() { D = await gunzip('assets/human.bin'); H = D.h; for (const k of ['hideTee', 'hideLong', 'hideBoot']) H.body['_' + k] = get(H.body[k]); prepRegions(); }

const points = id => { const s = get(H.chars[id].p), P = new Float32Array(s.length); for (let i = 0; i < s.length; i++) P[i] = s[i] / 25000; for (let i = 1; i < s.length; i += 3) P[i] += 1; return P; };
const mean = (P, l) => { const v = new V3(); for (const i of l) { v.x += P[i * 3]; v.y += P[i * 3 + 1]; v.z += P[i * 3 + 2]; } return v.divideScalar(l.length); };
function fit(part, P) {
  const refs = get(part.refs), w = get(part.refw), o = get(part.offs), n = refs.length / 3, out = new Float32Array(n * 3);
  const sc = part.scale.map(([a, b, d], k) => Math.abs(P[a * 3 + k] - P[b * 3 + k]) / d);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { let v = o[i * 3 + c] * sc[c]; for (let k = 0; k < 3; k++) v += P[refs[i * 3 + k] * 3 + c] * w[i * 3 + k]; out[i * 3 + c] = v; }
  return out;
}
function normals(pos, idx, weld) { // weld[i] = representative id so seams stay smooth
  const n = pos.length / 3, acc = new Float32Array(((weld ? Math.max(...sample(weld)) : n) + 1) * 3), o = new Float32Array(n * 3);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) { const j = (weld ? weld[idx[i + k]] : idx[i + k]) * 3; acc[j] += nx; acc[j + 1] += ny; acc[j + 2] += nz; }
  }
  for (let i = 0; i < n; i++) { const j = (weld ? weld[i] : i) * 3, l = Math.hypot(acc[j], acc[j + 1], acc[j + 2]) || 1; o[i * 3] = acc[j] / l; o[i * 3 + 1] = acc[j + 1] / l; o[i * 3 + 2] = acc[j + 2] / l; }
  return o;
}
function sample(w) { let m = 0; for (let i = 0; i < w.length; i++) if (w[i] > m) m = w[i]; return [m]; }
function weldOf(pos) { const m = new Map(), w = new Uint32Array(pos.length / 3); for (let i = 0; i < w.length; i++) { const k = Math.round(pos[i * 3] * 5e3) + ',' + Math.round(pos[i * 3 + 1] * 5e3) + ',' + Math.round(pos[i * 3 + 2] * 5e3); let v = m.get(k); if (v === undefined) m.set(k, v = i); w[i] = v; } return w; }
// subset of a mesh with only the given triangles
function carve(idx, keep) { const map = new Map(), order = [], out = []; for (let t = 0; t < idx.length; t += 3) if (keep(t)) for (let k = 0; k < 3; k++) { const v = idx[t + k]; let n = map.get(v); if (n === undefined) { map.set(v, n = order.length); order.push(v); } out.push(n); } return { order, idx: out }; }
const pick = (a, order, s) => { const o = new a.constructor(order.length * s); order.forEach((v, i) => { for (let k = 0; k < s; k++) o[i * s + k] = a[v * s + k]; }); return o; };

// face regions, authored once on a reference head (topology is shared by every character)
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function prepRegions() {
  const P = points('varga'), mh = get(H.body.mh), n = mh.length, j = get(H.body.j), w = get(H.body.w), names = H.bones.map(b => b.n), headB = names.indexOf('Head'), neckB = names.indexOf('Neck');
  let top = -9, front = -9; const hy = mean(P, H.bones[headB].h).y;
  for (let i = 0; i < n; i++) { const v = mh[i] * 3; if (P[v + 1] > hy - 0.02) { top = Math.max(top, P[v + 1]); front = Math.max(front, P[v + 2]); } }
  const beard = new Float32Array(n), scalp = new Float32Array(n), isHead = new Uint8Array(n);
  const moved = new Set(); for (const e in H.expr) for (const v of get(H.expr[e].i)) moved.add(v);
  // mouth centre = where "roar" stretches most vertically
  const ei = get(H.expr.roar.i), ed = get(H.expr.roar.d); let up = 0, lo = 0, mu = [0, 0, 0], ml = [0, 0, 0];
  ei.forEach((v, q) => { const dy = ed[q * 3 + 1]; if (P[v * 3 + 2] > front - 0.05) { if (dy > up) { up = dy; mu = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]; } if (dy < lo) { lo = dy; ml = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]; } } });
  const L = H.face = { top, front, hy };
  const si = get(H.expr.smile.i), sd = get(H.expr.smile.d); let bx = 0, my = 0; si.forEach((v, q) => { const m = Math.abs(sd[q * 3]); if (m > bx) { bx = m; my = P[v * 3 + 1]; } }); L.mouth = my;
  for (let i = 0; i < n; i++) {
    const v = mh[i] * 3, x = Math.abs(P[v]), y = P[v + 1], z = P[v + 2]; let hw = 0; for (let k = 0; k < 4; k++) if (j[i * 4 + k] === headB || j[i * 4 + k] === neckB) hw += w[i * 4 + k];
    isHead[i] = hw > 120 || moved.has(mh[i]) ? 1 : 0; if (!isHead[i]) continue;
    const zf = front - z; // depth behind nose tip
    const eyeY = my + 0.068, side = ss(0.018, 0.05, x); // cheek line rises toward the sideburns
    let b = ss(my + 0.028 + side * 0.03, my + 0.008 + side * 0.012, y) * ss(my - 0.115, my - 0.07, y) * ss(0.165, 0.125, zf);
    b = Math.max(b, ss(0.085, 0.1, zf) * ss(0.135, 0.12, zf) * ss(0.05, 0.062, x) * ss(eyeY + 0.03, eyeY - 0.01, y) * ss(my - 0.06, my - 0.03, y));
    beard[i] = b * (hw > 60 ? 1 : 0.4);
    const line = eyeY + 0.068 - ss(0.03, 0.075, x) * 0.012; // hairline
    scalp[i] = Math.max(ss(line - 0.004, line + 0.012, y), ss(0.112, 0.128, zf) * ss(eyeY - 0.075, eyeY - 0.045, y)) * (x > 0.078 && zf < 0.14 && y < eyeY + 0.03 ? 0 : 1);
  }
  H.reg = { beard, scalp, isHead };
}

// ------------------------------------------------------------------ rig
export class Rig {
  constructor(P, joints, parents) {
    this.heads = H.bones.map(b => mean(P, b.h)); this.tails = H.bones.map(b => mean(P, b.t)); this.names = H.bones.map(b => b.n);
    this.bones = H.bones.map(b => { const o = new THREE.Bone(); o.name = b.n; return o; });
    H.bones.forEach((b, i) => { if (b.p >= 0) { this.bones[b.p].add(this.bones[i]); this.bones[i].position.copy(this.heads[i]).sub(this.heads[b.p]); } else this.bones[i].position.copy(this.heads[i]); });
    this.skeleton = new THREE.Skeleton(this.bones, this.heads.map(h => new THREE.Matrix4().makeTranslation(-h.x, -h.y, -h.z)));
    this.J = joints; this.par = parents; this.map = joints.map(n => this.names.indexOf(n)); const ix = n => joints.indexOf(n); this.ix = Object.fromEntries(joints.map((n, i) => [n, i]));
    this.off = joints.map((n, i) => parents[i] < 0 ? this.heads[this.map[i]].clone() : this.heads[this.map[i]].clone().sub(this.heads[this.map[parents[i]]]));
    this.A = joints.map((n, i) => { // rest pose -> T pose
      const q = new Q4(), s = n.startsWith('Left') ? 1 : -1, d = this.tails[this.map[i]].clone().sub(this.heads[this.map[i]]).normalize();
      if (/Arm|Hand/.test(n)) { const kids = { Arm: 'ForeArm', ForeArm: 'Hand' }, m = n.replace(/Left|Right/, ''); if (kids[m]) d.copy(this.heads[this.names.indexOf(n.replace(m, kids[m]))]).sub(this.heads[this.map[i]]).normalize(); q.setFromUnitVectors(d, new V3(s, 0, 0)); }
      else if (/UpLeg|Leg$/.test(n)) { const c = this.heads[this.names.indexOf(n.includes('UpLeg') ? n.replace('UpLeg', 'Leg') : n.replace('Leg', 'Foot'))]; d.copy(c).sub(this.heads[this.map[i]]).normalize(); q.setFromUnitVectors(d, new V3(0, -1, 0)); }
      return q;
    });
    this.hipH = this.heads[0].y; this.footH = this.heads[this.names.indexOf('LeftFoot')].y; this.toeH = this.heads[this.names.indexOf('LeftToeBase')].y;
    this.B = joints.map(() => new Q4()); this.X = joints.map(() => new V3());
    // finger curl axes (rest space)
    this.fing = []; for (const S of ['Left', 'Right']) {
      const h = this.names.indexOf(S + 'Hand'), at = n => this.heads[this.names.indexOf(S + 'Hand' + n)], a = at('Index1').clone().sub(this.heads[h]), b = at('Pinky1').clone().sub(this.heads[h]), palm = a.clone().cross(b).normalize(); if (S === 'Left') palm.negate(); // out of the palm, not the back of the hand: fingers flex toward it
      this[S + 'Palm'] = palm; this[S + 'Fwd'] = a.add(b).normalize();
      for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) for (let k = 1; k <= 3; k++) { const i = this.names.indexOf(S + 'Hand' + f + k); if (i < 0) continue; const dir = this.tails[i].clone().sub(this.heads[i]).normalize(); this.fing.push({ i, S, f, k, ax: dir.clone().cross(palm).normalize(), sp: palm.clone().multiplyScalar(S === 'Left' ? -1 : 1) }); }
    }
    this.curl = { Left: 0.3, Right: 0.3 };
  }
}

export const buildRig = (id, anim) => new Rig(points(id), anim.h.joints, anim.h.parents);

// ------------------------------------------------------------------ materials
const matCache = new Map(); const cached = (k, f) => { let m = matCache.get(k); if (!m) matCache.set(k, m = f()); return m; };
function skinMat(p, hd, buzz) {
  return cached(`skin${p.id}${hd}${buzz}`, () => {
    const m = new THREE.MeshStandardMaterial({ map: tex(`skin_${p.skin}_${hd ? '2k' : '1k'}`), color: new THREE.Color(p.tint), roughness: 0.52, metalness: 0, envMapIntensity: 0.75 });
    const hc = new THREE.Color(p.hairColor); m.userData = { hair: { value: hc }, bd: { value: new THREE.Vector2(p.beard, buzz ? 0.93 : 0.5) } };
    m.onBeforeCompile = s => { s.uniforms.uHair = m.userData.hair; s.uniforms.uBd = m.userData.bd;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 reg; varying vec2 vReg; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvReg=reg; vRest=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vReg; varying vec3 vRest; uniform vec3 uHair; uniform vec2 uBd; float hs(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
        float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hs(i),hs(i+vec3(1,0,0)),f.x),mix(hs(i+vec3(0,1,0)),hs(i+vec3(1,1,0)),f.x),f.y),mix(mix(hs(i+vec3(0,0,1)),hs(i+vec3(1,0,1)),f.x),mix(hs(i+vec3(0,1,1)),hs(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float n1=vn(vRest*vec3(900.,420.,900.)), n2=vn(vRest*140.); float bd=smoothstep(.12,.75,vReg.x*(.82+.36*n2))*uBd.x*(.62+.5*n1), sc=smoothstep(.1,.8,vReg.y*(.9+.2*n2))*uBd.y*(.8+.28*n1);
        float hairAmt=clamp(max(bd,sc),0.,.97); diffuseColor.rgb=mix(diffuseColor.rgb,uHair*(.5+.7*n1),hairAmt);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor+(n1-.5)*.12,.9,hairAmt);')
      // warm wrap so skin does not go grey at the terminator
      .replace('#include <opaque_fragment>', `float fr=pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.); outgoingLight+=diffuseColor.rgb*vec3(.045,.016,.010)*(1.-hairAmt)+diffuseColor.rgb*vec3(.14,.09,.07)*fr*(1.-hairAmt);\n#include <opaque_fragment>`); };
    m.customProgramCacheKey = () => 'skin1'; return m;
  });
}
const hairMat = (style, color) => cached('hair' + style + color, () => { const m = new THREE.MeshStandardMaterial({ map: tex('hair_' + style), color: new THREE.Color(color).multiplyScalar(1.5), roughness: 0.7, envMapIntensity: 0.35, side: THREE.DoubleSide, alphaTest: 0.28, alphaToCoverage: true });
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n{ float l=min(dot(sampledDiffuseColor.rgb,vec3(.33)),.62); diffuseColor.rgb=diffuse*(.18+l*1.5)*mix(.45,1.,smoothstep(.2,.95,sampledDiffuseColor.a)); }'); }; m.customProgramCacheKey = () => 'hair1'; return m; });
const browMat = (b, c) => cached('brow' + b + c, () => new THREE.MeshStandardMaterial({ map: tex('brow_' + b), color: new THREE.Color(c).multiplyScalar(1.3), roughness: 0.8, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }));

// ------------------------------------------------------------------ character
export function buildHuman(id, { kit, hair, keeper = false, anim, hd = false, lite = false }) {
  const p = byId[id], P = points(id), rig = new Rig(P, anim.h.joints, anim.h.parents), group = new THREE.Group(), B = H.body, mh = get(B.mh), buv = get(B.uv), bj = get(B.j), bw = get(B.w), bi = get(B.index); hair = hair || p.hair;
  const pos = new Float32Array(mh.length * 3); for (let i = 0; i < mh.length; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = P[mh[i] * 3 + k];
  const nor = normals(pos, bi, mh), hide = B[keeper ? '_hideLong' : '_hideTee'], hb = B._hideBoot, kneeY = rig.heads[rig.names.indexOf('LeftLeg')].y, wrist = {}, handSet = new Set();
  for (const S of ['Left', 'Right']) wrist[S] = [rig.heads[rig.names.indexOf(S + 'Hand')], rig.heads[rig.names.indexOf(S + 'ForeArm')]];
  rig.names.forEach((n, i) => { if (/Hand/.test(n)) handSet.add(i); });
  const isGlove = new Uint8Array(mh.length); if (keeper) for (let i = 0; i < mh.length; i++) { let w = 0; for (let k = 0; k < 4; k++) if (handSet.has(bj[i * 4 + k])) w += bw[i * 4 + k]; if (w > 40) isGlove[i] = 1; else { const [a, b] = wrist[pos[i * 3] > 0 ? 'Left' : 'Right'], d = b.clone().sub(a).normalize(), q = new V3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).sub(a), al = q.dot(d); if (Math.abs(pos[i * 3]) > 0.35 && al < 0.055 && q.addScaledVector(d, -al).length() < 0.08) isGlove[i] = 1; } }
  const sockTop = kneeY - 0.045, reg = H.reg;
  const zone = t => { const a = bi[t], b = bi[t + 1], c = bi[t + 2], A = mh[a], Bb = mh[b], C = mh[c]; if ((hb[A] && hb[Bb] && hb[C]) || (hide[A] && hide[Bb] && hide[C])) return 0; if (isGlove[a] && isGlove[b] && isGlove[c]) return 4; const y = (pos[a * 3 + 1] + pos[b * 3 + 1] + pos[c * 3 + 1]) / 3; if (y < sockTop - 0.05 && Math.abs(pos[a * 3]) < 0.45) return 3; if (y < sockTop + 0.05 && Math.abs(pos[a * 3]) < 0.45) return 5; return reg.isHead[a] || reg.isHead[b] || reg.isHead[c] ? 1 : 2; };
  const tuck = new Float32Array(mh.length * 3), sq = fit(H.parts[keeper ? 'shirtLong' : 'shirt'], P), nk = rig.heads[rig.names.indexOf('Neck')].y; let sleeve = 0; for (let i = 0; i < sq.length; i += 3) sleeve = Math.max(sleeve, Math.abs(sq[i]));
  for (let i = 0; i < mh.length; i++) { const y = pos[i * 3 + 1], x = Math.abs(pos[i * 3]), w = y > rig.hipH || x > 0.3 ? ss(sleeve - 0.005, sleeve - 0.05, x) * ss(nk + 0.015, nk - 0.03, y) : 0; for (let k = 0; k < 3; k++) { tuck[i * 3 + k] = -nor[i * 3 + k] * 0.013 * w; pos[i * 3 + k] += tuck[i * 3 + k]; } } // covered skin sits just under the shirt
  const zones = new Uint8Array(bi.length / 3); for (let t = 0; t < bi.length; t += 3) zones[t / 3] = zone(t);
  const add = (g, m, name) => { const s = new THREE.SkinnedMesh(g, m); s.name = name; s.frustumCulled = false; s.castShadow = true; s.receiveShadow = true; s.bind(rig.skeleton, new THREE.Matrix4()); group.add(s); return s; };
  const geo = (ps, ns, uv, j, w, idx) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(ps, 3)); g.setAttribute('normal', new THREE.BufferAttribute(ns, 3)); if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, uv instanceof Uint16Array)); g.setAttribute('skinIndex', new THREE.BufferAttribute(j, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4, true)); g.setIndex(idx); return g; };
  const faces = []; // meshes that carry expressions
  const names = Object.keys(H.expr), morphP = lite ? [] : names.map(n => { const e = H.expr[n], i = get(e.i), d = get(e.d), M = P.slice(); i.forEach((v, q) => { for (let k = 0; k < 3; k++) M[v * 3 + k] += d[q * 3 + k] / 2e5; }); return M; });
  const buzz = hair === 'buzz', sm = skinMat(p, hd, buzz);
  for (const z of [1, 2, 3, 4]) {
    const c = carve(bi, t => zones[t / 3] === z || (zones[t / 3] === 5 && (z === 2 || z === 3))); if (!c.idx.length) continue; const ps = pick(pos, c.order, 3), ns = pick(nor, c.order, 3), g = geo(ps, ns, pick(buv, c.order, 2), pick(bj, c.order, 4), pick(bw, c.order, 4), c.idx);
    if (z <= 2) {
      const r = new Float32Array(c.order.length * 2); if (z === 1) c.order.forEach((v, i) => { r[i * 2] = reg.beard[v]; r[i * 2 + 1] = reg.scalp[v]; }); g.setAttribute('reg', new THREE.BufferAttribute(r, 2));
      if (z === 1 && !lite) { g.morphTargetsRelative = true; g.morphAttributes.position = []; g.morphAttributes.normal = []; for (const M of morphP) { const mp = new Float32Array(pos.length); for (let i = 0; i < mh.length; i++) for (let k = 0; k < 3; k++) mp[i * 3 + k] = M[mh[i] * 3 + k] + tuck[i * 3 + k]; const mn = pick(normals(mp, bi, mh), c.order, 3), q = pick(mp, c.order, 3); for (let i = 0; i < q.length; i++) { q[i] -= ps[i]; mn[i] -= ns[i]; } g.morphAttributes.position.push(new THREE.BufferAttribute(q, 3)); g.morphAttributes.normal.push(new THREE.BufferAttribute(mn, 3)); } }
      const s = add(g, sm, z === 1 ? 'head' : 'skin'); if (z === 1 && !lite) faces.push(s);
    } else {
      const col = new Float32Array(c.order.length * 3), white = new THREE.Color(1, 1, 1), main = new THREE.Color(z === 3 ? kit.socks : kit.gloves), trim = new THREE.Color(z === 3 ? kit.b : kit.gk);
      for (let i = 0; i < c.order.length; i++) { const y = ps[i * 3 + 1], up = z === 3 ? ss(sockTop - 0.05, sockTop - 0.02, y) : 0; const f = z === 3 ? 0.0035 * ss(0.12, 0.2, y) + up * 0.004 + Math.max(0, ns[i * 3 + 2]) * 0.006 * ss(0.12, 0.22, y) * ss(sockTop, sockTop - 0.08, y) : 0.0065; for (let k = 0; k < 3; k++) ps[i * 3 + k] += ns[i * 3 + k] * f; const cc = z === 4 && ns[i * 3 + 2] > 0.55 ? trim : z === 3 ? white : main; col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: z === 3 ? 0.92 : 0.6 }); if (z === 3) { m.normalMap = tex('fabric_n', false, true).clone(); m.normalMap.repeat.set(60, 60); m.normalScale.set(0.6, 0.6); m.side = THREE.DoubleSide; m.onBeforeCompile = s => { s.uniforms.uA = { value: main }; s.uniforms.uT = { value: trim }; s.uniforms.uY = { value: sockTop }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvY=position.y;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vY; uniform vec3 uA,uT; uniform float uY;').replace('#include <map_fragment>', 'if(vY>uY) discard; diffuseColor.rgb = (vY>uY-.045 || (vY<uY-.07 && vY>uY-.085)) ? uT : uA;'); }; m.customProgramCacheKey = () => 'sock1'; } add(g, m, z === 3 ? 'socks' : 'gloves');
    }
  }
  const proxy = (name, mat, opt = {}) => {
    const q = H.parts[name], ps = fit(q, P), idx = get(q.index), ns = normals(ps, idx, weldOf(ps)), g = geo(ps, ns, get(q.uv), get(q.j), get(q.w), new THREE.BufferAttribute(idx, 1));
    if (q.morph && !lite) { g.morphTargetsRelative = true; g.morphAttributes.position = morphP.map(M => { const a = fit(q, M); for (let i = 0; i < a.length; i++) a[i] -= ps[i]; return new THREE.BufferAttribute(a, 3); }); }
    const s = add(g, mat, name); if (q.morph && !lite) faces.push(s); if (opt.noShadow) s.castShadow = false; return s;
  };
  // clothes get a second, planar UV set so the printed design is undistorted front and back
  const kitTex = drawKit(kit, { keeper, num: p.num, name: p.short, big: hd });
  const cloth = (name, shorts) => {
    const q = H.parts[name], ps0 = fit(q, P), idx0 = get(q.index), ns0 = normals(ps0, idx0, weldOf(ps0)), uv0 = get(q.uv), j0 = get(q.j), w0 = get(q.w), ord = [], idx = [], seen = new Map(), u1 = [];
    const back = v => ns0[v * 3 + 2] < 0; let y0 = 9, y1 = -9; for (let i = 1; i < ps0.length; i += 3) { y0 = Math.min(y0, ps0[i]); y1 = Math.max(y1, ps0[i]); }
    for (let t = 0; t < idx0.length; t += 3) { let s = 0; for (let k = 0; k < 3; k++) s += ns0[idx0[t + k] * 3 + 2]; const bk = s < 0 ? 1 : 0; for (let k = 0; k < 3; k++) { const v = idx0[t + k], key = v * 2 + bk; let n = seen.get(key); if (n === undefined) { seen.set(key, n = ord.length); ord.push(v); const X = shorts ? 0.27 : 0.42, u = Math.min(1, Math.max(0, 0.5 + (bk ? -1 : 1) * ps0[v * 3] / (2 * X))), vv = (y1 - ps0[v * 3 + 1]) / (y1 - y0); u1.push(bk * 0.5 + 0.004 + u * 0.492, shorts ? 0.75 + vv * 0.25 : vv * 0.748); } idx.push(n); } }
    const g = geo(pick(ps0, ord, 3), pick(ns0, ord, 3), pick(uv0, ord, 2), pick(j0, ord, 4), pick(w0, ord, 4), idx); g.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(u1), 2));
    const m = new THREE.MeshStandardMaterial({ map: kitTex, normalMap: tex('kit_n', false), roughness: 0.6, side: THREE.DoubleSide }); m.normalScale.set(1.1, 1.1); return add(g, m, shorts ? 'shorts' : 'shirt');
  };
  const parts = { shirt: cloth(keeper ? 'shirtLong' : 'shirt', false), shorts: cloth('shorts', true) };
  const bm = new THREE.MeshStandardMaterial({ map: tex('boot_src'), color: new THREE.Color(kit.boots), roughness: 0.34, metalness: 0.05 });
  const trim = new THREE.Color(kit.b); bm.onBeforeCompile = s => { s.uniforms.uTrim = { value: trim }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; uniform vec3 uTrim;').replace('#include <map_fragment>', '#include <map_fragment>\n{ float l=dot(sampledDiffuseColor.rgb,vec3(.33)); vec3 c=diffuse*(.55+l*1.1); float st=step(.5,fract(vRest.z*16.+vRest.y*9.))*step(.035,vRest.y)*step(vRest.y,.075)*step(-.02,vRest.z)*step(vRest.z,.08); c=mix(c,uTrim,st*.9); c=mix(vec3(.03),c,smoothstep(.012,.018,vRest.y)); diffuseColor.rgb=c; }'); }; bm.customProgramCacheKey = () => 'boot1';
  proxy('boots', bm);
  if (!buzz) proxy('hair_' + hair, hairMat(hair, p.hairColor));
  proxy('brow_' + p.brow, browMat(p.brow, p.hairColor), { noShadow: true });
  proxy('eyes', cached('eye' + p.eyes, () => new THREE.MeshPhysicalMaterial({ map: tex('eye_' + p.eyes), alphaTest: 0.5, color: '#e9e4e0', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.2 })), { noShadow: true });
  if (!lite) {
    proxy('lashes', cached('lash', () => new THREE.MeshStandardMaterial({ map: tex('lashes'), color: '#0a0706', transparent: true, depthWrite: false, side: THREE.DoubleSide })), { noShadow: true });
    proxy('teeth', cached('teeth', () => new THREE.MeshStandardMaterial({ map: tex('teeth'), roughness: 0.25 })), { noShadow: true }); proxy('tongue', cached('tongue', () => new THREE.MeshStandardMaterial({ color: '#a5443f', roughness: 0.4 })), { noShadow: true });
  }
  group.add(rig.bones[0]);
  const face = Object.fromEntries(names.map((n, i) => [n, i]));
  return { id, p, group, rig, keeper, height: H.chars[id].h, setFace(w) { for (const f of faces) for (const n of names) f.morphTargetInfluences[face[n]] = w[n] || 0; }, dispose() { group.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); for (const k in parts) parts[k].material.dispose(); kitTex.dispose(); rig.skeleton.dispose(); group.removeFromParent(); } };
}
