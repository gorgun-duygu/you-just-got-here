// The snapshot wire format (Day 8 part 2b). The game code keeps using the readable `Snapshot`; only
// the network sees this. Per room, one `SnapshotEncoder` turns each snapshot into a `WireSnapshot`:
// - full ("f"): everything, as short keys. The first one, after a phase change, every
//   SNAPSHOT_KEYFRAME_EVERY snapshots, and for anyone who joins, comes back or missed one;
// - otherwise only what changed since the previous one. Ids (long UUIDs) travel once: avatars get a
//   small slot number, items are addressed by their place in the list.
// Positions travel as whole centimetres and facing as whole degrees.
// `SnapshotDecoder` on the other side rebuilds the same `Snapshot`, a new object every time (the
// client keeps a few for interpolation). A delta that doesn't follow the last one (`n` gap) is not
// applied: the decoder waits for a full state and says once that it should ask for one.
import { SNAPSHOT_KEYFRAME_EVERY, WIRE_DEG_PER_RAD, WIRE_POS_PER_M } from './constants';
import type { AvatarState, ItemState, Snapshot } from './types';

/** Short wire key for every avatar field. A new field must get one here, or this doesn't compile. */
const AVATAR_KEYS = {
  id: 'i',
  x: 'x',
  y: 'y',
  facing: 'f',
  anim: 'a',
  seat: 'st',
  refusals: 'r',
  refusalsLeft: 'rl',
  forced: 'fo',
  fullness: 'fu',
  plateReadyAt: 'pr',
  teaReadyAt: 'tr',
  stareReadyAt: 'sr',
  flatteredUntil: 'fl',
  complimentReadyAt: 'cr',
  complimentHoldMs: 'ch',
  owesSlice: 'os',
  sliceHoldMs: 'sh',
  watermelonUsed: 'wu',
  goodbyeHoldMs: 'gh',
  away: 'aw',
} as const satisfies Record<keyof AvatarState, string>;
const ITEM_KEYS = { id: 'i', ownerId: 'o', kind: 'k', x: 'x', y: 'y', carried: 'c' } as const satisfies Record<keyof ItemState, string>;

type Fields = Record<string, unknown>;
/** One avatar or item on the wire: its slot (avatars) or place in the list (items), and short-key fields. */
export interface WireEntry extends Fields {
  s: number;
  /** Fields that are gone since the previous snapshot (short keys). */
  '-'?: string[];
}

export interface WireSnapshot {
  /** Snapshot number in this room's stream (+1 each time). */
  n: number;
  /** Full state: the decoder starts again from this one. */
  f?: 1;
  /** Full: the tick. Delta: how many ticks since the previous one, when not 1. */
  k?: number;
  /** Full: server time (ms). Delta: ms since the previous one. */
  t: number;
  /** endsAt, when it changed (always in a full state). */
  e?: number;
  /** Avatars: all of them (full) or only those with a change. */
  a?: WireEntry[];
  /** Slots of the avatars that are gone. */
  g?: number[];
  /** Items: all (full) or only those with a change. */
  it?: WireEntry[];
  /** door.lockedUntil, when it changed. */
  dr?: number;
  /** escapes [count, guestsAtStart], when they changed. */
  es?: [number, number];
  /** watermelon.left, when it changed; null = no watermelon any more. */
  w?: number | null;
  /** Lobby: the quiet flag of this snapshot. */
  q?: 1;
}

// `|| 0`: JSON has no -0, so a rounded -0 must already be 0 here.
const toCm = (m: number) => Math.round(m * WIRE_POS_PER_M) || 0;
const fromCm = (cm: number) => cm / WIRE_POS_PER_M;
const toDeg = (rad: number) => Math.round(rad * WIRE_DEG_PER_RAD) || 0;
const fromDeg = (deg: number) => deg / WIRE_DEG_PER_RAD;

/** The snapshot exactly as the other side will see it (positions to cm, facing to degrees). */
export function quantizeSnapshot(snap: Snapshot): Snapshot {
  return {
    ...snap,
    avatars: snap.avatars.map((a) => ({ ...a, x: fromCm(toCm(a.x)), y: fromCm(toCm(a.y)), facing: fromDeg(toDeg(a.facing)) })),
    items: snap.items.map((i) => ({ ...i, x: fromCm(toCm(i.x)), y: fromCm(toCm(i.y)) })),
  };
}

