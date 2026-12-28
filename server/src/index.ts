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
  SERVER_IDLE_CHECK_MS,
  SERVER_IDLE_EXIT_MS,
  STATUS_LOG_INTERVAL_LOAD_TEST_MS,
  STATUS_LOG_INTERVAL_MS,
  maxRoomsFrom,
  iceServers,
  isAllowedOrigin,
} from '@yjgh/shared';
import { registerLobbyHandlers, type GameServer } from './net/lobbyHandlers';
import { RoomStore } from './rooms/RoomStore';
import { createTelemetry } from './telemetry';
import { logRedacted } from './logTags';
import { keyMatches, loadTestMode, type LoadTestMode } from './loadTest';
import { CpuWindow, activeTimers, formatStatus, memoryMb, newTickWindow } from './status';

// One room's error closes only that room (see lobbyHandlers). Anything that still escapes is a bug
// outside any room: log it and exit with an error code, so Fly restarts the machine (fly.toml).
process.on('uncaughtException', (e) => {
  console.error(`[server] uncaught ${e.name}: ${e.message}`, (e.stack ?? '').split('\n').slice(1, 6).join(' | '));
  process.exit(1);
});
// A rejected promise nobody waited for: log it; the game itself doesn't depend on any.
process.on('unhandledRejection', (r) => {
  console.error(`[server] unhandled rejection: ${r instanceof Error ? `${r.name}: ${r.message}` : String(r)}`);
});

// Local settings from the repo root's .env, if there is one (TURN for voice, FR-16). Never committed and
// kept out of the Docker image; on Fly.io the same names are set as secrets.
const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

// Load-test mode: only off Fly or on the test app (loadTest.ts); anywhere else, don't start at all.
let loadTest: LoadTestMode;
try {
  loadTest = loadTestMode(process.env);
} catch (e) {
  console.error(`[server] refusing to start: ${(e as Error).message}`);
  process.exit(1);
}

// Most rooms open at once (only new rooms are refused when full).
const maxRooms = maxRoomsFrom(process.env.MAX_ROOMS);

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

// Load test only: the server's numbers since the last call, for the bot script. Counts only.
const loadzTicks = newTickWindow();
const loadzCpu = new CpuWindow();
if (loadTest.enabled) {
  app.get('/loadz', (req, res) => {
    if (loadTest.enabled && loadTest.key !== null && !keyMatches(loadTest, req.headers['x-load-key'])) return res.sendStatus(404);
    res.json({
      rooms: store.size, openRooms: store.openRooms, players: store.players, sockets: io.engine.clientsCount,
      ticks: loadzTicks.take(), cpu: loadzCpu.take(), mem: memoryMb(), timers: activeTimers(), uptimeS: Math.round(process.uptime()),
    });
  });
}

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
// Bot rounds never reach the telemetry file: load-test mode has none.
const telemetry = loadTest.enabled ? undefined : createTelemetry(process.env.TELEMETRY_DIR ?? fileURLToPath(new URL('../../telemetry/', import.meta.url)));
registerLobbyHandlers(io, store, minPlayers, roundMs, telemetry, { maxRooms, loadTest });

// The [load] status line: once a minute while a room is open (every 10 s in load-test mode).
const statusTicks = newTickWindow();
const statusCpu = new CpuWindow();
setInterval(() => {
  const t = statusTicks.take();
  const cpu = statusCpu.take();
  if (store.openRooms === 0 && !loadTest.enabled) return;
  console.log(formatStatus({ rooms: store.openRooms, players: store.players, sockets: io.engine.clientsCount }, t, cpu));
}, loadTest.enabled ? STATUS_LOG_INTERVAL_LOAD_TEST_MS : STATUS_LOG_INTERVAL_MS).unref();

// Sleep (Fly.io): with no room and no connection for SERVER_IDLE_EXIT_MS, exit with code 0; fly.toml's
// restart policy then leaves the machine stopped, and Fly's proxy starts it for the next visitor.
// A room with players (away ones too, while they may come back) always keeps it awake. Our own log
// lines and Fly's health checks don't count. Off this PC unless IDLE_EXIT_SECONDS is set.
const idleExitMs = process.env.IDLE_EXIT_SECONDS ? Number(process.env.IDLE_EXIT_SECONDS) * 1000
  : process.env.FLY_APP_NAME && !loadTest.enabled ? SERVER_IDLE_EXIT_MS : 0;
let idleSince: number | null = null;
if (idleExitMs > 0) {
  setInterval(() => {
    const busy = store.players > 0 || io.engine.clientsCount > 0;
    const now = Date.now();
    if (busy) { idleSince = null; return; }
    idleSince ??= now;
    if (now - idleSince < idleExitMs) return;
    console.log(`[server] nobody here for ${idleExitMs >= 60_000 ? `${Math.round(idleExitMs / 60_000)} min` : `${Math.round(idleExitMs / 1000)} s`}: stopping until the next visitor`);
    void (telemetry?.flush() ?? Promise.resolve()).finally(() => process.exit(0));
  }, Math.min(SERVER_IDLE_CHECK_MS, idleExitMs)).unref();
}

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
  console.log(telemetry ? `[server] round telemetry: ${telemetry.file}` : '[server] round telemetry: off (load test)');
  // Whether TURN is set up, never the values.
  console.log(`[server] voice: STUN${iceServers(process.env).length > 1 ? ' + TURN' : ' only (no TURN_* settings)'}`);
  if (minPlayers !== MIN_PLAYERS) console.log(`[server] DEV_MIN_PLAYERS: start needs ${minPlayers} player(s)`);
  if (roundMs !== ROUND_MS) console.log(`[server] DEV_ROUND_SECONDS: rounds last ${roundMs / 1000} s`);
  console.log(`[server] at most ${maxRooms} rooms${idleExitMs > 0 ? `; stops after ${idleExitMs / 1000} s with nobody here` : ''}`);
  if (loadTest.enabled) console.log(`[server] LOAD TEST mode: no telemetry, /loadz on, ${loadTest.key ? 'bots with the key skip the join limit' : 'no key (localhost only)'}`);
});
