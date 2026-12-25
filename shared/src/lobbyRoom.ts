// FR-37: the walkable living-room lobby. Pure rules, so they are unit-tested; the server's
// LobbySim runs them and sends the snapshots. Same movement and collision as a round
// (stepMovement against the map's walls); no abilities, items or winning.
import { AVATAR_SIZE, LOBBY, TICK_HZ } from './constants';
import { boxAround, rectsOverlap } from './geometry';
import { LOBBY_MAP, type LobbyMapData, type Seat } from './map';
import { clampMove, isMoving, stepMovement, type MoveInput } from './movement';
import type { AvatarState, Snapshot, Vec2 } from './types';

export interface LobbyAvatar {
  id: string;
  x: number;
  y: number;
  facing: number;
  /** The seat sat on (a LOBBY_MAP.seats name), or null while standing. */
  seat: string | null;
  input: MoveInput;
  /** E (or the Sit button) went down since the last step. */
  usePressed: boolean;
}

export interface LobbyRoom {
  map: LobbyMapData;
  /** Join order. */
  avatars: Map<string, LobbyAvatar>;
  tick: number;
}

export function createLobbyRoom(map: LobbyMapData = LOBBY_MAP): LobbyRoom {
  return { map, avatars: new Map(), tick: 0 };
}

const FACING_ANGLE: Record<Seat['facing'], number> = { down: Math.PI / 2, left: Math.PI, right: 0 };
const FACING_DIR: Record<Seat['facing'], Vec2> = { down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };

/** Can an avatar stand at p without overlapping a wall or furniture? */
export function freeSpot(map: LobbyMapData, p: Vec2): boolean {
  const box = boxAround(p, AVATAR_SIZE);
  return !map.walls.some((w) => rectsOverlap(box, w));
}

/**
 * Where a sitter stands up: in front of the seat, else behind, beside or below it (the first spot
 * clear of furniture). A pouf faces the coffee table, so its sitter stands up on the other side.
 */
export function standPoint(map: LobbyMapData, seat: Seat): Vec2 {
  const f = FACING_DIR[seat.facing];
  const dirs: Vec2[] = [f, { x: -f.x, y: -f.y }, { x: f.y, y: f.x }, { x: -f.y, y: -f.x }, { x: 0, y: 1 }];
  for (const d of dirs) {
    const p = { x: seat.x + d.x * LOBBY.standOffsetM, y: seat.y + d.y * LOBBY.standOffsetM };
    if (freeSpot(map, p)) return p;
  }
  return { x: seat.x, y: seat.y + LOBBY.standOffsetM };
}

/** A new player appears at the door: the first spawn nobody stands on, else the least crowded one. */
export function addLobbyAvatar(room: LobbyRoom, id: string): LobbyAvatar {
  const others = [...room.avatars.values()];
  const crowd = (p: Vec2) => others.filter((o) => rectsOverlap(boxAround(o, AVATAR_SIZE), boxAround(p, AVATAR_SIZE))).length;
  let spawn = room.map.guestSpawns[0] ?? { x: room.map.width / 2, y: room.map.height / 2 };
  let best = Infinity;
  for (const s of room.map.guestSpawns) {
    const n = crowd(s);
    if (n < best) { best = n; spawn = s; }
    if (n === 0) break;
  }
  const a: LobbyAvatar = { id, x: spawn.x, y: spawn.y, facing: Math.PI / 2, seat: null, input: { moveX: 0, moveY: 0 }, usePressed: false };
  room.avatars.set(id, a);
  return a;
}

export function removeLobbyAvatar(room: LobbyRoom, id: string): boolean {
  return room.avatars.delete(id);
}

/** Stores a player's latest input; `usePressed` marks E going down (counted at the next step). */
export function setLobbyInput(room: LobbyRoom, id: string, input: MoveInput, usePressed: boolean): void {
  const a = room.avatars.get(id);
  if (!a) return;
  const v = clampMove(input.moveX, input.moveY);
  a.input = { moveX: v.x, moveY: v.y };
  if (usePressed) a.usePressed = true;
}

/** The nearest free seat within LOBBY.sitRangeM of p, or null. */
export function seatInReach(room: LobbyRoom, p: Vec2, exceptId?: string): Seat | null {
  const taken = new Set<string>();
  for (const a of room.avatars.values()) if (a.id !== exceptId && a.seat) taken.add(a.seat);
  return freeSeatNear(room.map, p, taken);
}

/** The nearest seat not in `taken` within LOBBY.sitRangeM of p (the phone's Sit button asks this of a snapshot). */
export function freeSeatNear(map: LobbyMapData, p: Vec2, taken: ReadonlySet<string>): Seat | null {
  let best: Seat | null = null, bestD = Infinity;
  for (const s of map.seats) {
    if (taken.has(s.name)) continue;
    const d = Math.hypot(s.x - p.x, s.y - p.y);
    if (d <= LOBBY.sitRangeM && d < bestD) { best = s; bestD = d; }
  }
  return best;
}

/** Does anything still need ticking: someone pushing a direction, or an E press not yet used? */
export function lobbyBusy(room: LobbyRoom): boolean {
  for (const a of room.avatars.values()) if (isMoving(a.input) || a.usePressed) return true;
  return false;
}

/**
 * One tick. Moving stands a sitter up (at the seat's stand point, then the move); E stands a
 * sitter up, or sits a standing player who isn't moving on the nearest free seat in reach (one
 * person per seat: players are handled in join order, so the first press in a tick wins).
 * Returns whether anything visible changed.
 */
export function stepLobby(room: LobbyRoom, dt = 1 / TICK_HZ): boolean {
  room.tick += 1;
  let changed = false;
  for (const a of room.avatars.values()) {
    const moving = isMoving(a.input);
    const press = a.usePressed;
    a.usePressed = false;
    if (a.seat && (moving || press)) {
      const seat = room.map.seats.find((s) => s.name === a.seat);
      a.seat = null;
      if (seat) Object.assign(a, standPoint(room.map, seat));
      changed = true;
      if (!moving) continue; // E: just stand up
    }
    if (moving) {
      const next = stepMovement({ x: a.x, y: a.y, facing: a.facing, role: 'guest' }, a.input, dt, room.map.walls);
      if (next.x !== a.x || next.y !== a.y || next.facing !== a.facing) changed = true;
      a.x = next.x;
      a.y = next.y;
      a.facing = next.facing;
      continue;
    }
    if (press && !a.seat) {
      const seat = seatInReach(room, a, a.id);
      if (seat) {
        a.seat = seat.name;
        a.x = seat.x;
        a.y = seat.y;
        a.facing = FACING_ANGLE[seat.facing];
        changed = true;
      }
    }
  }
  return changed;
}

/** The lobby as a Snapshot (the same shape as a round's, so the client draws it the same way). */
export function lobbySnapshot(room: LobbyRoom, t: number, quiet: boolean): Snapshot {
  const avatars: AvatarState[] = [...room.avatars.values()].map((a) => ({
    id: a.id,
    x: a.x,
    y: a.y,
    facing: a.facing,
    anim: a.seat ? 'sitting' : isMoving(a.input) ? 'walking' : 'idle',
    ...(a.seat ? { seat: a.seat } : {}),
  }));
  return {
    tick: room.tick,
    t,
    endsAt: 0,
    avatars,
    items: [],
    door: { lockedUntil: 0 },
    escapes: { count: 0, guestsAtStart: 0 },
    ...(quiet ? { quiet: true } : {}),
  };
}
