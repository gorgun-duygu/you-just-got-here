// Basic 2D geometry in metres. Block 7 builds movement + AABB collision on top of this.
import type { Vec2 } from './types';

/** Axis-aligned box, top-left corner + size, in metres. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** True if the two boxes overlap with positive area (touching edges don't count). */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function rectContains(r: Rect, p: Vec2): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export function rectCenter(r: Rect): Vec2 {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

/** Distance (m) from a point to the nearest point of a box; 0 if the point is inside. */
export function distToRect(p: Vec2, r: Rect): number {
  const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
  const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
  return Math.hypot(dx, dy);
}

/**
 * True if the segment a→b touches the closed box (slab test). Grazing an edge or corner
 * counts as a hit, and so does a segment that starts or ends inside the box.
 */
export function segmentHitsRect(a: Vec2, b: Vec2, r: Rect): boolean {
  let t0 = 0;
  let t1 = 1;
  const axes: [number, number, number, number][] = [
    [a.x, b.x - a.x, r.x, r.x + r.w],
    [a.y, b.y - a.y, r.y, r.y + r.h],
  ];
  for (const [start, delta, min, max] of axes) {
    if (delta === 0) {
      if (start < min || start > max) return false; // parallel and outside this slab
      continue;
    }
    let tNear = (min - start) / delta;
    let tFar = (max - start) / delta;
    if (tNear > tFar) [tNear, tFar] = [tFar, tNear];
    t0 = Math.max(t0, tNear);
    t1 = Math.min(t1, tFar);
    if (t0 > t1) return false;
  }
  return true;
}

/** True if no box blocks the straight line between a and b. */
export const lineOfSight = (a: Vec2, b: Vec2, boxes: readonly Rect[]): boolean =>
  !boxes.some((r) => segmentHitsRect(a, b, r));

/** Square box of `size` centred on `p` (an avatar's collision box). */
export function boxAround(p: Vec2, size: number): Rect {
  return { x: p.x - size / 2, y: p.y - size / 2, w: size, h: size };
}
