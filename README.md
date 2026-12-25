# Penalty Clash

Real-time 1v1 penalty shootouts in the browser. Play: https://penalty-clash.vercel.app

- `shared/` rules and physics (`sim.js`, `room.js`), used by the server and by practice mode
- `server/hub.js` matchmaking, private rooms, reconnection; `api/ws.js` is the Vercel entry, `server/dev.mjs` runs the same thing on any Node host
- `src/` the client: `scene.js` directs, `actor.js` animates, `human.js` builds players, `stadium.js` builds the ground
- `tools/` build script and the asset bakers (Python, only needed to regenerate `public/assets`)

    npm install
    npm run dev      # http://localhost:3000
    npm test

The server decides every trajectory, save and score. Clients only send intentions.
Pushing to `main` deploys to Vercel. `node tools/live-check.mjs wss://host/api/ws 60` checks a running server.

## Several server instances

Set `REDIS_URL` (or `KV_URL`) and all instances share matchmaking, room codes and reconnection: one instance runs each match, `server/bus.js` relays players connected elsewhere, and a saved copy lets another instance take over. Without it, players only meet others on the same instance. `GET /api/ws` reports `shared: true` when Redis is configured.

Credits for third-party material: `public/credits.txt`.
