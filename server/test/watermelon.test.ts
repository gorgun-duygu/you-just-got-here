// FR-38 at the level of the server's round simulation: the cut, slices owed and eaten, the door,
// the odd cases (tea at the same time, mid-goodbye, a Guest away or dropped, the last 30 s, 3 players).
import { describe, expect, it } from 'vitest';
import {
  ACTION,
  GOODBYE_HOLD_MS,
  TICK_HZ,
  WATERMELON_EAT_MS,
  WATERMELON_LATE_MS,
  watermelonTable,
  HOUSE_MAP,
} from '@yjgh/shared';
import { createSim, drainEvents, dropFromSim, markAway, markBack, startClock, stepSim, type RoundSim } from '../src/game/RoundSim';

const TICK = 1000 / TICK_HZ;
const T0 = 10_000;
const ROUND_MS = 180_000;
const table = watermelonTable(HOUSE_MAP);
const door = HOUSE_MAP.door;
const DOOR_SPOT = { x: door.x + door.w / 2, y: door.y - 0.45 };
const TABLE_SPOT = { x: table.x + table.w / 2, y: table.y + table.h + 0.6 };

/** A 3-player round (1 Host + 2 Guests), clock running. */
function setup(): RoundSim {
  const sim = createSim(['h', 'a', 'b'], 'h', 1);
  startClock(sim, T0, ROUND_MS);
  return sim;
}
const press = (sim: RoundSim, id: string, actions: number) => {
  const a = sim.avatars.get(id)!;
  a.input = { ...a.input, seq: a.input.seq + 1, actions };
  a.actionEdges |= actions;
};
const hold = (sim: RoundSim, id: string, actions: number) => {
  const a = sim.avatars.get(id)!;
  a.input = { ...a.input, seq: a.input.seq + 1, actions };
};
const place = (sim: RoundSim, id: string, p: { x: number; y: number }) => {
  const a = sim.avatars.get(id)!;
  a.mover = { ...a.mover, x: p.x, y: p.y };
};
/** Both items carried, so the door only waits for the slice. */
const carryAll = (sim: RoundSim, id: string) => { for (const i of sim.items) if (i.ownerId === id) i.carried = true; };
function run(sim: RoundSim, from: number, ms: number): number {
  let t = from;
  for (const end = from + ms; t < end; t += TICK) stepSim(sim, t);
  return t;
}

