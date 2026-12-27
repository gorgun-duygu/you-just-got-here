import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import {
  DEFAULT_CLIENT_ORIGIN,
  DEFAULT_SERVER_PORT,
  EXTRA_ALLOWED_ORIGINS,
  MIN_PLAYERS,
  PUBLIC_GAME_URL,
  ROOM_SWEEP_INTERVAL_MS,
  ROUND_MS,
  iceServers,
  isAllowedOrigin,
} from '@yjgh/shared';
import { registerLobbyHandlers, type GameServer } from './net/lobbyHandlers';
import { RoomStore } from './rooms/RoomStore';
import { createTelemetry } from './telemetry';
import { logRedacted } from './logTags';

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

// Browser pages allowed to connect: this server's own page (same origin), the dev client
// (CLIENT_ORIGIN), the public game and itch.io's game frame. Exact origins only, never "*".
const allowedOrigins = [clientOrigin, new URL(PUBLIC_GAME_URL).origin, ...EXTRA_ALLOWED_ORIGINS];
const originOk = (origin: string | undefined, host: string | undefined): boolean => isAllowedOrigin(origin, host, allowedOrigins);

const app = express();
// CORS: the Access-Control headers only go to the allowed pages.
app.use(cors((req, cb) => cb(null, { origin: originOk(req.headers.origin, req.headers.host) })));

app.get('/health', (_req, res) => {
  res.type('text/plain').send('ok');
});

if (servesClient) {
  app.use(express.static(clientDist));
  // Privacy, House rules and Credits have their own addresses (linked from the itch.io page);
  // the client opens the page that matches the path.
  // With a trailing slash the page's relative asset paths would break, so that form is redirected.
  app.use((req, res, next) => {
    const m = /^\/(privacy|rules|credits)(\/)?$/.exec(req.path);
    if (!m || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
    if (m[2]) return res.redirect(301, `/${m[1]}`);
    res.sendFile(`${clientDist}index.html`);
  });
}

const httpServer = createServer(app);

// Socket.io v4 sets no cookies by default (`cookie: false`), matching our zero-data stance.
// allowRequest checks every handshake, WebSocket ones too (browsers don't hold those to CORS).
const io: GameServer = new Server(httpServer, {
  cors: { origin: (origin, cb) => cb(null, isAllowedOrigin(origin, undefined, allowedOrigins)) },
  allowRequest: (req, cb) => cb(null, originOk(req.headers.origin, req.headers.host)),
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
  for (const code of store.sweep()) console.log(logRedacted() ? '[room] one deleted (empty)' : `[room ${code}] deleted (empty)`);
}, ROOM_SWEEP_INTERVAL_MS).unref();

httpServer.listen(port, () => {
  console.log(`[server] listening on http://localhost:${port} (allowed origins: same origin, ${allowedOrigins.join(', ')})`);
  console.log(servesClient
    ? `[server] serving the built client from ${clientDist}`
    : '[server] no client build: use the Vite dev client (npm run dev:client)');
  console.log(`[server] round telemetry: ${telemetry.file}`);
  // Whether TURN is set up, never the values.
  console.log(`[server] voice: STUN${iceServers(process.env).length > 1 ? ' + TURN' : ' only (no TURN_* settings)'}`);
  if (minPlayers !== MIN_PLAYERS) console.log(`[server] DEV_MIN_PLAYERS: start needs ${minPlayers} player(s)`);
  if (roundMs !== ROUND_MS) console.log(`[server] DEV_ROUND_SECONDS: rounds last ${roundMs / 1000} s`);
});
