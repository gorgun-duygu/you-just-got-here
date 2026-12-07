// Coat & shoes (FR-06). Pure rules: the server tick drives them, tests cover them.
import { ITEM_MIN_OWNER_DIST_M, PICKUP_HOLD_MS, PICKUP_RANGE_M } from './constants';
import { roomAt, type MapData } from './map';
import type { ItemKind, ItemState, Vec2 } from './types';

/** Fisher–Yates shuffle into a new array. */
function shuffled<T>(list: readonly T[], rng: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(Math.floor(rng() * (i + 1)), i);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export const itemId = (kind: ItemKind, ownerId: string): string => `${kind}:${ownerId}`;

/** A Guest and where they start the round. */
export interface GuestStart {
  id: string;
  start: Vec2;
}

/** The parts of the map item spawning reads. */
export type ItemSpawnMap = Pick<MapData, 'coatSpawns' | 'shoeSpawns' | 'rooms'>;

/** True if an item at `p` may belong to a Guest starting at `start`: more than ITEM_MIN_OWNER_DIST_M away. */
export const farEnough = (p: Vec2, start: Vec2): boolean =>
  Math.hypot(p.x - start.x, p.y - start.y) > ITEM_MIN_OWNER_DIST_M;

/**
 * One coat and one pair of shoes per Guest (FR-06), on random spawn points such that:
 * - no two items of a kind share a point,
 * - each item is more than ITEM_MIN_OWNER_DIST_M from its owner's start,
 * - a Guest's coat and shoes are in different rooms (by the map's `rooms` layer).
 * Candidates are tried in random order with backtracking, so any valid layout can come up.
 * Throws if the map has no valid layout for these Guests.
 */
export function spawnItems(guests: readonly GuestStart[], map: ItemSpawnMap, rng: () => number = Math.random): ItemState[] {
  const room = (p: Vec2) => roomAt(map.rooms, p);
  const usedCoats = new Set<number>();
  const usedShoes = new Set<number>();
  const picks: { coat: number; shoes: number }[] = [];
  const indices = (n: number) => Array.from({ length: n }, (_, i) => i);

  const place = (g: number): boolean => {
    if (g === guests.length) return true;
    const start = guests[g]!.start;
    for (const c of shuffled(indices(map.coatSpawns.length), rng)) {
      const coat = map.coatSpawns[c]!;
      if (usedCoats.has(c) || !farEnough(coat, start)) continue;
      for (const s of shuffled(indices(map.shoeSpawns.length), rng)) {
        const shoes = map.shoeSpawns[s]!;
        if (usedShoes.has(s) || !farEnough(shoes, start)) continue;
        const coatRoom = room(coat);
        if (coatRoom === null || coatRoom === room(shoes)) continue;
        usedCoats.add(c);
        usedShoes.add(s);
        picks[g] = { coat: c, shoes: s };
        if (place(g + 1)) return true;
        usedCoats.delete(c);
        usedShoes.delete(s);
      }
    }
    return false;
  };

  if (!place(0)) {
    throw new Error(`Map has no valid coat/shoe layout for ${guests.length} Guests (see the FR-06 spawn rules)`);
  }
  const item = (kind: ItemKind, ownerId: string, p: Vec2): ItemState => ({
    id: itemId(kind, ownerId), ownerId, kind, x: p.x, y: p.y, carried: false,
  });
  return [
    ...guests.map((g, i) => item('coat', g.id, map.coatSpawns[picks[i]!.coat]!)),
    ...guests.map((g, i) => item('shoes', g.id, map.shoeSpawns[picks[i]!.shoes]!)),
  ];
}

/** The nearest of the Guest's own items still on the floor within PICKUP_RANGE_M, or null. */
export function pickupTarget(guestId: string, pos: Vec2, items: readonly ItemState[]): ItemState | null {
  let best: ItemState | null = null;
  let bestD = Infinity;
  for (const it of items) {
    if (it.ownerId !== guestId || it.carried) continue;
    const d = Math.hypot(it.x - pos.x, it.y - pos.y);
    if (d <= PICKUP_RANGE_M && d < bestD) {
      best = it;
      bestD = d;
    }
  }
  return best;
}

/** A pickup in progress: which item, and since when (server ms). Null when none. */
export type PickupHold = { itemId: string; since: number } | null;

export interface PickupInput {
  now: number;
  /** E is held. */
  using: boolean;
  /** The Guest is giving movement input. */
  moving: boolean;
  /** pickupTarget() for this tick. */
  target: ItemState | null;
}

/**
 * Advances a pickup by one tick. It runs while E is held, standing still, near one of your
 * own items, and completes after PICKUP_HOLD_MS. Letting go, moving, losing the target or
 * switching to another item starts over. (A plate offer resets it too: the caller sets null.)
 */
export function stepPickup(hold: PickupHold, p: PickupInput): { hold: PickupHold; picked: string | null } {
  if (!p.using || p.moving || !p.target) return { hold: null, picked: null };
  const h = hold && hold.itemId === p.target.id ? hold : { itemId: p.target.id, since: p.now };
  if (p.now - h.since >= PICKUP_HOLD_MS) return { hold: null, picked: h.itemId };
  return { hold: h, picked: null };
}
