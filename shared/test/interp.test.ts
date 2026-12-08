import { describe, expect, it } from 'vitest';
import { SnapshotBuffer, lerpAngle, sampleSnapshots, type AvatarState, type Snapshot } from '../src';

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
