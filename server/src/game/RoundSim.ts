// The server-side round simulation (Day 1 Block 8): avatars, latest inputs, the 20 Hz tick.
// The movement rule itself is shared/stepMovement; this file only drives it.
import {
  HOUSE_MAP,
  TICK_HZ,
  assignSpawns,
  isMoving,
  roundForSnapshot,
  stepMovement,
  type CleanInput,
  type MapData,
  type Mover,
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
  tick: number;
  avatars: Map<string, SimAvatar>;
  timer?: NodeJS.Timeout;
}

/** Places the Host and Guests at their spawns. Called when the round starts (before the countdown). */
export function createSim(playerIds: readonly string[], hostId: string, map: MapData = HOUSE_MAP): RoundSim {
  const avatars = new Map<string, SimAvatar>();
  for (const [id, p] of assignSpawns(playerIds, hostId, map)) {
    avatars.set(id, {
      id,
      mover: { x: p.x, y: p.y, facing: Math.PI / 2, role: id === hostId ? 'host' : 'guest' },
      input: { seq: -1, moveX: 0, moveY: 0 },
      inputStamps: [],
    });
  }
  return { map, tick: 0, avatars };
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
    avatars: [...sim.avatars.values()].map((a) => ({
      id: a.id,
      x: roundForSnapshot(a.mover.x),
      y: roundForSnapshot(a.mover.y),
      facing: roundForSnapshot(a.mover.facing),
      anim: isMoving(a.input) ? 'walking' : 'idle',
    })),
  };
}

export function stopSim(sim: RoundSim | undefined): void {
  if (sim?.timer) clearInterval(sim.timer);
  if (sim) delete sim.timer;
}
