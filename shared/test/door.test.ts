import { describe, expect, it } from 'vitest';
import {
  DOOR_RANGE_M,
  GOODBYE_HOLD_MS,
  HOUSE_MAP,
  TEA_COOLDOWN_MS,
  TEA_LOCK_MS,
  atDoor,
  brewTea,
  distToRect,
  isDoorLocked,
  missingItems,
  stepGoodbye,
  type DoorState,
  type GoodbyeHold,
  type GoodbyeInput,
  type ItemState,
} from '../src';

describe('distToRect', () => {
  const r = { x: 0, y: 0, w: 2, h: 1 };
  it('is 0 inside and on the edge', () => {
    expect(distToRect({ x: 1, y: 0.5 }, r)).toBe(0);
    expect(distToRect({ x: 2, y: 1 }, r)).toBe(0);
  });
  it('measures straight out from a side', () => {
    expect(distToRect({ x: 1, y: -0.75 }, r)).toBeCloseTo(0.75);
    expect(distToRect({ x: 3.5, y: 0.5 }, r)).toBeCloseTo(1.5);
  });
  it('measures to the corner diagonally', () => {
    expect(distToRect({ x: 5, y: 5 }, r)).toBeCloseTo(5); // (3, 4) from corner (2, 1)
  });
});

describe('atDoor', () => {
  const door: DoorState = { rect: { x: 10, y: 10, w: 1.5, h: 0.5 }, lockedUntil: 0 };
  it(`counts ${DOOR_RANGE_M} m as at the door, not 1 cm more`, () => {
    expect(atDoor({ x: 10.5, y: 10 - DOOR_RANGE_M }, door)).toBe(true);
    expect(atDoor({ x: 10.5, y: 10 - DOOR_RANGE_M - 0.01 }, door)).toBe(false);
  });
  it('is reachable on the house map (the spot map.test proves walkable)', () => {
    const d: DoorState = { rect: HOUSE_MAP.door, lockedUntil: 0 };
    expect(atDoor({ x: HOUSE_MAP.door.x + HOUSE_MAP.door.w / 2, y: HOUSE_MAP.door.y - 0.75 }, d)).toBe(true);
  });
});

describe('isDoorLocked', () => {
  it('is locked strictly before lockedUntil', () => {
    const door: DoorState = { rect: HOUSE_MAP.door, lockedUntil: 1000 };
    expect(isDoorLocked(door, 999)).toBe(true);
    expect(isDoorLocked(door, 1000)).toBe(false);
    expect(isDoorLocked({ ...door, lockedUntil: 0 }, 0)).toBe(false);
  });
});

describe('brewTea (FR-12)', () => {
  it(`locks the door for exactly ${TEA_LOCK_MS} ms`, () => {
    const r = brewTea(0, 1000)!;
    const door: DoorState = { rect: HOUSE_MAP.door, lockedUntil: r.lockedUntil };
    expect(isDoorLocked(door, 1000)).toBe(true);
    expect(isDoorLocked(door, 1000 + TEA_LOCK_MS - 1)).toBe(true);
    expect(isDoorLocked(door, 1000 + TEA_LOCK_MS)).toBe(false);
  });

  it(`can't be brewed again for ${TEA_COOLDOWN_MS} ms`, () => {
    const r = brewTea(0, 1000)!;
    expect(r.teaReadyAt).toBe(1000 + TEA_COOLDOWN_MS);
    expect(brewTea(r.teaReadyAt, 1000 + TEA_COOLDOWN_MS - 1)).toBeNull();
    expect(brewTea(r.teaReadyAt, 1000 + TEA_COOLDOWN_MS)).not.toBeNull();
  });

  it('is ready at the start of the round', () => {
    expect(brewTea(0, 0)).toEqual({ lockedUntil: TEA_LOCK_MS, teaReadyAt: TEA_COOLDOWN_MS });
  });
});

describe('missingItems', () => {
  const item = (kind: 'coat' | 'shoes', ownerId: string, carried: boolean): ItemState => ({
    id: `${kind}:${ownerId}`, ownerId, kind, x: 0, y: 0, carried,
  });
  it('lists what the Guest still lacks, coat first', () => {
    expect(missingItems('a', [item('shoes', 'a', false), item('coat', 'a', false)])).toEqual(['coat', 'shoes']);
    expect(missingItems('a', [item('coat', 'a', true), item('shoes', 'a', false)])).toEqual(['shoes']);
    expect(missingItems('a', [item('coat', 'a', true), item('shoes', 'a', true)])).toEqual([]);
  });
  it("ignores other Guests' items", () => {
    const items = [item('coat', 'a', true), item('shoes', 'a', true), item('coat', 'b', false)];
    expect(missingItems('a', items)).toEqual([]);
  });
});

