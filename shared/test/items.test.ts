import { describe, expect, it } from 'vitest';
import {
  HOUSE_MAP,
  ITEM_MIN_OWNER_DIST_M,
  MAX_PLAYERS,
  PICKUP_HOLD_MS,
  PICKUP_RANGE_M,
  assignSpawns,
  pickupTarget,
  roomAt,
  spawnItems,
  stepPickup,
  type GuestStart,
  type ItemState,
  type PickupHold,
  type Vec2,
} from '../src';

/** Small deterministic rng (mulberry32) so a seed always gives the same layout. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const key = (p: { x: number; y: number }) => `${p.x},${p.y}`;
const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);

/** Guests 1…n with the start points the server really gives them (host 'h' takes the host spawn). */
function houseGuests(n: number): GuestStart[] {
  const ids = Array.from({ length: n }, (_, i) => `g${i + 1}`);
  const starts = assignSpawns(['h', ...ids], 'h', HOUSE_MAP);
  return ids.map((id) => ({ id, start: starts.get(id)! }));
}

/** Checks every FR-06 spawn rule on one layout. */
function expectValidLayout(guests: GuestStart[], items: ItemState[]) {
  expect(items).toHaveLength(guests.length * 2);
  const coatKeys = new Set(HOUSE_MAP.coatSpawns.map(key));
  const shoeKeys = new Set(HOUSE_MAP.shoeSpawns.map(key));
  const coats = items.filter((i) => i.kind === 'coat');
  const shoes = items.filter((i) => i.kind === 'shoes');
  expect(new Set(coats.map(key)).size).toBe(guests.length);
  expect(new Set(shoes.map(key)).size).toBe(guests.length);
  for (const c of coats) expect(coatKeys.has(key(c))).toBe(true);
  for (const s of shoes) expect(shoeKeys.has(key(s))).toBe(true);
  for (const g of guests) {
    const coat = coats.find((i) => i.ownerId === g.id)!;
    const pair = shoes.find((i) => i.ownerId === g.id)!;
    expect(coat.carried || pair.carried).toBe(false);
    expect(dist(coat, g.start)).toBeGreaterThan(ITEM_MIN_OWNER_DIST_M);
    expect(dist(pair, g.start)).toBeGreaterThan(ITEM_MIN_OWNER_DIST_M);
    expect(roomAt(HOUSE_MAP.rooms, coat)).not.toBe(roomAt(HOUSE_MAP.rooms, pair));
  }
}

describe('spawnItems on the house map', () => {
  it('gives every Guest one coat and one pair of shoes', () => {
    const guests = houseGuests(5);
    const items = spawnItems(guests, HOUSE_MAP, seeded(1));
    for (const g of guests) {
      expect(items.filter((i) => i.ownerId === g.id).map((i) => i.kind).sort()).toEqual(['coat', 'shoes']);
    }
  });

  it('keeps every rule for 1–5 Guests over many seeds (distinct points, > 5 m from start, different rooms)', () => {
    for (let n = 1; n <= MAX_PLAYERS - 1; n++) {
      const guests = houseGuests(n);
      for (let seed = 0; seed < 200; seed++) expectValidLayout(guests, spawnItems(guests, HOUSE_MAP, seeded(seed)));
    }
  });

  it('keeps every rule with Math.random and with an rng that always returns 0 or 1', () => {
    const guests = houseGuests(5);
    for (let i = 0; i < 100; i++) expectValidLayout(guests, spawnItems(guests, HOUSE_MAP));
    expectValidLayout(guests, spawnItems(guests, HOUSE_MAP, () => 0));
    expectValidLayout(guests, spawnItems(guests, HOUSE_MAP, () => 1));
  });

  it('is random: different seeds give different layouts', () => {
    const guests = houseGuests(5);
    const layouts = new Set(
      Array.from({ length: 30 }, (_, s) => spawnItems(guests, HOUSE_MAP, seeded(s)).map(key).join('|')),
    );
    expect(layouts.size).toBeGreaterThan(1);
  });
});

