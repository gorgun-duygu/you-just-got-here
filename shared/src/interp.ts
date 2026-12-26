// Snapshot interpolation (Day 1 Block 9). Pure, so it is unit-tested; the Phaser
// scene only calls sampleSnapshots() and draws the result.
import { INTERP_ADAPT, TICK_HZ } from './constants';
import { percentile } from './netStats';
import type { Anim, AvatarState, Phase, Snapshot } from './types';

/**
 * Whether a snapshot belongs to the room's phase: the walkable lobby's (FR-37, endsAt 0) only in
 * the lobby, a round's (endsAt > 0) only in the countdown, the round and its results. A late one
 * from the other side is dropped, so a lobby position never lands in the house (or the reverse).
 * No phase known yet (before the join answer): kept.
 */
export function snapshotFitsPhase(snap: Snapshot, phase: Phase | undefined): boolean {
  if (phase === undefined) return true;
  return phase === 'lobby' ? snap.endsAt === 0 : snap.endsAt > 0;
}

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

export type AdaptTuning = typeof INTERP_ADAPT;

/**
 * Keeps a sorted, bounded snapshot buffer and maps local time to server time.
 * - The clock offset is the largest (server t − local arrival time) seen: the fastest-arriving
 *   snapshot, so later ones are never "from the future".
 * - The delay adapts between minDelayMs and maxDelayMs: it covers how late recent snapshots
 *   arrived (vs. the fastest), plus one tick, so on a jittery link the newest snapshot is still
 *   ahead of the render time.
 * - The render clock never jumps for that: it runs at most growRate slower or shrinkRate faster
 *   than real time until it reaches the target (a new fastest snapshot is absorbed the same way).
 *   Only a gap past resyncMs (first snapshot, new round, a sleeping tab) is jumped over.
 */
export class SnapshotBuffer {
  readonly snaps: Snapshot[] = [];
  private offset = -Infinity;
  /** server t − local arrival of the last windowSnaps snapshots. */
  private readonly leads: number[] = [];
  private target: number;
  private clock: { local: number; render: number } | null = null;

  constructor(
    private readonly maxSize: number,
    private readonly minDelayMs: number,
    private readonly maxDelayMs: number = minDelayMs,
    private readonly tuning: AdaptTuning = INTERP_ADAPT,
  ) {
    this.target = minDelayMs;
  }

  push(snap: Snapshot, localNow: number): void {
    const last = this.snaps.at(-1);
    if (last && snap.t <= last.t) return; // out of order or duplicate
    this.snaps.push(snap);
    if (this.snaps.length > this.maxSize) this.snaps.shift();
    const lead = snap.t - localNow;
    // A clock jump (not jitter): the older arrivals no longer say anything about lateness.
    if (lead > this.offset + this.tuning.resyncMs) this.leads.length = 0;
    this.offset = Math.max(this.offset, lead);
    this.leads.push(lead);
    if (this.leads.length > this.tuning.windowSnaps) this.leads.shift();
    const late = percentile(this.leads.map((l) => this.offset - l), this.tuning.percentile);
    this.target = Math.min(this.maxDelayMs, Math.max(this.minDelayMs, late + 1000 / TICK_HZ));
  }

  /**
   * FR-37: the newest snapshot said the server goes quiet (the lobby, everyone still). Until the
   * next one, nothing is late and nothing runs out: the render clock just keeps showing it.
   */
  quiet(): boolean {
    return this.snaps.at(-1)?.quiet === true;
  }

  /** The newest snapshot received, for state that isn't interpolated (items, timers). */
  latest(): Snapshot | undefined {
    return this.snaps.at(-1);
  }

  clear(): void {
    this.snaps.length = 0;
    this.leads.length = 0;
    this.offset = -Infinity;
    this.target = this.minDelayMs;
    this.clock = null;
  }

  /** The delay the render clock is heading for (ms). */
  targetDelayMs(): number {
    return this.target;
  }

  /** How far behind the fastest-arriving snapshot the render clock is now (ms); null before any. */
  delayMs(localNow: number): number | null {
    return this.snaps.length ? localNow + this.offset - this.renderTime(localNow) : null;
  }

  /**
   * Server time to render at, for a local clock reading. Call with rising readings (one per
   * frame); the same reading again gives the same answer.
   */
  renderTime(localNow: number): number {
    const ideal = localNow + this.offset - this.target;
    const c = this.clock;
    if (!c || !Number.isFinite(ideal) || localNow < c.local) {
      this.clock = { local: localNow, render: ideal };
      return ideal;
    }
    const dt = localNow - c.local;
    const predicted = c.render + dt;
    const err = ideal - predicted; // > 0: rendering too far back (delay above target)
    if (Math.abs(err) > this.tuning.resyncMs) {
      this.clock = { local: localNow, render: ideal };
      return ideal;
    }
    const { growRate, shrinkRate, responseMs } = this.tuning;
    const rate = Math.min(shrinkRate, Math.max(-growRate, err / responseMs));
    // Never overshoot the target within one step.
    let render = c.render + dt * (1 + rate);
    if ((err > 0 && render > ideal) || (err < 0 && render < ideal)) render = ideal;
    this.clock = { local: localNow, render };
    return render;
  }

  /**
   * How far the newest snapshot is ahead of the render time (ms). Below 0 the interpolation has run
   * out of snapshots and avatars stand still at the newest one until the next arrives. Null if
   * empty, or while the server is quiet (there is nothing to run out of).
   */
  marginMs(localNow: number): number | null {
    const last = this.snaps.at(-1);
    if (!last) return null;
    const render = this.renderTime(localNow); // keeps the clock ticking either way
    return last.quiet ? null : last.t - render;
  }

  sample(localNow: number): Map<string, Pose> {
    return sampleSnapshots(this.snaps, this.renderTime(localNow));
  }
}
