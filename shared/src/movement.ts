// Movement + AABB wall collision (FR-05). Pure functions: the server tick calls
// stepMovement for every avatar; nothing here knows about sockets or Phaser.
import {
  AVATAR_SIZE,
  COLLISION_EPSILON_M,
  GUEST_SPEED,
  HOST_SPEED,
  MOVE_SUBSTEP_M,
} from './constants';
import { boxAround, type Rect } from './geometry';
import type { InputMsg, Role, Vec2 } from './types';

export type MoveInput = Pick<InputMsg, 'moveX' | 'moveY'>;

/** The part of an avatar that movement reads and writes. Position in metres, facing in radians. */
export interface Mover {
  x: number;
  y: number;
  facing: number;
  role: Role;
}

/** Sanitise a movement vector: non-finite parts become 0, length is capped at 1 (shorter is kept). */
export function clampMove(x: number, y: number): Vec2 {
  const cx = Number.isFinite(x) ? x : 0;
  const cy = Number.isFinite(y) ? y : 0;
  const len = Math.hypot(cx, cy);
  return len > 1 ? { x: cx / len, y: cy / len } : { x: cx, y: cy };
}

export function isMoving(input: MoveInput): boolean {
  const v = clampMove(input.moveX, input.moveY);
  return v.x !== 0 || v.y !== 0;
}

export function speedOf(role: Role): number {
  return role === 'host' ? HOST_SPEED : GUEST_SPEED;
}

const HALF = AVATAR_SIZE / 2;

/**
 * True if `a` overlaps `b` by more than COLLISION_EPSILON_M on both axes. Boxes that only touch,
 * including float noise such as 4.35 - 0.35 = 3.9999999999999996, are not a hit.
 */
function hits(a: Rect, b: Rect): boolean {
  const e = COLLISION_EPSILON_M;
  return a.x < b.x + b.w - e && b.x < a.x + a.w - e && a.y < b.y + b.h - e && b.y < a.y + a.h - e;
}

/**
 * Move along one axis by `d`, stopping at the face of any wall the move ran into.
 * Only walls the box was at or before (in the direction of travel) count, so contact on the
 * other axis never shoves the avatar sideways. The avatar is never placed behind where it started.
 */
function moveAxis(pos: Vec2, axis: 'x' | 'y', d: number, walls: readonly Rect[]): void {
  if (d === 0) return;
  const from = pos[axis];
  pos[axis] += d;
  for (const w of walls) {
    if (!hits(boxAround(pos, AVATAR_SIZE), w)) continue;
    const lo = axis === 'x' ? w.x : w.y;
    const size = axis === 'x' ? w.w : w.h;
    // Centre position with the box flush against the face it is moving towards.
    const face = d > 0 ? lo - HALF : lo + size + HALF;
    const ranInto = d > 0 ? from <= face + COLLISION_EPSILON_M : from >= face - COLLISION_EPSILON_M;
    if (!ranInto) continue; // was already deep inside (a bad spawn): don't teleport, let it walk out
    pos[axis] = d > 0
      ? Math.max(from, face - COLLISION_EPSILON_M)
      : Math.min(from, face + COLLISION_EPSILON_M);
  }
}

/**
 * Advance one avatar by `dt` seconds. X and Y are resolved separately, which makes
 * avatars slide along walls. Long moves are split into substeps so nothing tunnels.
 * Facing is the angle of the input (0 = east, π/2 = south, since y points down);
 * zero input keeps the previous facing. Returns a new object.
 */
export function stepMovement(
  avatar: Mover,
  input: MoveInput,
  dt: number,
  walls: readonly Rect[],
  /** Speed multiplier, e.g. fullnessSpeed() for a Guest (FR-11). */
  speedMul = 1,
): Mover {
  const v = clampMove(input.moveX, input.moveY);
  if ((v.x === 0 && v.y === 0) || !(dt > 0)) return { ...avatar };

  const speed = speedOf(avatar.role) * speedMul;
  const dist = speed * Math.hypot(v.x, v.y) * dt;
  const steps = Math.max(1, Math.ceil(dist / MOVE_SUBSTEP_M));
  const k = (speed * dt) / steps;
  const pos = { x: avatar.x, y: avatar.y };
  for (let i = 0; i < steps; i++) {
    moveAxis(pos, 'x', v.x * k, walls);
    moveAxis(pos, 'y', v.y * k, walls);
  }
  return { ...avatar, x: pos.x, y: pos.y, facing: Math.atan2(v.y, v.x) };
}