describe('spawnItems rules on a tiny map', () => {
  // Two rooms side by side: A (x 0–10) and B (x 10–20), both 10 m tall.
  const rooms = [
    { name: 'A', x: 0, y: 0, w: 10, h: 10 },
    { name: 'B', x: 10, y: 0, w: 10, h: 10 },
  ];
  const start = { x: 0, y: 0 };
  const guest = [{ id: 'g', start }];

  it('rejects a spawn exactly 5 m away ("within" includes 5 m) and accepts one just beyond', () => {
    const at5 = { x: 3, y: 4 }; // 5 m from the start, room A
    const map = { rooms, coatSpawns: [at5], shoeSpawns: [{ x: 15, y: 1 }] };
    expect(() => spawnItems(guest, map)).toThrow();
    const beyond = { x: 3, y: 4.01 };
    const ok = spawnItems(guest, { ...map, coatSpawns: [beyond] });
    expect(ok.find((i) => i.kind === 'coat')).toMatchObject(beyond);
  });

  it('never puts the coat and shoes in the same room, even when that is the only way', () => {
    const map = { rooms, coatSpawns: [{ x: 15, y: 1 }], shoeSpawns: [{ x: 16, y: 5 }] }; // both in B
    expect(() => spawnItems(guest, map)).toThrow();
  });

  it('backtracks: finds the only valid layout when an early valid choice leads to a dead end', () => {
    // g2 starts on top of the B coat, so g2 can only take the A coat (and then the B shoes).
    // If g1 tries the A coat first, g2 is stuck; the search must undo that and give g1 the B coat.
    const map = {
      rooms,
      coatSpawns: [{ x: 8, y: 8 }, { x: 15, y: 8 }], // A, B
      shoeSpawns: [{ x: 19.5, y: 1 }, { x: 2, y: 9 }], // B, A
    };
    const guests = [{ id: 'g1', start }, { id: 'g2', start: { x: 15, y: 8 } }];
    for (let seed = 0; seed < 50; seed++) {
      const items = spawnItems(guests, map, seeded(seed));
      const pos = (owner: string, kind: string) => key(items.find((i) => i.ownerId === owner && i.kind === kind)!);
      expect([pos('g1', 'coat'), pos('g1', 'shoes'), pos('g2', 'coat'), pos('g2', 'shoes')])
        .toEqual(['15,8', '2,9', '8,8', '19.5,1']);
    }
  });

  it('throws when there are fewer spawns than Guests', () => {
    const map = { rooms, coatSpawns: [{ x: 8, y: 8 }], shoeSpawns: [{ x: 18, y: 8 }, { x: 19, y: 8 }] };
    expect(() => spawnItems([{ id: 'g1', start }, { id: 'g2', start }], map)).toThrow();
  });
});

describe('pickupTarget', () => {
  const item = (id: string, ownerId: string, x: number, carried = false): ItemState => ({
    id, ownerId, kind: id.startsWith('coat') ? 'coat' : 'shoes', x, y: 0, carried,
  });

  it('finds your own item within range, not just outside it', () => {
    const items = [item('coat:a', 'a', PICKUP_RANGE_M)];
    expect(pickupTarget('a', { x: 0, y: 0 }, items)?.id).toBe('coat:a');
    expect(pickupTarget('a', { x: -0.01, y: 0 }, items)).toBeNull();
  });

  it("ignores other Guests' items", () => {
    expect(pickupTarget('a', { x: 0, y: 0 }, [item('coat:b', 'b', 0)])).toBeNull();
  });

  it('ignores items already carried', () => {
    expect(pickupTarget('a', { x: 0, y: 0 }, [item('coat:a', 'a', 0, true)])).toBeNull();
  });

  it('picks the nearer of your two items', () => {
    const items = [item('coat:a', 'a', 0.6), item('shoes:a', 'a', -0.3)];
    expect(pickupTarget('a', { x: 0, y: 0 }, items)?.id).toBe('shoes:a');
  });
});

describe('stepPickup', () => {
  const target: ItemState = { id: 'coat:a', ownerId: 'a', kind: 'coat', x: 0, y: 0, carried: false };
  const held = { using: true, moving: false, target };

  /** Runs ticks at the given times with the same conditions; returns the last result. */
  function run(times: number[], cond = held, start: PickupHold = null) {
    let hold = start;
    let picked: string | null = null;
    for (const now of times) ({ hold, picked } = stepPickup(hold, { ...cond, now }));
    return { hold, picked };
  }

  it('completes after exactly PICKUP_HOLD_MS, not 1 ms earlier', () => {
    expect(run([0, PICKUP_HOLD_MS - 1]).picked).toBeNull();
    expect(run([0, PICKUP_HOLD_MS]).picked).toBe('coat:a');
  });

  it('resets when you move', () => {
    const { hold } = run([0, 400]);
    const moved = stepPickup(hold, { ...held, moving: true, now: 450 });
    expect(moved.hold).toBeNull();
    expect(run([500, 900], held, moved.hold).picked).toBeNull(); // started over at 500
  });

  it('resets when you let go of E', () => {
    const { hold } = run([0, 400]);
    expect(stepPickup(hold, { ...held, using: false, now: 450 }).hold).toBeNull();
  });

  it('starts over when the target changes', () => {
    const { hold } = run([0, 400]);
    const other = { ...target, id: 'shoes:a', kind: 'shoes' as const };
    const r = stepPickup(hold, { ...held, target: other, now: 600 });
    expect(r.picked).toBeNull();
    expect(r.hold).toEqual({ itemId: 'shoes:a', since: 600 });
  });

  it('does nothing without a target', () => {
    expect(stepPickup(null, { ...held, target: null, now: 0 })).toEqual({ hold: null, picked: null });
  });
});