describe('stepGoodbye', () => {
  const ready: Omit<GoodbyeInput, 'now'> = {
    using: true, pressed: false, moving: false, atDoor: true, missing: [], locked: false,
  };

  /** Runs ticks at the given times with the same conditions. */
  function run(times: number[], cond = ready, start: GoodbyeHold = null) {
    let hold = start;
    let escaped = false;
    for (const now of times) ({ hold, escaped } = stepGoodbye(hold, { ...cond, now }));
    return { hold, escaped };
  }

  it(`escapes after exactly ${GOODBYE_HOLD_MS} ms, not 1 ms earlier`, () => {
    expect(run([0, GOODBYE_HOLD_MS - 1]).escaped).toBe(false);
    expect(run([0, GOODBYE_HOLD_MS]).escaped).toBe(true);
  });

  it('resets when the Guest moves, lets go or leaves the door', () => {
    for (const change of [{ moving: true }, { using: false }, { atDoor: false }]) {
      const { hold } = run([0, 1500]);
      const r = stepGoodbye(hold, { ...ready, ...change, now: 1600 });
      expect(r.hold).toBeNull();
      expect(run([1700, 1700 + GOODBYE_HOLD_MS - 1], ready, r.hold).escaped).toBe(false); // started over
    }
  });

  it('never progresses with an item missing', () => {
    expect(run([0, 5000], { ...ready, missing: ['shoes'] })).toEqual({ hold: null, escaped: false });
  });

  it('never progresses while the door is locked, and resets a goodbye in progress', () => {
    const { hold } = run([0, 1500]);
    expect(stepGoodbye(hold, { ...ready, locked: true, now: 1600 }).hold).toBeNull();
    expect(run([0, 5000], { ...ready, locked: true }).escaped).toBe(false);
  });

  it('tea brewed mid-goodbye resets it, and escape stays blocked until the door unlocks', () => {
    const { hold } = run([0, GOODBYE_HOLD_MS - 50]); // nearly out
    const { lockedUntil } = brewTea(0, GOODBYE_HOLD_MS - 25)!;
    const door: DoorState = { rect: HOUSE_MAP.door, lockedUntil };
    let h: GoodbyeHold = hold;
    for (let now = GOODBYE_HOLD_MS; now < lockedUntil; now += 50) {
      const r = stepGoodbye(h, { ...ready, locked: isDoorLocked(door, now), now });
      expect(r.escaped).toBe(false);
      h = r.hold;
    }
    expect(h).toBeNull();
    // Unlocked: a full fresh goodbye is needed.
    expect(run([lockedUntil, lockedUntil + GOODBYE_HOLD_MS - 1], ready, h).escaped).toBe(false);
    expect(run([lockedUntil, lockedUntil + GOODBYE_HOLD_MS], ready, h).escaped).toBe(true);
  });

  it('says "…but the tea!" once per press at the locked door, only when carrying both', () => {
    const locked: Omit<GoodbyeInput, 'now'> = { ...ready, locked: true };
    expect(stepGoodbye(null, { ...locked, pressed: true, now: 0 }).teaBubble).toBe(true);
    expect(stepGoodbye(null, { ...locked, pressed: false, now: 50 }).teaBubble).toBe(false); // still held
    expect(stepGoodbye(null, { ...locked, pressed: true, atDoor: false, now: 0 }).teaBubble).toBe(false);
    expect(stepGoodbye(null, { ...ready, pressed: true, now: 0 }).teaBubble).toBe(false); // unlocked
    // Missing an item: that bubble wins.
    const r = stepGoodbye(null, { ...locked, missing: ['shoes'], pressed: true, now: 0 });
    expect(r.teaBubble).toBe(false);
    expect(r.missingBubble).toEqual(['shoes']);
  });

  it('works again once the door unlocks', () => {
    expect(run([8000, 8000 + GOODBYE_HOLD_MS], { ...ready, locked: false }).escaped).toBe(true);
  });

  it('sends the missing-item bubble once per press at the door, not every tick', () => {
    const lacking: Omit<GoodbyeInput, 'now'> = { ...ready, missing: ['coat', 'shoes'] };
    expect(stepGoodbye(null, { ...lacking, pressed: true, now: 0 }).missingBubble).toEqual(['coat', 'shoes']);
    expect(stepGoodbye(null, { ...lacking, pressed: false, now: 50 }).missingBubble).toBeNull(); // still held
  });

  it('sends no bubble away from the door or when carrying both', () => {
    expect(stepGoodbye(null, { ...ready, missing: ['coat'], pressed: true, atDoor: false, now: 0 }).missingBubble)
      .toBeNull();
    expect(stepGoodbye(null, { ...ready, pressed: true, now: 0 }).missingBubble).toBeNull();
  });
});
