// Input validation and rate limiting for the `input` event (PRD §9.8, Day 1 Block 8).
// Pure functions so the server's rules are unit-tested.
import {
  ACTION_MASK, INPUT_MAX_HZ, INPUT_RATE_WINDOW_MS, JOIN_RATE_MAX, JOIN_RATE_WINDOW_MS, PEEK_RATE_MAX, MAX_PRESSES_PER_INPUT,
} from './constants';
import { clampMove } from './movement';
import type { InputMsg } from './types';

/**
 * A validated input. moveX/moveY are finite with length ≤ 1; actions holds only known ACTION
 * bits; spaceDowns is a safe integer ≥ 0, or null when absent/invalid (= "no new presses").
 */
export type CleanInput = Pick<InputMsg, 'seq' | 'moveX' | 'moveY' | 'actions'> & {
  spaceDowns: number | null;
  /** Client times of the new presses; [] when absent or invalid. */
  spaceTimes: number[];
};

/** Up to MAX_PRESSES_PER_INPUT finite, non-decreasing numbers; anything else is thrown away as a whole. */
function cleanSpaceTimes(raw: unknown): number[] {
  if (!Array.isArray(raw) || raw.length > MAX_PRESSES_PER_INPUT) return [];
  for (let i = 0; i < raw.length; i++) {
    const v: unknown = raw[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) return [];
    if (i > 0 && v < (raw[i - 1] as number)) return [];
  }
  return [...(raw as number[])];
}

/** Validates an untrusted `input` payload. Returns null if it is not usable at all. */
export function sanitizeInput(raw: unknown): CleanInput | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { seq, moveX, moveY, actions, spaceDowns, spaceTimes } = raw as Record<string, unknown>;
  if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 0) return null;
  const v = clampMove(typeof moveX === 'number' ? moveX : 0, typeof moveY === 'number' ? moveY : 0);
  const bits = typeof actions === 'number' && Number.isSafeInteger(actions) ? actions & ACTION_MASK : 0;
  const downs = typeof spaceDowns === 'number' && Number.isSafeInteger(spaceDowns) && spaceDowns >= 0 ? spaceDowns : null;
  return { seq, moveX: v.x, moveY: v.y, actions: bits, spaceDowns: downs, spaceTimes: cleanSpaceTimes(spaceTimes) };
}

/**
 * New Space presses in an input: how much the counter grew since `seen`, at most
 * MAX_PRESSES_PER_INPUT. A missing or smaller counter means none.
 */
export function newPresses(seen: number, spaceDowns: number | null): number {
  if (spaceDowns === null || spaceDowns <= seen) return 0;
  return Math.min(spaceDowns - seen, MAX_PRESSES_PER_INPUT);
}

/**
 * ACTION bits that went down between two inputs (held in `next`, not in `prev`). The server
 * collects these between ticks, so a tap shorter than one tick (Q for tea, R for stare) is
 * never missed, even though the sim only sees the latest held bits.
 */
export const risingEdges = (prev: number, next: number): number => next & ~prev & ACTION_MASK;

/** True if the input has the given ACTION bit set. */
export const hasAction = (input: Pick<InputMsg, 'actions'>, bit: number): boolean => (input.actions & bit) !== 0;

/**
 * Sliding-window rate limit. `stamps` holds the accept times of recent inputs and is
 * updated in place. Returns false (drop the input) if `maxHz` inputs were already
 * accepted within the last INPUT_RATE_WINDOW_MS.
 */
export function allowInput(stamps: number[], now: number, maxHz = INPUT_MAX_HZ): boolean {
  return slidingWindow(stamps, now, maxHz, INPUT_RATE_WINDOW_MS);
}

/**
 * PRD §9.8: create/join attempts from one IP, JOIN_RATE_MAX per JOIN_RATE_WINDOW_MS. `stamps`
 * is that IP's recent attempt times, updated in place. A refused attempt isn't recorded, so a
 * blocked IP is free again one window after its earliest counted attempt.
 */
export function allowJoin(stamps: number[], now: number): boolean {
  return slidingWindow(stamps, now, JOIN_RATE_MAX, JOIN_RATE_WINDOW_MS);
}

/** Invite link: room peeks from one IP, PEEK_RATE_MAX per JOIN_RATE_WINDOW_MS (counted apart from joins). */
export function allowPeek(stamps: number[], now: number): boolean {
  return slidingWindow(stamps, now, PEEK_RATE_MAX, JOIN_RATE_WINDOW_MS);
}

/** At most `max` accepted times within the last `windowMs`; records `now` if accepted. */
function slidingWindow(stamps: number[], now: number, max: number, windowMs: number): boolean {
  while (stamps.length > 0 && now - stamps[0]! >= windowMs) stamps.shift();
  if (stamps.length >= max) return false;
  stamps.push(now);
  return true;
}
