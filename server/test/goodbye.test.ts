// FR-07 goodbye progress in the snapshot: sent only while a goodbye runs, so everyone can draw the
// ring filling up. Start, interruptions (letting go, moving, a plate, the tea) and the finish.
import { describe, expect, it } from 'vitest';
import { ACTION, GOODBYE_HOLD_MS, HOUSE_MAP, TICK_HZ, holdRing, type Snapshot } from '@yjgh/shared';
import { createSim, drainEvents, startClock, stepSim, type RoundSim } from '../src/game/RoundSim';

const TICK = 1000 / TICK_HZ;
const T0 = 10_000;
const door = HOUSE_MAP.door;
const DOOR_SPOT = { x: door.x + door.w / 2, y: door.y - 0.45 };

/** 1 Host + 3 Guests, clock running; Guest 'a' carries both items and stands at the door. */
function setup(): RoundSim {
  const sim = createSim(['h', 'a', 'b', 'c'], 'h', 1);
  startClock(sim, T0, 180_000);
  for (const i of sim.items) if (i.ownerId === 'a') i.carried = true;
  const a = sim.avatars.get('a')!;
  a.mover = { ...a.mover, x: DOOR_SPOT.x, y: DOOR_SPOT.y };
  return sim;
}
const input = (sim: RoundSim, id: string, actions: number, move = { x: 0, y: 0 }) => {
  const a = sim.avatars.get(id)!;
  if (actions & ~a.input.actions) a.actionEdges |= actions & ~a.input.actions;
  a.input = { ...a.input, seq: a.input.seq + 1, actions, moveX: move.x, moveY: move.y };
};
const of = (snap: Snapshot, id = 'a') => snap.avatars.find((x) => x.id === id);
/** Steps for `ms`; returns the last snapshot and the time after it. */
function run(sim: RoundSim, from: number, ms: number): { snap: Snapshot; t: number } {
  let t = from, snap = stepSim(sim, t);
  for (t += TICK; t < from + ms; t += TICK) snap = stepSim(sim, t);
  return { snap, t };
}

describe('FR-07 goodbye progress', () => {
  it('nobody saying goodbye: the field is never sent', () => {
    const sim = setup();
    const { snap } = run(sim, T0 + 1000, 500);
    expect(snap.avatars.every((x) => x.goodbyeHoldMs === undefined)).toBe(true);
    expect(holdRing(of(snap))).toBeNull();
  });

  it('start: holding E at the door sends the progress, growing with time; only for that Guest', () => {
    const sim = setup();
    input(sim, 'a', ACTION.use);
    const first = stepSim(sim, T0 + 1000);
    expect(of(first)?.goodbyeHoldMs).toBe(0);
    const { snap } = run(sim, T0 + 1000 + TICK, GOODBYE_HOLD_MS / 2);
    const ms = of(snap)!.goodbyeHoldMs!;
    expect(ms).toBeGreaterThan(GOODBYE_HOLD_MS / 2 - 2 * TICK);
    expect(ms).toBeLessThan(GOODBYE_HOLD_MS);
    expect(holdRing(of(snap))).toEqual({ kind: 'goodbye', fill: ms / GOODBYE_HOLD_MS });
    expect(snap.avatars.filter((x) => x.goodbyeHoldMs !== undefined).map((x) => x.id)).toEqual(['a']);
  });

  it('interrupted by letting go: the progress goes, and the next hold starts from 0', () => {
    const sim = setup();
    input(sim, 'a', ACTION.use);
    let { t } = run(sim, T0 + 1000, GOODBYE_HOLD_MS * 0.7);
    input(sim, 'a', 0);
    const let_go = stepSim(sim, t);
    expect(of(let_go)?.goodbyeHoldMs).toBeUndefined();
    t += TICK;
    input(sim, 'a', ACTION.use);
    expect(of(stepSim(sim, t))?.goodbyeHoldMs).toBe(0);
    expect(drainEvents(sim).guestEscaped ?? []).toEqual([]);
  });

  it('interrupted by moving: the progress goes', () => {
    const sim = setup();
    input(sim, 'a', ACTION.use);
    const { t } = run(sim, T0 + 1000, GOODBYE_HOLD_MS * 0.5);
    input(sim, 'a', ACTION.use, { x: 0, y: -1 });
    expect(of(stepSim(sim, t))?.goodbyeHoldMs).toBeUndefined();
  });

  it('interrupted by the tea locking the door: the progress goes', () => {
    const sim = setup();
    input(sim, 'a', ACTION.use);
    const { t } = run(sim, T0 + 1000, GOODBYE_HOLD_MS * 0.5);
    input(sim, 'h', ACTION.tea);
    expect(of(stepSim(sim, t))?.goodbyeHoldMs).toBeUndefined();
  });

  it('finish: after GOODBYE_HOLD_MS the Guest escapes and no progress is left in the snapshot', () => {
    const sim = setup();
    input(sim, 'a', ACTION.use);
    const { snap } = run(sim, T0 + 1000, GOODBYE_HOLD_MS + 3 * TICK);
    expect(drainEvents(sim).guestEscaped?.map((e) => e.guestId)).toEqual(['a']);
    expect(of(snap)).toBeUndefined(); // gone from the house
    expect(snap.avatars.every((x) => x.goodbyeHoldMs === undefined)).toBe(true);
  });
});
