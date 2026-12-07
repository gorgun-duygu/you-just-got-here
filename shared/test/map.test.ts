import { describe, expect, it } from 'vitest';
import {
  AVATAR_SIZE,
  HOUSE_MAP,
  MAX_PLAYERS,
  boxAround,
  loadMap,
  rectCenter,
  rectContains,
  rectsOverlap,
  type MapData,
  type TiledMap,
  type Vec2,
} from '../src';

const map = HOUSE_MAP;
const hall = map.rooms.find((r) => r.name === 'hall')!;
const allSpawns = [map.hostSpawn, ...map.guestSpawns, ...map.coatSpawns, ...map.shoeSpawns];

/** Can an avatar stand here without overlapping a wall? */
const free = (m: MapData, p: Vec2) => !m.walls.some((w) => rectsOverlap(boxAround(p, AVATAR_SIZE), w));

/**
 * Flood fill on a 0.125 m grid of avatar centres: every point an avatar can reach from `start`.
 * Catches doorways that are too narrow or rooms that are sealed off.
 */
function reachable(m: MapData, start: Vec2): (p: Vec2) => boolean {
  const step = 0.125;
  const cols = Math.round(m.width / step);
  const rows = Math.round(m.height / step);
  const seen = new Uint8Array((cols + 1) * (rows + 1));
  const key = (c: number, r: number) => r * (cols + 1) + c;
  const queue: [number, number][] = [[Math.round(start.x / step), Math.round(start.y / step)]];
  seen[key(queue[0]![0], queue[0]![1])] = 1;
  while (queue.length) {
    const [c, r] = queue.pop()!;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc > cols || nr > rows || seen[key(nc, nr)]) continue;
      if (!free(m, { x: nc * step, y: nr * step })) continue;
      seen[key(nc, nr)] = 1;
      queue.push([nc, nr]);
    }
  }
  return (p) => seen[key(Math.round(p.x / step), Math.round(p.y / step))] === 1;
}

describe('loadMap(house.json)', () => {
  it('finds 1 host spawn, 5 guest spawns and at least one wall', () => {
    expect(map.hostSpawn).toBeDefined();
    expect(map.guestSpawns).toHaveLength(5);
    expect(map.walls.length).toBeGreaterThan(0);
  });

  it('converts pixels to metres (20 × 14 m)', () => {
    expect(map.width).toBe(20);
    expect(map.height).toBe(14);
    expect(map.hostSpawn).toEqual({ x: 18, y: 4.5 });
    const top = map.walls.find((w) => w.name === 'outer_top')!;
    expect(top).toMatchObject({ x: 0, y: 0, w: 20, h: 0.25, kind: 'wall' });
    expect(map.walls.find((w) => w.name === 'sofa')?.kind).toBe('furniture');
  });

  it('has the five rooms from PRD §9.3', () => {
    expect(map.rooms.map((r) => r.name).sort()).toEqual(['bathroom', 'bedroom', 'hall', 'kitchen', 'living']);
  });

  it('has enough item spawns for the most Guests (MAX_PLAYERS − 1)', () => {
    expect(map.coatSpawns.length).toBeGreaterThanOrEqual(MAX_PLAYERS - 1);
    expect(map.shoeSpawns.length).toBeGreaterThanOrEqual(MAX_PLAYERS - 1);
  });

  it('puts every item spawn inside exactly one room (the coat/shoes room rule needs it)', () => {
    for (const p of [...map.coatSpawns, ...map.shoeSpawns]) {
      expect(map.rooms.filter((r) => rectContains(r, p)), `spawn ${JSON.stringify(p)}`).toHaveLength(1);
    }
  });

  it('never spawns items in the entrance hall', () => {
    for (const p of [...map.coatSpawns, ...map.shoeSpawns]) expect(rectContains(hall, p)).toBe(false);
  });

  it('spawns the Host in the kitchen and the door is in the hall', () => {
    const kitchen = map.rooms.find((r) => r.name === 'kitchen')!;
    expect(rectContains(kitchen, map.hostSpawn)).toBe(true);
    expect(rectContains(hall, rectCenter(map.door))).toBe(true);
  });

  it('leaves room for an avatar at every spawn', () => {
    for (const p of allSpawns) expect(free(map, p), `spawn ${JSON.stringify(p)}`).toBe(true);
  });

  it('connects every spawn and the door from the Host spawn', () => {
    const canReach = reachable(map, map.hostSpawn);
    for (const p of allSpawns) expect(canReach(p), `spawn ${JSON.stringify(p)}`).toBe(true);
    // A point 0.75 m inside the door, i.e. close enough to say goodbye (FR-07: within 1.0 m).
    const door = rectCenter(map.door);
    expect(canReach({ x: door.x, y: map.door.y - 0.75 })).toBe(true);
  });
});

describe('loadMap errors', () => {
  const base: TiledMap = { width: 2, height: 2, tilewidth: 48, tileheight: 48, layers: [] };

  it('throws when a layer is missing', () => {
    expect(() => loadMap(base)).toThrow(/missing object layer/);
  });

  it('throws without exactly one host spawn', () => {
    const layers = ['rooms', 'walls', 'door', 'host_spawn', 'guest_spawns', 'coat_spawns', 'shoe_spawns'].map(
      (name) => ({ name, type: 'objectgroup', objects: [] }),
    );
    expect(() => loadMap({ ...base, layers })).toThrow(/host_spawn/);
  });
});
