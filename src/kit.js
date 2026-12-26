// Paints original jersey designs: left half = front, right half = back, bottom strip = shorts.
import * as THREE from 'three';
export const lum = c => { const n = parseInt(c.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255; };
export const ink = c => (lum(c) > 0.55 ? '#10131a' : '#ffffff');
export const shade = (c, k) => { const n = parseInt(c.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))); return '#' + [n >> 16, (n >> 8) & 255, n & 255].map(v => f(v).toString(16).padStart(2, '0')).join(''); };
export function pattern(g, kind, a, b, x, y, w, h, flip) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = a; g.fillRect(x, y, w, h); g.fillStyle = b; const c = x + w / 2, s = flip ? -1 : 1;
  if (kind === 'stripes') for (let i = -7; i <= 7; i += 2) g.fillRect(c + (i - 0.5) * w * 0.0755, y, w * 0.0755, h);
  else if (kind === 'hoops') for (let i = 1; i < 12; i += 2) g.fillRect(x, y + i * h / 10, w, h / 10);
  else if (kind === 'pinstripe') for (let i = -14; i <= 14; i++) g.fillRect(c + i * w * 0.042 - w * 0.004, y, w * 0.008, h);
  else if (kind === 'halves') g.fillRect(flip ? c : x, y, w / 2, h);
  else if (kind === 'sash') { g.beginPath(); g.moveTo(c - s * w * 0.36, y); g.lineTo(c - s * w * 0.16, y); g.lineTo(c + s * w * 0.34, y + h); g.lineTo(c + s * w * 0.14, y + h); g.fill(); }
  else if (kind === 'chevron') { const t = h * 0.13; for (const [o, col] of [[0.26, b], [0.42, shade(a, -0.35)]]) { g.fillStyle = col; const Y = y + h * o; g.beginPath(); g.moveTo(x, Y - h * 0.18); g.lineTo(c, Y + h * 0.1); g.lineTo(x + w, Y - h * 0.18); g.lineTo(x + w, Y - h * 0.18 + t); g.lineTo(c, Y + h * 0.1 + t); g.lineTo(x, Y - h * 0.18 + t); g.fill(); } }
  else if (kind === 'gradient') { const l = g.createLinearGradient(0, y + h * 0.2, 0, y + h); l.addColorStop(0, a); l.addColorStop(1, b); g.fillStyle = l; g.fillRect(x, y, w, h); }
  else if (kind === 'panels') { g.fillRect(x, y, w * 0.13, h); g.fillRect(x + w * 0.87, y, w * 0.13, h); g.fillStyle = shade(a, 0.16); for (let i = 0; i < 9; i++) g.fillRect(x + w * 0.13, y + h * (0.12 + i * 0.1), w * 0.74, h * 0.022); }
  g.restore();
}
export function crest(g, x, y, r, a, b) { g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y - r); g.lineTo(x + r, y + r * 0.3); g.quadraticCurveTo(x + r * 0.8, y + r, x, y + r * 1.4); g.quadraticCurveTo(x - r * 0.8, y + r, x - r, y + r * 0.3); g.closePath(); g.fillStyle = b; g.fill(); g.lineWidth = r * 0.18; g.strokeStyle = ink(b); g.stroke(); g.fillStyle = a; g.beginPath(); g.arc(x, y + r * 0.05, r * 0.5, 0, 7); g.fill(); g.strokeStyle = ink(a); g.lineWidth = r * 0.12; g.stroke(); }
export function drawKit(kit, { keeper, num, name, big }) {
  const S = big ? 2048 : 1024, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d'); g.scale(S / 1024, S / 1024);
  const a = keeper ? kit.gk : kit.a, b = keeper ? kit.gk2 : kit.b, kind = keeper ? 'panels' : kit.pattern, F = '"Sofia Sans Extra Condensed", "Arial Narrow", sans-serif';
  pattern(g, kind, a, b, 0, 0, 512, 768, false); pattern(g, kind === 'chevron' ? 'gradient' : kind, a, kind === 'chevron' ? shade(a, -0.3) : b, 512, 0, 512, 768, true);
  g.globalAlpha = 0.05; g.fillStyle = '#000'; for (let y = 0; y < 768; y += 6) g.fillRect(0, y, 1024, 2); g.globalAlpha = 1;
  const main = ink(kind === 'stripes' || kind === 'pinstripe' || kind === 'sash' ? a : kind === 'halves' ? a : a), edge = main === '#ffffff' ? '#10131a' : '#ffffff';
  const K = 0.52, busy = !['plain', 'gradient', 'halves'].includes(kind); const text = (t, x, y, px, w = 900, lw = px * 0.07) => { g.font = `${w} ${px}px ${F}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.save(); g.translate(x, y); g.scale(K, 1); g.lineJoin = 'round'; g.lineWidth = lw; g.strokeStyle = edge; if (busy) g.strokeText(t, 0, 0); g.fillStyle = main; g.fillText(t, 0, 0); g.restore(); };
  g.save(); g.translate(256 + 56, 240); g.scale(K, 1); crest(g, 0, 0, 34, a, b); g.restore(); text('VOLTA', 256, 345, 104, 900, 9); text(String(num), 256 - 54, 250, 84, 900, 8);
  // back print: name on a shallow arc above a big number with a soft metallic fade
  { const px = Math.min(100, 760 / name.length); g.font = `900 ${px}px ${F}`; const gap = px * 0.05, ws = [...name].map(c => g.measureText(c).width * K + gap), W = ws.reduce((p, q) => p + q, 0), Ra = 520; let u = -W / 2; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; [...name].forEach((c, i) => { const th = (u + ws[i] / 2) / Ra; u += ws[i]; g.save(); g.translate(768 + Math.sin(th) * Ra, 176 + (1 - Math.cos(th)) * Ra); g.rotate(th); g.scale(K, 1); g.lineWidth = 11; g.strokeStyle = edge; g.strokeText(c, 0, 0); g.fillStyle = main; g.fillText(c, 0, 0); g.restore(); }); }
  { g.save(); g.translate(768, 395); g.scale(K, 1); g.font = `900 370px ${F}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 20; g.strokeStyle = edge; g.strokeText(String(num), 0, 0); const l = g.createLinearGradient(0, -140, 0, 140); l.addColorStop(0, main); l.addColorStop(1, main === '#ffffff' ? '#c3c8d2' : '#2a2f3a'); g.fillStyle = l; g.fillText(String(num), 0, 0); g.restore(); }
  const s = keeper ? kit.gk2 : kit.shorts; g.fillStyle = s; g.fillRect(0, 768, 1024, 256); g.fillStyle = keeper ? kit.gk : kit.a; if (s === g.fillStyle) g.fillStyle = b; for (const x of [0, 512]) { g.fillRect(x, 768, 34, 256); g.fillRect(x + 478, 768, 34, 256); }
  g.fillStyle = shade(s, -0.25); g.fillRect(0, 768, 1024, 14); g.font = `900 78px ${F}`; g.textAlign = 'center'; g.fillStyle = ink(s); g.save(); g.translate(376, 930); g.scale(.7, 1); g.fillText(String(num), 0, 0); g.restore();
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.channel = 1; t.anisotropy = 8; return t;
}
