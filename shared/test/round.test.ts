import { describe, expect, it } from 'vitest';
import { checkWin, majorityNeeded } from '../src';

describe('majorityNeeded', () => {
  it('is more than half of the Guests at the start', () => {
    expect(majorityNeeded(1)).toBe(1);
    expect(majorityNeeded(2)).toBe(2);
    expect(majorityNeeded(3)).toBe(2);
    expect(majorityNeeded(4)).toBe(3);
    expect(majorityNeeded(5)).toBe(3);
  });

  it('can never be reached with no Guests', () => {
    expect(majorityNeeded(0)).toBe(1);
  });
});

describe('checkWin', () => {
  const endsAt = 180_000;

  it('3-player round (2 Guests): both must escape', () => {
    expect(checkWin(1, 2, 1000, endsAt)).toBeNull();
    expect(checkWin(2, 2, 1000, endsAt)).toEqual({ winner: 'guests', reason: 'escapes' });
  });

  it('is null while the round goes on below the majority', () => {
    expect(checkWin(0, 3, 1000, endsAt)).toBeNull();
    expect(checkWin(1, 3, 1000, endsAt)).toBeNull();
  });

  it('Guests win as soon as the majority has escaped', () => {
    expect(checkWin(2, 3, 1000, endsAt)).toEqual({ winner: 'guests', reason: 'escapes' });
    expect(checkWin(3, 5, 1000, endsAt)).toEqual({ winner: 'guests', reason: 'escapes' });
    expect(checkWin(1, 1, 1000, endsAt)).toEqual({ winner: 'guests', reason: 'escapes' });
  });

  it('is still null 1 ms before the deadline', () => {
    expect(checkWin(1, 3, endsAt - 1, endsAt)).toBeNull();
  });

  it('the Host wins exactly at the deadline', () => {
    expect(checkWin(1, 3, endsAt, endsAt)).toEqual({ winner: 'host', reason: 'timeout' });
  });

  it('the Host wins after the deadline', () => {
    expect(checkWin(0, 4, endsAt + 50, endsAt)).toEqual({ winner: 'host', reason: 'timeout' });
  });

  it('an escape that reaches the majority on the final tick still wins for the Guests', () => {
    expect(checkWin(3, 4, endsAt, endsAt)).toEqual({ winner: 'guests', reason: 'escapes' });
  });

  it('escapes one by one: the round goes on until the majority is out', () => {
    // 3 Guests: escapes are permanent, so the count only grows.
    expect(checkWin(1, 3, 1000, endsAt)).toBeNull();
    expect(checkWin(2, 3, 2000, endsAt)).toEqual({ winner: 'guests', reason: 'escapes' });
    // 5 Guests: 2 is not enough, 3 is.
    expect(checkWin(2, 5, 1000, endsAt)).toBeNull();
    expect(checkWin(3, 5, 1000, endsAt)?.winner).toBe('guests');
  });

  it('with no Guests only the timer ends the round', () => {
    expect(checkWin(0, 0, 1000, endsAt)).toBeNull();
    expect(checkWin(0, 0, endsAt, endsAt)).toEqual({ winner: 'host', reason: 'timeout' });
  });
});
