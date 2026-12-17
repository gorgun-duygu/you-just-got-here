// "Compliment the cook" (FR-19): a Guest's teamwork move. Pure rules: the server tick drives
// them, tests cover them. Geometry is in metres on the server (PRD §12.2).
import {
  COMPLIMENT_CONE_HALF_ANGLE_RAD,
  COMPLIMENT_HOLD_MS,
  COMPLIMENT_RANGE_M,
  FLATTERED_MS,
  FLATTER_IMMUNE_MS,
} from './constants';
import { facesToward, type Looker } from './stare';
import type { Vec2 } from './types';

/** Within COMPLIMENT_RANGE_M of the Host and facing her within ±60° (edges included). */
export function inComplimentReach(guest: Looker, host: Vec2): boolean {
  if (Math.hypot(host.x - guest.x, host.y - guest.y) > COMPLIMENT_RANGE_M) return false;
  return facesToward(guest, host, COMPLIMENT_CONE_HALF_ANGLE_RAD);
}

/** The Host's side of a compliment: server ms until Flattered, and until immune to new ones. */
export interface FlatterState {
  flatteredUntil: number;
  complimentImmuneUntil: number;
}

export const isFlattered = (flatteredUntil: number, now: number): boolean => now < flatteredUntil;

/** The Host can be complimented: not Flattered, and the 6 s immunity after it is over. */
export const canBeComplimented = (h: FlatterState, now: number): boolean =>
  !isFlattered(h.flatteredUntil, now) && now >= h.complimentImmuneUntil;

/** A compliment lands now: Flattered for FLATTERED_MS, then immune for FLATTER_IMMUNE_MS. */
export function flatter(now: number): FlatterState {
  const flatteredUntil = now + FLATTERED_MS;
  return { flatteredUntil, complimentImmuneUntil: flatteredUntil + FLATTER_IMMUNE_MS };
}

/** A compliment hold in progress: since when (server ms). Null when none. */
export type ComplimentHold = { since: number } | null;

export interface ComplimentInput {
  now: number;
  /** F is held. */
  holding: boolean;
  /** The Guest is giving movement input (complimenting means standing still). */
  moving: boolean;
  /** inComplimentReach() for this tick. */
  inReach: boolean;
  /** Rooted by a plate or frozen by a stare: can't compliment, and a hold in progress is lost. */
  held: boolean;
  /** Server ms when this Guest's compliment is ready again. */
  readyAt: number;
  /** canBeComplimented() for the Host this tick. */
  hostOpen: boolean;
}

export interface ComplimentResult {
  hold: ComplimentHold;
  /** The compliment landed this tick: the Host is Flattered (and maybe a friend rescued). */
  done: boolean;
}

/**
 * Advances a compliment by one tick. It runs while F is held, standing still, in reach of a
 * Host who can be complimented, not rooted or frozen, with the cooldown ready; after
 * COMPLIMENT_HOLD_MS it lands. Anything missing starts over (a cut-short hold costs nothing).
 */
export function stepCompliment(hold: ComplimentHold, p: ComplimentInput): ComplimentResult {
  if (!p.holding || p.moving || !p.inReach || p.held || p.now < p.readyAt || !p.hostOpen) {
    return { hold: null, done: false };
  }
  const h = hold ?? { since: p.now };
  if (p.now - h.since >= COMPLIMENT_HOLD_MS) return { hold: null, done: true };
  return { hold: h, done: false };
}
