// Optional shared state between server instances (REDIS_URL). Without it the hub works alone in one process.
//   room:CODE -> instance that runs the match     snap:CODE -> saved match     tok:TOKEN -> CODE
//   queue     -> waiting players (instance|conn)  on -> players per instance   i:INSTANCE -> message channel
import { Redis } from 'ioredis';
const URL = process.env.REDIS_URL || process.env.KV_URL, NS = (process.env.REDIS_PREFIX || (process.env.VERCEL_ENV === 'preview' ? 'pcpre' : 'pc')) + ':', TTL = 1800;
const LUA = {
  // take the first other waiting player, or start waiting
  pcPair: [1, `for i = 1, 50 do local e = redis.call('LPOP', KEYS[1]); if not e then break end; if e ~= ARGV[1] then return e end end
    redis.call('RPUSH', KEYS[1], ARGV[1]); redis.call('EXPIRE', KEYS[1], 900); return false`],
  // save only while we still run the match
  pcSave: [2, `local o = redis.call('GET', KEYS[1]); if o ~= ARGV[1] then return 0 end; redis.call('SET', KEYS[2], ARGV[2], 'EX', ${TTL}); redis.call('EXPIRE', KEYS[1], ${TTL}); return 1`],
  pcRelease: [2, `if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end; redis.call('SET', KEYS[2], ARGV[2], 'EX', ${TTL}); redis.call('DEL', KEYS[1]); return 1`],
  // become the instance that runs the match, if nobody else did so first
  pcTake: [2, `local o = redis.call('GET', KEYS[1]) or ''; if o ~= ARGV[1] then return false end; local s = redis.call('GET', KEYS[2]); if not s then return false end; redis.call('SET', KEYS[1], ARGV[2], 'EX', ${TTL}); return s`],
  pcDrop: [2, `if redis.call('GET', KEYS[1]) == ARGV[1] then redis.call('DEL', KEYS[1], KEYS[2]) end; return 1`],
};

export function connectBus(id, onMessage) {
  if (!URL) return null;
  const opt = { maxRetriesPerRequest: 1, connectTimeout: 4000, keepAlive: 10000, retryStrategy: n => Math.min(2000, 100 * n) };
  const pub = new Redis(URL, { ...opt, commandTimeout: 2500 }), sub = new Redis(URL, { ...opt, maxRetriesPerRequest: null });
  let last = 0; const quiet = e => { if (Date.now() - last > 10000) { last = Date.now(); console.error('redis', e.message); } }; pub.on('error', quiet); sub.on('error', quiet);
  for (const [k, [numberOfKeys, lua]] of Object.entries(LUA)) pub.defineCommand(k, { numberOfKeys, lua });
  sub.on('message', (_, d) => { let m; try { m = JSON.parse(d); } catch { return; } onMessage(m); });
  const ready = sub.subscribe(NS + 'i:' + id), room = c => NS + 'room:' + c, snap = c => NS + 'snap:' + c, tok = t => NS + 'tok:' + t; ready.catch(quiet);
  const me = c => id + '|' + c;
  return {
    ready: () => Promise.race([ready, new Promise((_, j) => setTimeout(() => j(Error('redis not ready')), 4000).unref?.())]),
    send: (to, m) => pub.publish(NS + 'i:' + to, JSON.stringify(m)).catch(e => { quiet(e); return 0; }), // resolves with the number of listeners
    pair: c => pub.pcPair(NS + 'queue', me(c)), requeue: e => pub.lpush(NS + 'queue', e).catch(quiet), unqueue: c => pub.lrem(NS + 'queue', 0, me(c)).catch(quiet),
    open: (code, s) => pub.multi().set(room(code), id, 'EX', TTL).set(snap(code), s, 'EX', TTL).exec(), token: (t, code) => pub.set(tok(t), code, 'EX', TTL * 2),
    save: (code, s) => pub.pcSave(room(code), snap(code), id, s), release: (code, s) => pub.pcRelease(room(code), snap(code), id, s),
    take: (code, owner) => pub.pcTake(room(code), snap(code), owner || '', id), drop: (code, toks) => { pub.pcDrop(room(code), snap(code), id).catch(quiet); if (toks.length) pub.del(...toks.map(tok)).catch(quiet); },
    owner: code => pub.get(room(code)), codeOf: t => pub.get(tok(t)),
    async presence(n) { // players connected across all instances
      const t = Date.now(), r = await pub.multi().hset(NS + 'on', id, n + '|' + t).expire(NS + 'on', 120).hgetall(NS + 'on').exec(); let sum = 0; const dead = [];
      for (const [k, v] of Object.entries(r[2][1])) { const [c, at] = v.split('|').map(Number); if (t - at < 35000) sum += c; else dead.push(k); } if (dead.length) pub.hdel(NS + 'on', ...dead).catch(quiet); return sum;
    },
  };
}
