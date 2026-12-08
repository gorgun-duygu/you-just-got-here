import { describe, expect, it } from 'vitest';
import { cooldownLeft, formatClock } from '../src';

describe('formatClock (FR-14)', () => {
  it('formats m:ss, rounding seconds up', () => {
    expect(formatClock(180_000)).toBe('3:00');
    expect(formatClock(59_001)).toBe('1:00');
    expect(formatClock(61_000)).toBe('1:01');
    expect(formatClock(9_500)).toBe('0:10');
    expect(formatClock(999)).toBe('0:01');
  });
  it('never goes below 0:00', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-5000)).toBe('0:00');
    expect(formatClock(NaN)).toBe('0:00');
  });
});

describe('cooldownLeft (FR-14)', () => {
  it('is 1 just after use, 0.5 halfway, 0 when ready', () => {
    expect(cooldownLeft(4000, 1000, 3000)).toBe(1);
    expect(cooldownLeft(4000, 2500, 3000)).toBe(0.5);
    expect(cooldownLeft(4000, 4000, 3000)).toBe(0);
  });
  it('is clamped to 0…1', () => {
    expect(cooldownLeft(0, 9000, 3000)).toBe(0);
    expect(cooldownLeft(99_000, 0, 3000)).toBe(1);
    expect(cooldownLeft(5000, 0, 0)).toBe(0);
  });
});
