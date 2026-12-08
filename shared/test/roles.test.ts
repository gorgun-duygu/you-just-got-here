import { describe, expect, it } from 'vitest';
import { nextHost, pickFirstHost, roleOf } from '../src';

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

describe('nextHost (FR-04 rotation)', () => {
  const order = ['a', 'b', 'c', 'd'];
  it('is the next player in join order', () => {
    expect(nextHost(order, 'a', order)).toBe('b');
    expect(nextHost(order, 'c', order)).toBe('d');
  });
  it('wraps from the last player to the first', () => {
    expect(nextHost(order, 'd', order)).toBe('a');
  });
  it('skips players who left', () => {
    expect(nextHost(order, 'a', ['a', 'c', 'd'])).toBe('c');
    expect(nextHost(order, 'b', ['a', 'b'])).toBe('a'); // c and d gone: wraps
  });
  it('carries on from where the previous Host was, even if they left', () => {
    expect(nextHost(order, 'b', ['a', 'c', 'd'])).toBe('c');
    expect(nextHost(order, 'd', ['b', 'c'])).toBe('b');
  });
  it('starts from the beginning if the previous Host is unknown', () => {
    expect(nextHost(order, 'zz', ['c', 'd'])).toBe('c');
    expect(nextHost(order, undefined, order)).toBe('a');
  });
  it('alternates with two players', () => {
    let h = 'a';
    const seen = [];
    for (let i = 0; i < 4; i++) { h = nextHost(['a', 'b'], h, ['a', 'b']); seen.push(h); }
    expect(seen).toEqual(['b', 'a', 'b', 'a']);
  });
  it('every present player gets a turn over a full cycle', () => {
    let h = 'a';
    const seen = new Set<string>();
    for (let i = 0; i < order.length; i++) { h = nextHost(order, h, order); seen.add(h); }
    expect(seen).toEqual(new Set(order));
  });
  it('throws with nobody present', () => {
    expect(() => nextHost(order, 'a', [])).toThrow();
  });
});
