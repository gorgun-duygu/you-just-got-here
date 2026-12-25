// Net and tick diagnostics, for finding stutter on the live server. Pure accumulators, so the numbers
// are unit-tested; the server and the client's ?debug=1 overlay only feed them readings.
import { TICK_LATE_MS } from './constants';

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The p-th percentile (0–100) of some numbers, nearest rank; 0 for none. */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1]!;
}

export interface TickSummary {
  ticks: number;
  /** Ticks that started more than TICK_LATE_MS after the one before (their snapshots went out late). */
  lateTicks: number;
  /** lateTicks as a share of the gaps measured (%, one decimal). */
  latePct: number;
  /** Time between tick starts (ms, one decimal). 50 at 20 Hz; more on average means the game runs slow. */
  gapAvgMs: number;
  gapMaxMs: number;
  /** Time spent inside a tick (ms, one decimal): simulation, snapshot send, events, logging. */
  workAvgMs: number;
  workP99Ms: number;
  workMaxMs: number;
}

/** One round of server ticks: when each one started and how long its work took. */
export class TickStats {
  private readonly gaps: number[] = [];
  private readonly works: number[] = [];
  private last: number | null = null;

  /** One tick; `start` and `end` are monotonic clock readings (ms) around its work. */
  tick(start: number, end: number): void {
    if (this.last !== null) this.gaps.push(start - this.last);
    this.last = start;
    this.works.push(end - start);
  }

  summary(): TickSummary {
    const g = this.gaps, w = this.works;
    const late = g.filter((x) => x > TICK_LATE_MS).length;
    const avg = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
    return {
      ticks: w.length,
      lateTicks: late,
      latePct: g.length ? round1((late / g.length) * 100) : 0,
      gapAvgMs: round1(avg(g)),
      gapMaxMs: round1(g.length ? Math.max(...g) : 0),
      workAvgMs: round1(avg(w)),
      workP99Ms: round1(percentile(w, 99)),
      workMaxMs: round1(w.length ? Math.max(...w) : 0),
    };
  }
}

export interface WindowSummary {
  count: number;
  sum: number;
  avg: number;
  max: number;
  min: number;
}

/** Readings over the last `windowMs` (the debug overlay): add(at, value), then summary(now). */
export class WindowStats {
  private readonly items: { at: number; v: number }[] = [];

  constructor(private readonly windowMs: number) {}

  add(at: number, v: number): void {
    this.items.push({ at, v });
    this.trim(at);
  }

  summary(now: number): WindowSummary {
    this.trim(now);
    const vs = this.items.map((i) => i.v);
    const sum = vs.reduce((s, x) => s + x, 0);
    return {
      count: vs.length,
      sum,
      avg: vs.length ? sum / vs.length : 0,
      max: vs.length ? Math.max(...vs) : 0,
      min: vs.length ? Math.min(...vs) : 0,
    };
  }

  clear(): void {
    this.items.length = 0;
  }

  private trim(now: number): void {
    while (this.items.length > 0 && now - this.items[0]!.at > this.windowMs) this.items.shift();
  }
}
