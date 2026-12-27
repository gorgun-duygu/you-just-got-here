// Offer Plate (FR-09) and the latency allowance for the refusal window (FR-10).
// Pure rules: the server tick drives them, tests cover them. All geometry is in metres
// on the server, never screen-based (PRD §12.2).
import {
  DIGEST_MS,
  FULLNESS_MAX,
  FULLNESS_SPEED,
  LATENCY_ALLOWANCE_MAX_MS,
  REFUSAL_LIMIT,
  REFUSAL_MIN_GAP_MS,
  REFUSAL_PRESSES_NEEDED,
  CONE_EPSILON_RAD,
  PLATE_CONE_HALF_ANGLE_RAD,
  PLATE_RANGE_M,
  REFUSAL_WINDOW_MS,
  RTT_SMOOTHING,
} from './constants';
import type { Vec2 } from './types';

/** The Host as the plate rule sees them: position (m) and facing (rad, 0 = east, y down). */
export interface PlateHost extends Vec2 {
  facing: number;
}

export const inPlateRange = (host: Vec2, guest: Vec2): boolean =>
  Math.hypot(guest.x - host.x, guest.y - host.y) <= PLATE_RANGE_M;

/** Smallest absolute difference between two angles (rad), in [0, π]. */
export function angleDiff(a: number, b: number): number {
  const d = Math.abs(a - b) % (2 * Math.PI);
  return d > Math.PI ? 2 * Math.PI - d : d;
}

/**
 * True if the Guest is inside the Host's 120° facing cone (±60°, edges included). A Guest
 * standing exactly on the Host's spot has no direction and counts as inside.
 */
export function inPlateCone(host: PlateHost, guest: Vec2): boolean {
  const dx = guest.x - host.x;
  const dy = guest.y - host.y;
  if (dx === 0 && dy === 0) return true;
  return angleDiff(Math.atan2(dy, dx), host.facing) <= PLATE_CONE_HALF_ANGLE_RAD + CONE_EPSILON_RAD;
}

/** What the plate rule needs to know about a Guest's state. */
export interface PlateGuestState {
  /** In an offer right now. */
  inOffer: boolean;
  /** Server ms until which the Guest is frozen (Day 3 stare); 0 = never. */
  frozenUntil: number;
  /** Server ms until which the Guest is immune after refusing (Block 5); 0 = never. */
  immuneUntil: number;
}

/** FR-09: frozen, already-offered and recently-refused Guests can't be plated. (Escaped ones are gone.) */
export const isTargetable = (g: PlateGuestState, now: number): boolean =>
  !g.inOffer && now >= g.frozenUntil && now >= g.immuneUntil;

/** The Host's plate is ready (cooldown over). */
export const canPlate = (plateReadyAt: number, now: number): boolean => now >= plateReadyAt;

export interface PlateCandidate extends Vec2 {
  id: string;
  /** Join order, for ties. */
  index: number;
  targetable: boolean;
}

/**
 * FR-09 / §9.5: the Guest a plate goes to — targetable, within PLATE_RANGE_M and inside the
 * cone; the nearest wins, a tie goes to the lower player index. Null if nobody qualifies.
 */
