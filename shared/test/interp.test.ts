import { describe, expect, it } from 'vitest';
import { INTERP_ADAPT, SnapshotBuffer, lerpAngle, sampleSnapshots, snapshotFitsPhase, type AvatarState, type Snapshot } from '../src';

const av = (id: string, x: number, y = 0, facing = 0, anim: AvatarState['anim'] = 'walking'): AvatarState => ({
  id, x, y, facing, anim,
});
const snap = (tick: number, t: number, avatars: AvatarState[]): Snapshot => ({ tick, t, endsAt: 0, avatars, items: [], door: { lockedUntil: 0 }, escapes: { count: 0, guestsAtStart: 0 } });

describe('lerpAngle', () => {
  it('interpolates normally for small differences', () => {
    expect(lerpAngle(0, Math.PI / 2, 0.5)).toBeCloseTo(Math.PI / 4);
  });

  it('takes the short way across ±π', () => {
    // From just below +π to just above −π: should pass through π, not through 0.
    const r = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
    expect(Math.abs(Math.cos(r) - -1)).toBeLessThan(1e-9);
    // 0 → 3π/2 (= −π/2): the short way is clockwise, through −π/4.
    expect(Math.sin(lerpAngle(0, (3 * Math.PI) / 2, 0.5))).toBeCloseTo(Math.sin(-Math.PI / 4));
  });
});

describe('sampleSnapshots', () => {
  const buf = [snap(1, 1000, [av('a', 0)]), snap(2, 1050, [av('a', 1)]), snap(3, 1100, [av('a', 2, 0, 0, 'idle')])];

  it('lerps position between the two snapshots around renderT', () => {
    expect(sampleSnapshots(buf, 1025).get('a')!.x).toBeCloseTo(0.5);
    expect(sampleSnapshots(buf, 1075).get('a')!.x).toBeCloseTo(1.5);
    expect(sampleSnapshots(buf, 1050).get('a')!.x).toBeCloseTo(1);
  });

  it('clamps before the first and after the last snapshot (no extrapolation)', () => {
    expect(sampleSnapshots(buf, 500).get('a')!.x).toBe(0);
    expect(sampleSnapshots(buf, 5000).get('a')!.x).toBe(2);
  });

  it('takes anim from the newer snapshot', () => {
    expect(sampleSnapshots(buf, 1075).get('a')!.anim).toBe('idle');
  });

  it('keeps avatars that exist on only one side', () => {
    const b = [snap(1, 0, [av('a', 0), av('gone', 5)]), snap(2, 50, [av('a', 1), av('new', 7)])];
    const p = sampleSnapshots(b, 25);
    expect(p.get('gone')!.x).toBe(5);
    expect(p.get('new')!.x).toBe(7);
  });

  it('returns nothing for an empty buffer', () => {
    expect(sampleSnapshots([], 0).size).toBe(0);
  });
});

describe('SnapshotBuffer', () => {
  it('renders INTERP delay behind the fastest-arriving snapshot', () => {
    const sb = new SnapshotBuffer(10, 100);
    // Server clock is 10,000 ms ahead of ours; latency 30 ms, then one late packet (80 ms).
    sb.push(snap(1, 10_000, [av('a', 0)]), 30);
    sb.push(snap(2, 10_050, [av('a', 1)]), 130);
    sb.push(snap(3, 10_100, [av('a', 2)]), 130);
    // offset = max(t − local) = 10_100 − 130 = 9_970 → render 100 ms behind that.
    expect(sb.renderTime(155)).toBe(155 + 9_970 - 100);
    expect(sb.sample(155).get('a')!.x).toBeCloseTo(0.5); // server t 10_025
  });

  it('drops out-of-order snapshots and caps its size', () => {
    const sb = new SnapshotBuffer(3, 100);
    for (let i = 0; i < 5; i++) sb.push(snap(i, i * 50, []), i * 50);
    sb.push(snap(9, 10, []), 300);
    expect(sb.snaps.map((s) => s.tick)).toEqual([2, 3, 4]);
    sb.clear();
    expect(sb.snaps).toHaveLength(0);
  });
});

