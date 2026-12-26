// Fictional squad pool. Stats drive the authoritative simulation; looks drive the 3D character.
// build: macro sliders + face detail sliders understood by tools/bake_human.py
export const SHOOTERS = [
  { id: 'varga', name: 'Mateo Varga', short: 'VARGA', num: 10, nick: 'The Architect', persona: 'Calm playmaker. Bends it like a compass.',
    power: 78, accuracy: 90, curve: 95, composure: 88, kick: 'kickB', runup: 'smooth', celebrate: 'airplane', despair: 'headhands', idle: 'idle', hair: 'curl', hairColor: '#2a1a10', beard: 0.55, brow: 'eyebrow001', eyes: 'brown', skin: 'young_caucasian_male2', tint: '#f3dcc8',
    build: { gender: 1, age: 0.12, muscle: 0.62, weight: 0.42, height: 0.5, african: 0.05, asian: 0.05, caucasian: 0.9, d: { jaw: 0.35, chinWidth: 0.2, noseHump: 0.5, noseLength: 0.3, cheekBones: 0.4, browDepth: 0.3, headOval: 0.4, upperLip: 0.1, eyeSpacing: 0.1, vShape: 0.4 } } },
  { id: 'adisa', name: 'Kofi Adisa', short: 'ADISA', num: 9, nick: 'Thunder', persona: 'Explosive striker. Hits first, smiles later.',
    power: 97, accuracy: 74, curve: 60, composure: 76, kick: 'kickC', runup: 'power', celebrate: 'backflip', despair: 'kneel', idle: 'idle2', hair: 'buzz', hairColor: '#0b0808', beard: 0.35, brow: 'eyebrow009', eyes: 'brown', skin: 'young_african_male', tint: '#fff0e2',
    build: { gender: 1, age: 0.08, muscle: 0.88, weight: 0.5, height: 0.66, african: 1, asian: 0, caucasian: 0, d: { jaw: 0.4, headSquare: 0.4, cheekBones: 0.3, noseWidth: 0.2, lowerLip: 0.3, shoulders: 0.5, vShape: 0.7, neckWidth: 0.4 } } },
  { id: 'tanabe', name: 'Hiro Tanabe', short: 'TANABE', num: 11, nick: 'The Needle', persona: 'Perfectionist. Finds the postage stamp.',
    power: 70, accuracy: 97, curve: 80, composure: 92, kick: 'kickB', runup: 'stutter', celebrate: 'bow', despair: 'hips', idle: 'idle', hair: 'short1', hairColor: '#100c0c', beard: 0, brow: 'eyebrow006', eyes: 'brownlight', skin: 'young_asian_male', tint: '#f6e2cc',
    build: { gender: 1, age: 0.13, muscle: 0.62, weight: 0.4, height: 0.86, african: 0, asian: 1, caucasian: 0, d: { headOval: 0.5, jaw: 0.25, chinHeight: 0.15, noseLength: 0.1, eyeFold: 0.25, cheekBones: 0.4, faceFat: -0.4 } } },
  { id: 'diallo', name: 'Amara Diallo', short: 'DIALLO', num: 17, nick: 'Lightning', persona: 'Fearless and fast. Celebrates like it is a final.',
    power: 88, accuracy: 82, curve: 76, composure: 80, kick: 'kickA', runup: 'quick', celebrate: 'cartwheel', despair: 'face', idle: 'idle2', hair: 'puff', hairColor: '#120c0a', beard: 0, brow: 'eyebrow003', eyes: 'brown', skin: 'young_african_female', tint: '#fff4e8',
    build: { gender: 0, age: 0.06, muscle: 0.72, weight: 0.42, height: 0.72, cup: 0.25, african: 1, asian: 0, caucasian: 0, d: { headHeart: 0.35, cheekBones: 0.5, upperLip: 0.3, lowerLip: 0.3, noseWidth: -0.1, eyeSize: 0.2, jaw: -0.1 } } },
  { id: 'solheim', name: 'Ingrid Solheim', short: 'SOLHEIM', num: 8, nick: 'Ice', persona: 'Never blinks. The keeper always does.',
    power: 82, accuracy: 91, curve: 72, composure: 97, kick: 'kickB', runup: 'smooth', celebrate: 'arms', despair: 'hips', idle: 'idle', hair: 'pony', hairColor: '#c9a263', beard: 0, brow: 'eyebrow002', eyes: 'ice', skin: 'young_caucasian_female', tint: '#ffece0',
    build: { gender: 0, age: 0.1, muscle: 0.66, weight: 0.44, height: 0.72, cup: 0.25, african: 0, asian: 0, caucasian: 1, d: { cheekBones: 0.5, jaw: 0.25, chinProminence: 0.2, noseBridge: -0.2, noseTip: 0.3, eyeTilt: 0.2, headOval: 0.3 } } },
  { id: 'quintao', name: 'Rafael Quintão', short: 'QUINTÃO', num: 23, nick: 'O Mágico', persona: 'Veteran showman. Dances before the net stops moving.',
    power: 74, accuracy: 86, curve: 92, composure: 90, kick: 'kickA', runup: 'stutter', celebrate: 'dance', despair: 'headhands', idle: 'idle2', hair: 'slick', hairColor: '#1a1210', beard: 0.85, brow: 'eyebrow012', eyes: 'green', skin: 'middleage_caucasian_male', tint: '#eccfb2',
    build: { gender: 1, age: 0.24, muscle: 0.6, weight: 0.56, height: 0.46, african: 0.35, asian: 0.05, caucasian: 0.6, d: { noseWidth: 0.35, noseLength: 0.3, headRound: 0.3, faceFat: 0.2, browDepth: 0.4, mouthWidth: 0.3, cheekVolume: 0.2 } } },
  { id: 'brandt', name: 'Tomas Brandt', short: 'BRANDT', num: 4, nick: 'The Hammer', persona: 'Centre-back. One plan: straight through it.',
    power: 94, accuracy: 79, curve: 52, composure: 84, kick: 'kickC', runup: 'power', celebrate: 'flex', despair: 'kneel', idle: 'idle', hair: 'short2', hairColor: '#7a5230', beard: 0.65, brow: 'eyebrow008', eyes: 'deepblue', skin: 'young_caucasian_male', tint: '#ffe6d8',
    build: { gender: 1, age: 0.16, muscle: 0.8, weight: 0.6, height: 0.88, african: 0, asian: 0, caucasian: 1, d: { headSquare: 0.7, jaw: 0.6, chinWidth: 0.5, chinProminence: 0.3, browDepth: 0.5, noseWidth: 0.1, neckWidth: 0.5, shoulders: 0.6 } } },
  { id: 'haddad', name: 'Yasmin Haddad', short: 'HADDAD', num: 14, nick: 'Sirocco', persona: 'Reads keepers like open books, then bends one past them.',
    power: 76, accuracy: 88, curve: 94, composure: 86, kick: 'kickA', runup: 'smooth', celebrate: 'leap', despair: 'face', idle: 'idle2', hair: 'bun', hairColor: '#24140e', beard: 0, brow: 'eyebrow004', eyes: 'brownlight', skin: 'young_caucasian_female2', tint: '#edcdb0',
    build: { gender: 0, age: 0.08, muscle: 0.6, weight: 0.42, height: 0.76, cup: 0.3, african: 0.15, asian: 0.1, caucasian: 0.75, d: { noseHump: 0.3, noseLength: 0.2, eyeSize: 0.25, cheekBones: 0.3, headOval: 0.5, lowerLip: 0.25, browAngle: 0.2 } } },
];
export const KEEPERS = [
  { id: 'caldera', name: 'Bruno Caldera', short: 'CALDERA', num: 1, nick: 'The Wall', persona: 'Huge reach. Fills the goal and knows it.',
    reflexes: 84, diving: 82, reach: 95, handling: 88, celebrate: 'roar', despair: 'hips', idle: 'ready', hair: 'buzz', hairColor: '#15100d', beard: 0.9, brow: 'eyebrow012', eyes: 'brown', skin: 'middleage_caucasian_male', tint: '#f4dcc6',
    build: { gender: 1, age: 0.2, muscle: 0.8, weight: 0.62, height: 0.96, african: 0.1, asian: 0, caucasian: 0.9, d: { headSquare: 0.5, jaw: 0.5, noseHump: 0.4, noseLength: 0.3, browDepth: 0.6, neckWidth: 0.5, shoulders: 0.6 } } },
  { id: 'norgaard', name: 'Elias Nørgaard', short: 'NØRGAARD', num: 31, nick: 'The Cat', persona: 'Lives on reflexes. Moves last, arrives first.',
    reflexes: 97, diving: 88, reach: 80, handling: 80, celebrate: 'jump', despair: 'headhands', idle: 'ready', hair: 'short1', hairColor: '#b58a4e', beard: 0.3, brow: 'eyebrow007', eyes: 'lightblue', skin: 'young_caucasian_male', tint: '#fff0e4',
    build: { gender: 1, age: 0.06, muscle: 0.62, weight: 0.4, height: 0.78, african: 0, asian: 0, caucasian: 1, d: { headOval: 0.5, cheekBones: 0.5, noseBridge: -0.3, chinProminence: 0.2, eyeTilt: 0.2 } } },
  { id: 'mokoena', name: 'Naledi Mokoena', short: 'MOKOENA', num: 16, nick: 'Springbok', persona: 'Fastest dive in the league. Loves the top corner.',
    reflexes: 88, diving: 97, reach: 82, handling: 84, celebrate: 'cartwheel', despair: 'face', idle: 'ready', hair: 'pony', hairColor: '#0d0908', beard: 0, brow: 'eyebrow003', eyes: 'brown', skin: 'young_african_female', tint: '#fbe6d6',
    build: { gender: 0, age: 0.08, muscle: 0.76, weight: 0.46, height: 0.84, cup: 0.2, african: 0.95, asian: 0.05, caucasian: 0, d: { cheekBones: 0.6, headOval: 0.4, jaw: 0.1, lowerLip: 0.2, noseWidth: 0.1 } } },
  { id: 'seo', name: 'Jun Seo-han', short: 'SEO', num: 21, nick: 'Magnet', persona: 'Safest hands around. If he touches it, it stays.',
    reflexes: 90, diving: 84, reach: 84, handling: 97, celebrate: 'fists', despair: 'kneel', idle: 'ready', hair: 'short2', hairColor: '#161010', beard: 0, brow: 'eyebrow010', eyes: 'brownlight', skin: 'young_asian_male', tint: '#ffeedd',
    build: { gender: 1, age: 0.1, muscle: 0.7, weight: 0.46, height: 0.82, african: 0, asian: 1, caucasian: 0, d: { headSquare: 0.3, jaw: 0.2, eyeFold: 0.2, cheekBones: 0.2, browDepth: 0.2, noseLength: 0.1 } } },
];
export const HAIR = ['buzz', 'short1', 'short2', 'curl', 'slick', 'puff', 'pony', 'bun'];
export const HAIR_NAMES = { buzz: 'Buzz cut', short1: 'Textured', short2: 'Crop', curl: 'Quiff', slick: 'Slick back', puff: 'Afro', pony: 'Ponytail', bun: 'Bun' };
export const PATTERNS = ['plain', 'stripes', 'hoops', 'sash', 'halves', 'pinstripe', 'chevron', 'gradient'];
export const byId = Object.fromEntries([...SHOOTERS, ...KEEPERS].map(p => [p.id, p]));
export const shooterIds = SHOOTERS.map(p => p.id), keeperIds = KEEPERS.map(p => p.id);

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v, d) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : d);
const one = (v, list, d) => (list.includes(v) ? v : d);
export const DEFAULT_KITS = [
  { a: '#2146b0', b: '#0b0d14', shorts: '#0f1118', socks: '#0f1118', pattern: 'stripes', boots: '#8a4fd0', gk: '#1fb5a0', gk2: '#101316', gloves: '#16191d' },
  { a: '#c8102e', b: '#ffd23a', shorts: '#ffffff', socks: '#c8102e', pattern: 'stripes', boots: '#25e0ff', gk: '#1fb5a0', gk2: '#101316', gloves: '#16191d' },
];
// Everything a client sends about its team passes through here on the server.
export function cleanTeam(t, slot = 0) {
  t = t && typeof t === 'object' ? t : {};
  const k = t.kit && typeof t.kit === 'object' ? t.kit : {}, d = DEFAULT_KITS[slot];
  const sh = Array.isArray(t.shooters) ? [...new Set(t.shooters.filter(x => shooterIds.includes(x)))].slice(0, 3) : [];
  for (const id of shooterIds) if (sh.length < 3 && !sh.includes(id)) sh.push(id);
  const hair = {};
  if (t.hair && typeof t.hair === 'object') for (const id of [...sh, ...keeperIds]) if (HAIR.includes(t.hair[id])) hair[id] = t.hair[id];
  const clean = (s, n, f) => (typeof s === 'string' ? s.replace(/[^\p{L}\p{N} ._'-]/gu, '').trim().slice(0, n) : '') || f;
  return {
    user: clean(t.user, 16, 'Player ' + (slot + 1)), name: clean(t.name, 14, slot ? 'Team Red' : 'Team Blue'),
    shooters: sh, keeper: one(t.keeper, keeperIds, keeperIds[slot]), hair,
    kit: { a: hex(k.a, d.a), b: hex(k.b, d.b), shorts: hex(k.shorts, d.shorts), socks: hex(k.socks, d.socks), pattern: one(k.pattern, PATTERNS, d.pattern), boots: hex(k.boots, d.boots), gk: hex(k.gk, d.gk), gk2: hex(k.gk2, d.gk2), gloves: hex(k.gloves, d.gloves) },
  };
}

// Two teams must be easy to tell apart: if the shirts look alike, the second team wears an away shirt (its keeper, boots and gloves stay as chosen).
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), near = (p, q) => { const a = rgb(p), b = rgb(q); return Math.hypot((a[0] - b[0]) * 0.9, (a[1] - b[1]) * 1.2, (a[2] - b[2]) * 0.8) < 75; };
export function sameKit(k, l) { const two = q => [q.a, q.pattern === 'plain' ? q.a : q.b], [a, b] = two(k), [c, d] = two(l); return (near(a, c) && near(b, d)) || (near(a, d) && near(b, c)); }
export function awayKit(home, team) {
  if (!sameKit(home.kit, team.kit)) return team; const { a, b, shorts, socks, pattern } = [DEFAULT_KITS[1], DEFAULT_KITS[0]].find(k => !sameKit(home.kit, k));
  return { ...team, away: true, name: team.name === home.name && team.name === 'Team Blue' ? 'Team Red' : team.name, kit: { ...team.kit, a, b, shorts, socks, pattern } };
}
