import { describe, expect, it } from 'vitest';
import { pickFirstHost, roleOf } from '../src';

describe('pickFirstHost', () => {
  const ids = ['a', 'b', 'c', 'd'];

  it('uses the rng to pick any player', () => {
    expect(pickFirstHost(ids, () => 0)).toBe('a');
    expect(pickFirstHost(ids, () => 0.5)).toBe('c');
    expect(pickFirstHost(ids, () => 0.999)).toBe('d');
  });

  it('never goes out of range even if rng returns 1', () => {
    expect(pickFirstHost(ids, () => 1)).toBe('d');
  });

  it('picks every player over many rounds', () => {
    const seen = new Set(Array.from({ length: 200 }, () => pickFirstHost(ids)));
    expect(seen).toEqual(new Set(ids));
  });

  it('throws with no players', () => {
    expect(() => pickFirstHost([])).toThrow();
  });
});

describe('roleOf', () => {
  it('gives exactly one Host', () => {
    const roles = ['a', 'b', 'c', 'd'].map((id) => roleOf(id, 'c'));
    expect(roles.filter((r) => r === 'host')).toHaveLength(1);
    expect(roles.filter((r) => r === 'guest')).toHaveLength(3);
  });
});