// --- one object's fields --------------------------------------------------------------------------
function wireValue(key: string, v: unknown): unknown {
  if (key === 'x' || key === 'y') return toCm(v as number);
  if (key === 'facing') return toDeg(v as number);
  return v;
}
function gameValue(key: string, v: unknown): unknown {
  if (key === 'x' || key === 'y') return fromCm(v as number);
  if (key === 'facing') return fromDeg(v as number);
  return v;
}
const AVATAR_LONG = invert(AVATAR_KEYS);
const ITEM_LONG = invert(ITEM_KEYS);
function invert(keys: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(keys).map(([k, v]) => [v, k]));
}

/** Every field of `obj` (except those in `skip`), as short keys. */
function allFields(obj: object, keys: Record<string, string>, s: number, skip?: string): WireEntry {
  const out: WireEntry = { s };
  for (const [k, v] of Object.entries(obj)) if (k !== skip && v !== undefined) out[keys[k]!] = wireValue(k, v);
  return out;
}
/** The fields of `cur` that differ from `prev` (compared as they travel), and the ones gone. Null: no change. */
function changedFields(prev: object, cur: object, keys: Record<string, string>, s: number): WireEntry | null {
  let out: WireEntry | null = null;
  const p = prev as Fields, c = cur as Fields;
  for (const [k, v] of Object.entries(c)) {
    if (v === undefined) continue;
    const wv = wireValue(k, v);
    if (p[k] === undefined || wireValue(k, p[k]) !== wv) (out ??= { s })[keys[k]!] = wv;
  }
  for (const k of Object.keys(p)) {
    if (p[k] !== undefined && c[k] === undefined) ((out ??= { s })['-'] ??= []).push(keys[k]!);
  }
  return out;
}
/** Applies a wire entry to a copy of `base` (or builds a new object when there is none). */
function applyFields<T extends object>(base: T | undefined, e: WireEntry, long: Record<string, string>): T {
  const out = { ...(base ?? {}) } as Fields;
  for (const [sk, v] of Object.entries(e)) {
    if (sk === 's' || sk === '-') continue;
    const k = long[sk];
    if (k) out[k] = gameValue(k, v);
  }
  for (const sk of e['-'] ?? []) {
    const k = long[sk];
    if (k) delete out[k];
  }
  return out as T;
}

const sameIds = (a: { id: string }[], b: { id: string }[]) => a.length === b.length && a.every((x, i) => x.id === b[i]!.id);

// --- encoder (server, one per room) ---------------------------------------------------------------
export class SnapshotEncoder {
  private prev: Snapshot | null = null;
  private n = 0;
  private readonly slots = new Map<string, number>();
  private nextSlot = 0;

  /** `offset` (0 … SNAPSHOT_KEYFRAME_EVERY − 1) spreads the rooms' full states over different ticks. */
  constructor(private readonly offset = 0) {}

  /** A new phase (lobby ↔ round): the next snapshot is a full one, with new slots. */
  reset(): void {
    this.prev = null;
    this.slots.clear();
    this.nextSlot = 0;
  }

  /** The next snapshot of this room, for everyone in it. */
  encode(snap: Snapshot): WireSnapshot {
    const cur = quantizeSnapshot(snap);
    this.n += 1;
    const prev = this.prev;
    const keyframe = (this.n + this.offset) % SNAPSHOT_KEYFRAME_EVERY === 0;
    const w = prev && !keyframe ? this.delta(prev, cur) ?? this.full(cur) : this.full(cur);
    this.prev = cur;
    return w;
  }

  /** The last snapshot again, whole: for a player who joins, comes back or missed one. Null before the first. */
  last(): WireSnapshot | null {
    return this.prev ? this.full(this.prev) : null;
  }

  private slotOf(id: string): number {
    let s = this.slots.get(id);
    if (s === undefined) {
      s = this.nextSlot++;
      this.slots.set(id, s);
    }
    return s;
  }

