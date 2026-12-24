"""Bake CC0 MakeHuman data (as repackaged by humanforge, assets/human) into the game's character pack.
Reads data files only.  usage: python3 -I tools/bake_human.py <assets/human dir> <roster.json> <public/assets dir>"""
import sys, json, gzip, struct, os, shutil, math
import numpy as np
A, ROSTER, OUT = sys.argv[1:4]
man = json.load(open(f'{A}/manifest.json')); N = man['vertexCount']
roster = json.load(open(ROSTER)); PLAYERS = roster['shooters'] + roster['keepers']
raw = np.frombuffer(gzip.open(f'{A}/shapes.bin.gz').read(), np.uint8)

def u16(at, n, signed=False):
    d = raw[at:at + n].astype(np.uint32) | (raw[at + n:at + 2 * n].astype(np.uint32) << 8)
    v = (np.cumsum(d) & 0xffff).astype(np.uint16)
    return v.astype(np.int16).astype(np.int32) if signed else v.astype(np.int32)
def u8(at, n):
    return (np.cumsum(raw[at:at + n].astype(np.uint32)) & 0xff).astype(np.uint8).astype(np.int8).astype(np.int32)
S = man['shapes']
base = np.stack([S['baseMin'][k] + u16(S['baseOffset'] + k * N * 2, N) * S['baseScale'][k] for k in range(3)], 1)
morph = {}
for m in S['morphs']:
    n = m['count']; idx = u16(m['offset'], n); at = m['offset'] + 2 * n; cols = []
    for k in range(3):
        cols.append(u8(at, n) if m['bits'] == 8 else u16(at, n, True)); at += n * (1 if m['bits'] == 8 else 2)
    morph[m['name']] = (idx, np.stack(cols, 1) * m['scale'])

lr = lambda d, n: [f'{d}/l-{n}', f'{d}/r-{n}']
def pr(d, b, n='decr', p='incr'): return ([f'{d}/{b}-{n}'], [f'{d}/{b}-{p}'])
def pl(d, b, n='decr', p='incr'): return (lr(d, f'{b}-{n}'), lr(d, f'{b}-{p}'))
SL = dict(headOval=([], ['head/head-oval']), headRound=([], ['head/head-round']), headSquare=([], ['head/head-square']), headHeart=([], ['head/head-invertedtriangular']),
  faceFat=pr('head', 'head-fat'), foreheadHeight=pr('forehead', 'forehead-scale-vert'), jaw=pr('chin', 'chin-bones'), chinWidth=pr('chin', 'chin-width'), chinHeight=pr('chin', 'chin-height'),
  chinProminence=pr('chin', 'chin-prominent'), cheekBones=pl('cheek', 'cheek-bones'), cheekVolume=pl('cheek', 'cheek-volume'), eyeSize=pl('eyes', 'eye-scale'), eyeSpacing=pl('eyes', 'eye-trans', 'in', 'out'),
  eyeTilt=pl('eyes', 'eye-corner1', 'down', 'up'), eyeFold=pl('eyes', 'eye-epicanthus', 'in', 'out'), browAngle=pr('eyebrows', 'eyebrows-angle', 'down', 'up'), browDepth=pr('eyebrows', 'eyebrows-trans', 'backward', 'forward'),
  noseWidth=pr('nose', 'nose-scale-horiz'), noseLength=pr('nose', 'nose-scale-vert'), noseBridge=pr('nose', 'nose-width1'), noseHump=pr('nose', 'nose-hump'), noseTip=pr('nose', 'nose-point', 'down', 'up'),
  mouthWidth=pr('mouth', 'mouth-scale-horiz'), upperLip=pr('mouth', 'mouth-upperlip-volume'), lowerLip=pr('mouth', 'mouth-lowerlip-volume'), neckWidth=pr('neck', 'neck-scale-horiz'),
  shoulders=pr('torso', 'measure-shoulder-dist'), vShape=pr('torso', 'torso-vshape'))

