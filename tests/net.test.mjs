import test from 'node:test'; import assert from 'node:assert'; import WebSocket from 'ws'; import { once } from 'node:events'; import server from '../api/ws.js';
await new Promise(r => server.listen(0, r)); const url = `ws://localhost:${server.address().port}`;
async function client() { const ws = new WebSocket(url), log = []; ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'sp') return ws.send(JSON.stringify(m)); log.push(m); }); await once(ws, 'open'); const wait = async (f, ms = 20000) => { const e = Date.now() + ms; for (;;) { const m = log.find(f); if (m) return m; if (Date.now() > e) throw Error('timeout, last ' + JSON.stringify(log.at(-1)).slice(0, 200)); await new Promise(r => setTimeout(r, 10)); } }; return { ws, log, send: m => ws.send(JSON.stringify(m)), wait }; }
test('matchmaking, full first penalty over sockets, drop + resume, duplicate shot ignored', { timeout: 60000 }, async () => {
  const [a, b] = [await client(), await client()]; a.send({ t: 'queue', name: 'Ann' }); await a.wait(m => m.t === 'queued'); b.send({ t: 'queue', name: 'Bob' });
  const ma = await a.wait(m => m.t === 'match'), mb = await b.wait(m => m.t === 'match'); assert.notEqual(ma.slot, mb.slot); assert.equal(ma.code, mb.code);
  await a.wait(m => m.t === 'state' && m.phase === 'select'); a.send({ t: 'team', team: {} }); b.send({ t: 'team', team: {} }); await a.wait(m => m.phase === 'intro'); a.send({ t: 'skip' }); b.send({ t: 'skip' });
  const aim = await a.wait(m => m.t === 'aim'), st = a.log.findLast(m => m.t === 'state'), [S, K] = st.shooter === ma.slot ? [a, b] : [b, a];
  // drop the keeper and come back with the token
  const tok = (K === a ? ma : mb).token; K.ws.terminate(); await S.wait(m => m.t === 'peer' && !m.on); const K2 = await client(); K2.send({ t: 'resume', token: tok }); await K2.wait(m => m.t === 'state' && m.phase === 'aim'); await S.wait(m => m.t === 'peer' && m.on);
  S.send({ t: 'charge', seq: aim.seq }); await new Promise(r => setTimeout(r, 700)); for (let i = 0; i < 5; i++) S.send({ t: 'shoot', seq: aim.seq, ax: 2.5, ay: 1, power: .6, type: 'normal' });
  const run = await K2.wait(m => m.t === 'runup'); await K2.wait(m => m.t === 'strike'); K2.send({ t: 'dive', seq: run.seq, dx: 1, dy: 0, at: Date.now() / 1000 });
  const r1 = await S.wait(m => m.t === 'result'), r2 = await K2.wait(m => m.t === 'result'); assert.deepEqual(r1.path, r2.path); assert.equal(r1.outcome, r2.outcome); assert.equal(S.log.filter(m => m.t === 'result').length, 1); assert.equal(r1.hist.flat().length, 1);
  S.ws.close(); K2.ws.close();
});
test('private room by code, wrong code, third player refused', async () => {
  const [a, b, c] = [await client(), await client(), await client()]; a.send({ t: 'create', name: 'A' }); const { code } = await a.wait(m => m.t === 'room'); b.send({ t: 'join', code: 'ZZZZZ' }); await b.wait(m => m.e === 'noroom');
  b.send({ t: 'join', code: code.toLowerCase(), name: 'B' }); await b.wait(m => m.t === 'match'); c.send({ t: 'join', code }); await c.wait(m => m.e === 'full'); b.ws.send('garbage{{'); b.ws.send('[1]'); b.send({ t: 'team', team: { shooters: 5 } }); await a.wait(m => m.t === 'ready'); for (const x of [a, b, c]) x.ws.close();
});
test.after(() => setTimeout(() => process.exit(), 200));
