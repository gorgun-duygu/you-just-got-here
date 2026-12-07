import { describe, expect, it } from 'vitest';
import {
  LATENCY_ALLOWANCE_MAX_MS,
  MAX_PRESSES_PER_INPUT,
  PLATE_RANGE_M,
  REFUSAL_WINDOW_MS,
  RTT_SMOOTHING,
  canPlate,
  findPlateTarget,
  inPlateCone,
  inPlateRange,
  isTargetable,
  newPresses,
  refusalWindowMs,
  sanitizeInput,
  smoothRtt,
  type PlateCandidate,
  type PlateHost,
} from '../src';

const deg = (d: number) => (d * Math.PI) / 180;
/** A point `r` metres from the origin at angle `a` (deg; 0 = east, 90 = south since y points down). */
const at = (r: number, a: number) => ({ x: r * Math.cos(deg(a)), y: r * Math.sin(deg(a)) });
const host: PlateHost = { x: 0, y: 0, facing: 0 }; // facing east

describe('inPlateRange', () => {
  it(`counts ${PLATE_RANGE_M} m as in range, 1 cm more as out`, () => {
    expect(inPlateRange(host, at(PLATE_RANGE_M, 0))).toBe(true);
    expect(inPlateRange(host, at(PLATE_RANGE_M + 0.01, 0))).toBe(false);
  });
});

describe('inPlateCone (±60°)', () => {
  it('includes the edge and just inside, excludes just outside', () => {
    for (const side of [1, -1]) {
      expect(inPlateCone(host, at(1, side * 60))).toBe(true);
      expect(inPlateCone(host, at(1, side * 59.9))).toBe(true);
      expect(inPlateCone(host, at(1, side * 60.1))).toBe(false);
    }
  });

  it('excludes Guests beside and behind the Host', () => {
    expect(inPlateCone(host, at(1, 90))).toBe(false);
    expect(inPlateCone(host, at(1, 180))).toBe(false);
  });

  it('handles facing across the ±180° wrap', () => {
    const west: PlateHost = { x: 0, y: 0, facing: Math.PI }; // facing west
    expect(inPlateCone(west, at(1, -179))).toBe(true);
    expect(inPlateCone(west, at(1, 179))).toBe(true);
    expect(inPlateCone({ ...west, facing: -Math.PI }, at(1, 150))).toBe(true);
    expect(inPlateCone(west, at(1, 0))).toBe(false);
  });

  it('counts a Guest on the Host’s own spot as inside', () => {
    expect(inPlateCone(host, { x: 0, y: 0 })).toBe(true);
  });
});

describe('isTargetable / canPlate', () => {
  const free = { inOffer: false, frozenUntil: 0, immuneUntil: 0 };
  it('refuses a Guest already in an offer', () => {
    expect(isTargetable(free, 1000)).toBe(true);
    expect(isTargetable({ ...free, inOffer: true }, 1000)).toBe(false);
  });
  it('refuses a frozen Guest until the freeze ends', () => {
    expect(isTargetable({ ...free, frozenUntil: 1500 }, 1000)).toBe(false);
    expect(isTargetable({ ...free, frozenUntil: 1500 }, 1500)).toBe(true);
  });
  it('refuses an immune Guest until the immunity ends', () => {
    expect(isTargetable({ ...free, immuneUntil: 4000 }, 3999)).toBe(false);
    expect(isTargetable({ ...free, immuneUntil: 4000 }, 4000)).toBe(true);
  });
  it('the plate cooldown ends exactly at plateReadyAt', () => {
    expect(canPlate(3000, 2999)).toBe(false);
    expect(canPlate(3000, 3000)).toBe(true);
  });
});

describe('findPlateTarget', () => {
  const c = (id: string, index: number, p: { x: number; y: number }, targetable = true): PlateCandidate => ({
    id, index, targetable, ...p,
  });

  it('picks the nearest Guest in range and cone', () => {
    const t = findPlateTarget(host, [c('far', 0, at(1.4, 0)), c('near', 1, at(0.8, 20))]);
    expect(t?.id).toBe('near');
  });

  it('breaks a distance tie by the lower player index', () => {
    const t = findPlateTarget(host, [c('b', 3, at(1, 30)), c('a', 1, at(1, -30)), c('z', 2, at(1, 0))]);
    expect(t?.id).toBe('a');
  });

  it('skips Guests that are not targetable, out of range or outside the cone', () => {
    const t = findPlateTarget(host, [
      c('immune', 0, at(0.5, 0), false),
      c('behind', 1, at(0.5, 180)),
      c('far', 2, at(2, 0)),
      c('ok', 3, at(1.2, 10)),
    ]);
    expect(t?.id).toBe('ok');
  });

  it('returns null when nobody qualifies', () => {
    expect(findPlateTarget(host, [c('behind', 0, at(1, 120))])).toBeNull();
    expect(findPlateTarget(host, [])).toBeNull();
  });
});

describe('refusalWindowMs (latency allowance)', () => {
  it('adds the one-way latency (half the round trip), capped', () => {
    expect(refusalWindowMs(0)).toBe(REFUSAL_WINDOW_MS);
    expect(refusalWindowMs(100)).toBe(REFUSAL_WINDOW_MS + 50);
    expect(refusalWindowMs(1000)).toBe(REFUSAL_WINDOW_MS + LATENCY_ALLOWANCE_MAX_MS);
  });
  it('treats unknown or bad latency as 0', () => {
    expect(refusalWindowMs(undefined)).toBe(REFUSAL_WINDOW_MS);
    expect(refusalWindowMs(NaN)).toBe(REFUSAL_WINDOW_MS);
    expect(refusalWindowMs(-20)).toBe(REFUSAL_WINDOW_MS);
  });
});

describe('smoothRtt', () => {
  it('takes the first sample as it is, then moves part of the way to each new one', () => {
    expect(smoothRtt(undefined, 80)).toBe(80);
    expect(smoothRtt(80, 180)).toBeCloseTo(80 + RTT_SMOOTHING * 100);
  });
});

describe('Space press counter', () => {
  it('sanitizeInput keeps a valid counter and drops bad ones', () => {
    const base = { seq: 1, moveX: 0, moveY: 0 };
    expect(sanitizeInput({ ...base, spaceDowns: 7 })!.spaceDowns).toBe(7);
    expect(sanitizeInput({ ...base, spaceDowns: 0 })!.spaceDowns).toBe(0);
    expect(sanitizeInput({ ...base, spaceDowns: -1 })!.spaceDowns).toBeNull();
    expect(sanitizeInput({ ...base, spaceDowns: 2.5 })!.spaceDowns).toBeNull();
    expect(sanitizeInput({ ...base, spaceDowns: '3' })!.spaceDowns).toBeNull();
    expect(sanitizeInput(base)!.spaceDowns).toBeNull();
  });

  it('newPresses counts the increase, never a decrease, and caps a jump', () => {
    expect(newPresses(4, 7)).toBe(3);
    expect(newPresses(4, 4)).toBe(0);
    expect(newPresses(4, 2)).toBe(0);
    expect(newPresses(4, null)).toBe(0);
    expect(newPresses(0, 1000)).toBe(MAX_PRESSES_PER_INPUT);
  });
});
