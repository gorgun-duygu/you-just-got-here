import { describe, expect, it } from 'vitest';
import {
  AFK_DROP_MS,
  AFK_PROMPT_MS,
  RECONNECT_HOST_MS,
  afkStage,
  checkRoundEnd,
  checkVoid,
  guestsCounted,
  hostGoneTooLong,
  isSessionToken,
} from '../src';

const base = { hostAwaySince: null, guestsAtStart: 4, guestsRemoved: 0, now: 100_000 };

describe('guestsCounted', () => {
  it('drops removed Guests, never below 0', () => {
    expect(guestsCounted(4, 0)).toBe(4);
    expect(guestsCounted(4, 1)).toBe(3);
    expect(guestsCounted(1, 2)).toBe(0);
  });
});

describe('hostGoneTooLong', () => {
  it('is false while connected', () => {
    expect(hostGoneTooLong(null, 1e9)).toBe(false);
  });
  it('allows exactly 15 s, voids after', () => {
    expect(hostGoneTooLong(0, RECONNECT_HOST_MS)).toBe(false);
    expect(hostGoneTooLong(0, RECONNECT_HOST_MS + 1)).toBe(true);
  });
});

describe('checkVoid', () => {
  it('plays on with everyone there', () => {
    expect(checkVoid(base)).toBeNull();
  });
  it('voids when the Host is gone more than 15 s', () => {
    expect(checkVoid({ ...base, hostAwaySince: base.now - RECONNECT_HOST_MS })).toBeNull();
    expect(checkVoid({ ...base, hostAwaySince: base.now - RECONNECT_HOST_MS - 1 }))
      .toEqual({ winner: 'none', reason: 'hostLeft' });
  });
  it('voids when fewer than 2 Guests are left', () => {
    expect(checkVoid({ ...base, guestsAtStart: 3, guestsRemoved: 1 })).toBeNull();
    expect(checkVoid({ ...base, guestsAtStart: 3, guestsRemoved: 2 }))
      .toEqual({ winner: 'none', reason: 'tooFewGuests' });
    expect(checkVoid({ ...base, guestsAtStart: 2, guestsRemoved: 1 }))
      .toEqual({ winner: 'none', reason: 'tooFewGuests' });
  });
  it('never voids a round that started with 1 Guest by the Guest rule', () => {
    expect(checkVoid({ ...base, guestsAtStart: 1, guestsRemoved: 0 })).toBeNull();
    expect(checkVoid({ ...base, guestsAtStart: 1, guestsRemoved: 1 })).toBeNull();
  });
  it('names the Host first when both apply', () => {
    expect(checkVoid({ ...base, hostAwaySince: 0, guestsAtStart: 2, guestsRemoved: 2 })?.reason).toBe('hostLeft');
  });
});

describe('checkRoundEnd', () => {
  const end = { ...base, escaped: 0, endsAt: 180_000 };
  it('recalculates the majority from the Guests left', () => {
    // 4 Guests need 3; with 1 removed, 3 are left and 2 escapes win.
    expect(checkRoundEnd({ ...end, escaped: 2 })).toBeNull();
    expect(checkRoundEnd({ ...end, escaped: 2, guestsRemoved: 1 })).toEqual({ winner: 'guests', reason: 'escapes' });
  });
  it('needs at least 1 escape even with nobody left in a 1-Guest round', () => {
    expect(checkRoundEnd({ ...end, guestsAtStart: 1, guestsRemoved: 1 })).toBeNull();
    expect(checkRoundEnd({ ...end, guestsAtStart: 1, guestsRemoved: 1, now: 180_000 }))
      .toEqual({ winner: 'host', reason: 'timeout' });
  });
  it('a void beats an escape on the same tick', () => {
    expect(checkRoundEnd({ ...end, escaped: 3, hostAwaySince: 0 })?.winner).toBe('none');
  });
});

describe('afkStage', () => {
  it('prompts at 60 s and drops at 90 s', () => {
    expect(afkStage(0, AFK_PROMPT_MS - 1)).toBe('active');
    expect(afkStage(0, AFK_PROMPT_MS)).toBe('prompt');
    expect(afkStage(0, AFK_DROP_MS - 1)).toBe('prompt');
    expect(afkStage(0, AFK_DROP_MS)).toBe('drop');
  });
});

describe('isSessionToken', () => {
  it('accepts 24 base64url characters only', () => {
    expect(isSessionToken('abcdefghijklmnopqrstuv-_')).toBe(true);
    expect(isSessionToken('abc')).toBe(false);
    expect(isSessionToken('abcdefghijklmnopqrstuv+/')).toBe(false);
    expect(isSessionToken(42)).toBe(false);
    expect(isSessionToken(undefined)).toBe(false);
  });
});
