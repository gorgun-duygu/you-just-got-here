// FR-19 rescue, at the level of the server's round simulation: a compliment that lands while the
// Host's plate offer on another Guest is open cancels it (no fullness, counted as a rescue); one
// that lands after the window has closed only flatters the Host.
import { describe, expect, it } from 'vitest';
import {
  ACTION,
  COMPLIMENT_HOLD_MS,
  REFUSAL_IMMUNITY_MS,
  REFUSAL_WINDOW_MS,
  TICK_HZ,
  offersBalance,
} from '@yjgh/shared';
import { createSim, drainEvents, roundSummary, startClock, stepSim, type RoundSim, type SimEvents } from '../src/game/RoundSim';

const TICK = 1000 / TICK_HZ;
const T0 = 10_000;

/**
 * Host `h` faces east. Guest `a` stands 1 m east of her (in plate range and cone); Guest `b`
 * stands 1 m west of her facing east (in compliment reach, behind her, so never plated).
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

const holdF = (sim: RoundSim, id: string) => {
  const a = sim.avatars.get(id)!;
  a.input = { ...a.input, seq: a.input.seq + 1, actions: ACTION.compliment };
};
const pressPlate = (sim: RoundSim, now: number) => sim.avatars.get('h')!.pendingPresses.push({ at: now });

/** Steps every tick from `from` to `to` (inclusive), collecting the events. */
function run(sim: RoundSim, from: number, to: number, events: SimEvents[], each?: (now: number) => void): void {
  for (let now = from; now <= to; now += TICK) {
    each?.(now);
    stepSim(sim, now);
    events.push(drainEvents(sim));
  }
}
const all = <K extends keyof SimEvents>(events: SimEvents[], k: K): SimEvents[K][number][] =>
  events.flatMap((e) => e[k] as SimEvents[K][number][]);

describe('compliment rescue (FR-19)', () => {
  it('a compliment that lands while the plate is open: no fullness, a rescue for both stats', () => {
    const sim = setup();
    const events: SimEvents[] = [];
    pressPlate(sim, T0);
    holdF(sim, 'b');
    run(sim, T0, T0 + COMPLIMENT_HOLD_MS, events); // the hold completes 1.0 s in; the window is 1.5 s

    const offered = all(events, 'plateOffered');
    const compliments = all(events, 'compliment');
    expect(offered).toHaveLength(1);
    expect(offered[0]!.guestId).toBe('a');
    expect(compliments).toHaveLength(1);
    expect(compliments[0]).toMatchObject({ guestId: 'b', rescuedGuestId: 'a', offerId: offered[0]!.offerId });

    const a = sim.avatars.get('a')!.guest!;
    expect(a.offer).toBeNull();
    expect(a.immuneUntil).toBe(T0 + COMPLIMENT_HOLD_MS + REFUSAL_IMMUNITY_MS);
    expect(sim.avatars.get('h')!.host!.flatteredUntil).toBeGreaterThan(T0 + COMPLIMENT_HOLD_MS);

    // Well past where the window would have closed: still nothing eaten.
    sim.avatars.get('b')!.input.actions = 0;
    run(sim, T0 + COMPLIMENT_HOLD_MS + TICK, T0 + REFUSAL_WINDOW_MS + 1000, events);
    expect(all(events, 'plateAccepted')).toHaveLength(0);
    expect(all(events, 'plateRefused')).toHaveLength(0);
    expect(a.fullness).toBe(0);
    expect(a.eatingUntil).toBe(0);

    const end = roundSummary(sim, { winner: 'host', reason: 'timeout' }, 'h', (id) => ({ nickname: id, colorIndex: 0 }));
    const ra = end.guests.find((g) => g.id === 'a')!;
    const rb = end.guests.find((g) => g.id === 'b')!;
    expect(ra).toMatchObject({ offers: 1, platesAccepted: 0, platesRefused: 0, platesRescued: 1, rescues: 0 });
    expect(rb).toMatchObject({ offers: 0, compliments: 1, rescues: 1 });
    expect(end.guests.every(offersBalance)).toBe(true);
    expect(end.bestFriend).toEqual({ id: 'b', rescues: 1 });
  });

  it('a compliment that finishes after the plate window closed flatters the Host but rescues nobody', () => {
    const sim = setup();
    const events: SimEvents[] = [];
    pressPlate(sim, T0);
    const closes = T0 + REFUSAL_WINDOW_MS; // no RTT measured: the plain 1.5 s window
    // B only starts holding F once the window has closed, so the hold finishes 1.0 s after it.
    run(sim, T0, closes + TICK + COMPLIMENT_HOLD_MS, events, (now) => { if (now === closes + TICK) holdF(sim, 'b'); });

    const accepted = all(events, 'plateAccepted');
    const compliments = all(events, 'compliment');
    expect(accepted).toHaveLength(1);
    expect(accepted[0]!.guestId).toBe('a');
    expect(compliments).toHaveLength(1);
    expect(compliments[0]).toMatchObject({ guestId: 'b', rescuedGuestId: null, offerId: null });
    expect(sim.avatars.get('h')!.host!.flatteredUntil).toBeGreaterThan(closes + TICK + COMPLIMENT_HOLD_MS);
    expect(sim.avatars.get('a')!.guest!.fullness).toBe(1);

    const end = roundSummary(sim, { winner: 'host', reason: 'timeout' }, 'h', (id) => ({ nickname: id, colorIndex: 0 }));
    const ra = end.guests.find((g) => g.id === 'a')!;
    const rb = end.guests.find((g) => g.id === 'b')!;
    expect(ra).toMatchObject({ offers: 1, platesAccepted: 1, platesRescued: 0 });
    expect(rb).toMatchObject({ compliments: 1, rescues: 0 });
    expect(end.guests.every(offersBalance)).toBe(true);
    expect(end.bestFriend).toBeNull();
  });

  it('a compliment that finishes on the very tick the window closes still rescues (Guest actions run before offers are decided)', () => {
    const sim = setup();
    const events: SimEvents[] = [];
    pressPlate(sim, T0);
    const closes = T0 + REFUSAL_WINDOW_MS;
    run(sim, T0, closes, events, (now) => { if (now === closes - COMPLIMENT_HOLD_MS) holdF(sim, 'b'); });

    expect(all(events, 'compliment')[0]).toMatchObject({ guestId: 'b', rescuedGuestId: 'a' });
    expect(all(events, 'plateAccepted')).toHaveLength(0);
    expect(sim.avatars.get('a')!.guest!.fullness).toBe(0);
  });
});
