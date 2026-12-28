import { describe, expect, it } from 'vitest';
import {
  SNAPSHOT_KEYFRAME_EVERY,
  SnapshotDecoder,
  SnapshotEncoder,
  quantizeSnapshot,
  type AvatarState,
  type Snapshot,
  type WireSnapshot,
} from '../src';

// A small deterministic random source, so a failure can be replayed.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const uuid = (n: number) => `${n.toString(16).padStart(8, '0')}-c4ca-4344-b10e-fb3f2f042b98`;

/** A round-like stream: moving avatars, optional fields coming and going, joins, leaves, items, melon. */
function stream(seed: number, count: number): Snapshot[] {
  const r = rng(seed);
  const t0 = 1_798_404_463_265;
  let avatars: AvatarState[] = [0, 1, 2, 3, 4, 5].map((i) => ({ id: uuid(i), x: 5 + i, y: 3, facing: 0, anim: 'idle' }));
  let next = 6;
  const items = avatars.slice(1).flatMap((a, i) => (['coat', 'shoes'] as const).map((kind) => ({
    id: `${kind}:${a.id}`, ownerId: a.id, kind, x: 2 + i, y: 9.25, carried: false,
  })));
  const out: Snapshot[] = [];
  let melon: number | undefined;
  let tick = 100;
  for (let k = 0; k < count; k++) {
    avatars = avatars.map((a) => {
      const b: AvatarState = { ...a, x: a.x + (r() - 0.5) * 0.3, y: a.y + (r() - 0.5) * 0.3, facing: (r() - 0.5) * 6.2 };
      if (r() < 0.1) b.anim = (['idle', 'walking', 'eating', 'frozen', 'offered'] as const)[Math.floor(r() * 5)]!;
      if (r() < 0.05) { if (b.complimentHoldMs === undefined) b.complimentHoldMs = 0; else delete b.complimentHoldMs; }
      if (b.complimentHoldMs !== undefined) b.complimentHoldMs += 50;
      if (r() < 0.03) b.fullness = Math.floor(r() * 5);
      if (r() < 0.03) { if (b.forced) delete b.forced; else b.forced = true; }
      if (r() < 0.02) b.plateReadyAt = t0 + Math.floor(r() * 100_000);
      if (r() < 0.02) { if (b.seat) delete b.seat; else b.seat = 'sofa-1'; }
      return b;
    });
    if (r() < 0.02 && avatars.length > 2) avatars.splice(Math.floor(r() * avatars.length), 1); // left / escaped
    if (r() < 0.02) avatars.push({ id: uuid(next++), x: 1, y: 1, facing: 0, anim: 'idle' }); // joined
    if (r() < 0.05) { const i = items[Math.floor(r() * items.length)]!; i.carried = !i.carried; i.x += 0.5; }
    if (r() < 0.01) melon = melon === undefined ? 4 : melon > 0 ? melon - 1 : undefined;
    out.push({
      tick: (tick += r() < 0.02 ? 3 : 1),
      t: t0 + k * 50 + Math.floor(r() * 5),
      endsAt: k < count / 2 ? t0 + 180_000 : t0 + 200_000,
      avatars: avatars.map((a) => ({ ...a })),
      items: (r() < 0.01 ? items.slice(1) : items).map((i) => ({ ...i })),
      door: { lockedUntil: k > count / 3 ? t0 + 9000 : 0 },
      escapes: { count: k > count / 2 ? 1 : 0, guestsAtStart: 5 },
      ...(melon !== undefined ? { watermelon: { left: melon } } : {}),
      ...(r() < 0.1 ? { quiet: true } : {}),
    });
  }
  return out;
}
const send = (snaps: Snapshot[], enc = new SnapshotEncoder()) => snaps.map((s) => JSON.parse(JSON.stringify(enc.encode(s))) as WireSnapshot);

