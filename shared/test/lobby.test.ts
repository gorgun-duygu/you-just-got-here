import { describe, expect, it } from 'vitest';
import {
  againError,
  startError,
  inviteCode,
  peekRoom,
  MAX_PLAYERS,
  MIN_PLAYERS,
  ROOM_CODE_ALPHABET,
  canStart,
  generateRoomCode,
  initialOf,
  nextCreatorId,
  normalizeRoomCode,
  pickColorIndex,
  sanitizeNickname,
  uniqueNickname,
} from '../src';

describe('sanitizeNickname', () => {
  it('trims and collapses whitespace', () => {
    expect(sanitizeNickname('  Elif   K  ')).toBe('Elif K');
  });
  it('strips HTML', () => {
    expect(sanitizeNickname('<b>Ali</b>')).toBe('Ali');
    expect(sanitizeNickname('<script>alert(1)</script>Bo')).toBe('alert(1)Bo');
    expect(sanitizeNickname('a<>"&b')).toBe('ab');
  });
  it('enforces 2–16 characters', () => {
    expect(sanitizeNickname('A')).toBeNull();
    expect(sanitizeNickname('Al')).toBe('Al');
    expect(sanitizeNickname('x'.repeat(16))).toBe('x'.repeat(16));
    expect(sanitizeNickname('x'.repeat(17))).toBeNull();
    expect(sanitizeNickname('   ')).toBeNull();
    expect(sanitizeNickname('<i></i>')).toBeNull();
  });
  it('keeps non-ASCII letters', () => {
    expect(sanitizeNickname('Çağrı')).toBe('Çağrı');
  });
  it('rejects non-strings', () => {
    expect(sanitizeNickname(42)).toBeNull();
    expect(sanitizeNickname(undefined)).toBeNull();
  });
});

describe('uniqueNickname', () => {
  it('keeps a free name', () => {
    expect(uniqueNickname('Ali', ['Elif'])).toBe('Ali');
  });
  it('adds a number suffix, case-insensitively', () => {
    expect(uniqueNickname('Ali', ['ali'])).toBe('Ali2');
    expect(uniqueNickname('Ali', ['Ali', 'Ali2'])).toBe('Ali3');
  });
  it('stays within 16 characters', () => {
    const long = 'x'.repeat(16);
    const result = uniqueNickname(long, [long]);
    expect(result).toBe('x'.repeat(15) + '2');
    expect(result.length).toBe(16);
  });
});

describe('normalizeRoomCode', () => {
  it('is case-insensitive and trims', () => {
    expect(normalizeRoomCode(' abcd ')).toBe('ABCD');
  });
  it('rejects wrong length or letters outside the alphabet', () => {
    expect(normalizeRoomCode('ABC')).toBeNull();
    expect(normalizeRoomCode('ABCDE')).toBeNull();
    expect(normalizeRoomCode('ABIO')).toBeNull();
    expect(normalizeRoomCode('AB1D')).toBeNull();
    expect(normalizeRoomCode(null)).toBeNull();
  });
});

describe('generateRoomCode', () => {
  it('makes 4 letters from the alphabet', () => {
    const code = generateRoomCode(() => false);
    expect(code).toMatch(new RegExp(`^[${ROOM_CODE_ALPHABET}]{4}$`));
  });
  it('retries on collision', () => {
    // rng yields AAAA first, then BBBB.
    const seq = [0, 0, 0, 0, 1 / 24, 1 / 24, 1 / 24, 1 / 24];
    let i = 0;
    const rng = () => seq[i++] ?? 0;
    expect(generateRoomCode((c) => c === 'AAAA', rng)).toBe('BBBB');
  });
});

describe('pickColorIndex', () => {
  it('picks the lowest free index', () => {
    expect(pickColorIndex([])).toBe(0);
    expect(pickColorIndex([0, 1, 3])).toBe(2);
  });
});

describe('nextCreatorId', () => {
  it('passes to the next player in join order', () => {
    expect(nextCreatorId(['a', 'b', 'c'], 'a')).toBe('b');
    expect(nextCreatorId(['a', 'b', 'c'], 'b')).toBe('c');
  });
  it('wraps around', () => {
    expect(nextCreatorId(['a', 'b', 'c'], 'c')).toBe('a');
  });
  it('returns null when nobody is left', () => {
    expect(nextCreatorId(['a'], 'a')).toBeNull();
  });
});

