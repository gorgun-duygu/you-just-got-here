import { describe, expect, it } from 'vitest';
import { bestFriend, mostPolite, offersBalance } from '../src';

describe('bestFriend (FR-19 fun stat)', () => {
  it('names the Guest with the most rescues', () => {
    expect(bestFriend([{ id: 'a', rescues: 0 }, { id: 'b', rescues: 2 }, { id: 'c', rescues: 1 }])).toEqual({ id: 'b', rescues: 2 });
  });
  it('is null on a tie, or when nobody rescued anyone', () => {
    expect(bestFriend([{ id: 'a', rescues: 1 }, { id: 'b', rescues: 1 }])).toBeNull();
    expect(bestFriend([{ id: 'a', rescues: 0 }])).toBeNull();
    expect(bestFriend([])).toBeNull();
  });
});

describe('offersBalance (FR-19 stats)', () => {
  it('offers = eaten + refused + rescued', () => {
    expect(offersBalance({ offers: 5, platesAccepted: 2, platesRefused: 2, platesRescued: 1 })).toBe(true);
    expect(offersBalance({ offers: 0, platesAccepted: 0, platesRefused: 0, platesRescued: 0 })).toBe(true);
  });
  it('a rescued plate is not counted as eaten or refused', () => {
    expect(offersBalance({ offers: 1, platesAccepted: 1, platesRefused: 0, platesRescued: 1 })).toBe(false);
  });
});

describe('mostPolite (FR-15 fun stat)', () => {
  it('names the Guest with the most refusals', () => {
    expect(mostPolite([{ id: 'a', noThankYous: 3 }, { id: 'b', noThankYous: 6 }, { id: 'c', noThankYous: 1 }])).toEqual({ id: 'b', noThankYous: 6 });
  });
  it('is null on a tie for first', () => {
    expect(mostPolite([{ id: 'a', noThankYous: 6 }, { id: 'b', noThankYous: 6 }, { id: 'c', noThankYous: 1 }])).toBeNull();
  });
  it('is null when nobody refused', () => {
    expect(mostPolite([{ id: 'a', noThankYous: 0 }, { id: 'b', noThankYous: 0 }])).toBeNull();
    expect(mostPolite([])).toBeNull();
  });
});