export function findPlateTarget(host: PlateHost, candidates: readonly PlateCandidate[]): PlateCandidate | null {
  let best: PlateCandidate | null = null;
  let bestD = Infinity;
  for (const c of candidates) {
    if (!c.targetable || !inPlateRange(host, c) || !inPlateCone(host, c)) continue;
    const d = Math.hypot(c.x - host.x, c.y - host.y);
    if (d < bestD || (d === bestD && best !== null && c.index < best.index)) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

/**
 * FR-10 latency fairness: the refusal window is REFUSAL_WINDOW_MS plus the Guest's one-way
 * latency (half the round trip), capped at LATENCY_ALLOWANCE_MAX_MS. Unknown latency counts as 0.
 */
export function refusalWindowMs(rttMs: number | undefined): number {
  const oneWay = rttMs !== undefined && Number.isFinite(rttMs) && rttMs > 0 ? rttMs / 2 : 0;
  return REFUSAL_WINDOW_MS + Math.min(oneWay, LATENCY_ALLOWANCE_MAX_MS);
}

/** One Space press as the server saw it. */
export interface RefusePress {
  /** Server receive time (ms). Decides whether the press is inside the window. */
  at: number;
  /** The client's own time for the press (ms), if sent. Used only for gaps between presses. */
  clientAt?: number;
}

/** Gap between two presses: in client time when both have it (immune to network bunching), else server time. */
function pressGap(prev: RefusePress, next: RefusePress): number {
  return prev.clientAt !== undefined && next.clientAt !== undefined ? next.clientAt - prev.clientAt : next.at - prev.at;
}

/**
 * FR-10: how many refusal presses count, capped at REFUSAL_PRESSES_NEEDED. A press counts if
 * the server received it inside the window (startedAt ≤ at < windowEndsAt) and it comes at
 * least REFUSAL_MIN_GAP_MS after the last press that counted. Presses before the offer never count.
 */
export function countRefusals(presses: readonly RefusePress[], startedAt: number, windowEndsAt: number): number {
  let count = 0;
  let last: RefusePress | null = null;
  for (const p of presses) {
    if (p.at < startedAt || p.at >= windowEndsAt) continue;
    if (last && pressGap(last, p) < REFUSAL_MIN_GAP_MS) continue;
    last = p;
    count += 1;
    if (count === REFUSAL_PRESSES_NEEDED) break;
  }
  return count;
}

/** FR-11: one more plate eaten; fullness never goes past FULLNESS_MAX. */
export const addFullness = (fullness: number): number => Math.min(fullness + 1, FULLNESS_MAX);

/** FR-11: speed multiplier for a fullness level (clamped to 0…FULLNESS_MAX). */
export function fullnessSpeed(fullness: number): number {
  const f = Math.min(Math.max(Math.round(fullness), 0), FULLNESS_MAX);
  return FULLNESS_SPEED[f] ?? 1;
}

/** Fullness and when its current 45 s digest period began (server ms). */
export interface Digestion {
  fullness: number;
  digestFrom: number;
}

/** FR-11: a plate was accepted. Fullness +1 (stays at 4), and the digest timer restarts now. */
export const eatPlate = (d: Digestion, now: number): Digestion => ({ fullness: addFullness(d.fullness), digestFrom: now });

/**
 * FR-11: every DIGEST_MS without accepting a plate, fullness drops by 1. Periods are counted
 * from `digestFrom`, so a late tick never loses time. At 0 there is nothing to digest.
 */
export function stepDigest(d: Digestion, now: number): Digestion {
  let { fullness, digestFrom } = d;
  while (fullness > 0 && now - digestFrom >= DIGEST_MS) {
    fullness -= 1;
    digestFrom += DIGEST_MS;
  }
  return { fullness, digestFrom };
}

/** Smoothed round-trip time: exponential moving average; the first sample is taken as it is. */
export function smoothRtt(prev: number | undefined, sample: number): number {
  return prev === undefined ? sample : prev + RTT_SMOOTHING * (sample - prev);
}

/** How a plate offer ended, for the refusals-in-a-row count. */
export type PlateOutcome = 'refused' | 'eaten' | 'rescued';

/**
 * Refusals in a row after a plate: a refusal adds one, eating any plate resets to 0, a rescue
 * (a friend's compliment) changes nothing.
 */
export function nextRefusedInRow(refusedInRow: number, outcome: PlateOutcome): number {
  if (outcome === 'eaten') return 0;
  if (outcome === 'refused') return refusedInRow + 1;
  return refusedInRow;
}

/** After REFUSAL_LIMIT refusals in a row, the next plate can't be refused. */
export const plateIsForced = (refusedInRow: number): boolean => refusedInRow >= REFUSAL_LIMIT;

/** Refusals still allowed before a forced plate (REFUSAL_LIMIT … 0), for the Guest's HUD. */
export const refusalsLeft = (refusedInRow: number): number => Math.max(0, REFUSAL_LIMIT - refusedInRow);
