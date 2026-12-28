// Load-test mode (LOAD_TEST=1, LOAD_TEST_KEY): no telemetry, a status line every 10 s, GET /loadz
// for the bot script, and bots with the key skip the per-IP join limit. It may only run on this PC
// (not on Fly) or on the Fly app LOAD_TEST_APP; anywhere else the server refuses to start.
import { timingSafeEqual } from 'node:crypto';
import { LOAD_TEST_APP, LOAD_TEST_KEY_MIN_LENGTH } from '@yjgh/shared';

export type LoadTestMode = { enabled: false } | { enabled: true; key: string | null };

/** Reads the mode from the environment; throws (with a reason to log) where it isn't allowed. */
export function loadTestMode(env: NodeJS.ProcessEnv): LoadTestMode {
  const flag = env.LOAD_TEST;
  const key = env.LOAD_TEST_KEY;
  if (flag === undefined && key === undefined) return { enabled: false };
  const app = env.FLY_APP_NAME;
  if (app !== undefined && app !== LOAD_TEST_APP) {
    throw new Error(`LOAD_TEST / LOAD_TEST_KEY are set on the Fly app "${app}": they are only allowed on "${LOAD_TEST_APP}" or off Fly. Remove them.`);
  }
  if (flag !== '1') throw new Error('LOAD_TEST_KEY is set without LOAD_TEST=1');
  if (app !== undefined && (key === undefined || key.length < LOAD_TEST_KEY_MIN_LENGTH)) {
    throw new Error(`on Fly, load-test mode needs a LOAD_TEST_KEY of at least ${LOAD_TEST_KEY_MIN_LENGTH} characters (a secret)`);
  }
  return { enabled: true, key: key ?? null };
}

/** Does `given` match the key? Constant time; false without a key. */
export function keyMatches(mode: LoadTestMode, given: unknown): boolean {
  if (!mode.enabled || mode.key === null || typeof given !== 'string') return false;
  const a = Buffer.from(given), b = Buffer.from(mode.key);
  return a.length === b.length && timingSafeEqual(a, b);
}
