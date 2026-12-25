// Snapshot interpolation (Day 1 Block 9). Pure, so it is unit-tested; the Phaser
// scene only calls sampleSnapshots() and draws the result.
import type { Anim, AvatarState, Snapshot } from './types';

const TAU = Math.PI * 2;

/** Interpolates between two angles along the shorter way round. */
export function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return a + d * t;
}

export interface Pose {
  x: number;
  y: number;
  facing: number;
  anim: Anim;
}

const pose = (a: AvatarState): Pose => ({ x: a.x, y: a.y, facing: a.facing, anim: a.anim });

/**
 * Avatar poses at server time `renderT`. `buffer` is ordered by `t` (oldest first).
 * Between two snapshots: position is lerped, facing takes the short way, anim comes
 * from the newer one. Before the first or after the last snapshot: clamp, no extrapolation.
 * An avatar missing from one side (joined/left) uses whichever side has it.
 */
export function sampleSnapshots(buffer: readonly Snapshot[], renderT: number): Map<string, Pose> {
  const out = new Map<string, Pose>();
  if (buffer.length === 0) return out;

  let i = 0;
  while (i < buffer.length - 1 && buffer[i + 1]!.t <= renderT) i++;
  const a = buffer[i]!;
  const b = buffer[i + 1];
  if (!b || renderT <= a.t) {
    for (const av of a.avatars) out.set(av.id, pose(av));
    return out;
  }

  const t = Math.min(1, Math.max(0, (renderT - a.t) / (b.t - a.t)));
  const older = new Map(a.avatars.map((av) => [av.id, av]));
  for (const nb of b.avatars) {
    const na = older.get(nb.id);
    out.set(
      nb.id,
      na
        ? {
            x: na.x + (nb.x - na.x) * t,
            y: na.y + (nb.y - na.y) * t,
            facing: lerpAngle(na.facing, nb.facing, t),
            anim: nb.anim,
          }
        : pose(nb),
    );
  }
  for (const na of a.avatars) if (!out.has(na.id)) out.set(na.id, pose(na));
  return out;
}

/**
 * Keeps a sorted, bounded snapshot buffer and maps local time to server time.
 * The clock offset is the largest (server t − local arrival time) seen: the
 * fastest-arriving snapshot, so later ones are never "from the future".
 */
export class SnapshotBuffer {
  readonly snaps: Snapshot[] = [];
  private offset = -Infinity;

  constructor(
    private readonly maxSize: number,
    private readonly delayMs: number,
  ) {}

  push(snap: Snapshot, localNow: number): void {
    const last = this.snaps.at(-1);
    if (last && snap.t <= last.t) return; // out of order or duplicate
    this.snaps.push(snap);
    if (this.snaps.length > this.maxSize) this.snaps.shift();
    this.offset = Math.max(this.offset, snap.t - localNow);
  }

  /** The newest snapshot received, for state that isn't interpolated (items, timers). */
  latest(): Snapshot | undefined {
    return this.snaps.at(-1);
  }

  clear(): void {
    this.snaps.length = 0;
    this.offset = -Infinity;
  }

  /** Server time to render at, for a local clock reading. */
  renderTime(localNow: number): number {
    return localNow + this.offset - this.delayMs;
  }

  /**
   * How far the newest snapshot is ahead of the render time (ms). Below 0 the interpolation has run
   * out of snapshots and avatars stand still at the newest one until the next arrives. Null if empty.
   */
  marginMs(localNow: number): number | null {
    const last = this.snaps.at(-1);
    return last ? last.t - this.renderTime(localNow) : null;
  }

  sample(localNow: number): Map<string, Pose> {
    return sampleSnapshots(this.snaps, this.renderTime(localNow));
  }
}
