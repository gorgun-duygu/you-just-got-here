// The load-test guard, closing one room, and the status line (counts only).
import { describe, expect, it } from 'vitest';
import { LOAD_TEST_APP } from '@yjgh/shared';
import { keyMatches, loadTestMode } from '../src/loadTest';
import { RoomStore } from '../src/rooms/RoomStore';
import { CpuWindow, TickWindow, formatStatus } from '../src/status';

const KEY = 'k'.repeat(40);

describe('load-test guard', () => {
  it('off when nothing is set, wherever it runs', () => {
    expect(loadTestMode({})).toEqual({ enabled: false });
    expect(loadTestMode({ FLY_APP_NAME: 'you-just-got-here' })).toEqual({ enabled: false });
  });
  it('refuses on the live app, and on any other Fly app but the test app', () => {
    expect(() => loadTestMode({ FLY_APP_NAME: 'you-just-got-here', LOAD_TEST: '1', LOAD_TEST_KEY: KEY })).toThrow(/only allowed/);
    expect(() => loadTestMode({ FLY_APP_NAME: 'you-just-got-here', LOAD_TEST_KEY: KEY })).toThrow(/only allowed/);
    expect(() => loadTestMode({ FLY_APP_NAME: 'something-else', LOAD_TEST: '1', LOAD_TEST_KEY: KEY })).toThrow(/only allowed/);
    expect(() => loadTestMode({ FLY_APP_NAME: `${LOAD_TEST_APP}-2`, LOAD_TEST: '1', LOAD_TEST_KEY: KEY })).toThrow(/only allowed/);
  });
  it('on the test app it needs LOAD_TEST=1 and a long key', () => {
    expect(loadTestMode({ FLY_APP_NAME: LOAD_TEST_APP, LOAD_TEST: '1', LOAD_TEST_KEY: KEY })).toEqual({ enabled: true, key: KEY });
    expect(() => loadTestMode({ FLY_APP_NAME: LOAD_TEST_APP, LOAD_TEST: '1' })).toThrow(/at least/);
    expect(() => loadTestMode({ FLY_APP_NAME: LOAD_TEST_APP, LOAD_TEST: '1', LOAD_TEST_KEY: 'short' })).toThrow(/at least/);
    expect(() => loadTestMode({ FLY_APP_NAME: LOAD_TEST_APP, LOAD_TEST_KEY: KEY })).toThrow(/without LOAD_TEST=1/);
  });
  it('off Fly (this PC) it runs, with or without a key', () => {
    expect(loadTestMode({ LOAD_TEST: '1' })).toEqual({ enabled: true, key: null });
  });
  it('the key must match exactly', () => {
    const mode = loadTestMode({ FLY_APP_NAME: LOAD_TEST_APP, LOAD_TEST: '1', LOAD_TEST_KEY: KEY });
    expect(keyMatches(mode, KEY)).toBe(true);
    expect(keyMatches(mode, `${KEY}x`)).toBe(false);
    expect(keyMatches(mode, undefined)).toBe(false);
    expect(keyMatches({ enabled: false }, KEY)).toBe(false);
    expect(keyMatches({ enabled: true, key: null }, '')).toBe(false);
  });
});

describe('RoomStore: open rooms and closing one', () => {
  it('counts only rooms with players, and close() forgets the room and its timers', () => {
    const store = new RoomStore();
    const a = store.create(), b = store.create();
    store.addPlayer(a, 's1', 'Ayla');
    store.addPlayer(a, 's2', 'Mert');
    expect(store.openRooms).toBe(1);
    expect(store.players).toBe(2);
    let fired = false;
    a.countdownTimer = setTimeout(() => { fired = true; }, 5);
    a.players[0]!.awayTimer = setTimeout(() => { fired = true; }, 5);
    store.close(a);
    expect(store.get(a.code)).toBeUndefined();
    expect(store.get(b.code)).toBe(b);
    expect(store.openRooms).toBe(0);
    return new Promise<void>((done) => setTimeout(() => { expect(fired).toBe(false); done(); }, 20));
  });
});

describe('status line', () => {
  it('has counts and times, nothing personal', () => {
    const t = new TickWindow();
    t.tick(1, null);
    t.tick(3, 50);
    t.tick(2, 120); // late
    const line = formatStatus({ rooms: 2, players: 9, sockets: 11 }, t.take(), new CpuWindow().take());
    expect(line).toMatch(/^\[load\] rooms 2, players 9, sockets 11; round ticks 3: avg 2 \/ p95 3 \/ worst 3 ms, late 1 \(50%\); cpu /);
    expect(t.take().ticks).toBe(0); // take() starts a new window
  });
});
