// FR-17: disconnects, reconnects and AFK. Pure rules; the server keeps the timers and sockets.
import { AFK_DROP_MS, AFK_PROMPT_MS, RECONNECT_HOST_MS, SESSION_TOKEN_BYTES } from './constants';
import { checkWin } from './round';
import type { RoundResult } from './types';

/**
 * Guests the win majority is based on (FR-17): those who started, minus those removed after
 * being away too long. Escaped Guests still count, even if they close the tab afterwards.
 */
export function guestsCounted(guestsAtStart: number, removed: number): number {
  return Math.max(0, guestsAtStart - removed);
}

/** The Host has been away longer than RECONNECT_HOST_MS (exactly 15 s is still fine). */
export function hostGoneTooLong(hostAwaySince: number | null, now: number): boolean {
  return hostAwaySince !== null && now - hostAwaySince > RECONNECT_HOST_MS;
}

export interface VoidCheck {
  /** Server ms when the Host went away, null if connected. Use 0 if the Host is gone for good. */
  hostAwaySince: number | null;
  guestsAtStart: number;
  /** Guests removed from the round after being away too long. */
  guestsRemoved: number;
  now: number;
}

/**
 * FR-17: is the round void? The Host gone more than 15 s, or fewer than 2 Guests left.
 * The Guest rule only applies to rounds that started with 2+ Guests, so a 1-Guest test round
 * (DEV_MIN_PLAYERS=2) is never voided by it.
 */
export function checkVoid(c: VoidCheck): RoundResult | null {
  if (hostGoneTooLong(c.hostAwaySince, c.now)) return { winner: 'none', reason: 'hostLeft' };
  if (c.guestsAtStart >= 2 && guestsCounted(c.guestsAtStart, c.guestsRemoved) < 2) {
    return { winner: 'none', reason: 'tooFewGuests' };
  }
  return null;
}

/**
 * The full end-of-tick check: a void first (FR-17), then the win rule (FR-08) with the
 * majority recalculated from the Guests still counted (minimum 1 needed).
 */
export function checkRoundEnd(c: VoidCheck & { escaped: number; endsAt: number }): RoundResult | null {
  return checkVoid(c) ?? checkWin(c.escaped, guestsCounted(c.guestsAtStart, c.guestsRemoved), c.now, c.endsAt);
}

export type AfkStage = 'active' | 'prompt' | 'drop';

/** FR-17: no input for 60 s → "Still there?"; 90 s → treated as disconnected. */
export function afkStage(lastInputAt: number, now: number): AfkStage {
  const idle = now - lastInputAt;
  if (idle >= AFK_DROP_MS) return 'drop';
  if (idle >= AFK_PROMPT_MS) return 'prompt';
  return 'active';
}

/** A plausible session token: base64url of SESSION_TOKEN_BYTES bytes. Anything else is ignored. */
export function isSessionToken(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length === Math.ceil((SESSION_TOKEN_BYTES * 4) / 3) && /^[A-Za-z0-9_-]+$/.test(raw);
}
