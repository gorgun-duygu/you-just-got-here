// Loads a Tiled JSON map (object layers only) and converts pixels to metres.
// One tile = 1 m, so the map's tilewidth is its pixels-per-metre. Both the server
// (collision, spawns) and the client (rendering) read the same file (PRD §9.3).
import houseJson from '../maps/house.json';
import lobbyJson from '../maps/lobby.json';
import { rectContains, type Rect } from './geometry';
import type { Vec2 } from './types';

/** Minimal shape of Tiled's JSON format that we read. Anything else in the file is ignored. */
export interface TiledObject {
  id: number;
  name?: string;
  type?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  point?: boolean;
  /** Tiled custom properties (we read string ones: a furniture's `back`, a seat's `facing`). */
  properties?: { name: string; type?: string; value: unknown }[];
}

export interface TiledLayer {
  name: string;
  type: string;
  objects?: TiledObject[];
}

export interface TiledMap {
  width: number;
  height: number;
  tilewidth: number;
  tileheight: number;
  layers: TiledLayer[];
}

export type WallKind = 'wall' | 'furniture';

/** A side of a box (map up = top). */
export type Side = 'top' | 'bottom' | 'left' | 'right';

export interface Wall extends Rect {
  kind: WallKind;
  name: string;
  /** Sofas and armchairs: the side their backrest is on (art only). Default: bottom. */
  back?: Side;
}

export interface Room extends Rect {
  name: string;
}

/** A map in metres. */
export interface MapData {
  /** Size in metres. */
  width: number;
  height: number;
  rooms: Room[];
  /** Collision boxes: walls and furniture. */
  walls: Wall[];
  hostSpawn: Vec2;
  guestSpawns: Vec2[];
  coatSpawns: Vec2[];
  shoeSpawns: Vec2[];
  door: Rect;
}

/** A lobby seat (FR-37): where a sitter is placed, and the way they face. */
export interface Seat extends Vec2 {
  name: string;
  facing: 'down' | 'left' | 'right';
}

/** The walkable lobby (FR-37): one living room, no way out, no items, seats to sit on. */
export interface LobbyMapData {
  width: number;
  height: number;
  rooms: Room[];
  walls: Wall[];
  guestSpawns: Vec2[];
  /** The front door: drawn only (closed), new players appear in front of it. */
  door: Rect;
  rugs: Rect[];
  seats: Seat[];
}

const SIDES: readonly string[] = ['top', 'bottom', 'left', 'right'];

function reader(json: TiledMap) {
  if (json.tilewidth !== json.tileheight) throw new Error('Map tiles must be square (1 tile = 1 m)');
  const s = json.tilewidth; // px per metre
  const layer = (name: string, optional = false): TiledObject[] => {
    const l = json.layers.find((x) => x.name === name && x.type === 'objectgroup');
    if (!l && !optional) throw new Error(`Map is missing object layer "${name}"`);
    return l?.objects ?? [];
  };
  const rect = (o: TiledObject): Rect => ({
    x: o.x / s,
    y: o.y / s,
    w: (o.width ?? 0) / s,
    h: (o.height ?? 0) / s,
  });
  const point = (o: TiledObject): Vec2 => ({ x: o.x / s, y: o.y / s });
  const points = (name: string): Vec2[] => layer(name).map(point);
  const prop = (o: TiledObject, name: string): string | undefined => {
    const v = o.properties?.find((p) => p.name === name)?.value;
    return typeof v === 'string' ? v : undefined;
  };
  const walls = (): Wall[] => layer('walls').map((o) => {
    const back = prop(o, 'back');
    if (back !== undefined && !SIDES.includes(back)) throw new Error(`Wall "${o.name}": bad back "${back}"`);
    return {
      ...rect(o),
      name: o.name ?? '',
      kind: o.type === 'furniture' ? 'furniture' : 'wall',
      ...(back ? { back: back as Side } : {}),
    };
  });
  const door = (): Rect => {
    const doors = layer('door');
    if (doors.length !== 1) throw new Error(`Map needs exactly 1 door, found ${doors.length}`);
    return rect(doors[0]!);
  };
  const rooms = (): Room[] => layer('rooms').map((o) => ({ ...rect(o), name: o.name ?? '' }));
  return { layer, rect, point, points, prop, walls, door, rooms };
}

export function loadMap(json: TiledMap): MapData {
  const { points, walls, door, rooms } = reader(json);

  const hostSpawns = points('host_spawn');
  if (hostSpawns.length !== 1) throw new Error(`Map needs exactly 1 host_spawn, found ${hostSpawns.length}`);
  return {
    width: json.width,
    height: json.height,
    rooms: rooms(),
    walls: walls(),
    hostSpawn: hostSpawns[0]!,
    guestSpawns: points('guest_spawns'),
    coatSpawns: points('coat_spawns'),
    shoeSpawns: points('shoe_spawns'),
    door: door(),
  };
}

export function loadLobbyMap(json: TiledMap): LobbyMapData {
  const { layer, rect, point, points, prop, walls, door, rooms } = reader(json);
  return {
    width: json.width,
    height: json.height,
    rooms: rooms(),
    walls: walls(),
    guestSpawns: points('guest_spawns'),
    door: door(),
    rugs: layer('rugs', true).map(rect),
    seats: layer('seats').map((o) => {
      const facing = prop(o, 'facing');
      if (facing !== 'down' && facing !== 'left' && facing !== 'right') throw new Error(`Seat "${o.name}": facing must be down, left or right`);
      return { ...point(o), name: o.name ?? '', facing };
    }),
  };
}

/** Name of the room that contains `p` (first match on a shared edge), or null if it is in none. */
export function roomAt(rooms: readonly Room[], p: Vec2): string | null {
  return rooms.find((r) => rectContains(r, p))?.name ?? null;
}

/** The v0.1 house (PRD §9.3), loaded once. */
export const HOUSE_MAP: MapData = loadMap(houseJson);

/** The walkable living-room lobby (FR-37), loaded once. */
export const LOBBY_MAP: LobbyMapData = loadLobbyMap(lobbyJson);
