// ?debug=1 only: a small corner box with the net numbers (see net/netDebug.ts). Not translated:
// it is a developer tool, not part of the game.
import { useEffect, useState } from 'react';
import { DEBUG_OVERLAY_REFRESH_MS, DEBUG_STATS_WINDOW_MS } from '@yjgh/shared';
import { debugOn, netDebugView, type NetDebugView } from '../net/netDebug';

const ms = (n: number) => `${Math.round(n)}`;

export function DebugOverlay() {
    const [v, setV] = useState<NetDebugView | null>(null);
    useEffect(() => {
        if (!debugOn) return;
        const id = setInterval(() => setV(netDebugView(performance.now())), DEBUG_OVERLAY_REFRESH_MS);
        return () => clearInterval(id);
    }, []);
    if (!debugOn || !v) return null;
    const s = DEBUG_STATS_WINDOW_MS / 1000;
    return (
        <div className="debug-overlay" aria-hidden="true">
            <div>{Math.round(v.fps)} fps · {v.transport}</div>
            <div>RTT {ms(v.rttAvg)} avg / {ms(v.rttMax)} worst</div>
            <div>snaps {ms(v.gapAvg)} avg / {ms(v.gapMax)} worst · {v.lateGaps} late</div>
            <div className={v.starvedPct > 0 ? 'bad' : undefined}>
                ran out {v.starvedPct.toFixed(1)}% · {v.freezes}× (max {ms(v.longestFreeze)})
            </div>
            <div>delay {ms(v.delay)} → {ms(v.delayTarget)} ms · buffer min {v.frames ? ms(v.marginMin) : '-'} ms</div>
            <div>last {s} s</div>
        </div>
    );
}
