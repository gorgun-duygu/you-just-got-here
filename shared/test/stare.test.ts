import { describe, expect, it } from 'vitest';
import {
  HOUSE_MAP,
  STARE_COOLDOWN_MS,
  STARE_GUEST_HALF_ANGLE_RAD,
  STARE_HOST_HALF_ANGLE_RAD,
  STARE_RANGE_M,
  canStare,
  findStareTargets,
  hasEyeContact,
  isFrozen,
  lineOfSight,
  segmentHitsRect,
  type Looker,
  type Rect,
  type StareCandidate,
} from '../src';

const deg = (d: number) => (d * Math.PI) / 180;
const EAST = 0;
const WEST = Math.PI;

describe('segmentHitsRect', () => {
  const box: Rect = { x: 2, y: 2, w: 2, h: 2 };
  it('hits a box the segment crosses', () => {
    expect(segmentHitsRect({ x: 0, y: 3 }, { x: 6, y: 3 }, box)).toBe(true);
    expect(segmentHitsRect({ x: 0, y: 0 }, { x: 6, y: 6 }, box)).toBe(true); // diagonal
  });
  it('misses a box beside, before or after the segment', () => {
    expect(segmentHitsRect({ x: 0, y: 1 }, { x: 6, y: 1 }, box)).toBe(false); // passes above
    expect(segmentHitsRect({ x: 0, y: 3 }, { x: 1.9, y: 3 }, box)).toBe(false); // stops short
    expect(segmentHitsRect({ x: 4.1, y: 3 }, { x: 6, y: 3 }, box)).toBe(false); // starts after
    expect(segmentHitsRect({ x: 0, y: 3.5 }, { x: 3.5, y: 0 }, box)).toBe(false); // diagonal just past the corner (2, 2)
  });
  it('counts touching an edge and a vertical segment along it as a hit', () => {
    expect(segmentHitsRect({ x: 0, y: 2 }, { x: 6, y: 2 }, box)).toBe(true); // grazes the top edge
    expect(segmentHitsRect({ x: 4, y: 0 }, { x: 4, y: 6 }, box)).toBe(true); // runs along the right edge
  });
  it('counts an endpoint inside the box as a hit', () => {
    expect(segmentHitsRect({ x: 3, y: 3 }, { x: 10, y: 10 }, box)).toBe(true);
    expect(segmentHitsRect({ x: 3, y: 3 }, { x: 3, y: 3 }, box)).toBe(true); // a point inside
  });
  it('lineOfSight is blocked by any one box', () => {
    const far: Rect = { x: 10, y: 10, w: 1, h: 1 };
    expect(lineOfSight({ x: 0, y: 3 }, { x: 6, y: 3 }, [far])).toBe(true);
    expect(lineOfSight({ x: 0, y: 3 }, { x: 6, y: 3 }, [far, box])).toBe(false);
  });
});

