import { describe, expect, it } from 'vitest';
import {
  ACTION,
  ACTION_MASK,
  HOUSE_MAP,
  hasAction,
  INPUT_MAX_HZ,
  INPUT_MIN_INTERVAL_MS,
  INPUT_RATE_WINDOW_MS,
  allowInput,
  allowJoin,
  allowPeek,
  PEEK_RATE_MAX,
  PEEK_REPEAT_MS,
  JOIN_RATE_MAX,
  JOIN_RATE_WINDOW_MS,
  assignSpawns,
  risingEdges,
  roundForSnapshot,
  sanitizeInput,
} from '../src';

describe('risingEdges', () => {
  it('gives only the bits that went down', () => {
    expect(risingEdges(0, ACTION.tea)).toBe(ACTION.tea);
    expect(risingEdges(ACTION.tea, ACTION.tea)).toBe(0); // still held
    expect(risingEdges(ACTION.tea, 0)).toBe(0); // let go
    expect(risingEdges(ACTION.use, ACTION.use | ACTION.stare)).toBe(ACTION.stare);
  });
  it('never returns unknown bits', () => {
    expect(risingEdges(0, 0xffff) & ~ACTION_MASK).toBe(0);
  });
});

describe('sanitizeInput', () => {
  it('accepts a normal input and clamps the vector to length 1', () => {
    expect(sanitizeInput({ seq: 1, moveX: 1, moveY: 0, actions: 0 })).toEqual({ seq: 1, moveX: 1, moveY: 0, actions: 0, spaceDowns: null, spaceTimes: [] });
    const d = sanitizeInput({ seq: 2, moveX: 5, moveY: 5 })!;
    expect(Math.hypot(d.moveX, d.moveY)).toBeCloseTo(1);
  });

  it('keeps known action bits and drops the rest', () => {
    expect(sanitizeInput({ seq: 1, moveX: 0, moveY: 0, actions: ACTION.use })!.actions).toBe(ACTION.use);
    expect(sanitizeInput({ seq: 1, moveX: 0, moveY: 0, actions: ACTION_MASK | 1024 })!.actions).toBe(ACTION_MASK);
    expect(sanitizeInput({ seq: 1, moveX: 0, moveY: 0 })!.actions).toBe(0);
    expect(sanitizeInput({ seq: 1, moveX: 0, moveY: 0, actions: 'x' })!.actions).toBe(0);
    expect(sanitizeInput({ seq: 1, moveX: 0, moveY: 0, actions: 4.5 })!.actions).toBe(0);
  });

  it('hasAction reads one bit', () => {
    expect(hasAction({ actions: ACTION.use | ACTION.plate }, ACTION.use)).toBe(true);
    expect(hasAction({ actions: ACTION.plate }, ACTION.use)).toBe(false);
  });

  it('turns bad numbers into 0 and rejects garbage', () => {
    expect(sanitizeInput({ seq: 3, moveX: 'x', moveY: NaN })).toEqual({ seq: 3, moveX: 0, moveY: 0, actions: 0, spaceDowns: null, spaceTimes: [] });
    expect(sanitizeInput(null)).toBeNull();
    expect(sanitizeInput('hi')).toBeNull();
    expect(sanitizeInput({ moveX: 1, moveY: 0 })).toBeNull(); // no seq
    expect(sanitizeInput({ seq: -1, moveX: 1, moveY: 0 })).toBeNull();
    expect(sanitizeInput({ seq: 1.5, moveX: 1, moveY: 0 })).toBeNull();
  });
});

describe('allowInput (≤ 30 per second)', () => {
  it('drops inputs above INPUT_MAX_HZ within one window', () => {
    const stamps: number[] = [];
    let accepted = 0;
    for (let i = 0; i < 100; i++) if (allowInput(stamps, i * 5)) accepted++; // 200/s for 0.5 s
    expect(accepted).toBe(INPUT_MAX_HZ);
  });

  it('accepts again once the window has passed', () => {
    const stamps: number[] = [];
    for (let i = 0; i < INPUT_MAX_HZ; i++) allowInput(stamps, 0);
    expect(allowInput(stamps, INPUT_RATE_WINDOW_MS - 1)).toBe(false);
    expect(allowInput(stamps, INPUT_RATE_WINDOW_MS)).toBe(true);
  });

  it('never drops a client that respects INPUT_MIN_INTERVAL_MS', () => {
    const stamps: number[] = [];
    for (let i = 0; i < 300; i++) expect(allowInput(stamps, i * INPUT_MIN_INTERVAL_MS)).toBe(true);
  });
});