describe('snapshot wire format', () => {
  it('a decoder rebuilds exactly the snapshots that were sent (rounded to cm and degrees)', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const snaps = stream(seed, 600);
      const dec = new SnapshotDecoder();
      send(snaps, new SnapshotEncoder(seed)).forEach((w, i) => {
        expect(dec.decode(w)).toEqual(quantizeSnapshot(snaps[i]!));
      });
      expect(dec.missed).toBe(false);
    }
  });

  it('rounds to at most half a centimetre and half a degree', () => {
    const snap = stream(7, 1)[0]!;
    const q = quantizeSnapshot(snap);
    snap.avatars.forEach((a, i) => {
      expect(Math.abs(q.avatars[i]!.x - a.x)).toBeLessThanOrEqual(0.005);
      expect(Math.abs(q.avatars[i]!.facing - a.facing)).toBeLessThanOrEqual(Math.PI / 360 + 1e-12);
    });
  });

  it('every decoded snapshot is a new object: older ones (kept for interpolation) never change', () => {
    const snaps = stream(9, 50);
    const dec = new SnapshotDecoder();
    const kept = send(snaps).map((w) => dec.decode(w)!);
    const copies = kept.map((s) => JSON.parse(JSON.stringify(s)));
    expect(kept).toEqual(copies);
    expect(kept[0]).toEqual(quantizeSnapshot(snaps[0]!));
  });

  it('sends a full state every SNAPSHOT_KEYFRAME_EVERY snapshots, at a different tick per room', () => {
    const snaps = stream(11, 4 * SNAPSHOT_KEYFRAME_EVERY);
    const fullAt = (offset: number) => new Set(send(snaps, new SnapshotEncoder(offset)).flatMap((w, i) => (w.f ? [i] : [])));
    for (const offset of [0, 17]) {
      const full = fullAt(offset);
      expect(full.has(0)).toBe(true); // the first one is always full
      const due = snaps.map((_, i) => i).filter((i) => (i + 1 + offset) % SNAPSHOT_KEYFRAME_EVERY === 0);
      expect(due.length).toBe(4);
      for (const i of due) expect(full.has(i)).toBe(true);
    }
    const a = [...fullAt(0)].filter((i) => (i + 1) % SNAPSHOT_KEYFRAME_EVERY === 0);
    const b = [...fullAt(17)].filter((i) => (i + 18) % SNAPSHOT_KEYFRAME_EVERY === 0);
    expect(a.filter((i) => b.includes(i))).toEqual([]); // two rooms: never in the same snapshot
  });

  it('a missed snapshot: nothing is used until a full state; the decoder asks once', () => {
    const snaps = stream(13, 30);
    const enc = new SnapshotEncoder(5);
    const wires = send(snaps, enc);
    const dec = new SnapshotDecoder();
    // Two deltas in a row after the lost one (a full one would simply be taken).
    const lost = wires.findIndex((w, i) => i > 5 && !wires[i + 1]?.f && !wires[i + 2]?.f);
    for (let i = 0; i < lost; i++) dec.decode(wires[i]!);
    expect(dec.decode(wires[lost + 1]!)).toBeNull(); // wires[lost] never arrived
    expect(dec.missed).toBe(true);
    dec.missed = false;
    expect(dec.decode(wires[lost + 2]!)).toBeNull();
    expect(dec.missed).toBe(false); // asked already
    // The server's answer: the last one, whole. Then the deltas go on.
    const resync = JSON.parse(JSON.stringify(enc.last())) as WireSnapshot;
    expect(resync.f).toBe(1);
    expect(dec.decode(resync)).toEqual(quantizeSnapshot(snaps[29]!));
  });

  it('a player who joins or comes back mid-stream starts from the last state, then follows the deltas', () => {
    const snaps = stream(17, 120);
    const enc = new SnapshotEncoder(3);
    const early = send(snaps.slice(0, 70), enc);
    expect(early.length).toBe(70);
    const dec = new SnapshotDecoder();
    expect(dec.decode(JSON.parse(JSON.stringify(enc.last())))).toEqual(quantizeSnapshot(snaps[69]!));
    send(snaps.slice(70), enc).forEach((w, i) => expect(dec.decode(w)).toEqual(quantizeSnapshot(snaps[70 + i]!)));
  });

  it('after a reset (new phase) the next snapshot is full and starts new slots', () => {
    const enc = new SnapshotEncoder();
    send(stream(19, 10), enc);
    enc.reset();
    expect(enc.last()).toBeNull();
    const lobby = stream(23, 3);
    const w = send(lobby, enc);
    expect(w[0]!.f).toBe(1);
    expect(w[0]!.a!.map((e) => e.s)).toEqual(lobby[0]!.avatars.map((_, i) => i));
    const dec = new SnapshotDecoder();
    w.forEach((x, i) => expect(dec.decode(x)).toEqual(quantizeSnapshot(lobby[i]!)));
  });

  it('tells the wire format from an old plain snapshot', () => {
    const snap = stream(29, 1)[0]!;
    expect(SnapshotDecoder.isWire(snap)).toBe(false);
    expect(SnapshotDecoder.isWire(send([snap])[0])).toBe(true);
  });

  it('a moving 6-player round snapshot is small; ids travel only in full states', () => {
    const snaps = stream(31, 200);
    const wires = send(snaps, new SnapshotEncoder(1));
    const deltas = wires.filter((w) => !w.f).map((w) => JSON.stringify(w));
    const avg = deltas.reduce((n, d) => n + d.length, 0) / deltas.length;
    const plain = JSON.stringify(snaps[100]).length;
    expect(avg).toBeLessThan(plain / 5);
    expect(deltas.some((d) => d.includes('c4ca-4344'))).toBe(true); // only joiners bring theirs
    expect(deltas.filter((d) => d.includes('c4ca-4344')).length).toBeLessThan(deltas.length / 10);
  });
});
