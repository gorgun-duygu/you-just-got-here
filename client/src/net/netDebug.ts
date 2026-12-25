// The ?debug=1 overlay's numbers (stutter hunt): frame rate, my round trip, time between snapshots
// and how often the interpolation runs out of snapshots. Off, and costing nothing, without ?debug=1.
import { C2S, DEBUG_PING_INTERVAL_MS, DEBUG_STATS_WINDOW_MS, TICK_LATE_MS, WindowStats, type SnapshotBuffer } from '@yjgh/shared';
import { socket } from './socket';

export const debugOn: boolean = new URLSearchParams(window.location.search).get('debug') === '1';

const W = DEBUG_STATS_WINDOW_MS;
const rtts = new WindowStats(W);
/** Time between snapshot arrivals (ms). */
const gaps = new WindowStats(W);
/** 1 per gap longer than TICK_LATE_MS. */
const lateGaps = new WindowStats(W);
/** Per frame: 1 if the render time was past the newest snapshot (avatars stood still), else 0. */
const starved = new WindowStats(W);
/** Per frame: newest snapshot minus render time (ms), i.e. how much buffer was left. */
const margins = new WindowStats(W);
/** Each stretch of starved frames, by its length (ms). */
const freezes = new WindowStats(W);
let lastArrival: number | null = null;
let starvedSince: number | null = null;
let fps = 0;
/** The interpolation delay now and where it's heading (adaptive, ms). */
let delay = 0, delayTarget = 0;

/** A snapshot arrived (performance.now()). */
export function noteSnapshot(now: number): void {
    if (!debugOn) return;
    if (lastArrival !== null) {
        const gap = now - lastArrival;
        gaps.add(now, gap);
        if (gap > TICK_LATE_MS) lateGaps.add(now, 1);
    }
    lastArrival = now;
}

/** New round: the pause since the last round's snapshots is not a gap. */
export function resetSnapshotGaps(): void {
    lastArrival = null;
    starvedSince = null;
}

/** One rendered frame, after sampling the buffer. */
export function noteFrame(now: number, buffer: SnapshotBuffer, actualFps: number): void {
    if (!debugOn) return;
    fps = actualFps;
    delay = buffer.delayMs(now) ?? 0;
    delayTarget = buffer.targetDelayMs();
    const m = buffer.marginMs(now);
    if (m === null) return;
    margins.add(now, m);
    const out = m < 0;
    starved.add(now, out ? 1 : 0);
    if (out && starvedSince === null) starvedSince = now;
    if (!out && starvedSince !== null) {
        freezes.add(now, now - starvedSince);
        starvedSince = null;
    }
}

export interface NetDebugView {
    fps: number;
    transport: string;
    rttAvg: number;
    rttMax: number;
    gapAvg: number;
    gapMax: number;
    lateGaps: number;
    /** % of frames with no newer snapshot to move towards. */
    starvedPct: number;
    /** Separate times it ran out, and the longest (ms). */
    freezes: number;
    longestFreeze: number;
    /** The least buffer left in any frame (ms); below 0 means it ran out. */
    marginMin: number;
    frames: number;
    delay: number;
    delayTarget: number;
}

export function netDebugView(now: number): NetDebugView {
    const r = rtts.summary(now), g = gaps.summary(now), s = starved.summary(now);
    const f = freezes.summary(now), m = margins.summary(now);
    const current = starvedSince !== null ? now - starvedSince : 0;
    return {
        fps,
        transport: socket.io.engine?.transport?.name ?? '-',
        rttAvg: r.avg,
        rttMax: r.max,
        gapAvg: g.avg,
        gapMax: g.max,
        lateGaps: lateGaps.summary(now).count,
        starvedPct: s.count ? (s.sum / s.count) * 100 : 0,
        freezes: f.count + (current > 0 ? 1 : 0),
        longestFreeze: Math.max(f.max, current),
        marginMin: m.min,
        frames: s.count,
        delay,
        delayTarget,
    };
}

if (debugOn) {
    setInterval(() => {
        if (!socket.connected) return;
        const sent = performance.now();
        socket.timeout(DEBUG_PING_INTERVAL_MS * 2).emit(C2S.DebugPing, (err: Error | null) => {
            const at = performance.now();
            if (!err) rtts.add(at, at - sent);
        });
    }, DEBUG_PING_INTERVAL_MS);
}
