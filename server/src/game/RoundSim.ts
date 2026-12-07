// The server-side round simulation (Day 1 Block 8, Day 2): avatars, latest inputs, the round
// clock and the 20 Hz tick. The rules themselves (stepMovement, checkWin) live in shared/;
// this file only drives them.
import {
  HOUSE_MAP,
  TICK_HZ,
  assignSpawns,
  checkWin,
  isMoving,
  roundForSnapshot,
  stepMovement,
  type CleanInput,
  type MapData,
  type Mover,
  type RoundResult,
  type Snapshot,
} from '@yjgh/shared';

export interface SimAvatar {
  id: string;
  mover: Mover;
  /** Latest accepted input; applied every tick until the next one arrives. */
  input: CleanInput;
  /** Accept times of recent inputs, for allowInput(). */
  inputStamps: number[];
}

export interface RoundSim {
  map: MapData;
  roundNo: number;
  tick: number;
  /** Server time (ms) when play began (end of the countdown); 0 before that. */
  startedAt: number;
  /** Server time (ms) when the timer runs out; 0 before play begins. */
  endsAt: number;
  /** Guests when the round started; the win majority is based on this (FR-08). */
  guestsAtStart: number;
  /** Escaped Guests → escape time (ms). Filled from Block 3; also feeds the round stats. */
  escaped: Map<string, number>;
  avatars: Map<string, SimAvatar>;
  timer?: NodeJS.Timeout;
}

/** Places the Host and Guests at their spawns. Called when the round starts (before the countdown). */
export function createSim(
  playerIds: readonly string[],
  hostId: string,
  roundNo: number,
  map: MapData = HOUSE_MAP,
): RoundSim {
  const avatars = new Map<string, SimAvatar>();
  for (const [id, p] of assignSpawns(playerIds, hostId, map)) {
    avatars.set(id, {
      id,
      mover: { x: p.x, y: p.y, facing: Math.PI / 2, role: id === hostId ? 'host' : 'guest' },
      input: { seq: -1, moveX: 0, moveY: 0 },
      inputStamps: [],
    });
  }
  const guestsAtStart = playerIds.filter((id) => id !== hostId).length;
  return { map, roundNo, tick: 0, startedAt: 0, endsAt: 0, guestsAtStart, escaped: new Map(), avatars };
}

/** Starts the round timer. Called when the countdown ends, so the role card isn't counted. */
export function startClock(sim: RoundSim, now: number, roundMs: number): void {
  sim.startedAt = now;
  sim.endsAt = now + roundMs;
}

/** One fixed-step tick: move everyone by their latest input, then build the snapshot. */
export function stepSim(sim: RoundSim, now: number): Snapshot {
  const dt = 1 / TICK_HZ;
  sim.tick += 1;
  for (const a of sim.avatars.values()) {
    a.mover = stepMovement(a.mover, a.input, dt, sim.map.walls);
  }
  return {
    tick: sim.tick,
    t: now,
    endsAt: sim.endsAt,
    avatars: [...sim.avatars.values()].map((a) => ({
      id: a.id,
      x: roundForSnapshot(a.mover.x),
      y: roundForSnapshot(a.mover.y),
      facing: roundForSnapshot(a.mover.facing),
      anim: isMoving(a.input) ? 'walking' : 'idle',
    })),
  };
}

/** The win check for this tick (FR-08): a result ends the round, null means play on. */
export function roundResult(sim: RoundSim, now: number): RoundResult | null {
  return checkWin(sim.escaped.size, sim.guestsAtStart, now, sim.endsAt);
}

export function stopSim(sim: RoundSim | undefined): void {
  if (sim?.timer) clearInterval(sim.timer);
  if (sim) delete sim.timer;
}
