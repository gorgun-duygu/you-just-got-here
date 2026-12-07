// Round setup rules shared by the server (and its tests).
import { SNAPSHOT_DECIMALS } from './constants';
import type { MapData } from './map';
import type { RoundResult, Vec2 } from './types';

/**
 * Where everyone starts (Block 8): the Host at the host spawn, Guests at the
 * guest spawns in join order. Wraps if there are more Guests than spawns.
 */
export function assignSpawns(playerIds: readonly string[], hostId: string, map: MapData): Map<string, Vec2> {
  const out = new Map<string, Vec2>();
  let g = 0;
  for (const id of playerIds) {
    if (id === hostId) {
      out.set(id, { ...map.hostSpawn });
    } else {
      const spawn = map.guestSpawns[g++ % map.guestSpawns.length];
      if (!spawn) throw new Error('Map has no guest spawns');
      out.set(id, { ...spawn });
    }
  }
  return out;
}

/**
 * Escapes needed for the Guests to win (FR-08): more than half of the Guests
 * who started the round. 1 → 1, 3 → 2, 4 → 3, 5 → 3. With 0 Guests it is 1, so
 * only the timer can end the round.
 */
export function majorityNeeded(guestsAtStart: number): number {
  return Math.floor(guestsAtStart / 2) + 1;
}

/**
 * Win rule (FR-08). Escapes are checked first, so an escape on the final tick
 * still counts; otherwise the Host wins once `now` reaches `endsAt` (exactly at
 * the deadline included). Null while the round goes on.
 */
export function checkWin(escaped: number, guestsAtStart: number, now: number, endsAt: number): RoundResult | null {
  if (escaped >= majorityNeeded(guestsAtStart)) return { winner: 'guests', reason: 'escapes' };
  if (now >= endsAt) return { winner: 'host', reason: 'timeout' };
  return null;
}

const SCALE = 10 ** SNAPSHOT_DECIMALS;
/** Rounds a snapshot number (position or angle) to SNAPSHOT_DECIMALS places. */
export const roundForSnapshot = (n: number): number => Math.round(n * SCALE) / SCALE;