def shape(b):
    P = base.copy(); g = b['gender']
    def add(n, w):
        if abs(w) > 1e-4 and n in morph: i, d = morph[n]; P[i] += d * w
    add('macro/sexF', max(0, 1 - 2 * g)); add('macro/sexM', max(0, 2 * g - 1))
    def split(v, up, dn):
        k, a = (up, 2 * v - 1) if v >= .5 else (dn, 1 - 2 * v)
        add(f'macro/{k}F', a * (1 - g)); add(f'macro/{k}M', a * g)
    split(b['muscle'], 'muscleUp', 'muscleDown'); split(b['weight'], 'weightUp', 'weightDown')
    split(.5 + (b['height'] - .5) * .36, 'heightUp', 'heightDown'); split(.72, 'proportionsUp', 'proportionsDown')
    split(b.get('cup', .5), 'cupUp', 'cupDown'); split(.8, 'firmUp', 'firmDown')
    y = 18 + 72 * b['age']; k, t = ('ageYoung', (25 - y) / 7) if y < 25 else ('ageOld', (y - 25) / 65)
    add(f'macro/{k}F', t * (1 - g)); add(f'macro/{k}M', t * g)
    s = b['african'] + b['asian'] + b['caucasian']
    for r in ('african', 'asian', 'caucasian'): add(f'macro/{r}F', b[r] / s * (1 - g)); add(f'macro/{r}M', b[r] / s * g)
    for n, v in b.get('d', {}).items():
        neg, pos = SL[n]
        for t in (pos if v > 0 else neg):
            assert t in morph, t
            add(t, abs(v))
    P[:, 1] -= P[man['groundVerts'], 1].mean()
    return P

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; SZ = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)
def glb(f):
    b = gzip.open(f'{A}/{f}').read(); jl = struct.unpack_from('<I', b, 12)[0]; j = json.loads(b[20:20 + jl]); bs = 28 + jl
    def rd(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; T = np.dtype(CT[a['componentType']]); n = SZ[a['type']]
        st = v.get('byteStride') or n * T.itemsize; s = bs + v.get('byteOffset', 0) + a.get('byteOffset', 0)
        r = np.lib.stride_tricks.as_strided(np.frombuffer(b, np.uint8)[s:], (a['count'], n * T.itemsize), (st, 1)).copy().view(T).reshape(a['count'], n)
        if a.get('normalized'): r = np.maximum(-1, r / np.iinfo(T).max)
        return r
    p = j['meshes'][0]['primitives'][0]
    return {k: rd(i) for k, i in p['attributes'].items()}, rd(p['indices']).reshape(-1, 3).astype(np.int64)

chunks = []; off = 0
def put(a, t):
    global off
    a = np.ascontiguousarray(np.asarray(a).astype({'u8': np.uint8, 'u16': '<u2', 'i16': '<i2', 'f32': '<f4'}[t])).reshape(-1); b = a.tobytes(); pad = (-len(b)) % 4; at = off
    chunks.append(b + b'\0' * pad); off += len(b) + pad; return [t, at, int(a.size)]
def qw(w):
    q = np.round(w * 255).astype(int); q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1); return q
quv = lambda u: np.round(np.clip(u, 0, 1) * 65535)

ref = shape(dict(gender=1, age=.1, muscle=.65, weight=.45, height=.5, african=1, asian=1, caucasian=1))
used = set(man['groundVerts']); parts = {}
def proxy(kind, i): return next(p for p in man['proxies'] if p['kind'] == kind and p['id'] == i)
class Part:
    def __init__(s, kind, i):
        s.meta = proxy(kind, i); a, s.idx = glb(s.meta['file'])
        s.uv, s.j, s.w, s.refs, s.refw, s.offs = a['TEXCOORD_0'], a['_JOINTS'], a['_WEIGHTS'].astype(float), a['_REFS'].reshape(-1, 3).astype(int), a['_REFW'].reshape(-1, 3).astype(float), a['_OFFS'].reshape(-1, 3).astype(float)
    def fit(s, P=ref):
        sc = np.array([abs(P[a, k] - P[b, k]) / d for k, (a, b, d) in enumerate(s.meta['scale'])])
        return (P[s.refs] * s.refw[:, :, None]).sum(1) + s.offs * sc
    def subset(s, keep):
        r = object.__new__(Part); r.meta = s.meta; f = s.idx[keep]; v, inv = np.unique(f, return_inverse=True); r.idx = inv.reshape(-1, 3)
        for k in ('uv', 'j', 'w', 'refs', 'refw', 'offs'): setattr(r, k, getattr(s, k)[v].copy())
        return r
    def islands(s):
        p = s.fit().round(4); _, g = np.unique(p, axis=0, return_inverse=True); g = g.reshape(-1); lab = np.arange(g.max() + 1)
        while True:
            m = lab[g[s.idx]].min(1); old = lab.copy()
            for k in range(3): np.minimum.at(lab, g[s.idx[:, k]], m)
            if (lab == old).all(): return lab[g]
