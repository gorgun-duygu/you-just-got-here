import { describe, expect, it } from 'vitest';
import { MAX_ROOMS_DEFAULT, ROOM_IDLE_CLOSE_MS, ROOM_IDLE_WARN_MS, canCreateRoom, idleClosesInMs, idleStep, maxRoomsFrom } from '../src';

describe('maxRoomsFrom', () => {
  it('takes a whole number ≥ 1', () => {
    expect(maxRoomsFrom('35')).toBe(35);
    expect(maxRoomsFrom(' 4 ')).toBe(4);
  });
  it('falls back to the default for anything else', () => {
    for (const raw of [undefined, '', '0', '-3', '2.5', 'many', 'Infinity']) expect(maxRoomsFrom(raw)).toBe(MAX_ROOMS_DEFAULT);
  });
});

describe('canCreateRoom', () => {
  it('refuses only at the limit', () => {
    expect(canCreateRoom(19, 20)).toBe(true);
    expect(canCreateRoom(20, 20)).toBe(false);
    expect(canCreateRoom(25, 20)).toBe(false);
  });
});

describe('idleStep (rooms nobody touches)', () => {
  const t0 = 1_000_000;
  it('nothing before the warning', () => {
    expect(idleStep(t0, false, t0 + ROOM_IDLE_CLOSE_MS - ROOM_IDLE_WARN_MS - 1)).toBeNull();
  });
  it('warns once, ROOM_IDLE_WARN_MS before closing', () => {
    expect(idleStep(t0, false, t0 + ROOM_IDLE_CLOSE_MS - ROOM_IDLE_WARN_MS)).toBe('warn');
    expect(idleStep(t0, true, t0 + ROOM_IDLE_CLOSE_MS - 1)).toBeNull();
  });
  it('closes after ROOM_IDLE_CLOSE_MS, warned or not', () => {
    expect(idleStep(t0, true, t0 + ROOM_IDLE_CLOSE_MS)).toBe('close');
    expect(idleStep(t0, false, t0 + ROOM_IDLE_CLOSE_MS + 5)).toBe('close');
  });
  it('a press resets it (new lastActivity)', () => {
    const later = t0 + ROOM_IDLE_CLOSE_MS - 1000;
    expect(idleStep(later, false, later + 60_000)).toBeNull();
  });
  it('counts down the time left', () => {
    expect(idleClosesInMs(t0, t0 + ROOM_IDLE_CLOSE_MS - ROOM_IDLE_WARN_MS)).toBe(ROOM_IDLE_WARN_MS);
    expect(idleClosesInMs(t0, t0 + ROOM_IDLE_CLOSE_MS + 9)).toBe(0);
  });
});
