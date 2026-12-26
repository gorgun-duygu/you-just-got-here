import { describe, expect, it } from 'vitest';
import { KICK_BAN_MS, banMinutesLeft, banUntil, isBanned, kickRefusal, peekRoom, pruneBans } from '../src';

const room = (phase: 'lobby' | 'countdown' | 'playing' | 'results' = 'lobby') => ({
  phase,
  creatorId: 'c',
  players: [{ id: 'c' }, { id: 'b' }, { id: 'd' }],
});

describe('kickRefusal (lobby only, the creator only)', () => {
  it('lets the creator remove another player in the lobby', () => {
    expect(kickRefusal(room(), 'c', 'b')).toBeNull();
  });
  it('refuses anyone but the creator', () => {
    expect(kickRefusal(room(), 'b', 'd')).toBe('NOT_CREATOR');
  });
  it('refuses outside the lobby', () => {
    for (const p of ['countdown', 'playing', 'results'] as const) expect(kickRefusal(room(p), 'c', 'b')).toBe('NOT_IN_LOBBY');
  });
  it('refuses the creator removing themselves, and players who are gone', () => {
    expect(kickRefusal(room(), 'c', 'c')).toBe('SELF');
    expect(kickRefusal(room(), 'c', 'zz')).toBe('NO_SUCH_PLAYER');
  });
});

describe('kick ban: 10 minutes', () => {
  it('lasts exactly KICK_BAN_MS', () => {
    const until = banUntil(1000);
    expect(KICK_BAN_MS).toBe(10 * 60_000);
    expect(isBanned(until, 1000)).toBe(true);
    expect(isBanned(until, 1000 + KICK_BAN_MS - 1)).toBe(true);
    expect(isBanned(until, 1000 + KICK_BAN_MS)).toBe(false);
    expect(isBanned(undefined, 0)).toBe(false);
  });
  it('counts whole minutes left, rounded up, at least 1', () => {
    const until = banUntil(0);
    expect(banMinutesLeft(until, 0)).toBe(10);
    expect(banMinutesLeft(until, 60_001)).toBe(9);
    expect(banMinutesLeft(until, KICK_BAN_MS - 1)).toBe(1);
  });
  it('drops ended bans', () => {
    const bans = new Map([['a', 100], ['b', 5000]]);
    pruneBans(bans, 100);
    expect([...bans.keys()]).toEqual(['b']);
  });
  it('the invite link says kicked for a banned token, and open again after the ban', () => {
    const r = { phase: 'lobby', players: [], bans: new Map([['tok', 5000]]) };
    expect(peekRoom(r, 'tok', 4999).status).toBe('kicked');
    expect(peekRoom(r, 'tok', 5000).status).toBe('open');
    expect(peekRoom(r, 'other', 0).status).toBe('open');
  });
});