  private full(cur: Snapshot): WireSnapshot {
    return {
      n: this.n,
      f: 1,
      k: cur.tick,
      t: cur.t,
      e: cur.endsAt,
      a: cur.avatars.map((a) => allFields(a, AVATAR_KEYS, this.slotOf(a.id))),
      it: cur.items.map((i, idx) => allFields(i, ITEM_KEYS, idx)),
      dr: cur.door.lockedUntil,
      es: [cur.escapes.count, cur.escapes.guestsAtStart],
      ...(cur.watermelon ? { w: cur.watermelon.left } : {}),
      ...(cur.quiet ? { q: 1 as const } : {}),
    };
  }

  /** What changed since `prev`; null when it can't be said as a change (the items list changed). */
  private delta(prev: Snapshot, cur: Snapshot): WireSnapshot | null {
    if (!sameIds(prev.items, cur.items)) return null;
    // The avatars keep their order: the ones still here, then new ones at the end (a Map's order).
    const curIds = new Set(cur.avatars.map((a) => a.id));
    const prevById = new Map(prev.avatars.map((a) => [a.id, a]));
    const expected = [...prev.avatars.filter((a) => curIds.has(a.id)), ...cur.avatars.filter((a) => !prevById.has(a.id))];
    if (!sameIds(expected, cur.avatars)) return null;

    const w: WireSnapshot = { n: this.n, t: cur.t - prev.t };
    if (cur.tick !== prev.tick + 1) w.k = cur.tick - prev.tick;
    if (cur.endsAt !== prev.endsAt) w.e = cur.endsAt;
    const a: WireEntry[] = [];
    for (const av of cur.avatars) {
      const before = prevById.get(av.id);
      const e = before ? changedFields(before, av, AVATAR_KEYS, this.slotOf(av.id)) : allFields(av, AVATAR_KEYS, this.slotOf(av.id));
      if (e) a.push(e);
    }
    if (a.length) w.a = a;
    const gone = prev.avatars.filter((p) => !curIds.has(p.id)).map((p) => this.slotOf(p.id));
    if (gone.length) w.g = gone;
    const it: WireEntry[] = [];
    cur.items.forEach((item, idx) => {
      const e = changedFields(prev.items[idx]!, item, ITEM_KEYS, idx);
      if (e) it.push(e);
    });
    if (it.length) w.it = it;
    if (cur.door.lockedUntil !== prev.door.lockedUntil) w.dr = cur.door.lockedUntil;
    if (cur.escapes.count !== prev.escapes.count || cur.escapes.guestsAtStart !== prev.escapes.guestsAtStart) {
      w.es = [cur.escapes.count, cur.escapes.guestsAtStart];
    }
    if (cur.watermelon?.left !== prev.watermelon?.left) w.w = cur.watermelon ? cur.watermelon.left : null;
    if (cur.quiet) w.q = 1;
    return w;
  }
}

// --- decoder (client, one per connection) ---------------------------------------------------------
export class SnapshotDecoder {
  private cur: Snapshot | null = null;
  private n = 0;
  /** slot → avatar id, from the full states and new avatars. */
  private readonly ids = new Map<number, string>();
  private readonly slots = new Map<string, number>();
  /** Waiting for a full state after a missed snapshot (asked once). */
  private waiting = false;
  /** Set once per miss: the caller should ask for a full state (C2S.SnapshotResync) and clear it. */
  missed = false;

  /** Is this message in the wire format at all? (An older server sends plain snapshots.) */
  static isWire(msg: unknown): msg is WireSnapshot {
    return typeof msg === 'object' && msg !== null && typeof (msg as WireSnapshot).n === 'number' && !('avatars' in msg);
  }

  /** Forget everything (new connection): wait for the next full state. */
  reset(): void {
    this.cur = null;
    this.n = 0;
    this.ids.clear();
    this.slots.clear();
    this.waiting = false;
    this.missed = false;
  }

