// Input validation and rate limiting for the `input` event (PRD §9.8, Day 1 Block 8).
// Pure functions so the server's rules are unit-tested.
import { INPUT_MAX_HZ, INPUT_RATE_WINDOW_MS } from './constants';
import { clampMove } from './movement';
import type { InputMsg } from './types';

/** A validated input. moveX/moveY are finite and the vector has length ≤ 1. */
export type CleanInput = Pick<InputMsg, 'seq' | 'moveX' | 'moveY'>;

/** Validates an untrusted `input` payload. Returns null if it is not usable at all. */
export function sanitizeInput(raw: unknown): CleanInput | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { seq, moveX, moveY } = raw as Record<string, unknown>;
  if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 0) return null;
  const v = clampMove(typeof moveX === 'number' ? moveX : 0, typeof moveY === 'number' ? moveY : 0);
  return { seq, moveX: v.x, moveY: v.y };
}

/**
 * Sliding-window rate limit. `stamps` holds the accept times of recent inputs and is
 * updated in place. Returns false (drop the input) if `maxHz` inputs were already
 * accepted within the last INPUT_RATE_WINDOW_MS.
 */
export function allowInput(stamps: number[], now: number, maxHz = INPUT_MAX_HZ): boolean {
  while (stamps.length > 0 && now - stamps[0]! >= INPUT_RATE_WINDOW_MS) stamps.shift();
  if (stamps.length >= maxHz) return false;
  stamps.push(now);
  return true;
}
