// Role assignment (FR-04). Pure, so it can be tested with a seeded rng.
import type { Role } from './types';

/** First round of a room: the Host is picked at random from the players. */
export function pickFirstHost(playerIds: readonly string[], rng: () => number = Math.random): string {
  if (playerIds.length === 0) throw new Error('No players to pick a Host from');
  const i = Math.min(Math.floor(rng() * playerIds.length), playerIds.length - 1);
  return playerIds[i]!;
}

export function roleOf(playerId: string, hostId: string): Role {
  return playerId === hostId ? 'host' : 'guest';
}

/**
 * FR-04: a later round's Host is the next player in join order (`hostOrder`) after the previous
 * Host, wrapping round and skipping anyone no longer in the room. If the previous Host isn't in
 * the order, it starts from the beginning.
 */
export function nextHost(hostOrder: readonly string[], prevHostId: string | undefined, presentIds: readonly string[]): string {
  const present = new Set(presentIds);
  const start = prevHostId === undefined ? -1 : hostOrder.indexOf(prevHostId);
  for (let step = 1; step <= hostOrder.length; step++) {
    const id = hostOrder[(start + step + hostOrder.length) % hostOrder.length]!;
    if (present.has(id)) return id;
  }
  throw new Error('No present player to pick a Host from');
}
