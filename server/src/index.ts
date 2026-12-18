import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import {
  DEFAULT_CLIENT_ORIGIN,
  DEFAULT_SERVER_PORT,
  MIN_PLAYERS,
  ROOM_SWEEP_INTERVAL_MS,
  ROUND_MS,
  iceServers,
} from '@yjgh/shared';
import { registerLobbyHandlers, type GameServer } from './net/lobbyHandlers';
import { RoomStore } from './rooms/RoomStore';
import { createTelemetry } from './telemetry';

// Local settings from the repo root's .env, if there is one (TURN for voice, FR-16). Never committed and
// kept out of the Docker image; on Fly.io the same names are set as secrets.
const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const port = Number(process.env.PORT ?? DEFAULT_SERVER_PORT);
const clientOrigin = process.env.CLIENT_ORIGIN ?? DEFAULT_CLIENT_ORIGIN;

// DEV_MIN_PLAYERS lowers the start minimum for local testing (FR-03). Off in production.
const devMin = Number(process.env.DEV_MIN_PLAYERS);
const minPlayers = Number.isInteger(devMin) ? Math.min(Math.max(devMin, 1), MIN_PLAYERS) : MIN_PLAYERS;

// DEV_ROUND_SECONDS shortens the round for local testing (FR-08). Off in production.
const devRoundSeconds = Number(process.env.DEV_ROUND_SECONDS);
const roundMs = devRoundSeconds > 0 ? Math.round(devRoundSeconds * 1000) : ROUND_MS;

// The built client (`npm run build`). When it exists, this one process serves the game page and
// Socket.io from the same origin, so players open one link. In dev, Vite serves the client instead.
const clientDist = fileURLToPath(new URL('../../client/dist/', import.meta.url));
const servesClient = existsSync(`${clientDist}index.html`);

const app = express();
// CORS only matters for the Vite dev client on another port; the built client is same-origin.
app.use(cors({ origin: clientOrigin }));

app.get('/health', (_req, res) => {
  res.type('text/plain').send('ok');
});

if (servesClient) app.use(express.static(clientDist));

const httpServer = createServer(app);

// Socket.io v4 sets no cookies by default (`cookie: false`), matching our zero-data stance.
const io: GameServer = new Server(httpServer, {
  cors: { origin: clientOrigin },
});

const store = new RoomStore();
// FR-18: round telemetry in TELEMETRY_DIR (a Fly volume in production), else telemetry/ at the repo root.
const telemetry = createTelemetry(process.env.TELEMETRY_DIR ?? fileURLToPath(new URL('../../telemetry/', import.meta.url)));
registerLobbyHandlers(io, store, minPlayers, roundMs, telemetry);

io.on('connection', (socket) => {
  console.log(`[io] connected    ${socket.id}`);
  socket.on('disconnect', (reason) => {
    console.log(`[io] disconnected ${socket.id} (${reason})`);
  });
});

setInterval(() => {
  for (const code of store.sweep()) console.log(`[room ${code}] deleted (empty)`);
}, ROOM_SWEEP_INTERVAL_MS).unref();

httpServer.listen(port, () => {
  console.log(`[server] listening on http://localhost:${port} (CORS: ${clientOrigin})`);
  console.log(servesClient
    ? `[server] serving the built client from ${clientDist}`
    : '[server] no client build: use the Vite dev client (npm run dev:client)');
  console.log(`[server] round telemetry: ${telemetry.file}`);
  // Whether TURN is set up, never the values.
  console.log(`[server] voice: STUN${iceServers(process.env).length > 1 ? ' + TURN' : ' only (no TURN_* settings)'}`);
  if (minPlayers !== MIN_PLAYERS) console.log(`[server] DEV_MIN_PLAYERS: start needs ${minPlayers} player(s)`);
  if (roundMs !== ROUND_MS) console.log(`[server] DEV_ROUND_SECONDS: rounds last ${roundMs / 1000} s`);
});