describe('FR-38 watermelon in the round', () => {
  it('a cut makes every Guest owe a slice; eating at the table clears it; telemetry counts one use', () => {
    const sim = setup();
    press(sim, 'h', ACTION.watermelon);
    const snap = stepSim(sim, T0 + 1000);
    const ev = drainEvents(sim);
    expect(ev.watermelonCut).toEqual([{ hostId: 'h', owing: ['a', 'b'] }]);
    expect(snap.watermelon).toEqual({ left: 2 });
    expect(snap.avatars.find((x) => x.id === 'a')?.owesSlice).toBe(true);
    expect(snap.avatars.find((x) => x.id === 'h')?.watermelonUsed).toBe(true);
    expect(sim.counts.watermelonUses).toBe(1);

    carryAll(sim, 'a'); // no item in reach to go first
    place(sim, 'a', TABLE_SPOT);
    hold(sim, 'a', ACTION.use);
    const t = run(sim, T0 + 1050, WATERMELON_EAT_MS + 2 * TICK);
    const ate = drainEvents(sim).sliceEaten;
    expect(ate).toEqual([{ guestId: 'a', left: 1 }]);
    expect(stepSim(sim, t).watermelon).toEqual({ left: 1 });
    expect(sim.avatars.get('a')!.guest!.owesSlice).toBe(false);
  });

  it('only once per round', () => {
    const sim = setup();
    press(sim, 'h', ACTION.watermelon);
    stepSim(sim, T0 + 1000);
    press(sim, 'h', ACTION.watermelon);
    stepSim(sim, T0 + 1050);
    expect(sim.counts.watermelonUses).toBe(1);
  });

  it('not with exactly 30 s left; fine just before', () => {
    const sim = setup();
    const end = T0 + ROUND_MS;
    press(sim, 'h', ACTION.watermelon);
    stepSim(sim, end - WATERMELON_LATE_MS);
    expect(sim.counts.watermelonUses).toBe(0);
    press(sim, 'h', ACTION.watermelon);
    stepSim(sim, end - WATERMELON_LATE_MS - 1);
    expect(sim.counts.watermelonUses).toBe(1);
  });

  it('not while Flattered', () => {
    const sim = setup();
    sim.avatars.get('h')!.host!.flatteredUntil = T0 + 5000;
    press(sim, 'h', ACTION.watermelon);
    stepSim(sim, T0 + 1000);
    expect(sim.counts.watermelonUses).toBe(0);
  });

  it('together with tea in the same tick: the door locks and the slices are owed', () => {
    const sim = setup();
    press(sim, 'h', ACTION.watermelon | ACTION.tea);
    stepSim(sim, T0 + 1000);
    const ev = drainEvents(sim);
    expect(ev.teaBrewed).toHaveLength(1);
    expect(ev.watermelonCut).toHaveLength(1);
    // At the locked door, owing a slice: the slice's bubble (eating it is what's needed first).
    carryAll(sim, 'a');
    place(sim, 'a', DOOR_SPOT);
    press(sim, 'a', ACTION.use);
    stepSim(sim, T0 + 1050);
    const at = drainEvents(sim);
    expect(at.watermelonBlocked).toEqual([{ guestId: 'a' }]);
    expect(at.teaBlocked).toEqual([]);
  });

  it('a cut while a Guest is mid-goodbye resets it, and the door keeps them in', () => {
    const sim = setup();
    carryAll(sim, 'a');
    place(sim, 'a', DOOR_SPOT);
    hold(sim, 'a', ACTION.use);
    let t = run(sim, T0 + 1000, GOODBYE_HOLD_MS - 300);
    expect(sim.avatars.get('a')!.guest!.goodbye).not.toBeNull();
    press(sim, 'h', ACTION.watermelon);
    stepSim(sim, t);
    expect(sim.avatars.get('a')!.guest!.goodbye).toBeNull();
    t = run(sim, t + TICK, GOODBYE_HOLD_MS + 500); // still holding E at the door
    expect(sim.escaped.has('a')).toBe(false);
    // Eat, then the door lets them out.
    place(sim, 'a', TABLE_SPOT);
    hold(sim, 'a', 0);
    stepSim(sim, t);
    hold(sim, 'a', ACTION.use);
    t = run(sim, t + TICK, WATERMELON_EAT_MS + 2 * TICK);
    expect(sim.avatars.get('a')!.guest!.owesSlice).toBe(false);
    place(sim, 'a', DOOR_SPOT);
    hold(sim, 'a', 0);
    stepSim(sim, t);
    hold(sim, 'a', ACTION.use);
    run(sim, t + TICK, GOODBYE_HOLD_MS + 2 * TICK);
    expect(sim.escaped.has('a')).toBe(true);
  });

  it('escaped Guests owe nothing', () => {
    const sim = setup();
    carryAll(sim, 'a');
    place(sim, 'a', DOOR_SPOT);
    hold(sim, 'a', ACTION.use);
    const t = run(sim, T0 + 1000, GOODBYE_HOLD_MS + 2 * TICK);
    expect(sim.escaped.has('a')).toBe(true);
    press(sim, 'h', ACTION.watermelon);
    stepSim(sim, t);
    expect(drainEvents(sim).watermelonCut).toEqual([{ hostId: 'h', owing: ['b'] }]);
  });

  it('a Guest who drops out and comes back still owes; one dropped for good leaves the tray', () => {
    const sim = setup();
    press(sim, 'h', ACTION.watermelon);
    stepSim(sim, T0 + 1000);
    markAway(sim, 'a', T0 + 1100);
    expect(stepSim(sim, T0 + 1150).watermelon).toEqual({ left: 2 }); // away: still counted
    markBack(sim, 'a', T0 + 1200);
    expect(sim.avatars.get('a')!.guest!.owesSlice).toBe(true);
    dropFromSim(sim, 'b');
    expect(stepSim(sim, T0 + 1250).watermelon).toEqual({ left: 1 });
  });

  it('a plate offer or a freeze resets eating', () => {
    const sim = setup();
    press(sim, 'h', ACTION.watermelon);
    stepSim(sim, T0 + 1000);
    carryAll(sim, 'a');
    place(sim, 'a', TABLE_SPOT);
    hold(sim, 'a', ACTION.use);
    let t = run(sim, T0 + 1050, WATERMELON_EAT_MS - 200);
    expect(sim.avatars.get('a')!.guest!.slice).not.toBeNull();
    sim.avatars.get('a')!.guest!.frozenUntil = t + 500;
    stepSim(sim, t);
    expect(sim.avatars.get('a')!.guest!.slice).toBeNull();
    t = run(sim, t + TICK, 600); // thawed, E still held: starts over from zero
    expect(sim.avatars.get('a')!.guest!.owesSlice).toBe(true);
  });

  it('an own item in reach goes first', () => {
    const sim = setup();
    press(sim, 'h', ACTION.watermelon);
    stepSim(sim, T0 + 1000);
    const coat = sim.items.find((i) => i.ownerId === 'a' && i.kind === 'coat')!;
    coat.x = TABLE_SPOT.x; coat.y = TABLE_SPOT.y; // the coat lies by the table
    place(sim, 'a', TABLE_SPOT);
    hold(sim, 'a', ACTION.use);
    run(sim, T0 + 1050, 700);
    expect(coat.carried).toBe(true);
    expect(sim.avatars.get('a')!.guest!.owesSlice).toBe(true); // the slice comes after
  });
});
