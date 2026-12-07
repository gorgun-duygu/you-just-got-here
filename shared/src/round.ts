// Round setup rules shared by the server (and its tests).
import { SNAPSHOT_DECIMALS } from './constants';
import type { MapData } from './map';
import type { Vec2 } from './types';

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

const SCALE = 10 ** SNAPSHOT_DECIMALS;
/** Rounds a snapshot number (position or angle) to SNAPSHOT_DECIMALS places. */
export const roundForSnapshot = (n: number): number => Math.round(n * SCALE) / SCALE;
