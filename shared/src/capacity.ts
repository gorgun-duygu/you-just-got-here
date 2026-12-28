// How full the server may get and when an idle room closes. Pure rules; the server applies them.
import { MAX_ROOMS_DEFAULT, ROOM_IDLE_CLOSE_MS, ROOM_IDLE_WARN_MS } from './constants';

/** MAX_ROOMS from the environment: a whole number ≥ 1, else MAX_ROOMS_DEFAULT. */
export function maxRoomsFrom(raw: string | undefined): number {
  const n = Number(raw);
  return raw !== undefined && raw.trim() !== '' && Number.isInteger(n) && n >= 1 ? n : MAX_ROOMS_DEFAULT;
}

/** May a new room be created with `open` rooms (with players) already open? */
export const canCreateRoom = (open: number, max: number): boolean => open < max;

/**
 * An idle room, checked now: 'close' after ROOM_IDLE_CLOSE_MS with no input from anyone, 'warn'
 * ("Still here?") once ROOM_IDLE_WARN_MS before that if not warned yet, else null.
 */
export function idleStep(lastActivity: number, warned: boolean, now: number): 'close' | 'warn' | null {
  const idle = now - lastActivity;
  if (idle >= ROOM_IDLE_CLOSE_MS) return 'close';
  if (!warned && idle >= ROOM_IDLE_CLOSE_MS - ROOM_IDLE_WARN_MS) return 'warn';
  return null;
}

/** How long (ms) until an idle room closes; never negative. */
export const idleClosesInMs = (lastActivity: number, now: number): number => Math.max(0, lastActivity + ROOM_IDLE_CLOSE_MS - now);
