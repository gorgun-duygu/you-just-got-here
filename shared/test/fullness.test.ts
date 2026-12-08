import { describe, expect, it } from 'vitest';
import {
  DIGEST_MS,
  FULLNESS_MAX,
  GUEST_SPEED,
  eatPlate,
  fullnessSpeed,
  stepDigest,
  stepMovement,
  type Mover,
} from '../src';

describe('fullnessSpeed (FR-11)', () => {
  it('is 1.0 / 0.9 / 0.8 / 0.7 / 0.6 for fullness 0…4', () => {
    expect([0, 1, 2, 3, 4].map(fullnessSpeed)).toEqual([1.0, 0.9, 0.8, 0.7, 0.6]);
  });
  it('clamps out-of-range levels', () => {
    expect(fullnessSpeed(-1)).toBe(1.0);
    expect(fullnessSpeed(9)).toBe(0.6);
  });
});

describe('stepMovement with a fullness multiplier', () => {
  const guest: Mover = { x: 5, y: 5, facing: 0, role: 'guest' };
  it('a full Guest covers proportionally less ground', () => {
    for (const f of [0, 2, 4]) {
      const moved = stepMovement(guest, { moveX: 1, moveY: 0 }, 1, [], fullnessSpeed(f)).x - guest.x;
      expect(moved).toBeCloseTo(GUEST_SPEED * fullnessSpeed(f));
    }
  });
  it('defaults to full speed', () => {
    expect(stepMovement(guest, { moveX: 1, moveY: 0 }, 1, []).x - guest.x).toBeCloseTo(GUEST_SPEED);
  });
});

describe('eatPlate / stepDigest (FR-11)', () => {
  it('eating adds 1 and restarts the digest timer', () => {
    expect(eatPlate({ fullness: 1, digestFrom: 0 }, 5000)).toEqual({ fullness: 2, digestFrom: 5000 });
  });

  it('caps at 4: eating at 4 stays 4 but still restarts the timer', () => {
    expect(eatPlate({ fullness: FULLNESS_MAX, digestFrom: 0 }, 7000)).toEqual({ fullness: FULLNESS_MAX, digestFrom: 7000 });
  });

  it(`drops 1 level after exactly ${DIGEST_MS / 1000} s, not 1 ms earlier`, () => {
    const d = { fullness: 2, digestFrom: 1000 };
    expect(stepDigest(d, 1000 + DIGEST_MS - 1)).toEqual(d);
    expect(stepDigest(d, 1000 + DIGEST_MS)).toEqual({ fullness: 1, digestFrom: 1000 + DIGEST_MS });
  });

  it('keeps digesting every 45 s, measured from the last plate, down to 0', () => {
    let d = { fullness: 3, digestFrom: 0 };
    for (let t = 0; t <= 4 * DIGEST_MS; t += 50) d = stepDigest(d, t); // 20 Hz ticks
    expect(d.fullness).toBe(0);
    d = { fullness: 3, digestFrom: 0 };
    for (let t = 0; t < 2 * DIGEST_MS; t += 50) d = stepDigest(d, t);
    expect(d.fullness).toBe(2); // only 1 full period has passed
  });

  it('a plate in between resets the countdown', () => {
    let d = { fullness: 1, digestFrom: 0 };
    d = stepDigest(d, DIGEST_MS - 1000);
    d = eatPlate(d, DIGEST_MS - 1000); // ate just before it would digest
    expect(stepDigest(d, DIGEST_MS + 1000)).toEqual(d); // timer restarted: still 2
    expect(stepDigest(d, 2 * DIGEST_MS - 1000).fullness).toBe(1);
  });

  it('a late tick never loses time (catches up whole periods)', () => {
    expect(stepDigest({ fullness: 4, digestFrom: 0 }, 2 * DIGEST_MS + 10)).toEqual({ fullness: 2, digestFrom: 2 * DIGEST_MS });
  });

  it('does nothing at 0', () => {
    expect(stepDigest({ fullness: 0, digestFrom: 0 }, 10 * DIGEST_MS)).toEqual({ fullness: 0, digestFrom: 0 });
  });
});
