// Three separate server processes sharing one Redis. Skipped when redis-server is not installed.
import test from 'node:test'; import assert from 'node:assert'; import WebSocket from 'ws'; import { spawn, spawnSync } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const have = spawnSync('redis-server', ['--version']).status === 0, kids = [], RP = 16390, P = [3141, 3142, 3143], sleep = ms => new Promise(r => setTimeout(r, ms));
const run = (cmd, args, env = {}) => { const k = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'inherit'] }); kids.push(k); return k; };
const serve = p => run('node', ['server/dev.mjs'], { PORT: p, REDIS_URL: `redis://127.0.0.1:${RP}` }), srv = {};
async function client(p) {
  const ws = new WebSocket(`ws://127.0.0.1:${p}/api/ws`), log = [], c = { ws, log, closed: null, send: m => ws.readyState === 1 && ws.send(JSON.stringify(m)) }; ws.on('close', k => { c.closed = k; });
  ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'sp') return ws.send(JSON.stringify(m)); m._n = log.length; log.push(m); }); await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  c.wait = async (f, ms = 20000, from = 0) => { const e = Date.now() + ms; for (;;) { const m = log.slice(from).find(f); if (m) return m; if (Date.now() > e) throw Error('timeout; last ' + JSON.stringify(log.at(-1)).slice(0, 160)); await sleep(10); } }; await c.wait(m => m.t === 'hi'); return c;
}
const pair = async (p, q) => { const a = await client(p), b = await client(q); a.send({ t: 'create', name: 'A' }); const { code } = await a.wait(m => m.t === 'room'); await sleep(60); b.send({ t: 'join', code, name: 'B' }); a.m = await a.wait(m => m.t === 'match'); b.m = await b.wait(m => m.t === 'match', 5000); return [a, b, code]; };
const begin = async (a, b) => { for (const x of [a, b]) x.send({ t: 'team', team: {} }); await a.wait(m => m.phase === 'intro'); for (const x of [a, b]) x.send({ t: 'skip' }); };
const kick = async (a, b, sa, from = 0) => { const aim = await a.wait(m => m.t === 'aim', 20000, from), st = a.log.findLast(m => m.t === 'state'), S = st.shooter === sa ? a : b, K = S === a ? b : a; S.send({ t: 'charge', seq: aim.seq }); await sleep(500); for (let i = 0; i < 3; i++) S.send({ t: 'shoot', seq: aim.seq, ax: 2, ay: 1, power: .6, type: 'normal' }); await K.wait(m => m.t === 'strike' && m.seq === aim.seq); K.send({ t: 'dive', seq: aim.seq, dx: 1, dy: 0, at: Date.now() / 1000 }); const r = await Promise.all([a, b].map(x => x.wait(m => m.t === 'result' && m.seq === aim.seq))); assert.deepEqual(r[0].path, r[1].path); assert.deepEqual(r[0].hist, r[1].hist); return r[0]; };
if (have) { test.before(async () => { run('redis-server', ['--port', RP, '--save', '', '--appendonly', 'no', '--dir', mkdtempSync(join(tmpdir(), 'pc-'))]); await sleep(400); for (const p of P) srv[p] = serve(p); await sleep(1500); }); test.after(() => { for (const k of kids) { k.kill('SIGCONT'); k.kill('SIGKILL'); } setTimeout(() => process.exit(), 100); }); }
const t = (n, f) => test(n, { skip: !have && 'redis-server not installed', timeout: 60000 }, f);