describe('assignSpawns', () => {
  it('puts the Host at the host spawn and Guests at distinct guest spawns', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const spawns = assignSpawns(ids, 'c', HOUSE_MAP);
    expect(spawns.get('c')).toEqual(HOUSE_MAP.hostSpawn);
    const guests = ids.filter((id) => id !== 'c').map((id) => JSON.stringify(spawns.get(id)));
    expect(new Set(guests).size).toBe(5);
    for (const g of guests) expect(HOUSE_MAP.guestSpawns.map((p) => JSON.stringify(p))).toContain(g);
  });

  it('returns copies, not the map’s own points', () => {
    const spawns = assignSpawns(['h'], 'h', HOUSE_MAP);
    spawns.get('h')!.x = 999;
    expect(HOUSE_MAP.hostSpawn.x).not.toBe(999);
  });
});

describe('roundForSnapshot', () => {
  it('rounds to millimetres', () => {
    expect(roundForSnapshot(1.23456)).toBe(1.235);
    expect(roundForSnapshot(-0.0004)).toBe(-0);
  });
});

describe('allowJoin (JOIN_RATE_MAX per minute per IP, PRD §9.8)', () => {
  it('allows JOIN_RATE_MAX attempts, refuses the next', () => {
    const stamps: number[] = [];
    for (let i = 0; i < JOIN_RATE_MAX; i++) expect(allowJoin(stamps, i * 1000)).toBe(true);
    expect(allowJoin(stamps, JOIN_RATE_MAX * 1000)).toBe(false);
  });
  it('lets 6 friends on one Wi-Fi join with two typos each, and all rejoin after a router blip', () => {
    const stamps: number[] = [];
    // Each friend: two wrong codes (ROOM_NOT_FOUND still counts), then the real join; then everyone rejoins.
    for (let i = 0; i < 6 * 3 + 6; i++) expect(allowJoin(stamps, i * 2000)).toBe(true);
  });
  it('frees up one window after the first counted attempt', () => {
    const stamps: number[] = [];
    for (let i = 0; i < JOIN_RATE_MAX; i++) allowJoin(stamps, i * 1000);
    expect(allowJoin(stamps, JOIN_RATE_WINDOW_MS - 1)).toBe(false);
    expect(allowJoin(stamps, JOIN_RATE_WINDOW_MS)).toBe(true);
    expect(allowJoin(stamps, JOIN_RATE_WINDOW_MS + 1)).toBe(false); // the 2nd attempt (at 1 s) is still counted
  });
  it('does not count refused attempts', () => {
    const stamps: number[] = [];
    for (let i = 0; i < JOIN_RATE_MAX * 3; i++) allowJoin(stamps, 0);
    expect(stamps).toHaveLength(JOIN_RATE_MAX);
  });
});

describe('allowPeek (invite link)', () => {
  it('6 friends on one IP re-peeking every PEEK_REPEAT_MS for minutes never hit the limit', () => {
    const stamps: number[] = [];
    for (let f = 0; f < 6; f++) expect(allowPeek(stamps, f * 500)).toBe(true); // page loads
    for (let t = PEEK_REPEAT_MS; t < 10 * 60_000; t += PEEK_REPEAT_MS) {
      for (let f = 0; f < 6; f++) expect(allowPeek(stamps, t + f * 500)).toBe(true);
    }
  });
  it('refuses past PEEK_RATE_MAX in a minute', () => {
    const stamps: number[] = [];
    for (let i = 0; i < PEEK_RATE_MAX; i++) expect(allowPeek(stamps, i)).toBe(true);
    expect(allowPeek(stamps, PEEK_RATE_MAX)).toBe(false);
  });
});