def emit(name, p, **ex):
    used.update(p.refs.reshape(-1).tolist()); [used.update(x[:2]) for x in p.meta['scale']]
    parts[name] = dict(p=p, uv=put(quv(p.uv), 'u16'), j=put(p.j, 'u8'), w=put(qw(p.w), 'u8'), refw=put(p.refw, 'f32'), offs=put(p.offs, 'f32'), index=put(p.idx, 'u16'), tris=len(p.idx), **ex)

bone = {b['name'].split(':')[-1]: b for b in man['bones']}
head = lambda n: ref[bone[n]['head']].mean(0)
kneeY, hipY, legX = head('LeftLeg')[1], head('LeftUpLeg')[1], abs(head('LeftUpLeg')[0])
print('knee', kneeY.round(3), 'hip', hipY.round(3), 'legx', legX.round(3))
def split(i):
    p = Part('clothes', i); lab = p.islands(); y = p.fit()[:, 1]; top = np.zeros(len(y), bool)
    for l in np.unique(lab): top[lab == l] = y[lab == l].max() > hipY + .3
    return p.subset(top[p.idx[:, 0]]), p.subset(~top[p.idx[:, 0]])
def loosen_shirt(p):
    q = p.fit(); t = np.clip((hipY + .42 - q[:, 1]) / .4, 0, 1) * (abs(q[:, 0]) < .24); l = np.hypot(q[:, 0], q[:, 2]) + 1e-6
    p.offs[:, 0] += q[:, 0] / l * .016 * t; p.offs[:, 2] += q[:, 2] / l * .018 * t
shirt, trousers = split('male_casualsuit06'); long, _ = split('male_casualsuit02')
loosen_shirt(shirt); loosen_shirt(long)
cut = kneeY + .075; q = trousers.fit(); shorts = trousers.subset((q[trousers.idx][:, :, 1] > cut).all(1))
q = shorts.fit(); s = np.where(q[:, 0] < 0, -1, 1); dx = q[:, 0] - s * legX * 1.15; dz = q[:, 2]; l = np.hypot(dx, dz) + 1e-6
t = np.clip((hipY + .02 - q[:, 1]) / (hipY - cut), 0, 1); k = (.007 + .036 * t) * np.where(dx * s < 0, .4, 1)
shorts.offs[:, 0] += dx / l * k; shorts.offs[:, 2] += dz / l * k * 1.1
def cover(i):
    m = np.zeros(N, bool)
    for a, b in proxy('clothes', i).get('deleteVerts') or []: m[a:b + 1] = True
    return m
