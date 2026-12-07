// Movement + AABB wall collision (FR-05). Pure functions: the server tick calls
// stepMovement for every avatar; nothing here knows about sockets or Phaser.
import {
  AVATAR_SIZE,
  COLLISION_EPSILON_M,
  GUEST_SPEED,
  HOST_SPEED,
  MOVE_SUBSTEP_M,
} from './constants';
import { boxAround, rectsOverlap, type Rect } from './geometry';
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

/** Move along one axis by `d`, then push back out of any wall the box now overlaps. */
function moveAxis(pos: Vec2, axis: 'x' | 'y', d: number, walls: readonly Rect[]): void {
  if (d === 0) return;
  pos[axis] += d;
  for (const w of walls) {
    if (!rectsOverlap(boxAround(pos, AVATAR_SIZE), w)) continue;
    if (axis === 'x') {
      pos.x = d > 0 ? w.x - HALF - COLLISION_EPSILON_M : w.x + w.w + HALF + COLLISION_EPSILON_M;
    } else {
      pos.y = d > 0 ? w.y - HALF - COLLISION_EPSILON_M : w.y + w.h + HALF + COLLISION_EPSILON_M;
    }
  }
}

/**
 * Advance one avatar by `dt` seconds. X and Y are resolved separately, which makes
 * avatars slide along walls. Long moves are split into substeps so nothing tunnels.
 * Facing is the angle of the input (0 = east, π/2 = south, since y points down);
 * zero input keeps the previous facing. Returns a new object.
 */
export function stepMovement(avatar: Mover, input: MoveInput, dt: number, walls: readonly Rect[]): Mover {
  const v = clampMove(input.moveX, input.moveY);
  if ((v.x === 0 && v.y === 0) || !(dt > 0)) return { ...avatar };

  const dist = speedOf(avatar.role) * Math.hypot(v.x, v.y) * dt;
  const steps = Math.max(1, Math.ceil(dist / MOVE_SUBSTEP_M));
  const k = (speedOf(avatar.role) * dt) / steps;
  const pos = { x: avatar.x, y: avatar.y };
  for (let i = 0; i < steps; i++) {
    moveAxis(pos, 'x', v.x * k, walls);
    moveAxis(pos, 'y', v.y * k, walls);
  }
  return { ...avatar, x: pos.x, y: pos.y, facing: Math.atan2(v.y, v.x) };
}
