// Refusal limit at the level of the server's round simulation: REFUSAL_LIMIT refused plates in a
// row, then the next one is forced (Space does nothing, eaten when the window ends, a friend can
// still rescue it). Eating resets the count, a rescue doesn't; it survives a reconnect; each round
// starts at 0. Every count follows the constant.
import { describe, expect, it } from 'vitest';
import {
  ACTION,
  COMPLIMENT_COOLDOWN_MS,
  COMPLIMENT_HOLD_MS,
  EATING_MS,
  PLATE_COOLDOWN_MS,
  REFUSAL_IMMUNITY_MS,
  REFUSAL_LIMIT,
  REFUSAL_PRESSES_NEEDED,
  TICK_HZ,
  refusalWindowMs,
} from '@yjgh/shared';
import { createSim, drainEvents, markAway, markBack, startClock, stepSim, type RoundSim, type SimEvents } from '../src/game/RoundSim';

const TICK = 1000 / TICK_HZ;
const T0 = 10_000;
const WINDOW = refusalWindowMs(undefined);
/** Long enough after any plate for the next one: cooldown, immunity and eating all over. */
const GAP = Math.max(PLATE_COOLDOWN_MS, REFUSAL_IMMUNITY_MS, EATING_MS) + 200;

/**
 * Host `h` faces east. Guest `a` stands 1 m east of her, facing her (the only one in plate range
 * and cone); Guest `b` stands 1 m west of her (in compliment reach, behind her, never plated).
 */
function setup(): RoundSim {
  const sim = createSim(['h', 'a', 'b'], 'h', 1);
  startClock(sim, T0, 180_000);
  const h = sim.avatars.get('h')!;
  const at = { x: h.mover.x, y: h.mover.y };
  h.mover = { ...h.mover, facing: 0 };
  const a = sim.avatars.get('a')!;
  a.mover = { ...a.mover, x: at.x + 1, y: at.y, facing: Math.PI };
  const b = sim.avatars.get('b')!;
  b.mover = { ...b.mover, x: at.x - 1, y: at.y, facing: 0 };
  return sim;
}

const guestOf = (sim: RoundSim, id = 'a') => sim.avatars.get(id)!.guest!;
const snapOf = (sim: RoundSim, now: number, id = 'a') => stepSim(sim, now).avatars.find((x) => x.id === id)!;
const all = <K extends keyof SimEvents>(events: SimEvents[], k: K): SimEvents[K][number][] =>
  events.flatMap((e) => e[k] as SimEvents[K][number][]);

/**
 * One plate on Guest `a` at `now`: the Host presses Space; if `refuse`, the Guest presses Space
 * REFUSAL_PRESSES_NEEDED times in the window. Runs until it's decided (or the window is long over).
 * Returns the time it ended at and the events.
 */
function plate(sim: RoundSim, now: number, refuse: boolean, each?: (t: number) => void): { t: number; events: SimEvents[] } {
  const events: SimEvents[] = [];
  sim.avatars.get('h')!.pendingPresses.push({ at: now });
  let t = now;
  for (const end = now + WINDOW + 300; t <= end; t += TICK) {
    if (refuse && t > now && t <= now + REFUSAL_PRESSES_NEEDED * 100) {
      sim.avatars.get('a')!.pendingPresses.push({ at: t });
    }
    each?.(t);
    stepSim(sim, t);
    events.push(drainEvents(sim));
  }
  return { t, events };
}
const refuseN = (sim: RoundSim, from: number, n: number): number => {
  let t = from;
  for (let i = 0; i < n; i++) {
    const r = plate(sim, t, true);
    expect(all(r.events, 'plateRefused')).toHaveLength(1);
    t = r.t + GAP;
  }
  return t;
};

