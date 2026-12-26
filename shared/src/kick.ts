// Kick: the room creator removes a player from the lobby. Pure rules; the server keeps the bans
// (by session token) and the kicked browser remembers it too (localStorage), so another nickname
// or another tab can't get back in either.
import { KICK_BAN_MS } from './constants';
import type { Phase } from './types';

export type KickRefusal = 'NOT_CREATOR' | 'NOT_IN_LOBBY' | 'NO_SUCH_PLAYER' | 'SELF';

/** Why this kick is refused, or null if it may go ahead. */
export function kickRefusal(room: { phase: Phase; creatorId: string; players: readonly { id: string }[] }, by: string, target: string): KickRefusal | null {
  if (room.creatorId !== by) return 'NOT_CREATOR';
  if (room.phase !== 'lobby') return 'NOT_IN_LOBBY';
  if (target === by) return 'SELF';
  if (!room.players.some((p) => p.id === target)) return 'NO_SUCH_PLAYER';
  return null;
}

/** When a ban made at `now` ends (server or browser ms). */
export const banUntil = (now: number): number => now + KICK_BAN_MS;

/** Still banned at `now`? (The ban ends exactly at `until`.) */
export const isBanned = (until: number | undefined, now: number): boolean => until !== undefined && now < until;

/** Whole minutes left (rounded up, at least 1), for "You can join again in {minutes} min". */
export const banMinutesLeft = (until: number, now: number): number => Math.max(1, Math.ceil((until - now) / 60_000));

/** Drops ended bans (keyed by anything: a token on the server, a room code in the browser). */
export function pruneBans<K>(bans: Map<K, number>, now: number): void {
  for (const [k, until] of bans) if (!isBanned(until, now)) bans.delete(k);
}
