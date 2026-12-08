// Pure helpers for the HUD (FR-14). The client renders; these only format numbers.

/** Time left as "m:ss". Seconds round up (so 0:00 means the round is really over); never negative. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil((Number.isFinite(ms) ? ms : 0) / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Fraction of a cooldown still to wait: 1 = just used, 0 = ready. Clamped to 0…1. */
export function cooldownLeft(readyAt: number, now: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.min(1, Math.max(0, (readyAt - now) / total));
}
