// Server-wide numbers for the [load] status line and the load test's /loadz: rooms, players,
// sockets, round-tick time across every room, CPU (and steal on Linux), memory. Nothing personal:
// no nicknames, IPs or room codes, only counts.
import { readFileSync } from 'node:fs';
import { percentile, TICK_LATE_MS } from '@yjgh/shared';

/** Round-tick work times and late ticks, since the last take(). */
export class TickWindow {
  private works: number[] = [];
  private late = 0;
  private gaps = 0;

  tick(workMs: number, gapMs: number | null): void {
    this.works.push(workMs);
    if (gapMs !== null) {
      this.gaps += 1;
      if (gapMs > TICK_LATE_MS) this.late += 1;
    }
  }

  take(): { ticks: number; avgMs: number; p95Ms: number; maxMs: number; late: number; latePct: number } {
    const w = this.works;
    const r = (n: number) => Math.round(n * 100) / 100;
    const out = {
      ticks: w.length,
      avgMs: r(w.length ? w.reduce((s, x) => s + x, 0) / w.length : 0),
      p95Ms: r(percentile(w, 95)),
      maxMs: r(w.length ? Math.max(...w) : 0),
      late: this.late,
      latePct: this.gaps ? r((this.late / this.gaps) * 100) : 0,
    };
    this.works = [];
    this.late = 0;
    this.gaps = 0;
    return out;
  }
}

/** Every round tick goes to these (the status line's window and /loadz's). */
const windows = new Set<TickWindow>();
export function newTickWindow(): TickWindow {
  const w = new TickWindow();
  windows.add(w);
  return w;
}
export function recordTick(workMs: number, gapMs: number | null): void {
  for (const w of windows) w.tick(workMs, gapMs);
}

function cpuJiffies(): { total: number; steal: number } | null {
  try {
    const n = readFileSync('/proc/stat', 'utf8').split('\n', 1)[0]!.trim().split(/\s+/).slice(1, 9).map(Number);
    return { total: n.reduce((s, x) => s + (Number.isFinite(x) ? x : 0), 0), steal: n[7] ?? 0 };
  } catch {
    return null;
  }
}

/** CPU use since the last take(): this process (% of one core) and steal (% of the machine, Linux only). */
export class CpuWindow {
  private at = performance.now();
  private usage = process.cpuUsage();
  private jiffies = cpuJiffies();

  take(): { cpuPct: number; stealPct: number | null } {
    const now = performance.now();
    const used = process.cpuUsage(this.usage);
    const j = cpuJiffies();
    const steal = this.jiffies && j && j.total > this.jiffies.total
      ? Math.round(((j.steal - this.jiffies.steal) / (j.total - this.jiffies.total)) * 1000) / 10
      : null;
    const cpuPct = now > this.at ? Math.round(((used.user + used.system) / 1000 / (now - this.at)) * 1000) / 10 : 0;
    this.at = now;
    this.usage = process.cpuUsage();
    this.jiffies = j;
    return { cpuPct, stealPct: steal };
  }
}

export const memoryMb = () => {
  const m = process.memoryUsage();
  return { heapMb: Math.round(m.heapUsed / 1e5) / 10, rssMb: Math.round(m.rss / 1e5) / 10 };
};

/** Timers (setTimeout/setInterval) alive in the process, for the leak check after a load test. */
export const activeTimers = (): number => process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length;

export interface StatusCounts { rooms: number; players: number; sockets: number }

/** The [load] line: counts only. */
export function formatStatus(c: StatusCounts, t: ReturnType<TickWindow['take']>, cpu: ReturnType<CpuWindow['take']>): string {
  const m = memoryMb();
  return `[load] rooms ${c.rooms}, players ${c.players}, sockets ${c.sockets}; `
    + `round ticks ${t.ticks}: avg ${t.avgMs} / p95 ${t.p95Ms} / worst ${t.maxMs} ms, late ${t.late} (${t.latePct}%); `
    + `cpu ${cpu.cpuPct}%, steal ${cpu.stealPct === null ? 'n/a' : `${cpu.stealPct}%`}; heap ${m.heapMb} MB, rss ${m.rssMb} MB`;
}
