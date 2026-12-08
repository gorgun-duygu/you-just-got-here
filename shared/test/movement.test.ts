import { describe, expect, it } from 'vitest';
import {
  AVATAR_SIZE,
  GUEST_SPEED,
  HOST_SPEED,
  HOUSE_MAP,
  boxAround,
  clampMove,
  isMoving,
  rectsOverlap,
  stepMovement,
  type Mover,
  type Rect,
} from '../src';

const HALF = AVATAR_SIZE / 2;
const guest = (x = 0, y = 0, facing = 0): Mover => ({ x, y, facing, role: 'guest' });
const host = (x = 0, y = 0): Mover => ({ x, y, facing: 0, role: 'host' });

/** Run `n` steps of `dt` with the same input. */
function run(a: Mover, moveX: number, moveY: number, dt: number, n: number, walls: Rect[] = []): Mover {
  for (let i = 0; i < n; i++) a = stepMovement(a, { moveX, moveY }, dt, walls);
  return a;
}

describe('stepMovement: speed', () => {
  it('moves a Guest 3.2 m and the Host 3.0 m in 1 s', () => {
    expect(run(guest(), 1, 0, 1, 1).x).toBeCloseTo(GUEST_SPEED, 9);
    expect(run(host(), 1, 0, 1, 1).x).toBeCloseTo(HOST_SPEED, 9);
    // Same distance at the 20 Hz tick rate.
    expect(run(guest(), 1, 0, 0.05, 20).x).toBeCloseTo(3.2, 9);
    expect(run(host(), 0, 1, 0.05, 20).y).toBeCloseTo(3.0, 9);
  });

  it('moves diagonally at the same speed as straight', () => {
    const d = run(guest(), 1, 1, 0.05, 20);
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(GUEST_SPEED, 9);
    expect(d.x).toBeCloseTo(d.y, 9);
  });

  it('does nothing with zero input or dt', () => {
    expect(stepMovement(guest(1, 2), { moveX: 0, moveY: 0 }, 1, [])).toMatchObject({ x: 1, y: 2 });
    expect(stepMovement(guest(1, 2), { moveX: 1, moveY: 0 }, 0, [])).toMatchObject({ x: 1, y: 2 });
  });
});

describe('stepMovement: walls', () => {
  // A 0.25 m thick wall like the house's, 2 m away on each side.
  const east: Rect = { x: 2, y: -5, w: 0.25, h: 10 };
  const west: Rect = { x: -2.25, y: -5, w: 0.25, h: 10 };
  const south: Rect = { x: -5, y: 2, w: 10, h: 0.25 };
  const north: Rect = { x: -5, y: -2.25, w: 10, h: 0.25 };
  const cases: [string, number, number, Rect, (a: Mover) => number, number][] = [
    ['east', 1, 0, east, (a) => a.x, east.x - HALF],
    ['west', -1, 0, west, (a) => a.x, west.x + west.w + HALF],
    ['south', 0, 1, south, (a) => a.y, south.y - HALF],
    ['north', 0, -1, north, (a) => a.y, north.y + north.h + HALF],
  ];

  it.each(cases)('stops flush at a wall to the %s, never inside it', (_n, mx, my, wall, coord, edge) => {
    let a = guest();
    for (let i = 0; i < 40; i++) {
      a = stepMovement(a, { moveX: mx, moveY: my }, 0.05, [wall]);
      expect(rectsOverlap(boxAround(a, AVATAR_SIZE), wall)).toBe(false);
    }
    expect(coord(a)).toBeCloseTo(edge, 5);
  });

  it('does not tunnel through a thin wall in one long step', () => {
    const a = stepMovement(guest(), { moveX: 1, moveY: 0 }, 1, [east]);
    expect(a.x).toBeCloseTo(east.x - HALF, 5);
  });

  it('slides along a wall when moving diagonally into it', () => {
    const start = guest(east.x - HALF - 0.01, 0); // already touching the wall
    const a = run(start, 1, 1, 0.05, 20, [east]);
    expect(a.x).toBeCloseTo(east.x - HALF, 5); // blocked on x
    expect(a.y).toBeCloseTo(GUEST_SPEED / Math.SQRT2, 9); // y keeps its share of the speed
  });
});

