// FR-18: the round telemetry log. One JSON line per round (see shared/src/telemetry.ts for what is in
// it: totals only, nothing personal). Lines older than 90 days are dropped at start-up and once a day.
// A failure here is logged in one line and never affects the game.
import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { TELEMETRY_FILE_NAME, TELEMETRY_PRUNE_INTERVAL_MS, dropOld, type RoundTelemetry } from '@yjgh/shared';

export interface Telemetry {
  /** Where the log is (for the start-up message). */
  file: string;
  record(line: RoundTelemetry): void;
  /** Resolves once every write and prune so far is done (before the server exits). */
  flush(): Promise<void>;
}

export function createTelemetry(dir: string): Telemetry {
  const file = join(dir, TELEMETRY_FILE_NAME);
  // One file operation at a time, so a prune never races an append.
  let queue: Promise<void> = mkdir(dir, { recursive: true }).then(() => undefined);
  const run = (what: string, op: () => Promise<void>) => {
    queue = queue.then(op).catch((err: NodeJS.ErrnoException) => {
      console.warn(`[telemetry] ${what} failed: ${err.code ?? err.message}`);
    });
  };

  const prune = () => run('prune', async () => {
    let text: string;
    try {
      text = await readFile(file, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return; // nothing logged yet
      throw err;
    }
    const lines = text.split('\n').filter(Boolean);
    const kept = dropOld(lines, Date.now());
    if (kept.length === lines.length) return;
    const tmp = `${file}.tmp`;
    await writeFile(tmp, kept.map((l) => `${l}\n`).join(''));
    await rename(tmp, file);
    console.log(`[telemetry] dropped ${lines.length - kept.length} old line(s)`);
  });

  prune();
  setInterval(prune, TELEMETRY_PRUNE_INTERVAL_MS).unref();

  return {
    file,
    record(line) {
      run('write', () => appendFile(file, `${JSON.stringify(line)}\n`));
    },
    flush: () => queue,
  };
}
