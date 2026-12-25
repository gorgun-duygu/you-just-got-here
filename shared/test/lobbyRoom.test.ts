import { describe, expect, it } from 'vitest';
import {
  AVATAR_SIZE,
  LOBBY,
  LOBBY_MAP,
  MAX_PLAYERS,
  addLobbyAvatar,
  boxAround,
  createLobbyRoom,
  freeSpot,
  lobbyBusy,
  lobbySnapshot,
  rectsOverlap,
  removeLobbyAvatar,
  seatInReach,
  setLobbyInput,
  standPoint,
  stepLobby,
  type Vec2,
} from '../src';

const map = LOBBY_MAP;
const seat = (name: string) => map.seats.find((s) => s.name === name)!;

/** Every avatar centre reachable from `start` on a 0.125 m grid (same idea as the house test). */
function reachable(start: Vec2): (p: Vec2) => boolean {
  const step = 0.125, cols = Math.round(map.width / step), rows = Math.round(map.height / step);
  const seen = new Uint8Array((cols + 1) * (rows + 1));
  const key = (c: number, r: number) => r * (cols + 1) + c;
  const q: [number, number][] = [[Math.round(start.x / step), Math.round(start.y / step)]];
  seen[key(q[0]![0], q[0]![1])] = 1;
  while (q.length) {
    const [c, r] = q.pop()!;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc > cols || nr > rows || seen[key(nc, nr)]) continue;
      if (!freeSpot(map, { x: nc * step, y: nr * step })) continue;
      seen[key(nc, nr)] = 1;
      q.push([nc, nr]);
    }
  }
  return (p) => seen[key(Math.round(p.x / step), Math.round(p.y / step))] === 1;
}

describe('lobby.json (FR-37)', () => {
  it('is 12 × 7 m with at least 6 seats and a spawn for every player', () => {
    expect([map.width, map.height]).toEqual([12, 7]);
    expect(map.seats.length).toBeGreaterThanOrEqual(6);
    expect(map.guestSpawns.length).toBeGreaterThanOrEqual(MAX_PLAYERS);
  });

  it('puts every seat on a piece of furniture, with a reachable spot to stand up to', () => {
    const canReach = reachable(map.guestSpawns[0]!);
    for (const s of map.seats) {
      const on = map.walls.filter((w) => w.kind === 'furniture' && s.x >= w.x && s.x <= w.x + w.w && s.y >= w.y && s.y <= w.y + w.h);
      expect(on, s.name).toHaveLength(1);
      const p = standPoint(map, s);
      expect(freeSpot(map, p), s.name).toBe(true);
      expect(canReach(p), s.name).toBe(true);
      // You can sit down from where you stand up.
      expect(Math.hypot(p.x - s.x, p.y - s.y), s.name).toBeLessThanOrEqual(LOBBY.sitRangeM);
    }
  });

  it('has free, reachable spawns by the door', () => {
    const canReach = reachable(map.guestSpawns[0]!);
    for (const p of map.guestSpawns) {
      expect(freeSpot(map, p)).toBe(true);
      expect(canReach(p)).toBe(true);
      expect(Math.abs(p.x - (map.door.x + map.door.w / 2))).toBeLessThan(2);
      expect(map.door.y - p.y).toBeLessThan(1.5);
    }
  });

  it('has no way out: nothing outside the walls is reachable', () => {
    const canReach = reachable(map.guestSpawns[0]!);
    for (let x = 0; x <= map.width; x += 0.125) {
      expect(canReach({ x, y: 0 })).toBe(false);
      expect(canReach({ x, y: map.height })).toBe(false);
    }
    for (let y = 0; y <= map.height; y += 0.125) {
      expect(canReach({ x: 0, y })).toBe(false);
      expect(canReach({ x: map.width, y })).toBe(false);
    }
  });

  it('keeps furniture and seats out of the four corners (the phone controls float there)', () => {
    const c = LOBBY.clearCornersM, W = map.width, H = map.height;
    const corners = [
      { x: 0, y: 0, w: c.topLeft.w, h: c.topLeft.h },
      { x: W - c.topRight.w, y: 0, w: c.topRight.w, h: c.topRight.h },
      { x: 0, y: H - c.bottomLeft.h, w: c.bottomLeft.w, h: c.bottomLeft.h },
      { x: W - c.bottomRight.w, y: H - c.bottomRight.h, w: c.bottomRight.w, h: c.bottomRight.h },
    ];
    for (const r of corners) {
      for (const f of map.walls.filter((w) => w.kind === 'furniture')) expect(rectsOverlap(r, f), f.name).toBe(false);
      for (const s of map.seats) expect(rectsOverlap(r, boxAround(s, 0.01)), s.name).toBe(false);
    }
  });
});

