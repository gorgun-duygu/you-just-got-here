import { describe, expect, it } from 'vitest';
import { mostPolite } from '../src';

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
