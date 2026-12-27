import { describe, expect, it } from 'vitest';
import {
  FULLNESS_MAX,
  LATENCY_ALLOWANCE_MAX_MS,
  MAX_PRESSES_PER_INPUT,
  PLATE_RANGE_M,
  REFUSAL_MIN_GAP_MS,
  REFUSAL_PRESSES_NEEDED,
  REFUSAL_WINDOW_MS,
  RTT_SMOOTHING,
  addFullness,
  canPlate,
  countRefusals,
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
  type RefusePress,
  REFUSAL_LIMIT,
  nextRefusedInRow,
  plateIsForced,
  refusalsLeft,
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

describe('countRefusals (3 taps in the window, 50 ms floor)', () => {
  const start = 10_000;
  const end = start + REFUSAL_WINDOW_MS;
  /** Presses at server times (ms after start), with client times spaced the same way unless given. */
  const presses = (...ms: number[]): RefusePress[] => ms.map((d) => ({ at: start + d, clientAt: 500 + d }));

  it('3 presses in time refuse; 2 do not', () => {
    expect(countRefusals(presses(100, 300, 500), start, end)).toBe(REFUSAL_PRESSES_NEEDED);
    expect(countRefusals(presses(100, 300), start, end)).toBe(2);
  });

  it('caps the count at 3', () => {
    expect(countRefusals(presses(100, 200, 300, 400, 500), start, end)).toBe(REFUSAL_PRESSES_NEEDED);
  });

  it('ignores presses before the offer started', () => {
    expect(countRefusals(presses(-200, -100, 100, 300), start, end)).toBe(2);
  });

  it('counts a press 1 ms before the window closes, not one exactly at the close', () => {
    expect(countRefusals(presses(100, 300, REFUSAL_WINDOW_MS - 1), start, end)).toBe(3);
    expect(countRefusals(presses(100, 300, REFUSAL_WINDOW_MS), start, end)).toBe(2);
  });

  it(`drops a press less than ${REFUSAL_MIN_GAP_MS} ms after the last counted one (client time)`, () => {
    expect(countRefusals(presses(100, 100 + REFUSAL_MIN_GAP_MS - 1, 400), start, end)).toBe(2);
    expect(countRefusals(presses(100, 100 + REFUSAL_MIN_GAP_MS, 400), start, end)).toBe(3);
  });

  it('a dropped press does not move the reference point of the floor', () => {
    // 100 counts; 130 is dropped (30 ms after 100); 160 is 60 ms after 100, so it counts; 220 counts.
    // (If the dropped 130 became the reference, 160 would be dropped too and only 2 would count.)
    expect(countRefusals(presses(100, 130, 160, 220), start, end)).toBe(3);
  });

  it('a macro burst (all presses within a few ms) counts once', () => {
    expect(countRefusals(presses(100, 101, 102, 103), start, end)).toBe(1);
  });

  it('presses bunched by the network but spaced on the client all count', () => {
    // Three taps 120 ms apart on the client, all received by the server in the same ms.
    const bunched: RefusePress[] = [0, 120, 240].map((d) => ({ at: start + 400, clientAt: 500 + d }));
    expect(countRefusals(bunched, start, end)).toBe(3);
  });

  it('falls back to server time when a press has no client time', () => {
    const noClient: RefusePress[] = [100, 120, 300, 500].map((d) => ({ at: start + d }));
    expect(countRefusals(noClient, start, end)).toBe(3); // 120 dropped (20 ms)
  });

  it('a laggy Guest gets the capped latency allowance on top of the window', () => {
    const laggyEnd = start + refusalWindowMs(800); // one-way 400 ms, capped to 250
    expect(laggyEnd - start).toBe(REFUSAL_WINDOW_MS + LATENCY_ALLOWANCE_MAX_MS);
    const late = presses(600, 1200, REFUSAL_WINDOW_MS + 200);
    expect(countRefusals(late, start, end)).toBe(2);
    expect(countRefusals(late, start, laggyEnd)).toBe(3);
  });
});

describe('addFullness', () => {
  it('goes up by one and stops at the max', () => {
    expect(addFullness(0)).toBe(1);
    expect(addFullness(FULLNESS_MAX - 1)).toBe(FULLNESS_MAX);
    expect(addFullness(FULLNESS_MAX)).toBe(FULLNESS_MAX);
  });
});

describe('Space press counter', () => {
  it('sanitizeInput keeps valid press times and drops bad lists whole', () => {
    const base = { seq: 1, moveX: 0, moveY: 0, spaceDowns: 2 };
    expect(sanitizeInput({ ...base, spaceTimes: [10, 130] })!.spaceTimes).toEqual([10, 130]);
    expect(sanitizeInput({ ...base, spaceTimes: [130, 10] })!.spaceTimes).toEqual([]); // not in order
    expect(sanitizeInput({ ...base, spaceTimes: [10, 'x'] })!.spaceTimes).toEqual([]);
    expect(sanitizeInput({ ...base, spaceTimes: [10, Infinity] })!.spaceTimes).toEqual([]);
    expect(sanitizeInput({ ...base, spaceTimes: Array(MAX_PRESSES_PER_INPUT + 1).fill(1) })!.spaceTimes).toEqual([]);
    expect(sanitizeInput({ ...base, spaceTimes: 'nope' })!.spaceTimes).toEqual([]);
    expect(sanitizeInput(base)!.spaceTimes).toEqual([]);
  });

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

describe('refusal limit rules', () => {
  it('a refusal adds one, eating resets, a rescue changes nothing', () => {
    expect(nextRefusedInRow(0, 'refused')).toBe(1);
    expect(nextRefusedInRow(REFUSAL_LIMIT, 'eaten')).toBe(0);
    expect(nextRefusedInRow(1, 'eaten')).toBe(0);
    expect(nextRefusedInRow(REFUSAL_LIMIT, 'rescued')).toBe(REFUSAL_LIMIT);
    expect(nextRefusedInRow(0, 'rescued')).toBe(0);
  });
  it(`forced once ${REFUSAL_LIMIT} were refused in a row, not before`, () => {
    for (let n = 0; n < REFUSAL_LIMIT; n++) expect(plateIsForced(n)).toBe(false);
    expect(plateIsForced(REFUSAL_LIMIT)).toBe(true);
  });
  it('refusals left counts down to 0 and never below', () => {
    expect(refusalsLeft(0)).toBe(REFUSAL_LIMIT);
    expect(refusalsLeft(REFUSAL_LIMIT - 1)).toBe(1);
    expect(refusalsLeft(REFUSAL_LIMIT)).toBe(0);
    expect(refusalsLeft(REFUSAL_LIMIT + 3)).toBe(0);
  });
});