describe('refusal limit', () => {
  it(`the snapshot starts at ${REFUSAL_LIMIT} refusals left and counts down with each refusal`, () => {
    const sim = setup();
    expect(snapOf(sim, T0).refusalsLeft).toBe(REFUSAL_LIMIT);
    let t = T0 + TICK;
    for (let i = 1; i <= REFUSAL_LIMIT; i++) {
      t = refuseN(sim, t, 1);
      expect(guestOf(sim).refusedInRow).toBe(i);
      expect(snapOf(sim, t).refusalsLeft).toBe(REFUSAL_LIMIT - i);
      t += TICK;
    }
    // The Host's view of the other Guest is untouched.
    expect(snapOf(sim, t, 'b').refusalsLeft).toBe(REFUSAL_LIMIT);
    expect(snapOf(sim, t + TICK, 'h').refusalsLeft).toBeUndefined();
  });

  it(`after ${REFUSAL_LIMIT} in a row the next plate is forced: Space does nothing, eaten at the window end, count back to 0`, () => {
    const sim = setup();
    const t = refuseN(sim, T0, REFUSAL_LIMIT);
    let forcedSnap: ReturnType<typeof snapOf> | undefined;
    const r = plate(sim, t, true, (now) => {
      if (now === t + 2 * TICK) forcedSnap = snapOf(sim, now); // a look mid-window
    });
    const offered = all(r.events, 'plateOffered');
    expect(offered).toHaveLength(1);
    expect(offered[0]!.forced).toBe(true);
    expect(forcedSnap?.anim).toBe('offered');
    expect(forcedSnap?.forced).toBe(true);
    expect(forcedSnap?.refusals ?? 0).toBe(0); // the presses were dropped
    expect(all(r.events, 'plateRefused')).toHaveLength(0);
    expect(all(r.events, 'plateAccepted')).toHaveLength(1);
    expect(guestOf(sim).fullness).toBe(1);
    expect(guestOf(sim).refusedInRow).toBe(0);
    expect(sim.counts.forcedPlates).toBe(1);
    // The count is back: the next plate can be refused again.
    const next = plate(sim, r.t + GAP, true);
    expect(all(next.events, 'plateOffered')[0]!.forced).toBe(false);
    expect(all(next.events, 'plateRefused')).toHaveLength(1);
  });

  it('eating any plate (not only a forced one) resets the count', () => {
    const sim = setup();
    let t = refuseN(sim, T0, REFUSAL_LIMIT - 1);
    expect(guestOf(sim).refusedInRow).toBe(REFUSAL_LIMIT - 1);
    const eaten = plate(sim, t, false);
    expect(all(eaten.events, 'plateOffered')[0]!.forced).toBe(false);
    expect(all(eaten.events, 'plateAccepted')).toHaveLength(1);
    expect(guestOf(sim).refusedInRow).toBe(0);
    t = refuseN(sim, eaten.t + GAP, REFUSAL_LIMIT); // the full limit again before a forced one
    expect(all(plate(sim, t, true).events, 'plateOffered')[0]!.forced).toBe(true);
  });

  it("a friend's compliment rescues a forced plate, and the count stays: the next plate is forced too", () => {
    const sim = setup();
    const t = refuseN(sim, T0, REFUSAL_LIMIT);
    const b = sim.avatars.get('b')!;
    b.input = { ...b.input, seq: b.input.seq + 1, actions: ACTION.compliment };
    const r = plate(sim, t, true);
    b.input = { ...b.input, seq: b.input.seq + 1, actions: 0 };
    expect(all(r.events, 'plateOffered')[0]!.forced).toBe(true);
    expect(COMPLIMENT_HOLD_MS).toBeLessThan(WINDOW); // so the rescue lands inside the window
    expect(all(r.events, 'compliment')[0]?.rescuedGuestId).toBe('a');
    expect(all(r.events, 'plateAccepted')).toHaveLength(0);
    expect(guestOf(sim).fullness).toBe(0);
    expect(guestOf(sim).refusedInRow).toBe(REFUSAL_LIMIT);
    // After the Host's Flattered spell and the immunity: the next plate is forced as well.
    const again = plate(sim, r.t + COMPLIMENT_COOLDOWN_MS, true);
    expect(all(again.events, 'plateOffered')[0]!.forced).toBe(true);
    expect(all(again.events, 'plateAccepted')).toHaveLength(1);
    expect(guestOf(sim).refusedInRow).toBe(0);
    expect(sim.counts.forcedPlates).toBe(2);
  });

  it('dropping out and coming back keeps the count', () => {
    const sim = setup();
    let t = refuseN(sim, T0, REFUSAL_LIMIT);
    markAway(sim, 'a', t);
    t = (() => { let n = t; for (const end = t + 5000; n < end; n += TICK) stepSim(sim, n); return n; })();
    markBack(sim, 'a', t);
    expect(guestOf(sim).refusedInRow).toBe(REFUSAL_LIMIT);
    expect(snapOf(sim, t).refusalsLeft).toBe(0);
    expect(all(plate(sim, t + TICK, true).events, 'plateOffered')[0]!.forced).toBe(true);
  });

  it('every round starts at 0', () => {
    const sim = setup();
    refuseN(sim, T0, REFUSAL_LIMIT);
    const next = createSim(['h', 'a', 'b'], 'h', 2);
    startClock(next, T0, 180_000);
    expect(next.avatars.get('a')!.guest!.refusedInRow).toBe(0);
    expect(snapOf(next, T0).refusalsLeft).toBe(REFUSAL_LIMIT);
    expect(next.counts.forcedPlates).toBe(0);
  });
});
