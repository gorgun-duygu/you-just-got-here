import { randomBytes, randomUUID } from 'node:crypto';
import {
  ROOM_EMPTY_TTL_MS,
  SESSION_TOKEN_BYTES,
  generateRoomCode,
  nextCreatorId,
  pickColorIndex,
  uniqueNickname,
  type Phase,
  type RoundEndMsg,
  type RoomState,
} from '@yjgh/shared';
import { dropFromSim, stopSim, type RoundSim } from '../game/RoundSim';
import type { RoundWatch } from '../net/roundWatch';
import type { LobbySim } from '../game/LobbySim';

/** Server-only player record. Never sent as-is: use toRoomState(). */
export interface Player {
  id: string;
  socketId: string;
  nickname: string;
  colorIndex: number;
  isReady: boolean;
  /** FR-17: random secret, given only to this player; joining with it takes the place back. Never broadcast. */
  token: string;
  /** FR-17: server ms when the socket dropped mid-round; unset while connected. */
  awaySince?: number;
  /** FR-17: removes the player if they are not back in time. */
  awayTimer?: NodeJS.Timeout;
  /** Smoothed round-trip time (ms) from the latency ping; unset until the first answer. */
  rttMs?: number;
}

/** Who a player was when the round started (FR-15 results). */
export interface RoundPlayer {
  nickname: string;
  colorIndex: number;
}

export interface Room {
  /** FR-18: random id for telemetry, so the log never holds the room code. Never sent to clients. */
  id: string;
  code: string;
  creatorId: string;
  phase: Phase;
  /** Join order. */
  players: Player[];
  /** Kick: session token → server ms when its ban ends. Lives as long as the room. */
  bans: Map<string, number>;
  /** Set when the last player leaves; the sweep deletes the room after ROOM_EMPTY_TTL_MS. */
  emptySince?: number;
  /** Rounds started so far. */
  roundNo: number;
  /** Host of the current/last round. */
  hostId?: string;
  /** Player ids in join order, captured at the first Start; later rounds rotate through it (FR-04). */
  hostOrder: string[];
  /** Pending countdown → playing switch. */
  countdownTimer?: NodeJS.Timeout;
  /** Server ms when the last round ended (results screen); "One more round!" waits RESULTS_MIN_MS after it. */
  resultsAt?: number;
  /** Nickname and colour at the start of the current round, so the results still show a Guest who left mid-round. */
  roundPlayers?: Map<string, RoundPlayer>;
  /** The last round:end, re-sent to a player who comes back during the results (FR-17). */
  lastResult?: RoundEndMsg;
  /** Avatars + tick loop of the current round (from round start until the room empties). */
  sim?: RoundSim;
  /** How the server kept time during the current round (tick gaps, loop delay, CPU); one log line at its end. */
  watch?: RoundWatch;
  /** FR-37: the walkable lobby, while the room is in the lobby phase. */
  lobby?: LobbySim;
}

/** In-memory rooms, keyed by code. One process, no persistence (PRD §11: nothing stored). */
export class RoomStore {
  private rooms = new Map<string, Room>();

  get(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  get size(): number {
    return this.rooms.size;
  }

  create(): Room {
    const code = generateRoomCode((c) => this.rooms.has(c));
    const room: Room = { id: randomUUID(), code, creatorId: '', phase: 'lobby', players: [], roundNo: 0, hostOrder: [], bans: new Map() };
    this.rooms.set(code, room);
    return room;
  }

  /** Adds a player (nickname made unique). The first player becomes the creator. */
  addPlayer(room: Room, socketId: string, nickname: string): Player {
    const player: Player = {
      id: randomUUID(),
      socketId,
      nickname: uniqueNickname(nickname, room.players.map((p) => p.nickname)),
      colorIndex: pickColorIndex(room.players.map((p) => p.colorIndex)),
      isReady: false,
      token: randomBytes(SESSION_TOKEN_BYTES).toString('base64url'),
    };
    room.players.push(player);
    if (!room.creatorId) room.creatorId = player.id;
    delete room.emptySince;
    return player;
  }

  /** Removes a player; hands the creator role on; marks the room empty if nobody is left. */
  removePlayer(room: Room, playerId: string, now = Date.now()): void {
    const leaving = room.players.find((p) => p.id === playerId);
    clearTimeout(leaving?.awayTimer);
    if (room.creatorId === playerId) {
      room.creatorId = nextCreatorId(room.players.map((p) => p.id), playerId) ?? '';
    }
    room.players = room.players.filter((p) => p.id !== playerId);
    if (room.sim) dropFromSim(room.sim, playerId);
    room.lobby?.remove(playerId);
    if (room.players.length === 0) {
      room.lobby?.stop();
      delete room.lobby;
      room.emptySince = now;
      room.phase = 'lobby';
      clearTimeout(room.countdownTimer);
      delete room.countdownTimer;
      stopSim(room.sim);
      delete room.sim;
    }
  }

  /** Deletes rooms that have been empty for ROOM_EMPTY_TTL_MS. Returns the deleted codes. */
  sweep(now = Date.now()): string[] {
    const deleted: string[] = [];
    for (const [code, room] of this.rooms) {
      if (room.emptySince !== undefined && now - room.emptySince >= ROOM_EMPTY_TTL_MS) {
        this.rooms.delete(code);
        deleted.push(code);
      }
    }
    return deleted;
  }
}

/** The lobby view clients see (no socket ids). */
/** FR-15: remember every player's nickname and colour when a round starts. */
export function rememberRoundPlayers(room: Room): void {
  room.roundPlayers = new Map(room.players.map((p) => [p.id, { nickname: p.nickname, colorIndex: p.colorIndex }]));
}

/** FR-15: who a player was at the start of the round, even after they left the room. */
export function roundPlayerOf(room: Room, id: string): RoundPlayer {
  const saved = room.roundPlayers?.get(id);
  if (saved) return saved;
  const now = room.players.find((p) => p.id === id);
  return { nickname: now?.nickname ?? id, colorIndex: now?.colorIndex ?? 0 };
}

export function toRoomState(room: Room, minPlayers: number): RoomState {
  return {
    code: room.code,
    creatorId: room.creatorId,
    phase: room.phase,
    minPlayers,
    ...(room.hostId ? { hostId: room.hostId } : {}),
    players: room.players.map((p) => ({
      id: p.id,
      nickname: p.nickname,
      colorIndex: p.colorIndex,
      isReady: p.isReady,
      connected: p.awaySince === undefined,
    })),
  };
}