test('across instances', { concurrency: true, skip: !have && 'redis-server not installed' }, async T => { await Promise.all([
  T.test('strangers on different instances are paired and play a kick', { timeout: 60000 }, async () => {
    const a = await client(P[0]), b = await client(P[1]); a.send({ t: 'queue', name: 'Ann' }); await a.wait(m => m.t === 'queued'); b.send({ t: 'queue', name: 'Bob' }); const ma = await a.wait(m => m.t === 'match'), mb = await b.wait(m => m.t === 'match'); assert.equal(ma.code, mb.code); assert.notEqual(ma.slot, mb.slot);
    await begin(a, b); const r = await kick(a, b, ma.slot); assert.equal(r.hist.flat().length, 1); a.ws.close(); b.ws.close();
  }),
  T.test('friend joins by code from another instance, drops, returns on a third', { timeout: 60000 }, async () => {
    const [a, b] = await pair(P[0], P[1]); await begin(a, b); await a.wait(m => m.t === 'aim'); b.ws.terminate(); await a.wait(m => m.t === 'peer' && !m.on); const c = await client(P[2]); c.send({ t: 'resume', token: b.m.token }); await c.wait(m => m.t === 'resumed'); await a.wait(m => m.t === 'peer' && m.on); await kick(a, c, 0); 
    const d = await client(P[0]); d.send({ t: 'join', code: a.m.code }); await d.wait(m => m.e === 'full'); d.send({ t: 'join', code: 'ZZZZZ' }); await d.wait(m => m.e === 'noroom'); for (const x of [a, c, d]) x.ws.close();
  }),
  T.test('both players leave the instance that ran the match: it moves with them', { timeout: 60000 }, async () => {
    const [a, b] = await pair(P[0], P[1]); await begin(a, b); await a.wait(m => m.t === 'aim'); const a2 = await client(P[2]); a2.send({ t: 'resume', token: a.m.token }); await a2.wait(m => m.t === 'resumed'); await a.wait(() => a.closed === 4001).catch(() => {}); await sleep(2500); const s = await Promise.all(P.map(p => fetch(`http://127.0.0.1:${p}/api/ws`).then(r => r.json()))); assert.ok(s[1].rooms + s[2].rooms >= 1);
    const st = await a2.wait(m => m.t === 'state'); assert.ok(['aim', 'setup', 'runup', 'flight', 'react'].includes(st.phase)); if (a2.log.findLast(m => m.t === 'state').phase === 'aim') { const q = a2.log.findLast(m => m.t === 'state'); const S = q.shooter === 0 ? a2 : b; S.send({ t: 'charge', seq: q.seq }); await sleep(400); S.send({ t: 'shoot', seq: q.seq, ax: 1, ay: 1, power: .5, type: 'normal' }); }
    const r1 = await a2.wait(m => m.t === 'result'), r2 = await b.wait(m => m.t === 'result'); assert.deepEqual(r1.path, r2.path); a2.ws.close(); b.ws.close();
  }),
]); });
t('40 strangers arriving at once on three instances all find an opponent', async () => {
  const cs = await Promise.all(Array.from({ length: 40 }, (_, i) => client(P[i % 3]))); for (const c of cs) c.send({ t: 'queue', name: 'P' }); const ms = await Promise.all(cs.map(c => c.wait(m => m.t === 'match', 15000))); const by = {}; for (const m of ms) (by[m.code] ??= []).push(m.slot); assert.equal(Object.keys(by).length, 20); for (const v of Object.values(by)) assert.deepEqual(v.sort(), [0, 1]); for (const c of cs) { assert.equal(c.log.filter(m => m.t === 'match').length, 1); c.ws.close(); }
});
t('cancel leaves the shared queue', async () => { const a = await client(P[0]), b = await client(P[1]); a.send({ t: 'queue' }); await a.wait(m => m.t === 'queued'); await sleep(100); a.send({ t: 'cancel' }); await sleep(100); b.send({ t: 'queue' }); await sleep(800); assert.ok(!b.log.some(m => m.t === 'match')); a.ws.close(); b.ws.close(); });
t('a frozen or crashed instance: the match continues elsewhere and is not run twice', async () => {
  const codes = () => fetch(`http://127.0.0.1:${P[0]}/api/ws`).then(r => r.json()).then(r => r.rooms), before = await codes();
  const [a, b] = await pair(P[0], P[1]); await begin(a, b); await b.wait(m => m.t === 'aim'); await sleep(150); srv[P[0]].kill('SIGSTOP'); const n = b.log.length; const st = await b.wait(m => m.t === 'state', 15000, n); assert.ok(st.players[1].online); // taken over without the player reconnecting
  const a2 = await client(P[2]); const from = b.log.length; a2.send({ t: 'resume', token: a.m.token }); await a2.wait(m => m.t === 'resumed', 9000); srv[P[0]].kill('SIGCONT'); await sleep(1500); assert.ok(await codes() <= before, 'the thawed instance dropped its stale copy');
  const cur = await a2.wait(m => m.t === 'state'); const S = cur.shooter === 0 ? a2 : b; S.send({ t: 'charge', seq: cur.seq }); await sleep(400); S.send({ t: 'shoot', seq: cur.seq, ax: 1, ay: 1, power: .5, type: 'normal' }); const r1 = await a2.wait(m => m.t === 'result'), r2 = await b.wait(m => m.t === 'result', 20000, from); assert.deepEqual(r1.path, r2.path); assert.equal(r1.hist.flat().length, 1); a2.ws.close(); b.ws.close();
});
