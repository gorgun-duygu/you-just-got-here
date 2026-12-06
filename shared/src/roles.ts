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
