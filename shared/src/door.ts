// Front door & escape (FR-07). Pure rules: the server tick drives them, tests cover them.
import { DOOR_RANGE_M, GOODBYE_HOLD_MS } from './constants';
import { distToRect, type Rect } from './geometry';
import type { ItemKind, ItemState, Vec2 } from './types';

/** The front door (PRD §12.4 DoorState). */
export interface DoorState {
  rect: Rect;
  /** Server ms until which the door is locked. Always 0 on Day 2; Day 3's tea (FR-12) sets it. */
  lockedUntil: number;
}

export const isDoorLocked = (door: DoorState, now: number): boolean => now < door.lockedUntil;

/** True if a Guest standing at `pos` is close enough to the door to say goodbye. */
export const atDoor = (pos: Vec2, door: DoorState): boolean => distToRect(pos, door.rect) <= DOOR_RANGE_M;

/** The kinds this Guest still hasn't picked up, coat first. Empty = carrying both. */
export function missingItems(guestId: string, items: readonly ItemState[]): ItemKind[] {
  const order: ItemKind[] = ['coat', 'shoes'];
  return order.filter((kind) => items.some((i) => i.ownerId === guestId && i.kind === kind && !i.carried));
}

/** A goodbye in progress: since when (server ms). Null when none. */
export type GoodbyeHold = { since: number } | null;

export interface GoodbyeInput {
  now: number;
  /** E is held. */
  using: boolean;
  /** E went down this tick (it was up last tick). */
  pressed: boolean;
  /** The Guest is giving movement input. */
  moving: boolean;
  /** atDoor() for this tick. */
  atDoor: boolean;
  /** missingItems() for this tick. */
  missing: readonly ItemKind[];
  /** isDoorLocked() for this tick. */
  locked: boolean;
}

export interface GoodbyeResult {
  hold: GoodbyeHold;
  escaped: boolean;
  /** Set once per E press at the door while an item is missing ("Where are my shoes?!"). */
  missingBubble: ItemKind[] | null;
}

/**
 * Advances a goodbye by one tick. It runs while E is held at the door, standing still,
 * carrying both items, with the door unlocked; after GOODBYE_HOLD_MS the Guest escapes.
 * Letting go, moving, leaving the door or the door locking starts over. (A plate offer or
 * a freeze resets it too: the caller sets null.)
 */
export function stepGoodbye(hold: GoodbyeHold, p: GoodbyeInput): GoodbyeResult {
  const missingBubble = p.pressed && p.atDoor && p.missing.length > 0 ? [...p.missing] : null;
  if (!p.using || p.moving || !p.atDoor || p.missing.length > 0 || p.locked) {
    return { hold: null, escaped: false, missingBubble };
  }
  const h = hold ?? { since: p.now };
  if (p.now - h.since >= GOODBYE_HOLD_MS) return { hold: null, escaped: true, missingBubble: null };
  return { hold: h, escaped: false, missingBubble: null };
}