describe('SnapshotBuffer: adaptive delay', () => {
  const FRAME = 1000 / 60;
  /** Feeds 20 Hz snapshots arriving after lat(i) ms and renders 60 fps frames; returns per-frame readings. */
  function play(sb: SnapshotBuffer, fromMs: number, toMs: number, lat: (i: number) => number, start = { i: 0 }) {
    const frames: { now: number; render: number; delay: number }[] = [];
    const arrivals: { at: number; t: number }[] = [];
    for (let i = start.i, t = i * 50; t < toMs; i++, t += 50) arrivals.push({ at: t + lat(i), t });
    start.i += arrivals.length;
    // TCP order: a late one holds back the next.
    for (let k = 1; k < arrivals.length; k++) arrivals[k]!.at = Math.max(arrivals[k]!.at, arrivals[k - 1]!.at);
    let j = 0;
    for (let now = fromMs; now < toMs; now += FRAME) {
      while (j < arrivals.length && arrivals[j]!.at <= now) { sb.push(snap(arrivals[j]!.t / 50, arrivals[j]!.t, [av('a', 0)]), arrivals[j]!.at); j++; }
      if (sb.snaps.length === 0) continue;
      frames.push({ now, render: sb.renderTime(now), delay: sb.delayMs(now)! });
    }
    return frames;
  }
  /** The render clock's speed vs real time, worst frame. */
  const worstRate = (f: { now: number; render: number }[]) =>
    f.slice(1).reduce((m, x, k) => Math.max(m, Math.abs((x.render - f[k]!.render) / (x.now - f[k]!.now) - 1)), 0);

  it('stays at the minimum on a steady link, running at real speed', () => {
    const sb = new SnapshotBuffer(40, 100, 150);
    const f = play(sb, 0, 20_000, () => 30);
    expect(f.at(-1)!.delay).toBeCloseTo(100, 5);
    expect(worstRate(f.slice(2))).toBeLessThan(1e-9);
  });

  it('grows towards the maximum on a jittery link, gradually', () => {
    const sb = new SnapshotBuffer(40, 100, 150);
    // Every 20th snapshot is 120 ms late (120 + one tick > 150).
    const f = play(sb, 0, 20_000, (i) => 30 + (i % 20 === 10 ? 120 : 0));
    expect(sb.targetDelayMs()).toBe(150);
    expect(f.at(-1)!.delay).toBeCloseTo(150, 0);
    expect(worstRate(f.slice(2))).toBeLessThanOrEqual(INTERP_ADAPT.growRate + 1e-9);
    // Never a jump: no frame moves the delay by more than growRate × frame.
    for (let k = 1; k < f.length; k++) expect(Math.abs(f[k]!.delay - f[k - 1]!.delay)).toBeLessThanOrEqual(INTERP_ADAPT.growRate * FRAME + 1e-6);
  });

  it('covers the lateness seen, plus one tick, between min and max', () => {
    const sb = new SnapshotBuffer(40, 100, 150);
    play(sb, 0, 5000, (i) => 30 + (i === 40 ? 20 : 0));
    expect(sb.targetDelayMs()).toBe(100); // 20 + 50 < 100
    play(sb, 5000, 10_000, (i) => 30 + (i === 150 ? 70 : 0), { i: 100 });
    expect(sb.targetDelayMs()).toBeCloseTo(120, 5); // 70 + 50
  });

  it('shrinks back slowly once the jitter is out of the window', () => {
    const sb = new SnapshotBuffer(40, 100, 150);
    const s = { i: 0 };
    play(sb, 0, 10_000, (i) => 30 + (i === 100 ? 100 : 0), s);
    expect(sb.targetDelayMs()).toBe(150);
    const calm = play(sb, 10_000, 60_000, () => 30, s);
    expect(sb.targetDelayMs()).toBe(100);
    expect(calm.at(-1)!.delay).toBeCloseTo(100, 0);
    expect(worstRate(calm)).toBeLessThanOrEqual(INTERP_ADAPT.shrinkRate + 1e-9);
  });

  it('absorbs a new fastest snapshot without a jump', () => {
    const sb = new SnapshotBuffer(40, 100, 150);
    const s = { i: 0 };
    const a = play(sb, 0, 5000, () => 40, s);
    const b = play(sb, 5000, 10_000, (i) => (i === 120 ? 10 : 40), s); // one arrives 30 ms faster
    const f = [...a, ...b];
    expect(worstRate(f.slice(2))).toBeLessThanOrEqual(INTERP_ADAPT.growRate + 1e-9);
  });

  it('jumps after a long pause or clear()', () => {
    const sb = new SnapshotBuffer(40, 100, 150);
    sb.push(snap(1, 10_000, []), 30);
    expect(sb.renderTime(30)).toBe(10_000 - 100);
    // Server clock jumps ahead by 5 s (e.g. a new round's snapshots after a long gap): no slow catch-up.
    sb.push(snap(2, 20_000, []), 5_050);
    expect(sb.renderTime(5_060)).toBe(5_060 + (20_000 - 5_050) - 100);
    sb.clear();
    sb.push(snap(1, 500, []), 7_000);
    expect(sb.renderTime(7_000)).toBe(500 - 100);
  });
});