describe('stepMovement: starting exactly touching a wall', () => {
  // A furniture block; the avatar's box edge sits exactly on the block's edge (no gap).
  const block: Rect = { x: 2, y: 2, w: 2, h: 1 };
  const sides: [string, Mover, number, number, number, number][] = [
    // name, start (touching), into (mx, my), along (mx, my)
    ['west', guest(block.x - HALF, 2.5), 1, 0, 0, 1],
    ['east', guest(block.x + block.w + HALF, 2.5), -1, 0, 0, 1],
    ['north', guest(3, block.y - HALF), 0, 1, 1, 0],
    ['south', guest(3, block.y + block.h + HALF), 0, -1, 1, 0],
  ];

  // Touching within float noise counts as touching (e.g. 4.35 - 0.35 is 3.9999999999999996).
  const inside = (a: Mover) => rectsOverlap(boxAround(a, AVATAR_SIZE - 1e-9), block);

  it.each(sides)('on the %s side: moving into it never moves the avatar backwards', (_n, start, ix, iy) => {
    let a = start;
    for (let i = 0; i < 20; i++) {
      a = stepMovement(a, { moveX: ix, moveY: iy }, 0.05, [block]);
      expect(inside(a)).toBe(false);
      // Not pushed away from the wall: the position along the "into" direction never decreases.
      expect((a.x - start.x) * ix + (a.y - start.y) * iy).toBeGreaterThanOrEqual(0);
    }
    expect(a.x).toBeCloseTo(start.x, 9);
    expect(a.y).toBeCloseTo(start.y, 9);
  });

  it.each(sides)('on the %s side: moving along it slides at full speed, staying on the edge', (_n, start, ix, iy, ax, ay) => {
    const a = run(start, ax, ay, 0.05, 4, [block]); // 0.64 m, still beside the block
    expect(inside(a)).toBe(false);
    expect((a.x - start.x) * ax + (a.y - start.y) * ay).toBeCloseTo(GUEST_SPEED * 0.2, 9);
    expect((a.x - start.x) * ix + (a.y - start.y) * iy).toBeCloseTo(0, 9);
  });

  it.each(sides)('on the %s side: moving diagonally into and along it slides without backing off', (_n, start, ix, iy, ax, ay) => {
    const a = run(start, ix + ax, iy + ay, 0.05, 4, [block]);
    expect(inside(a)).toBe(false);
    expect((a.x - start.x) * ix + (a.y - start.y) * iy).toBeGreaterThanOrEqual(0);
    expect((a.x - start.x) * ax + (a.y - start.y) * ay).toBeCloseTo((GUEST_SPEED / Math.SQRT2) * 0.2, 9);
  });
});

describe('stepMovement: starting overlapping a wall (bad spawn)', () => {
  const block: Rect = { x: 2, y: 2, w: 2, h: 1 };
  it('is not teleported to the far side; it can walk out the way it moves', () => {
    const start = guest(3, block.y - HALF + 0.1); // 0.1 m into the block's north edge, like the script's coffee table
    const a = run(start, 1, 0, 0.05, 10, [block]); // walk east along it: 1.6 m
    expect(a.y).toBeCloseTo(start.y, 9); // not shoved sideways
    expect(a.x).toBeCloseTo(start.x + GUEST_SPEED * 0.5, 9); // and not shoved backwards
  });
});

describe('stepMovement: facing', () => {
  const face = (mx: number, my: number) => stepMovement(guest(), { moveX: mx, moveY: my }, 0.05, []).facing;

  it('faces the input direction (0 = east, π/2 = south)', () => {
    expect(face(1, 0)).toBeCloseTo(0);
    expect(face(0, 1)).toBeCloseTo(Math.PI / 2);
    expect(face(-1, 0)).toBeCloseTo(Math.PI);
    expect(face(0, -1)).toBeCloseTo(-Math.PI / 2);
  });

  it('keeps the last facing when input is zero', () => {
    const a = stepMovement(guest(0, 0, 1.23), { moveX: 0, moveY: 0 }, 0.05, []);
    expect(a.facing).toBe(1.23);
  });
});

describe('clampMove / isMoving', () => {
  it('caps the length at 1 and keeps shorter vectors', () => {
    const c = clampMove(3, 4);
    expect(c.x).toBeCloseTo(0.6);
    expect(c.y).toBeCloseTo(0.8);
    expect(clampMove(0.3, 0)).toEqual({ x: 0.3, y: 0 });
  });

  it('turns NaN and Infinity into 0', () => {
    expect(clampMove(NaN, Infinity)).toEqual({ x: 0, y: 0 });
    expect(isMoving({ moveX: NaN, moveY: 0 })).toBe(false);
    expect(isMoving({ moveX: 0, moveY: -1 })).toBe(true);
  });
});

describe('stepMovement in the house', () => {
  it('never ends a tick inside a wall or outside the map (2,000 random ticks)', () => {
    let seed = 42;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
    let a: Mover = { ...HOUSE_MAP.hostSpawn, facing: 0, role: 'guest' };
    let input = { moveX: 0, moveY: 0 };
    for (let t = 0; t < 2000; t++) {
      if (t % 10 === 0) input = { moveX: Math.round(rnd()), moveY: Math.round(rnd()) };
      a = stepMovement(a, input, 0.05, HOUSE_MAP.walls);
      const box = boxAround(a, AVATAR_SIZE);
      for (const w of HOUSE_MAP.walls) expect(rectsOverlap(box, w), `tick ${t} vs ${w.name}`).toBe(false);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.w).toBeLessThanOrEqual(HOUSE_MAP.width);
      expect(box.y + box.h).toBeLessThanOrEqual(HOUSE_MAP.height);
    }
  });
});
