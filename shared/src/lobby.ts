// Pure lobby rules (FR-01 to FR-03). The server applies them; tests cover them.
import {
  MAX_PLAYERS,
  NICKNAME_MAX_LEN,
  NICKNAME_MIN_LEN,
  PLAYER_COLORS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
} from './constants';
import { isBanned } from './kick';
import type { ErrorCode, RoomPeekRes } from './types';

/**
 * Cleans a nickname: strips HTML tags and markup characters, collapses whitespace, trims.
 * Returns null if the result isn't NICKNAME_MIN_LEN–NICKNAME_MAX_LEN characters.
 */
export function sanitizeNickname(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw
    .replace(/<[^>]*>/g, '')
    .replace(/[<>&"'`]/g, '')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  const len = [...clean].length;
  return len >= NICKNAME_MIN_LEN && len <= NICKNAME_MAX_LEN ? clean : null;
}

/** Adds a number suffix if the name is taken (case-insensitive): Ali → Ali2 → Ali3. */
export function uniqueNickname(name: string, taken: readonly string[]): string {
  const lower = new Set(taken.map((t) => t.toLowerCase()));
  if (!lower.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const suffix = String(n);
    const base = [...name].slice(0, NICKNAME_MAX_LEN - suffix.length).join('');
    const candidate = base + suffix;
    if (!lower.has(candidate.toLowerCase())) return candidate;
  }
}

/** Uppercases and validates a typed room code; null if it can't be a valid code. */
export function normalizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  if (code.length !== ROOM_CODE_LENGTH) return null;
  for (const ch of code) if (!ROOM_CODE_ALPHABET.includes(ch)) return null;
  return code;
}

/** Random room code that `exists` doesn't already know. */
export function generateRoomCode(
  exists: (code: string) => boolean,
  rng: () => number = Math.random,
): string {
  for (let attempt = 0; attempt < 1000; attempt++) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      code += ROOM_CODE_ALPHABET[Math.floor(rng() * ROOM_CODE_ALPHABET.length)];
    }
    if (!exists(code)) return code;
  }
  throw new Error('Could not find a free room code');
}

/** Lowest colour index not in use. */
export function pickColorIndex(used: readonly number[]): number {
  for (let i = 0; i < PLAYER_COLORS.length; i++) if (!used.includes(i)) return i;
  return used.length % PLAYER_COLORS.length;
}

/** The creator role passes to the next player in join order after the leaver (wrapping). */
export function nextCreatorId(
  playerIdsInJoinOrder: readonly string[],
  leavingId: string,
): string | null {
  const i = playerIdsInJoinOrder.indexOf(leavingId);
  const rest = [
    ...playerIdsInJoinOrder.slice(i + 1),
    ...playerIdsInJoinOrder.slice(0, Math.max(i, 0)),
  ].filter((id) => id !== leavingId);
  return rest[0] ?? null;
}

export type StartCheck = { ok: true } | { ok: false; reason: 'tooFew' | 'tooMany' | 'notReady' };

/** Start rule (FR-03): minPlayers–MAX_PLAYERS players, everyone except the creator Ready. */
export function canStart(
  players: readonly { id: string; isReady: boolean }[],
  creatorId: string,
  minPlayers: number,
): StartCheck {
  if (players.length < minPlayers) return { ok: false, reason: 'tooFew' };
  if (players.length > MAX_PLAYERS) return { ok: false, reason: 'tooMany' };
  if (players.some((p) => p.id !== creatorId && !p.isReady)) return { ok: false, reason: 'notReady' };
  return { ok: true };
}

/** The error to show for a refused start: "need more players" when that's the reason, else "not ready". */
export function startError(check: StartCheck): ErrorCode | null {
  if (check.ok) return null;
  return check.reason === 'tooFew' ? 'TOO_FEW_PLAYERS' : 'CANNOT_START';
}

/** FR-15 "One more round!" (no Ready check: everyone just played): only the player count can stop it. */
export function againError(playerCount: number, minPlayers: number): ErrorCode | null {
  return playerCount < minPlayers ? 'TOO_FEW_PLAYERS' : null;
}

/** First letter of a nickname, uppercased — shown on avatars and lobby dots. */
export function initialOf(nickname: string): string {
  return ([...nickname][0] ?? '?').toLocaleUpperCase();
}

/** Invite link: the room code in a page address's query (`?room=abcd`), or null if there's no valid one. */
export function inviteCode(search: string): string | null {
  return normalizeRoomCode(new URLSearchParams(search).get('room'));
}

/** What a room peek needs to know about a room. */
export interface PeekableRoom {
  phase: string;
  players: readonly { token: string; nickname: string }[];
  /** Kick bans: session token → server ms when it ends. */
  bans?: ReadonlyMap<string, number>;
}

/**
 * Invite link: can this browser join (or rejoin) the room now? A token that still holds a place wins
 * over 'full' and 'playing', the same as in a real join (FR-17). Never changes the room.
 */
export function peekRoom(room: PeekableRoom | undefined, token?: string, now = Date.now()): RoomPeekRes {
  if (!room) return { status: 'gone' };
  if (token && isBanned(room.bans?.get(token), now)) return { status: 'kicked' };
  const mine = token ? room.players.find((p) => p.token === token) : undefined;
  if (mine) return { status: 'returning', nickname: mine.nickname };
  if (room.phase !== 'lobby') return { status: 'playing' };
  if (room.players.length >= MAX_PLAYERS) return { status: 'full' };
  return { status: 'open' };
}
