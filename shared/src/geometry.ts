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

/** Square box of `size` centred on `p` (an avatar's collision box). */
export function boxAround(p: Vec2, size: number): Rect {
  return { x: p.x - size / 2, y: p.y - size / 2, w: size, h: size };
}