describe('lobby rules', () => {
  const room = () => createLobbyRoom(map);
  const walkTo = (r: ReturnType<typeof room>, id: string, to: Vec2) => {
    const a = r.avatars.get(id)!;
    Object.assign(a, to); // place directly (movement itself is tested in movement.test.ts)
  };

  it('puts new players at the door, spread over the spawns', () => {
    const r = room();
    const a = addLobbyAvatar(r, 'a'), b = addLobbyAvatar(r, 'b');
    expect(map.guestSpawns).toContainEqual({ x: a.x, y: a.y });
    expect(rectsOverlap(boxAround(a, AVATAR_SIZE), boxAround(b, AVATAR_SIZE))).toBe(false);
    expect(a.seat).toBeNull();
  });

  it('walks with the round movement and stops at walls and furniture', () => {
    const r = room();
    addLobbyAvatar(r, 'a');
    setLobbyInput(r, 'a', { moveX: 0, moveY: -1 }, false);
    for (let i = 0; i < 200; i++) stepLobby(r);
    const a = r.avatars.get('a')!;
    expect(freeSpot(map, a)).toBe(true);
    expect(a.y).toBeGreaterThan(map.walls.find((w) => w.name === 'coffee_table')!.y); // stopped at the table
  });

  it('sits on the nearest free seat in reach with E, facing the seat\'s way', () => {
    const r = room();
    addLobbyAvatar(r, 'a');
    const s = seat('sofa_2');
    walkTo(r, 'a', standPoint(map, s));
    setLobbyInput(r, 'a', { moveX: 0, moveY: 0 }, true);
    expect(stepLobby(r)).toBe(true);
    const a = r.avatars.get('a')!;
    expect(a.seat).toBe('sofa_2');
    expect([a.x, a.y]).toEqual([s.x, s.y]);
    expect(a.facing).toBeCloseTo(Math.PI / 2);
    expect(lobbySnapshot(r, 0, true).avatars[0]).toMatchObject({ anim: 'sitting', seat: 'sofa_2' });
  });

  it('does nothing with E out of reach of every seat', () => {
    const r = room();
    addLobbyAvatar(r, 'a');
    setLobbyInput(r, 'a', { moveX: 0, moveY: 0 }, true);
    expect(stepLobby(r)).toBe(false);
    expect(r.avatars.get('a')!.seat).toBeNull();
  });

  it('allows one person per seat: the first press in a tick wins, the other gets the next free seat or none', () => {
    const r = room();
    addLobbyAvatar(r, 'a');
    addLobbyAvatar(r, 'b');
    const p = standPoint(map, seat('armchair_1'));
    walkTo(r, 'a', p);
    walkTo(r, 'b', p);
    setLobbyInput(r, 'a', { moveX: 0, moveY: 0 }, true);
    setLobbyInput(r, 'b', { moveX: 0, moveY: 0 }, true);
    stepLobby(r);
    expect(r.avatars.get('a')!.seat).toBe('armchair_1');
    expect(r.avatars.get('b')!.seat).toBeNull(); // no other seat in reach of the armchair
    expect(seatInReach(r, p, 'b')).toBeNull();
  });

  it('stands up when moving (from the stand point), or with E again', () => {
    const r = room();
    addLobbyAvatar(r, 'a');
    const s = seat('pouf_1');
    walkTo(r, 'a', standPoint(map, s));
    setLobbyInput(r, 'a', { moveX: 0, moveY: 0 }, true);
    stepLobby(r);
    expect(r.avatars.get('a')!.seat).toBe('pouf_1');
    setLobbyInput(r, 'a', { moveX: 0, moveY: 0 }, true);
    stepLobby(r);
    expect(r.avatars.get('a')!.seat).toBeNull();
    expect(freeSpot(map, r.avatars.get('a')!)).toBe(true);
    // Sit again, then walk away: up first, then the move.
    setLobbyInput(r, 'a', { moveX: 0, moveY: 0 }, true);
    stepLobby(r);
    setLobbyInput(r, 'a', { moveX: -1, moveY: 0 }, false);
    stepLobby(r);
    const a = r.avatars.get('a')!;
    expect(a.seat).toBeNull();
    expect(freeSpot(map, a)).toBe(true);
    expect(a.x).toBeLessThan(s.x);
  });

  it('is busy only while someone pushes a direction or an E press is waiting', () => {
    const r = room();
    addLobbyAvatar(r, 'a');
    expect(lobbyBusy(r)).toBe(false);
    setLobbyInput(r, 'a', { moveX: 1, moveY: 0 }, false);
    expect(lobbyBusy(r)).toBe(true);
    setLobbyInput(r, 'a', { moveX: 0, moveY: 0 }, true);
    expect(lobbyBusy(r)).toBe(true);
    stepLobby(r);
    expect(lobbyBusy(r)).toBe(false);
  });

  it('frees the seat when a sitter leaves', () => {
    const r = room();
    addLobbyAvatar(r, 'a');
    addLobbyAvatar(r, 'b');
    const s = seat('sofa_1');
    walkTo(r, 'a', standPoint(map, s));
    setLobbyInput(r, 'a', { moveX: 0, moveY: 0 }, true);
    stepLobby(r);
    removeLobbyAvatar(r, 'a');
    walkTo(r, 'b', standPoint(map, s));
    expect(seatInReach(r, standPoint(map, s), 'b')?.name).toBe('sofa_1');
  });
});
