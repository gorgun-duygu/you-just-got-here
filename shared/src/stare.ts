// "You just got here!" stare (FR-13). Pure rules: the server tick drives them, tests cover
// them. Eye contact is geometry in metres on the server, never screen-based (PRD §12.2).
import { CONE_EPSILON_RAD, STARE_GUEST_HALF_ANGLE_RAD, STARE_HOST_HALF_ANGLE_RAD, STARE_RANGE_M } from './constants';
import { lineOfSight, type Rect } from './geometry';
import { angleDiff } from './plate';
import type { Vec2 } from './types';

/** Someone who can look: position (m) and facing (rad, 0 = east, y down). */
export interface Looker extends Vec2 {
  facing: number;
}

/** True if `from`, facing its way, has `to` within ±halfAngle (edges included). Same spot counts as facing. */
export function facesToward(from: Looker, to: Vec2, halfAngle: number): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return true;
  return angleDiff(Math.atan2(dy, dx), from.facing) <= halfAngle + CONE_EPSILON_RAD;
}

/**
 * FR-13 mutual eye contact: at most STARE_RANGE_M apart, the Host facing the Guest within ±45°
 * and the Guest facing the Host within ±90° (edges included), and no wall or furniture box on the line between their centres.
 */
export function hasEyeContact(host: Looker, guest: Looker, walls: readonly Rect[]): boolean {
  if (Math.hypot(guest.x - host.x, guest.y - host.y) > STARE_RANGE_M) return false;
  if (!facesToward(host, guest, STARE_HOST_HALF_ANGLE_RAD)) return false;
  if (!facesToward(guest, host, STARE_GUEST_HALF_ANGLE_RAD)) return false;
  return lineOfSight(host, guest, walls);
}

/** The Host's stare is ready (cooldown over). */
export const canStare = (stareReadyAt: number, now: number): boolean => now >= stareReadyAt;

/** True while a stare holds this Guest still. */
export const isFrozen = (frozenUntil: number, now: number): boolean => now < frozenUntil;

export interface StareCandidate extends Looker {
  id: string;
  /**
   * In a plate offer right now. Such a Guest is not frozen: freezing would block their
   * refusal and turn the offer into a sure plate, the chain FR-13 rules out.
   */
  inOffer: boolean;
}

/** FR-13: ids of every Guest the stare freezes (all of them at once, in candidate order). */
export function findStareTargets(host: Looker, guests: readonly StareCandidate[], walls: readonly Rect[]): string[] {
  return guests.filter((g) => !g.inOffer && hasEyeContact(host, g, walls)).map((g) => g.id);
}