hideTee = cover('male_casualsuit06') & (ref[:, 1] > cut + .15); hideLong = cover('male_casualsuit02') & (ref[:, 1] > cut + .15); hideBoot = cover('shoes02')
emit('shirt', shirt); emit('shirtLong', long); emit('shorts', shorts); emit('boots', Part('clothes', 'shoes02'))
HAIR = dict(short1='short01', short2='short02', curl='culturalibre_hair_02', slick='short04', puff='afro01', pony='ponytail01', bun='rehmanpolanski_hair_bun_brown')
for k, i in HAIR.items(): emit('hair_' + k, Part('hair', i))
BROWS = sorted({p['brow'] for p in PLAYERS})
for b in BROWS: emit('brow_' + b, Part('eyebrows', b), morph=1)
emit('lashes', Part('eyelashes', 'eyelashes02'), morph=1); emit('eyes', Part('eyes', 'high-poly')); emit('teeth', Part('teeth', 'teeth_base'), morph=1); emit('tongue', Part('tongue', 'tongue01'), morph=1)
ba, bi = glb(man['body']['file']); mh = ba['_MH'].reshape(-1).astype(int); used.update(mh.tolist())
for b in man['bones']: used.update(b['head']); used.update(b['tail'])
lst = np.array(sorted(used)); re = np.full(N, -1); re[lst] = np.arange(len(lst))
for p in parts.values(): P = p.pop('p'); p['refs'] = put(re[P.refs], 'u16'); p['scale'] = [[int(re[a]), int(re[b]), d] for a, b, d in P.meta['scale']]
body = dict(mh=put(re[mh], 'u16'), uv=put(quv(ba['TEXCOORD_0']), 'u16'), j=put(ba['JOINTS_0'], 'u8'), w=put(qw(ba['WEIGHTS_0'].astype(float)), 'u8'), index=put(bi, 'u16'), hideTee=put(hideTee[lst], 'u8'), hideLong=put(hideLong[lst], 'u8'), hideBoot=put(hideBoot[lst], 'u8'))
def LR(n, v): return {n.replace('*', 'left'): v, n.replace('*', 'right'): v}
EX = dict(blink=LR('eye-*-closure', 1),
  smile={'mouth-corner-puller': .9, 'mouth-upward-retraction': .3, **LR('eye-*-slit', .35)},
  joy={'mouth-corner-puller': 1, 'mouth-open': .55, 'mouth-elevation': .35, **LR('eye-*-slit', .55), **LR('eyebrows-*-up', .4)},
  roar={'mouth-open': 1.05, 'mouth-retraction': .7, 'mouth-elevation': .45, **LR('eyebrows-*-down', .8), **LR('nose-*-elevation', .6), **LR('eye-*-slit', .5), 'neck-platysma': .8},
  sad={'mouth-depression': 1, 'mouth-compression': .25, **LR('eyebrows-*-inner-up', 1), **LR('eye-*-closure', .25)},
  anguish={'mouth-open': .35, 'mouth-retraction': .8, 'mouth-depression': .5, 'mouth-elevation': .3, **LR('eyebrows-*-inner-up', .9), **LR('eyebrows-*-down', .5), **LR('eye-*-closure', .85), **LR('nose-*-elevation', .4)},
  shock={'mouth-open': .85, **LR('eyebrows-*-up', 1), **LR('eye-*-opened-up', .9)},
  focus={**LR('eyebrows-*-down', .75), **LR('eye-*-slit', .35), 'mouth-compression': .5})
expr = {}
for n, us in EX.items():
    acc = np.zeros((N, 3))
    for u, w in us.items(): i, d = morph['expr/' + u]; acc[i] += d * w
    v = lst[np.linalg.norm(acc[lst], axis=1) > 1e-4]; expr[n] = dict(i=put(re[v], 'u16'), d=put(np.round(acc[v] * 2e5), 'i16')); print('expr', n, len(v))
chars = {}
for p in PLAYERS:
    P = shape(p['build']); top = P[:13380, 1].max(); chars[p['id']] = dict(p=put(np.round((P[lst] - [0, 1, 0]) * 25000), 'i16'), h=round(float(top), 3)); print(p['id'], 'height', round(top, 2))
hdr = dict(nv=len(lst), bones=[dict(n=b['name'].split(':')[-1], p=b['parent'], h=[int(re[v]) for v in b['head']], t=[int(re[v]) for v in b['tail']]) for b in man['bones']], body=body, parts=parts, expr=expr, chars=chars)
h = json.dumps(hdr, separators=(',', ':')).encode(); h += b' ' * ((-len(h)) % 4)
rawo = struct.pack('<I', len(h)) + h + b''.join(chunks); gz = gzip.compress(rawo, 9, mtime=0)
os.makedirs(f'{OUT}/tex', exist_ok=True); open(f'{OUT}/human.bin', 'wb').write(gz); print('verts', len(lst), 'raw', len(rawo), 'gz', len(gz), {k: v['tris'] for k, v in parts.items()})
cp = lambda a, b: shutil.copyfile(f'{A}/{a}.webp', f'{OUT}/tex/{b}.webp')
for s in {p['skin'] for p in PLAYERS}:
    for r in ('1k', '2k'): cp(f'skins/{s}_{r}', f'skin_{s}_{r}')
for k, i in HAIR.items(): cp('textures/hair-' + i, 'hair_' + k)
for b in BROWS: cp('textures/eyebrows-' + b, 'brow_' + b)
for e in {p['eyes'] for p in PLAYERS}: cp('eyes/' + e, 'eye_' + e)
for a, b in (('eyelashes-eyelashes02', 'lashes'), ('teeth-teeth_base', 'teeth'), ('clothes-male_casualsuit06_n', 'kit_n'), ('clothes-shoes02', 'boot_src'), ('fabric-jersey_n', 'fabric_n')): cp('textures/' + a, b)
