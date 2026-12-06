import type { Server, Socket } from 'socket.io';
import {
  C2S,
  COUNTDOWN_MS,
  MAX_PLAYERS,
  S2C,
  canStart,
  pickFirstHost,
  normalizeRoomCode,
  sanitizeNickname,
  type ClientToServerEvents,
  type ErrorCode,
  type ErrorMsg,
  type JoinResult,
  type ServerToClientEvents,
} from '@yjgh/shared';
import { RoomStore, toRoomState, type Room } from '../rooms/RoomStore';

interface SocketData {
  playerId?: string;
  roomCode?: string;
}

export type GameServer = Server<ClientToServerEvents, ServerToClientEvents, never, SocketData>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, never, SocketData>;

// Player-facing wording from PRD FR-02 / FR-03.
const MESSAGES: Record<ErrorCode, string> = {
  ROOM_NOT_FOUND: 'Room not found',
  ROOM_FULL: 'Room is full',
  ROUND_IN_PROGRESS: 'Round in progress — try again in a moment',
  INVALID_NICKNAME: 'Nickname must be 2–16 characters',
  INVALID_CODE: 'Room codes are 4 letters',
  NOT_CREATOR: 'Only the room creator can do that',
  CANNOT_START: 'Not everyone is ready yet',
};

const err = (code: ErrorCode): ErrorMsg => ({ code, message: MESSAGES[code] });
const fail = (code: ErrorCode): JoinResult => ({ ok: false, error: err(code) });

export function registerLobbyHandlers(io: GameServer, store: RoomStore, minPlayers: number): void {
  const broadcast = (room: Room) => {
    io.to(room.code).emit(S2C.RoomState, toRoomState(room, minPlayers));
  };

  /** Removes the socket's player from its current room, if any. */
  const leaveCurrentRoom = (socket: GameSocket) => {
    const { playerId, roomCode } = socket.data;
    if (!playerId || !roomCode) return;
    const room = store.get(roomCode);
    socket.leave(roomCode);
    socket.data = {};
    if (!room) return;
    store.removePlayer(room, playerId);
    console.log(`[room ${room.code}] left (${room.players.length} players)`);
    if (room.players.length > 0) broadcast(room);
  };

  /** FR-04: pick the Host, send round:start (role card), switch to playing after the countdown. */
  const startRound = (room: Room) => {
    const ids = room.players.map((p) => p.id);
    if (room.roundNo === 0) room.hostOrder = ids; // join order, for rotation in later rounds (Day 2)
    room.hostId = pickFirstHost(ids);
    room.roundNo += 1;
    room.phase = 'countdown';
    const host = room.players.find((p) => p.id === room.hostId);
    console.log(`[room ${room.code}] round ${room.roundNo}: ${room.players.length} players, Host = ${host?.nickname}`);

    io.to(room.code).emit(S2C.RoundStart, {
      roundNo: room.roundNo,
      hostId: room.hostId,
      countdownMs: COUNTDOWN_MS,
    });
    broadcast(room);

    clearTimeout(room.countdownTimer);
    room.countdownTimer = setTimeout(() => {
      delete room.countdownTimer;
      if (room.phase !== 'countdown' || room.players.length === 0) return;
      room.phase = 'playing'; // Block 8 starts the 20 Hz tick here.
      console.log(`[room ${room.code}] playing`);
      broadcast(room);
    }, COUNTDOWN_MS);
  };

  const enter = (socket: GameSocket, room: Room, nickname: string): JoinResult => {
    const player = store.addPlayer(room, socket.id, nickname);
    socket.data = { playerId: player.id, roomCode: room.code };
    socket.join(room.code);
    console.log(`[room ${room.code}] ${player.nickname} joined (${room.players.length} players)`);
    broadcast(room);
    return { ok: true, playerId: player.id, state: toRoomState(room, minPlayers) };
  };

  io.on('connection', (socket) => {
    socket.on(C2S.RoomCreate, (req, ack) => {
      if (typeof ack !== 'function') return;
      const nickname = sanitizeNickname(req?.nickname);
      if (!nickname) return ack(fail('INVALID_NICKNAME'));
      leaveCurrentRoom(socket);
      const room = store.create();
      console.log(`[room ${room.code}] created`);
      ack(enter(socket, room, nickname));
    });

    socket.on(C2S.RoomJoin, (req, ack) => {
      if (typeof ack !== 'function') return;
      const nickname = sanitizeNickname(req?.nickname);
      if (!nickname) return ack(fail('INVALID_NICKNAME'));
      const code = normalizeRoomCode(req?.code);
      if (!code) return ack(fail('INVALID_CODE'));
      const room = store.get(code);
      if (!room) return ack(fail('ROOM_NOT_FOUND'));
      if (room.phase !== 'lobby') return ack(fail('ROUND_IN_PROGRESS'));
      if (room.players.length >= MAX_PLAYERS) return ack(fail('ROOM_FULL'));
      leaveCurrentRoom(socket);
      ack(enter(socket, room, nickname));
    });

    socket.on(C2S.RoomReady, (req) => {
      const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
      const player = room?.players.find((p) => p.id === socket.data.playerId);
      if (!room || !player || room.phase !== 'lobby') return;
      player.isReady = Boolean(req?.ready);
      broadcast(room);
    });

    socket.on(C2S.RoomStart, () => {
      const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
      if (!room || room.phase !== 'lobby') return;
      if (room.creatorId !== socket.data.playerId) return socket.emit(S2C.Error, err('NOT_CREATOR'));
      const check = canStart(room.players, room.creatorId, minPlayers);
      if (!check.ok) return socket.emit(S2C.Error, err('CANNOT_START'));
      startRound(room);
    });

    socket.on('disconnect', () => leaveCurrentRoom(socket));
  });
}