describe('canStart', () => {
  const players = (n: number, ready: boolean) =>
    Array.from({ length: n }, (_, i) => ({ id: `p${i}`, isReady: i === 0 ? false : ready }));

  it('needs at least minPlayers', () => {
    expect(MIN_PLAYERS).toBe(3); // 1 Host + 2 Guests
    expect(canStart(players(2, true), 'p0', MIN_PLAYERS)).toEqual({ ok: false, reason: 'tooFew' });
  });
  it('needs every non-creator Ready (the creator need not be)', () => {
    expect(canStart(players(3, false), 'p0', MIN_PLAYERS)).toEqual({ ok: false, reason: 'notReady' });
    expect(canStart(players(3, true), 'p0', MIN_PLAYERS)).toEqual({ ok: true });
    expect(canStart(players(MAX_PLAYERS, true), 'p0', MIN_PLAYERS)).toEqual({ ok: true });
  });
  it('rejects more than MAX_PLAYERS', () => {
    expect(canStart(players(MAX_PLAYERS + 1, true), 'p0', MIN_PLAYERS)).toEqual({
      ok: false,
      reason: 'tooMany',
    });
  });
  it('honours a lowered dev minimum', () => {
    expect(canStart(players(1, true), 'p0', 1)).toEqual({ ok: true });
  });
});

describe('initialOf', () => {
  it('uppercases the first letter', () => {
    expect(initialOf('elif')).toBe('E');
    expect(initialOf('çağrı')).toBe('Ç');
  });
});

describe('inviteCode (invite link)', () => {
  it('reads ?room= and uppercases it', () => {
    expect(inviteCode('?room=abcd')).toBe('ABCD');
    expect(inviteCode('?x=1&room=QWER')).toBe('QWER');
  });
  it('ignores a missing, short or junk code', () => {
    expect(inviteCode('')).toBeNull();
    expect(inviteCode('?room=ABC')).toBeNull();
    expect(inviteCode('?room=AB1D')).toBeNull();
    expect(inviteCode('?room=<script>')).toBeNull();
  });
});

describe('peekRoom (invite link)', () => {
  const players = (n: number) => Array.from({ length: n }, (_, i) => ({ token: 'tok' + i, nickname: 'P' + i }));
  it('gone / open / full / playing', () => {
    expect(peekRoom(undefined).status).toBe('gone');
    expect(peekRoom({ phase: 'lobby', players: players(3) }).status).toBe('open');
    expect(peekRoom({ phase: 'lobby', players: players(MAX_PLAYERS) }).status).toBe('full');
    expect(peekRoom({ phase: 'playing', players: players(3) }).status).toBe('playing');
    expect(peekRoom({ phase: 'results', players: players(3) }).status).toBe('playing');
  });
  it('a saved token that still holds a place wins over full and playing, with its nickname', () => {
    expect(peekRoom({ phase: 'playing', players: players(MAX_PLAYERS) }, 'tok2')).toEqual({ status: 'returning', nickname: 'P2' });
    expect(peekRoom({ phase: 'lobby', players: players(MAX_PLAYERS) }, 'tok0')).toEqual({ status: 'returning', nickname: 'P0' });
  });
  it('an unknown token changes nothing', () => {
    expect(peekRoom({ phase: 'playing', players: players(3) }, 'nope').status).toBe('playing');
  });
});

describe('start errors', () => {
  const players = (n: number, ready: boolean) =>
    Array.from({ length: n }, (_, i) => ({ id: `p${i}`, isReady: i === 0 ? false : ready }));
  it('too few players says so, not "not ready"', () => {
    expect(startError(canStart(players(2, true), 'p0', MIN_PLAYERS))).toBe('TOO_FEW_PLAYERS');
    expect(startError(canStart(players(3, false), 'p0', MIN_PLAYERS))).toBe('CANNOT_START');
    expect(startError(canStart(players(3, true), 'p0', MIN_PLAYERS))).toBeNull();
  });
  it('"One more round!" with too few players left → TOO_FEW_PLAYERS', () => {
    expect(againError(2, MIN_PLAYERS)).toBe('TOO_FEW_PLAYERS');
    expect(againError(3, MIN_PLAYERS)).toBeNull();
  });
});
