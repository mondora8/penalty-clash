// Vercel Function entry: a plain Node server that upgrades to WebSocket.
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { attach, stats } from '../server/hub.js';
const server = http.createServer((req, res) => { res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(stats())); });
const wss = new WebSocketServer({ server, maxPayload: 4096, perMessageDeflate: false });
wss.on('connection', attach);
export default server;
