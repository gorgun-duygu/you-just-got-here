// Pure helpers for the HUD (FR-14). The client renders; these only format numbers.
import { GOODBYE_HOLD_MS, WATERMELON_EAT_MS } from './constants';
import type { AvatarState } from './types';

/** Time left as "m:ss". Seconds round up (so 0:00 means the round is really over); never negative. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil((Number.isFinite(ms) ? ms : 0) / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Fraction of a cooldown still to wait: 1 = just used, 0 = ready. Clamped to 0…1. */
export function cooldownLeft(readyAt: number, now: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.min(1, Math.max(0, (readyAt - now) / total));
}

/**
 * The progress ring over a Guest (FR-07, FR-38): a goodbye at the door or a watermelon slice being
 * eaten, as a fill 0…1. Null when neither is running (the snapshot only sends them while they run).
 */
export function holdRing(a: Pick<AvatarState, 'goodbyeHoldMs' | 'sliceHoldMs'> | undefined): { kind: 'goodbye' | 'slice'; fill: number } | null {
  if (a?.goodbyeHoldMs !== undefined) return { kind: 'goodbye', fill: Math.min(1, Math.max(0, a.goodbyeHoldMs / GOODBYE_HOLD_MS)) };
  if (a?.sliceHoldMs !== undefined) return { kind: 'slice', fill: Math.min(1, Math.max(0, a.sliceHoldMs / WATERMELON_EAT_MS)) };
  return null;
}
