// Live stutter hunt: how the server kept time during one round. One summary line per round in the
// log, plus two plain numbers for the telemetry (worst round trip, late-snapshot share).
// - tick gaps and work (shared TickStats): late ticks are late snapshots for every player at once;
// - event-loop delay: anything blocking the loop (sync logging, GC, a long handler) shows up here;
// - GC pauses, process CPU use, and CPU steal from /proc/stat (Linux only): on a shared-cpu Fly
//   machine, steal is time the VM wanted the CPU but didn't get it (throttling, busy neighbours).
import { readFileSync } from 'node:fs';
import { PerformanceObserver, monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { GC_MEMORY_MS, LOOP_DELAY_RESOLUTION_MS, TickStats, type TickSummary } from '@yjgh/shared';

/** GC pauses (monotonic ms, duration ms), process-wide; each round sums the ones in its time. */
const gcPauses: { at: number; ms: number }[] = [];
new PerformanceObserver((list) => {
  for (const e of list.getEntries()) gcPauses.push({ at: e.startTime, ms: e.duration });
  const cut = performance.now() - GC_MEMORY_MS;
  while (gcPauses.length > 0 && gcPauses[0]!.at < cut) gcPauses.shift();
}).observe({ entryTypes: ['gc'] });

/** Total and steal CPU jiffies from /proc/stat's first line; null where there is none (Windows, macOS). */
function cpuJiffies(): { total: number; steal: number } | null {
  try {
    const first = readFileSync('/proc/stat', 'utf8').split('\n', 1)[0]!;
    const n = first.trim().split(/\s+/).slice(1).map(Number);
    // user nice system idle iowait irq softirq steal (guest time is already inside user)
    const total = n.slice(0, 8).reduce((s, x) => s + (Number.isFinite(x) ? x : 0), 0);
    return { total, steal: n[7] ?? 0 };
  } catch {
    return null;
  }
}

export interface RoundNet {
  ticks: TickSummary;
  loopP50Ms: number;
  loopP99Ms: number;
  loopMaxMs: number;
  gcCount: number;
  gcTotalMs: number;
  gcMaxMs: number;
  /** This process's CPU use over the round, % of one core. */
  cpuPct: number;
  /** CPU steal over the round, % of the machine's CPU time; null off Linux. */
  stealPct: number | null;
  /** The longest raw round trip measured during the round (ms), or null. */
  worstRttMs: number | null;
}

export interface RoundWatch {
  /** One tick; start and end are performance.now() readings around its work. */
  tick(start: number, end: number): void;
  /** A raw (not smoothed) round-trip sample from one player. */
  rtt(ms: number): void;
  /** Stops watching and returns the round's numbers. */
  finish(): RoundNet;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function watchRound(): RoundWatch {
  const ticks = new TickStats();
  const loop = monitorEventLoopDelay({ resolution: LOOP_DELAY_RESOLUTION_MS });
  loop.enable();
  const startedAt = performance.now();
  const cpu0 = process.cpuUsage();
  const jiffies0 = cpuJiffies();
  let worstRtt: number | null = null;
  return {
    tick: (start, end) => ticks.tick(start, end),
    rtt: (ms) => { worstRtt = Math.max(worstRtt ?? 0, ms); },
    finish() {
      loop.disable();
      const now = performance.now();
      const cpu = process.cpuUsage(cpu0);
      const jiffies1 = cpuJiffies();
      const gcs = gcPauses.filter((g) => g.at >= startedAt);
      const steal = jiffies0 && jiffies1 && jiffies1.total > jiffies0.total
        ? r1(((jiffies1.steal - jiffies0.steal) / (jiffies1.total - jiffies0.total)) * 100)
        : null;
      // The histogram is in ns; it never records anything below its resolution.
      const ms = (ns: number) => (Number.isFinite(ns) ? r1(ns / 1e6) : 0);
      return {
        ticks: ticks.summary(),
        loopP50Ms: ms(loop.percentile(50)),
        loopP99Ms: ms(loop.percentile(99)),
        loopMaxMs: ms(loop.max),
        gcCount: gcs.length,
        gcTotalMs: r1(gcs.reduce((s, g) => s + g.ms, 0)),
        gcMaxMs: r1(gcs.reduce((m, g) => Math.max(m, g.ms), 0)),
        cpuPct: now > startedAt ? r1(((cpu.user + cpu.system) / 1000 / (now - startedAt)) * 100) : 0,
        stealPct: steal,
        worstRttMs: worstRtt,
      };
    },
  };
}

/** The round's one log line (no names, no ids; the caller prefixes the room). */
export function formatRoundNet(n: RoundNet): string {
  const t = n.ticks;
  return `net: ${t.ticks} ticks, gap avg ${t.gapAvgMs} / max ${t.gapMaxMs} ms, late ${t.lateTicks} (${t.latePct}%), `
    + `work avg ${t.workAvgMs} / p99 ${t.workP99Ms} / max ${t.workMaxMs} ms, `
    + `loop delay p50 ${n.loopP50Ms} / p99 ${n.loopP99Ms} / max ${n.loopMaxMs} ms, `
    + `gc ${n.gcCount}× ${n.gcTotalMs} ms (max ${n.gcMaxMs}), cpu ${n.cpuPct}%, `
    + `steal ${n.stealPct === null ? 'n/a' : `${n.stealPct}%`}, worst RTT ${n.worstRttMs === null ? 'n/a' : `${Math.round(n.worstRttMs)} ms`}`;
}
