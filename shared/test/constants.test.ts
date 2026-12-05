import { describe, expect, it } from 'vitest';
import { MAX_PLAYERS, MIN_PLAYERS, ROOM_CODE_ALPHABET } from '../src';

describe('constants', () => {
  it('room code alphabet is A–Z without I and O', () => {
    expect(ROOM_CODE_ALPHABET).toHaveLength(24);
    expect(new Set(ROOM_CODE_ALPHABET).size).toBe(24);
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[IO]/);
    expect(ROOM_CODE_ALPHABET).toMatch(/^[A-Z]+$/);
  });

  it('player limits are consistent', () => {
    expect(MIN_PLAYERS).toBeLessThanOrEqual(MAX_PLAYERS);
  });
});