  /** The snapshot this message stands for, or null if it can't be used (missed one: see `missed`). */
  decode(w: WireSnapshot): Snapshot | null {
    if (w.f) {
      if (this.cur && w.n < this.n) return null; // older than what we have (can't happen on one socket)
      return this.take(w, this.fromFull(w));
    }
    if (!this.cur || w.n !== this.n + 1) {
      if (!this.waiting) this.missed = true;
      this.waiting = true;
      this.cur = null;
      return null;
    }
    return this.take(w, this.applyDelta(this.cur, w));
  }

  private take(w: WireSnapshot, snap: Snapshot): Snapshot {
    this.waiting = false;
    this.cur = snap;
    this.n = w.n;
    return snap;
  }

  private fromFull(w: WireSnapshot): Snapshot {
    this.ids.clear();
    this.slots.clear();
    const avatars = (w.a ?? []).map((e) => {
      const a = applyFields<AvatarState>(undefined, e, AVATAR_LONG);
      this.link(e.s, a.id);
      return a;
    });
    return {
      tick: w.k ?? 0,
      t: w.t,
      endsAt: w.e ?? 0,
      avatars,
      items: (w.it ?? []).map((e) => applyFields<ItemState>(undefined, e, ITEM_LONG)),
      door: { lockedUntil: w.dr ?? 0 },
      escapes: { count: w.es?.[0] ?? 0, guestsAtStart: w.es?.[1] ?? 0 },
      ...(w.w !== undefined && w.w !== null ? { watermelon: { left: w.w } } : {}),
      ...(w.q ? { quiet: true } : {}),
    };
  }

  private applyDelta(prev: Snapshot, w: WireSnapshot): Snapshot {
    const changed = new Map((w.a ?? []).map((e) => [e.s, e]));
    const gone = new Set((w.g ?? []).map((s) => this.ids.get(s)));
    const avatars: AvatarState[] = [];
    const seen = new Set<string>();
    for (const a of prev.avatars) {
      if (gone.has(a.id)) continue;
      seen.add(a.id);
      const slot = this.slots.get(a.id);
      const e = slot === undefined ? undefined : changed.get(slot);
      avatars.push(e ? applyFields(a, e, AVATAR_LONG) : a);
    }
    for (const e of w.a ?? []) { // new avatars: they bring their id
      if (typeof e.i !== 'string' || seen.has(e.i)) continue;
      const a = applyFields<AvatarState>(undefined, e, AVATAR_LONG);
      avatars.push(a);
    }
    for (const s of w.g ?? []) {
      const id = this.ids.get(s);
      this.ids.delete(s);
      if (id !== undefined && this.slots.get(id) === s) this.slots.delete(id);
    }
    for (const e of w.a ?? []) if (typeof e.i === 'string' && !seen.has(e.i)) this.link(e.s, e.i);
    const items = prev.items.slice();
    for (const e of w.it ?? []) if (items[e.s]) items[e.s] = applyFields(items[e.s], e, ITEM_LONG);
    const melon = w.w === undefined ? prev.watermelon : w.w === null ? undefined : { left: w.w };
    return {
      tick: prev.tick + (w.k ?? 1),
      t: prev.t + w.t,
      endsAt: w.e ?? prev.endsAt,
      avatars,
      items,
      door: w.dr === undefined ? prev.door : { lockedUntil: w.dr },
      escapes: w.es ? { count: w.es[0], guestsAtStart: w.es[1] } : prev.escapes,
      ...(melon ? { watermelon: melon } : {}),
      ...(w.q ? { quiet: true } : {}),
    };
  }

  private link(slot: number, id: string): void {
    this.ids.set(slot, id);
    this.slots.set(id, slot);
  }
}

/**
 * For test bots and tools: a snapshot handler with its own decoder (one per socket). It asks for
 * the whole state (via `askFull`) when a snapshot was missed, and hands on whole snapshots only.
 */
export function decodingListener(onSnapshot: (snap: Snapshot) => void, askFull: () => void): (msg: WireSnapshot) => void {
  const dec = new SnapshotDecoder();
  return (msg) => {
    const snap = dec.decode(msg);
    if (dec.missed) {
      dec.missed = false;
      askFull();
    }
    if (snap) onSnapshot(snap);
  };
}