describe('SnapshotBuffer: a quiet lobby (FR-37)', () => {
  // The server's side: a snapshot every tick while someone walks; when everyone stops, one last
  // snapshot marked quiet and then nothing; when someone moves again, first a snapshot of the
  // still room (now), then the ticks. Constant 30 ms latency: no jitter at all.
  const TICK = 50, LAT = 30, SPEED = 2; // m/s
  function run() {
    const buf = new SnapshotBuffer(64, 100, 150);
    let x = 0, tick = 0;
    const frames: { local: number; x: number; margin: number | null; target: number; delay: number | null }[] = [];
    const arrivals: [number, Snapshot][] = [];
    const send = (t: number, quiet = false) => arrivals.push([t + LAT, { ...snap(++tick, t, [av('a', x)]), ...(quiet ? { quiet: true } : {}) }]);
    for (let t = 1000; t <= 2000; t += TICK) { send(t, t === 2000); x += SPEED * TICK / 1000; }
    x -= SPEED * TICK / 1000; // stood still at the last quiet snapshot's spot
    send(12000); // wakes up: the still room first
    for (let t = 12050; t <= 13000; t += TICK) { x += SPEED * TICK / 1000; send(t); }
    let next = 0;
    for (let local = 1000; local <= 13300; local += 16) {
      while (next < arrivals.length && arrivals[next]![0] <= local) { buf.push(arrivals[next]![1], arrivals[next]![0]); next++; }
      if (next === 0) continue;
      frames.push({ local, x: buf.sample(local).get('a')!.x, margin: buf.marginMs(local), target: buf.targetDelayMs(), delay: buf.delayMs(local) });
    }
    return frames;
  }

  it('does not grow the delay over the pause', () => {
    for (const f of run()) expect(f.target).toBe(100);
  });

  it('never reports running out while quiet', () => {
    const frames = run();
    const pause = frames.filter((f) => f.local > 2200 && f.local < 12000);
    expect(pause.length).toBeGreaterThan(500);
    for (const f of pause) expect(f.margin).toBeNull();
    const walking = frames.filter((f) => (f.local > 1200 && f.local < 2000) || (f.local > 12200 && f.local < 13000));
    for (const f of walking) expect(f.margin!).toBeGreaterThanOrEqual(0);
  });

  it('starts moving again without a jump or a slow slide', () => {
    const frames = run();
    let worst = 0;
    for (let i = 1; i < frames.length; i++) worst = Math.max(worst, Math.abs(frames[i]!.x - frames[i - 1]!.x));
    // 16 ms frames at 2 m/s: 0.032 m a frame; a jump would be a whole tick's move or more at once.
    expect(worst).toBeLessThanOrEqual(SPEED * 0.016 * 1.05);
    // Same delay after the pause as before it (no clock correction sliding the picture).
    const before = frames.find((f) => f.local > 1900)!.delay!, after = frames.find((f) => f.local > 12500)!.delay!;
    expect(Math.abs(after - before)).toBeLessThan(1);
  });

  it('a round started from an idle lobby begins with the normal delay', () => {
    const buf = new SnapshotBuffer(64, 100, 150);
    buf.push({ ...snap(1, 1000, [av('a', 0)]), quiet: true }, 1030);
    buf.clear(); // round:start
    buf.push(snap(1, 60_000, [av('a', 5)]), 60_030);
    expect(buf.targetDelayMs()).toBe(100);
    expect(buf.delayMs(60_030)).toBeCloseTo(100);
    expect(buf.quiet()).toBe(false);
  });
});

describe('snapshotFitsPhase: a late snapshot from the other phase is dropped', () => {
  const lobby = snap(10, 1000, [av('a', 5.25, 5.8)]);
  const round = { ...snap(1, 2000, [av('a', 18, 4.5)]), endsAt: 182_000 };
  it('lobby snapshots only in the lobby', () => {
    expect(snapshotFitsPhase(lobby, 'lobby')).toBe(true);
    for (const p of ['countdown', 'playing', 'results'] as const) expect(snapshotFitsPhase(lobby, p)).toBe(false);
  });
  it('round snapshots only once the round has started', () => {
    expect(snapshotFitsPhase(round, 'lobby')).toBe(false);
    for (const p of ['countdown', 'playing', 'results'] as const) expect(snapshotFitsPhase(round, p)).toBe(true);
  });
  it('before the phase is known, anything goes', () => {
    expect(snapshotFitsPhase(lobby, undefined)).toBe(true);
    expect(snapshotFitsPhase(round, undefined)).toBe(true);
  });
});
