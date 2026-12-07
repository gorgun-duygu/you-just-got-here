// Loads a Tiled JSON map (object layers only) and converts pixels to metres.
// One tile = 1 m, so the map's tilewidth is its pixels-per-metre. Both the server
// (collision, spawns) and the client (rendering) read the same file (PRD §9.3).
import houseJson from '../maps/house.json';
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

export interface Wall extends Rect {
  kind: WallKind;
  name: string;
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

export function loadMap(json: TiledMap): MapData {
  if (json.tilewidth !== json.tileheight) throw new Error('Map tiles must be square (1 tile = 1 m)');
  const s = json.tilewidth; // px per metre

  const layer = (name: string): TiledObject[] => {
    const l = json.layers.find((x) => x.name === name && x.type === 'objectgroup');
    if (!l) throw new Error(`Map is missing object layer "${name}"`);
    return l.objects ?? [];
  };
  const rect = (o: TiledObject): Rect => ({
    x: o.x / s,
    y: o.y / s,
    w: (o.width ?? 0) / s,
    h: (o.height ?? 0) / s,
  });
  const point = (o: TiledObject): Vec2 => ({ x: o.x / s, y: o.y / s });
  const points = (name: string): Vec2[] => layer(name).map(point);

  const hostSpawns = points('host_spawn');
  if (hostSpawns.length !== 1) throw new Error(`Map needs exactly 1 host_spawn, found ${hostSpawns.length}`);
  const doors = layer('door');
  if (doors.length !== 1) throw new Error(`Map needs exactly 1 door, found ${doors.length}`);

  return {
    width: json.width,
    height: json.height,
    rooms: layer('rooms').map((o) => ({ ...rect(o), name: o.name ?? '' })),
    walls: layer('walls').map((o) => ({
      ...rect(o),
      name: o.name ?? '',
      kind: o.type === 'furniture' ? 'furniture' : 'wall',
    })),
    hostSpawn: hostSpawns[0]!,
    guestSpawns: points('guest_spawns'),
    coatSpawns: points('coat_spawns'),
    shoeSpawns: points('shoe_spawns'),
    door: rect(doors[0]!),
  };
}

/** Name of the room that contains `p` (first match on a shared edge), or null if it is in none. */
export function roomAt(rooms: readonly Room[], p: Vec2): string | null {
  return rooms.find((r) => rectContains(r, p))?.name ?? null;
}

/** The v0.1 house (PRD §9.3), loaded once. */
export const HOUSE_MAP: MapData = loadMap(houseJson);
