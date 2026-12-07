// The server-side round simulation (Day 1 Block 8, Day 2): avatars, latest inputs, items, the
// door, the round clock and the 20 Hz tick. The rules themselves (stepMovement, stepPickup,
// stepGoodbye, checkWin) live in shared/; this file only drives them.
import {
  ACTION,
  HOUSE_MAP,
  TICK_HZ,
  assignSpawns,
  atDoor,
  checkWin,
  hasAction,
  isDoorLocked,
  isMoving,
  missingItems,
  pickupTarget,
  roundForSnapshot,
  spawnItems,
  stepGoodbye,
  stepMovement,
  stepPickup,
  type CleanInput,
  type DoorState,
  type GoodbyeHold,
  type GuestEscapedMsg,
  type ItemPickedMsg,
  type ItemState,
  type MapData,
  type MissingItemMsg,
  type Mover,
  type PickupHold,
  type RoundResult,
  type Snapshot,
} from '@yjgh/shared';

/** Per-Guest round state (PRD §12.4 GuestState). Grows block by block. */
export interface GuestState {
  /** FR-06: pickup in progress. */
  pickup: PickupHold;
  /** FR-07: goodbye at the door in progress. */
  goodbye: GoodbyeHold;
  /** E was held last tick (to send the missing-item bubble once per press). */
  usePrev: boolean;
  /** FR-19 (Day 3): when the compliment (F) is ready again (server ms); 0 = ready. Unused on Day 2. */
  complimentReadyAt: number;
  // Block 4: frozenUntil (Day 3 stare sets it), immuneUntil, offer; Block 6: fullness.
  // Escape time lives in RoundSim.escaped (the avatar leaves the sim).
}

export interface SimAvatar {
  id: string;
  mover: Mover;
  /** Latest accepted input; applied every tick until the next one arrives. */
  input: CleanInput;
  /** Accept times of recent inputs, for allowInput(). */
  inputStamps: number[];
  /** Set for Guests only. */
  guest?: GuestState;
}

/** Discrete events produced by a tick; the tick loop emits them and clears the lists. */
export interface SimEvents {
  itemPicked: ItemPickedMsg[];
  guestEscaped: GuestEscapedMsg[];
  missingItem: MissingItemMsg[];
}

const noEvents = (): SimEvents => ({ itemPicked: [], guestEscaped: [], missingItem: [] });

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
  /** Every Guest's coat and shoes (FR-06). The single source of what a Guest carries. */
  items: ItemState[];
  /** Front door (FR-07). lockedUntil stays 0 on Day 2; Day 3's tea (FR-12) sets it. */
  door: DoorState;
  events: SimEvents;
  avatars: Map<string, SimAvatar>;
  timer?: NodeJS.Timeout;
}

/** Places the Host and Guests at their spawns and the items on the floor. Called before the countdown. */
export function createSim(
  playerIds: readonly string[],
  hostId: string,
  roundNo: number,
  map: MapData = HOUSE_MAP,
  rng: () => number = Math.random,
): RoundSim {
  const avatars = new Map<string, SimAvatar>();
  const starts = assignSpawns(playerIds, hostId, map);
  for (const [id, p] of starts) {
    const isHost = id === hostId;
    avatars.set(id, {
      id,
      mover: { x: p.x, y: p.y, facing: Math.PI / 2, role: isHost ? 'host' : 'guest' },
      input: { seq: -1, moveX: 0, moveY: 0, actions: 0 },
      inputStamps: [],
      ...(isHost ? {} : { guest: { pickup: null, goodbye: null, usePrev: false, complimentReadyAt: 0 } }),
    });
  }
  const guests = playerIds.filter((id) => id !== hostId).map((id) => ({ id, start: starts.get(id)! }));
  return {
    map,
    roundNo,
    tick: 0,
    startedAt: 0,
    endsAt: 0,
    guestsAtStart: guests.length,
    escaped: new Map(),
    items: spawnItems(guests, map, rng),
    door: { rect: map.door, lockedUntil: 0 },
    events: noEvents(),
    avatars,
  };
}

/** Starts the round timer. Called when the countdown ends, so the role card isn't counted. */
export function startClock(sim: RoundSim, now: number, roundMs: number): void {
  sim.startedAt = now;
  sim.endsAt = now + roundMs;
}

/** FR-06: advance this Guest's pickup; on completion the item is carried and an event queued. */
function stepGuestPickup(sim: RoundSim, a: SimAvatar, g: GuestState, now: number): void {
  const r = stepPickup(g.pickup, {
    now,
    using: hasAction(a.input, ACTION.use),
    moving: isMoving(a.input),
    target: pickupTarget(a.id, a.mover, sim.items),
  });
  g.pickup = r.hold;
  if (!r.picked) return;
  const item = sim.items.find((i) => i.id === r.picked);
  if (!item) return;
  item.carried = true;
  sim.events.itemPicked.push({ guestId: a.id, itemId: item.id, kind: item.kind });
}

/**
 * FR-07: advance this Guest's goodbye. On escape the Guest leaves the simulation (no avatar,
 * inputs ignored) and the escape time is recorded. Returns true if they escaped.
 */
function stepGuestGoodbye(sim: RoundSim, a: SimAvatar, g: GuestState, now: number): boolean {
  const using = hasAction(a.input, ACTION.use);
  const missing = missingItems(a.id, sim.items);
  const r = stepGoodbye(g.goodbye, {
    now,
    using,
    pressed: using && !g.usePrev,
    moving: isMoving(a.input),
    atDoor: atDoor(a.mover, sim.door),
    missing,
    locked: isDoorLocked(sim.door, now),
  });
  g.goodbye = r.hold;
  g.usePrev = using;
  if (r.missingBubble) sim.events.missingItem.push({ guestId: a.id, missing: r.missingBubble });
  if (!r.escaped) return false;
  sim.escaped.set(a.id, now);
  sim.avatars.delete(a.id);
  sim.events.guestEscaped.push({ guestId: a.id, elapsedMs: now - sim.startedAt });
  return true;
}

/** One fixed-step tick: move everyone, run Guest actions, then build the snapshot. */
export function stepSim(sim: RoundSim, now: number): Snapshot {
  const dt = 1 / TICK_HZ;
  sim.tick += 1;
  // Copy: an escaping Guest is deleted from the map during the loop.
  for (const a of [...sim.avatars.values()]) {
    a.mover = stepMovement(a.mover, a.input, dt, sim.map.walls);
    if (!a.guest) continue;
    // Pickup and goodbye never both progress: items aren't in the hall, and a Guest
    // carrying both has nothing left to pick up.
    stepGuestPickup(sim, a, a.guest, now);
    stepGuestGoodbye(sim, a, a.guest, now);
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
    items: sim.items.map((i) => ({ ...i, x: roundForSnapshot(i.x), y: roundForSnapshot(i.y) })),
    door: { lockedUntil: sim.door.lockedUntil },
  };
}

/** Hands over this tick's events and clears the queue. */
export function drainEvents(sim: RoundSim): SimEvents {
  const out = sim.events;
  sim.events = noEvents();
  return out;
}

/** The win check for this tick (FR-08): a result ends the round, null means play on. */
export function roundResult(sim: RoundSim, now: number): RoundResult | null {
  return checkWin(sim.escaped.size, sim.guestsAtStart, now, sim.endsAt);
}

export function stopSim(sim: RoundSim | undefined): void {
  if (sim?.timer) clearInterval(sim.timer);
  if (sim) delete sim.timer;
}
