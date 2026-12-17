import { describe, expect, it } from 'vitest';
import {
  COMPLIMENT_HOLD_MS,
  COMPLIMENT_RANGE_M,
  FLATTERED_MS,
  FLATTER_IMMUNE_MS,
  canBeComplimented,
  flatter,
  inComplimentReach,
  isFlattered,
  stepCompliment,
  type ComplimentHold,
  type ComplimentInput,
  type Looker,
} from '../src';

const deg = (d: number) => (d * Math.PI) / 180;

describe('inComplimentReach (FR-19)', () => {
  const host = { x: 0, y: 0 };
  const guest: Looker = { x: 1.5, y: 0, facing: Math.PI }; // west, at the Host

  it(`counts ${COMPLIMENT_RANGE_M} m, not 1 cm more`, () => {
    expect(inComplimentReach({ ...guest, x: COMPLIMENT_RANGE_M }, host)).toBe(true);
    expect(inComplimentReach({ ...guest, x: COMPLIMENT_RANGE_M + 0.01 }, host)).toBe(false);
  });

  it('needs the Guest facing the Host: 60° off counts, 61° does not', () => {
    expect(inComplimentReach({ ...guest, facing: Math.PI + deg(60) }, host)).toBe(true);
    expect(inComplimentReach({ ...guest, facing: Math.PI - deg(61) }, host)).toBe(false);
    expect(inComplimentReach({ ...guest, facing: 0 }, host)).toBe(false); // back turned
  });
});

describe('stepCompliment', () => {
  const ready: Omit<ComplimentInput, 'now'> = {
    holding: true, moving: false, inReach: true, held: false, readyAt: 0, hostOpen: true,
  };

  function run(times: number[], cond = ready, start: ComplimentHold = null) {
    let hold = start;
    let done = false;
    for (const now of times) ({ hold, done } = stepCompliment(hold, { ...cond, now }));
    return { hold, done };
  }

  it(`lands after exactly ${COMPLIMENT_HOLD_MS} ms of holding, not 1 ms earlier`, () => {
    expect(run([0, COMPLIMENT_HOLD_MS - 1]).done).toBe(false);
    expect(run([0, COMPLIMENT_HOLD_MS])).toEqual({ hold: null, done: true });
  });

  it('starts over when the Guest lets go, moves, or the Host leaves reach', () => {
    for (const change of [{ holding: false }, { moving: true }, { inReach: false }]) {
      const { hold } = run([0, 900]);
      const r = stepCompliment(hold, { ...ready, ...change, now: 950 });
      expect(r).toEqual({ hold: null, done: false });
      expect(run([1000, 1000 + COMPLIMENT_HOLD_MS - 1], ready, r.hold).done).toBe(false); // started over
    }
  });

  it('a plate or a stare on the complimenting Guest cancels the hold', () => {
    const { hold } = run([0, 900]);
    expect(stepCompliment(hold, { ...ready, held: true, now: 950 })).toEqual({ hold: null, done: false });
  });

  it('never progresses during the cooldown, or while the Host is Flattered or immune', () => {
    expect(run([0, 5000], { ...ready, readyAt: 5001 }).done).toBe(false);
    expect(run([0, 5000], { ...ready, hostOpen: false })).toEqual({ hold: null, done: false });
  });
});

describe('flatter / immunity', () => {
  it(`Flattered for exactly ${FLATTERED_MS} ms`, () => {
    const h = flatter(1000);
    expect(isFlattered(h.flatteredUntil, 1000 + FLATTERED_MS - 1)).toBe(true);
    expect(isFlattered(h.flatteredUntil, 1000 + FLATTERED_MS)).toBe(false);
  });

  it(`then immune to compliments for ${FLATTER_IMMUNE_MS} ms`, () => {
    const h = flatter(1000);
    const end = 1000 + FLATTERED_MS;
    expect(canBeComplimented(h, 1000)).toBe(false); // Flattered
    expect(canBeComplimented(h, end)).toBe(false); // immune
    expect(canBeComplimented(h, end + FLATTER_IMMUNE_MS - 1)).toBe(false);
    expect(canBeComplimented(h, end + FLATTER_IMMUNE_MS)).toBe(true);
  });

  it('a fresh Host can be complimented', () => {
    expect(canBeComplimented({ flatteredUntil: 0, complimentImmuneUntil: 0 }, 0)).toBe(true);
  });
});
