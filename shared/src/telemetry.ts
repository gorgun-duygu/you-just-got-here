// FR-18 round telemetry (PRD §13 `round_ended`): one anonymous JSON line per round, for balancing.
// Round totals only: no nickname, player id, IP, token, room code or voice, so no line points to a person.
import { TELEMETRY_KEEP_DAYS } from './constants';
import type { RoundEndMsg, RoundEndReason } from './types';

/** One telemetry line. These keys and nothing else (PRD §13). */
export interface RoundTelemetry {
  /** When the round ended (ISO 8601, UTC). */
  ts: string;
  /** Random per room, never the room code. */
  roomId: string;
  roundNo: number;
  winner: 'host' | 'guests' | 'void';
  reason: RoundEndReason;
  /** Play time (s, one decimal): from the end of the countdown to the end (or the void). */
  durationS: number;
  guestsAtStart: number;
  escapes: number;
  /** Plates decided: eaten + refused + rescued (FR-19). */
  offers: number;
  platesAccepted: number;
  /** Plates refused (3 taps in time). refusals / offers is the refusal success rate. */
  refusals: number;
  teaUses: number;
  /** Stares used, misses included. */
  stareUses: number;
  /** Guests frozen by stares, summed. */
  stareFreezes: number;
  compliments: number;
  rescues: number;
  /** FR-38: watermelons cut (0 or 1). */
  watermelonUses: number;
  /** Plates offered that couldn't be refused (the Guest had refused REFUSAL_LIMIT in a row). */
  forcedPlates: number;
  /** Average smoothed round trip of the players (ms, whole), or null if none was measured. */
  avgRttMs: number | null;
  /** The longest single round trip measured during the round, any player (ms, whole), or null. */
  worstRttMs: number | null;
  /** Snapshots the server sent late (tick more than TICK_LATE_MS after the one before), % of the round's, one decimal; null if no tick ran. */
  lateSnapshotPct: number | null;
}

/** The keys a line may have, in order. Tests check a line has exactly these. */
export const TELEMETRY_KEYS = [
  'ts', 'roomId', 'roundNo', 'winner', 'reason', 'durationS', 'guestsAtStart', 'escapes', 'offers',
  'platesAccepted', 'refusals', 'teaUses', 'stareUses', 'stareFreezes', 'compliments', 'rescues', 'watermelonUses', 'forcedPlates', 'avgRttMs',
  'worstRttMs', 'lateSnapshotPct',
] as const satisfies readonly (keyof RoundTelemetry)[];

/** Host ability counts for the round, kept by the server's simulation. */
export interface AbilityCounts {
  teaUses: number;
  stareUses: number;
  stareFreezes: number;
  /** FR-38. */
  watermelonUses: number;
  /** Plates that couldn't be refused (REFUSAL_LIMIT). */
  forcedPlates: number;
}

export interface TelemetryInput {
  roomId: string;
  /** Play time in ms (0 if the round never left the countdown). */
  playedMs: number;
  counts: AbilityCounts;
  /** The players' smoothed round trips (ms) that were measured. */
  rttsMs: readonly number[];
  /** The longest raw round trip during the round (ms), if any was measured. */
  worstRttMs?: number | null;
  /** The round's late-snapshot share (%), if the tick ran. */
  lateSnapshotPct?: number | null;
  /** Server time (ms) of the round end. */
  now: number;
}

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

/**
 * Builds the telemetry line for a round from the results the players saw. Only totals over the
 * Guests are taken from `end`; its nicknames and ids never reach the line.
 */
export function roundTelemetry(end: RoundEndMsg, i: TelemetryInput): RoundTelemetry {
  const g = end.guests;
  return {
    ts: new Date(i.now).toISOString(),
    roomId: i.roomId,
    roundNo: end.roundNo,
    winner: end.winner === 'none' ? 'void' : end.winner,
    reason: end.reason,
    durationS: Math.round(Math.max(0, i.playedMs) / 100) / 10,
    guestsAtStart: g.length,
    escapes: g.filter((x) => x.escapedAtMs !== null).length,
    offers: sum(g.map((x) => x.offers)),
    platesAccepted: sum(g.map((x) => x.platesAccepted)),
    refusals: sum(g.map((x) => x.platesRefused)),
    teaUses: i.counts.teaUses,
    stareUses: i.counts.stareUses,
    stareFreezes: i.counts.stareFreezes,
    compliments: sum(g.map((x) => x.compliments)),
    rescues: sum(g.map((x) => x.rescues)),
    watermelonUses: i.counts.watermelonUses,
    forcedPlates: i.counts.forcedPlates,
    avgRttMs: i.rttsMs.length > 0 ? Math.round(sum(i.rttsMs) / i.rttsMs.length) : null,
    worstRttMs: i.worstRttMs == null ? null : Math.round(i.worstRttMs),
    lateSnapshotPct: i.lateSnapshotPct == null ? null : Math.round(i.lateSnapshotPct * 10) / 10,
  };
}

const DAY_MS = 24 * 60 * 60_000;

/**
 * PRD §11: telemetry is kept for TELEMETRY_KEEP_DAYS. Returns the lines to keep: readable JSON
 * with a `ts` no older than that. Unreadable lines are dropped too.
 */
export function dropOld(lines: readonly string[], now: number): string[] {
  const oldest = now - TELEMETRY_KEEP_DAYS * DAY_MS;
  return lines.filter((line) => {
    try {
      const ts = Date.parse((JSON.parse(line) as { ts?: unknown }).ts as string);
      return Number.isFinite(ts) && ts >= oldest;
    } catch {
      return false;
    }
  });
}
