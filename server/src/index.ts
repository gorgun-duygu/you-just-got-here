import { createServer } from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import {
  DEFAULT_CLIENT_ORIGIN,
  DEFAULT_SERVER_PORT,
  MIN_PLAYERS,
  ROOM_SWEEP_INTERVAL_MS,
  ROUND_MS,
} from '@yjgh/shared';
import { registerLobbyHandlers, type GameServer } from './net/lobbyHandlers';
import { RoomStore } from './rooms/RoomStore';

const port = Number(process.env.PORT ?? DEFAULT_SERVER_PORT);
const clientOrigin = process.env.CLIENT_ORIGIN ?? DEFAULT_CLIENT_ORIGIN;

// DEV_MIN_PLAYERS lowers the start minimum for local testing (FR-03). Off in production.
const devMin = Number(process.env.DEV_MIN_PLAYERS);
const minPlayers = Number.isInteger(devMin) ? Math.min(Math.max(devMin, 1), MIN_PLAYERS) : MIN_PLAYERS;

// DEV_ROUND_SECONDS shortens the round for local testing (FR-08). Off in production.
const devRoundSeconds = Number(process.env.DEV_ROUND_SECONDS);
const roundMs = devRoundSeconds > 0 ? Math.round(devRoundSeconds * 1000) : ROUND_MS;

const app = express();
app.use(cors({ origin: clientOrigin }));

app.get('/health', (_req, res) => {
  res.type('text/plain').send('ok');
});

const httpServer = createServer(app);

// Socket.io v4 sets no cookies by default (`cookie: false`), matching our zero-data stance.
const io: GameServer = new Server(httpServer, {
  cors: { origin: clientOrigin },
});

const store = new RoomStore();
registerLobbyHandlers(io, store, minPlayers, roundMs);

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
  if (minPlayers !== MIN_PLAYERS) console.log(`[server] DEV_MIN_PLAYERS: start needs ${minPlayers} player(s)`);
  if (roundMs !== ROUND_MS) console.log(`[server] DEV_ROUND_SECONDS: rounds last ${roundMs / 1000} s`);
});
