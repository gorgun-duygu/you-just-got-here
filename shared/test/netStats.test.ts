import { describe, expect, it } from 'vitest';
import { TICK_LATE_MS, TickStats, WindowStats, percentile } from '../src';

describe('TickStats', () => {
  it('measures gaps, late ticks and work', () => {
    const s = new TickStats();
    // Ticks at 0, 50, 100, 250 (a 150 ms gap: late), 300; each takes 1 ms, one takes 9.
    for (const [at, work] of [[0, 1], [50, 1], [100, 9], [250, 1], [300, 1]] as const) s.tick(at, at + work);
    expect(s.summary()).toEqual({
      ticks: 5, lateTicks: 1, latePct: 25, gapAvgMs: 75, gapMaxMs: 150, workAvgMs: 2.6, workP99Ms: 9, workMaxMs: 9,
    });
  });

  it('counts a gap as late only past TICK_LATE_MS', () => {
    const s = new TickStats();
    s.tick(0, 0);
    s.tick(TICK_LATE_MS, TICK_LATE_MS);
    s.tick(2 * TICK_LATE_MS + 0.5, 2 * TICK_LATE_MS + 0.5);
    expect(s.summary().lateTicks).toBe(1);
  });

  it('is all zeros before any tick', () => {
    expect(new TickStats().summary()).toMatchObject({ ticks: 0, lateTicks: 0, latePct: 0, gapMaxMs: 0 });
  });
});

describe('WindowStats', () => {
  it('keeps only the last window', () => {
    const w = new WindowStats(5000);
    w.add(0, 300);
    w.add(4000, 50);
    w.add(6000, 70);
    expect(w.summary(6000)).toEqual({ count: 2, sum: 120, avg: 60, max: 70, min: 50 });
    expect(w.summary(20_000).count).toBe(0);
  });
});

describe('percentile', () => {
  it('uses the nearest rank', () => {
    const v = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(v, 99)).toBe(99);
    expect(percentile(v, 50)).toBe(50);
    expect(percentile([], 99)).toBe(0);
  });
});
