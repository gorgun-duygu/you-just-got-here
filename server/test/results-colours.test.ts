// FR-15: a Guest who drops out for good keeps their nickname and colour on the results screen.
import { describe, expect, it } from 'vitest';
import { RoomStore, rememberRoundPlayers, roundPlayerOf } from '../src/rooms/RoomStore';
import { createSim, roundSummary, startClock } from '../src/game/RoundSim';

describe('results keep a removed Guest\'s colour', () => {
  it('uses the nickname and colour from the round start', () => {
    const store = new RoomStore();
    const room = store.create();
    const host = store.addPlayer(room, 's1', 'Zeynep');
    const ali = store.addPlayer(room, 's2', 'Ali');
    const elif = store.addPlayer(room, 's3', 'Elif');
    rememberRoundPlayers(room);
    const sim = createSim([host.id, ali.id, elif.id], host.id, 1);
    startClock(sim, 0, 180_000);
    room.sim = sim;

    // Elif drops out for good (FR-17): out of the room and the round.
    store.removePlayer(room, elif.id);
    expect(room.players.some((p) => p.id === elif.id)).toBe(false);

    const end = roundSummary(sim, { winner: 'none', reason: 'tooFewGuests' }, host.id, (id) => roundPlayerOf(room, id));
    const row = end.guests.find((g) => g.id === elif.id);
    expect(row).toMatchObject({ nickname: 'Elif', colorIndex: elif.colorIndex });
    expect(end.guests.find((g) => g.id === ali.id)?.colorIndex).toBe(ali.colorIndex);
    expect(new Set(end.guests.map((g) => g.colorIndex)).size).toBe(2); // two different colours
  });
});
