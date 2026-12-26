// FR-38 "We were just about to cut the watermelon!": the pure rules.
import { describe, expect, it } from 'vitest';
import {
  HOUSE_MAP,
  WATERMELON_EAT_MS,
  WATERMELON_LATE_MS,
  WATERMELON_RANGE_M,
  canCutWatermelon,
  nearTable,
  stepGoodbye,
  stepSlice,
  watermelonTable,
  type SliceInput,
} from '../src';

const END = 200_000;

describe('canCutWatermelon', () => {
  const base = { used: false, flattered: false, endsAt: END };
  it('works once per round', () => {
    expect(canCutWatermelon({ ...base, now: 0 })).toBe(true);
    expect(canCutWatermelon({ ...base, used: true, now: 0 })).toBe(false);
  });
  it('is blocked while Flattered', () => {
    expect(canCutWatermelon({ ...base, flattered: true, now: 0 })).toBe(false);
  });
  it('is too late with exactly 30 s left, fine 1 ms before', () => {
    expect(canCutWatermelon({ ...base, now: END - WATERMELON_LATE_MS })).toBe(false);
    expect(canCutWatermelon({ ...base, now: END - WATERMELON_LATE_MS - 1 })).toBe(true);
    expect(canCutWatermelon({ ...base, now: END - 1000 })).toBe(false);
  });
});

describe('the table', () => {
  const t = watermelonTable(HOUSE_MAP);
  it('is the living-room coffee table', () => {
    const room = HOUSE_MAP.rooms.find((r) => r.name === 'living')!;
    expect(t.x >= room.x && t.y >= room.y && t.x + t.w <= room.x + room.w && t.y + t.h <= room.y + room.h).toBe(true);
  });
  it('is in reach up to 1.2 m from its edge, not 1.21 m', () => {
    const y = t.y + t.h / 2;
    expect(nearTable({ x: t.x + t.w + WATERMELON_RANGE_M - 1e-9, y }, t)).toBe(true); // 1.2 m (minus float noise)
    expect(nearTable({ x: t.x + t.w + WATERMELON_RANGE_M + 0.01, y }, t)).toBe(false);
  });
  it('throws for a map without one', () => {
    expect(() => watermelonTable({ walls: [] })).toThrow();
  });
});

describe('stepSlice', () => {
  const ok: SliceInput = { now: 1000, using: true, moving: false, inReach: true, owes: true, itemInReach: false };
  it('eats after 1 s held, not before', () => {
    let r = stepSlice(null, ok);
    expect(r.hold).toEqual({ since: 1000 });
    r = stepSlice(r.hold, { ...ok, now: 1000 + WATERMELON_EAT_MS - 1 });
    expect(r.eaten).toBe(false);
    r = stepSlice(r.hold, { ...ok, now: 1000 + WATERMELON_EAT_MS });
    expect(r).toEqual({ hold: null, eaten: true });
  });
  it('starts over on moving, letting go or leaving the table', () => {
    const h = stepSlice(null, ok).hold;
    expect(stepSlice(h, { ...ok, moving: true }).hold).toBeNull();
    expect(stepSlice(h, { ...ok, using: false }).hold).toBeNull();
    expect(stepSlice(h, { ...ok, inReach: false }).hold).toBeNull();
  });
  it('does nothing for a Guest who owes no slice', () => {
    expect(stepSlice(null, { ...ok, owes: false })).toEqual({ hold: null, eaten: false });
  });
  it('lets an own item in reach go first', () => {
    expect(stepSlice(null, { ...ok, itemInReach: true }).hold).toBeNull();
  });
});

describe('goodbye while owing a slice', () => {
  const door = { now: 0, using: true, pressed: true, moving: false, atDoor: true, missing: [] as never[], locked: false };
  it('is blocked, with "But the watermelon…!" once per press', () => {
    const r = stepGoodbye(null, { ...door, owesSlice: true });
    expect(r).toEqual({ hold: null, escaped: false, missingBubble: null, teaBubble: false, watermelonBubble: true });
    expect(stepGoodbye(null, { ...door, pressed: false, owesSlice: true }).watermelonBubble).toBe(false);
  });
  it('resets a goodbye in progress', () => {
    const h = stepGoodbye(null, door).hold;
    expect(h).not.toBeNull();
    expect(stepGoodbye(h, { ...door, pressed: false, now: 500, owesSlice: true }).hold).toBeNull();
  });
  it('a missing item wins over the slice; the slice wins over the tea', () => {
    const r = stepGoodbye(null, { ...door, missing: ['shoes'], owesSlice: true, locked: true });
    expect(r.missingBubble).toEqual(['shoes']);
    expect(r.watermelonBubble).toBe(false);
    const s = stepGoodbye(null, { ...door, owesSlice: true, locked: true });
    expect(s.watermelonBubble).toBe(true);
    expect(s.teaBubble).toBe(false);
  });
});