describe('hasEyeContact (FR-13)', () => {
  // Open floor: no walls unless a test adds them.
  const host: Looker = { x: 0, y: 0, facing: EAST };
  const guest: Looker = { x: 4, y: 0, facing: WEST };

  it('looking at each other in range with nothing between: eye contact', () => {
    expect(hasEyeContact(host, guest, [])).toBe(true);
  });

  it(`too far: ${STARE_RANGE_M} m counts, 1 cm more does not`, () => {
    expect(hasEyeContact(host, { ...guest, x: STARE_RANGE_M }, [])).toBe(true);
    expect(hasEyeContact(host, { ...guest, x: STARE_RANGE_M + 0.01 }, [])).toBe(false);
  });

  it('the two cones: the Host ±45°, the Guest ±90°', () => {
    expect(STARE_HOST_HALF_ANGLE_RAD).toBeCloseTo(deg(45), 12);
    expect(STARE_GUEST_HALF_ANGLE_RAD).toBeCloseTo(deg(90), 12);
  });

  it('Guest looking away: up to 90° off still counts (running sideways), 91° does not', () => {
    for (const off of [45, 46, 89, 90]) {
      expect(hasEyeContact(host, { ...guest, facing: WEST + deg(off) }, [])).toBe(true);
      expect(hasEyeContact(host, { ...guest, facing: WEST - deg(off) }, [])).toBe(true);
    }
    expect(hasEyeContact(host, { ...guest, facing: WEST + deg(91) }, [])).toBe(false);
    expect(hasEyeContact(host, { ...guest, facing: WEST - deg(91) }, [])).toBe(false);
    expect(hasEyeContact(host, { ...guest, facing: EAST }, [])).toBe(false); // back turned
  });

  it('Guest running straight sideways past the Host (north or south): still eye contact', () => {
    expect(hasEyeContact(host, { ...guest, facing: -Math.PI / 2 }, [])).toBe(true);
    expect(hasEyeContact(host, { ...guest, facing: Math.PI / 2 }, [])).toBe(true);
  });

  it('Host looking away: 45° off still counts, 46° does not', () => {
    expect(hasEyeContact({ ...host, facing: deg(-45) }, guest, [])).toBe(true);
    expect(hasEyeContact({ ...host, facing: deg(46) }, guest, [])).toBe(false);
  });

  it("a wall box between them blocks it, even with the Guest's wider cone", () => {
    const wall: Rect = { x: 1.9, y: -1, w: 0.25, h: 2 };
    expect(hasEyeContact(host, guest, [wall])).toBe(false);
    expect(hasEyeContact(host, { ...guest, facing: WEST + deg(80) }, [wall])).toBe(false);
  });

  it('a real wall of the house blocks it', () => {
    // Any interior wall: one Looker each side of its middle, facing each other through it.
    const w = HOUSE_MAP.walls.find((r) => r.h > 2 && r.w < 0.5 && r.y > 0)!;
    const midY = w.y + w.h / 2;
    const a: Looker = { x: w.x - 1, y: midY, facing: EAST };
    const b: Looker = { x: w.x + w.w + 1, y: midY, facing: WEST };
    expect(hasEyeContact(a, b, [])).toBe(true);
    expect(hasEyeContact(a, b, HOUSE_MAP.walls)).toBe(false);
  });
});

describe('findStareTargets', () => {
  const host: Looker = { x: 0, y: 0, facing: EAST };
  const g = (id: string, x: number, y: number, facing: number, inOffer = false): StareCandidate =>
    ({ id, x, y, facing, inOffer });

  it('freezes several Guests at once, and only those in eye contact', () => {
    const guests = [
      g('a', 3, 0, WEST),
      g('b', 5, 1, Math.atan2(-1, -5)), // a little off the Host's line, looking right at her
      g('c', 2, 0, EAST), // back turned
      g('d', -3, 0, EAST), // behind the Host
      g('e', 9, 0, WEST), // too far
    ];
    expect(findStareTargets(host, guests, [])).toEqual(['a', 'b']);
  });

  it('skips a Guest in a plate offer (no freeze-into-a-sure-plate chain)', () => {
    expect(findStareTargets(host, [g('a', 1, 0, WEST, true), g('b', 3, 0, WEST)], [])).toEqual(['b']);
  });

  it('is empty on a miss', () => {
    expect(findStareTargets(host, [g('a', 3, 0, EAST)], [])).toEqual([]);
  });
});

describe('stare timing', () => {
  it(`cooldown: ready again after exactly ${STARE_COOLDOWN_MS} ms`, () => {
    const readyAt = 1000 + STARE_COOLDOWN_MS;
    expect(canStare(0, 0)).toBe(true);
    expect(canStare(readyAt, readyAt - 1)).toBe(false);
    expect(canStare(readyAt, readyAt)).toBe(true);
  });
  it('frozen strictly before frozenUntil', () => {
    expect(isFrozen(2500, 2499)).toBe(true);
    expect(isFrozen(2500, 2500)).toBe(false);
    expect(isFrozen(0, 0)).toBe(false);
  });
});
