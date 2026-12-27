import { describe, expect, it } from 'vitest';
import {
  TELEMETRY_KEEP_DAYS,
  TELEMETRY_KEYS,
  dropOld,
  roundTelemetry,
  type GuestResult,
  type RoundEndMsg,
} from '../src';

const guest = (id: string, nickname: string, o: Partial<GuestResult> = {}): GuestResult => ({
  id, nickname, colorIndex: 0, escapedAtMs: null, offers: 0, platesAccepted: 0, platesRefused: 0, platesRescued: 0,
  compliments: 0, rescues: 0, noThankYous: 0, ...o,
});

const end: RoundEndMsg = {
  winner: 'guests',
  reason: 'escapes',
  roundNo: 2,
  hostId: 'host-uuid-1',
  guests: [
    guest('guest-uuid-a', 'Ayşe', { escapedAtMs: 61_000, offers: 3, platesAccepted: 1, platesRefused: 1, platesRescued: 1, noThankYous: 3 }),
    guest('guest-uuid-b', 'Bora', { escapedAtMs: 70_000, compliments: 1, rescues: 1 }),
    guest('guest-uuid-c', 'Cem', { offers: 1, platesAccepted: 1 }),
  ],
  mostPolite: { id: 'guest-uuid-a', noThankYous: 3 },
  bestFriend: { id: 'guest-uuid-b', rescues: 1 },
  resultsMinMs: 5000,
};
const input = {
  roomId: 'room-uuid-9',
  playedMs: 72_349,
  counts: { teaUses: 2, stareUses: 3, stareFreezes: 4, watermelonUses: 1, forcedPlates: 2 },
  rttsMs: [40, 61, 80],
  worstRttMs: 212.4,
  lateSnapshotPct: 1.25,
  now: Date.UTC(2026, 11, 19, 12, 0, 0),
};

describe('roundTelemetry', () => {
  const line = roundTelemetry(end, input);

  it('has exactly the §13 round_ended keys', () => {
    expect(Object.keys(line).sort()).toEqual([...TELEMETRY_KEYS].sort());
  });

  it('sums the round over the Guests', () => {
    expect(line).toEqual({
      ts: '2026-12-19T12:00:00.000Z',
      roomId: 'room-uuid-9',
      roundNo: 2,
      winner: 'guests',
      reason: 'escapes',
      durationS: 72.3,
      guestsAtStart: 3,
      escapes: 2,
      offers: 4,
      platesAccepted: 2,
      refusals: 1,
      teaUses: 2,
      stareUses: 3,
      stareFreezes: 4,
      compliments: 1,
      rescues: 1,
      watermelonUses: 1,
      forcedPlates: 2,
      avgRttMs: 60,
      worstRttMs: 212,
      lateSnapshotPct: 1.3,
    });
  });

  it('carries no nickname or player id', () => {
    const text = JSON.stringify(line);
    for (const s of ['Ayşe', 'Bora', 'Cem', 'guest-uuid', 'host-uuid']) expect(text).not.toContain(s);
  });

  it('writes a void round (FR-17) as winner "void" with its reason', () => {
    const v = roundTelemetry({ ...end, winner: 'none', reason: 'hostLeft' }, { ...input, playedMs: 0, rttsMs: [], worstRttMs: null, lateSnapshotPct: null });
    expect(v).toMatchObject({ winner: 'void', reason: 'hostLeft', durationS: 0, avgRttMs: null, worstRttMs: null, lateSnapshotPct: null });
  });
});

describe('dropOld', () => {
  const now = Date.UTC(2027, 2, 31);
  const day = 24 * 60 * 60_000;
  const at = (ms: number) => JSON.stringify({ ts: new Date(ms).toISOString(), roundNo: 1 });

  it(`keeps ${TELEMETRY_KEEP_DAYS} days, drops older lines`, () => {
    const keep = [at(now), at(now - TELEMETRY_KEEP_DAYS * day)];
    const old = at(now - TELEMETRY_KEEP_DAYS * day - 1);
    expect(dropOld([old, ...keep], now)).toEqual(keep);
  });

  it('drops unreadable lines and lines without a time', () => {
    expect(dropOld(['', 'not json', '{"roundNo":1}', '{"ts":"yesterday-ish"}'], now)).toEqual([]);
  });
});
