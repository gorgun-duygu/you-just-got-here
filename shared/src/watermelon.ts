// "We were just about to cut the watermelon!" (FR-38): the Host's once-per-round F. Every Guest
// still in the house then owes one slice, eaten by holding E at the living-room table; until
// then the door won't let them say goodbye. Pure rules: the server tick drives them, tests cover them.
import { WATERMELON_EAT_MS, WATERMELON_LATE_MS, WATERMELON_RANGE_M, WATERMELON_TABLE } from './constants';
import { distToRect, type Rect } from './geometry';
import type { MapData } from './map';
import type { Vec2 } from './types';

/** The table the tray goes on (WATERMELON_TABLE in the map's walls layer). Throws if the map has none. */
export function watermelonTable(map: Pick<MapData, 'walls'>): Rect {
  const t = map.walls.find((w) => w.name === WATERMELON_TABLE);
  if (!t) throw new Error(`The map has no "${WATERMELON_TABLE}" for the watermelon (FR-38)`);
  return { x: t.x, y: t.y, w: t.w, h: t.h };
}

export interface CutInput {
  /** The Host already used it this round. */
  used: boolean;
  /** The Host is Flattered (FR-19: no abilities). */
  flattered: boolean;
  now: number;
  /** When the round timer runs out (server ms). */
  endsAt: number;
}

/** Unused this round, not Flattered, and more than WATERMELON_LATE_MS left (exactly 30 s left is too late). */
export const canCutWatermelon = (p: CutInput): boolean =>
  !p.used && !p.flattered && p.endsAt - p.now > WATERMELON_LATE_MS;

/** Close enough to the table to eat: centre within WATERMELON_RANGE_M of the table's edge (inclusive). */
export const nearTable = (pos: Vec2, table: Rect): boolean => distToRect(pos, table) <= WATERMELON_RANGE_M;

/** A slice being eaten: since when (server ms). Null when none. */
export type SliceHold = { since: number } | null;

export interface SliceInput {
  now: number;
  /** E is held. */
  using: boolean;
  /** The Guest is giving movement input. */
  moving: boolean;
  /** nearTable() for this tick. */
  inReach: boolean;
  /** The Guest still owes a slice. */
  owes: boolean;
  /** One of the Guest's own items is in pickup reach: E picks that up first. */
  itemInReach: boolean;
}

/**
 * Advances eating a slice by one tick, like a pickup: E held, standing still, near the table,
 * owing a slice and no own item in reach; done after WATERMELON_EAT_MS. Letting go, moving or
 * leaving the table starts over. (A plate offer or a freeze resets it too: the caller sets null.)
 */
export function stepSlice(hold: SliceHold, p: SliceInput): { hold: SliceHold; eaten: boolean } {
  if (!p.owes || !p.using || p.moving || !p.inReach || p.itemInReach) return { hold: null, eaten: false };
  const h = hold ?? { since: p.now };
  if (p.now - h.since >= WATERMELON_EAT_MS) return { hold: null, eaten: true };
  return { hold: h, eaten: false };
}
