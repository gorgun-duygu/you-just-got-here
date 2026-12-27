// Before a build: are the Privacy, House rules and Credits pages complete?
// - {NAME}, {EMAIL}, {DATE} must be filled in, in client/src/legal/release-info.json;
// - every STUN server the voice uses must have a known operator name, in both string tables;
// - no other {PLACEHOLDER} may be left in the texts (HTML comments don't count: they are never shown).
// `--strict` (build:release, build:itch): any problem stops the build. Otherwise (npm run build, the
// Fly.io deploy) the build goes on, the pages say "coming soon", and a warning is printed.
// Run: tsx client/scripts/release-check.ts [--strict]
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { RELEASE_INFO_KEYS, VOICE_STUN_URLS, missingReleaseInfo, placeholdersIn, stripComments, stunOperators } from '@yjgh/shared';

const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));
const FILLED = new Set<string>([...RELEASE_INFO_KEYS, 'STUN']);

export function releaseProblems(): string[] {
  const problems: string[] = [];
  const info = JSON.parse(readFileSync(here('../src/legal/release-info.json'), 'utf8')) as Record<string, unknown>;
  for (const k of missingReleaseInfo(info)) problems.push(`{${k}} is empty: fill in "${k}" in client/src/legal/release-info.json`);
  if (typeof info.EMAIL === 'string' && info.EMAIL.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(info.EMAIL.trim())) {
    problems.push(`EMAIL "${info.EMAIL}" doesn't look like an e-mail address (client/src/legal/release-info.json)`);
  }

  const tables = ['en', 'tr'].map((l) => [l, JSON.parse(readFileSync(here(`../src/i18n/${l}.json`), 'utf8')) as Record<string, string>] as const);
  for (const s of stunOperators(VOICE_STUN_URLS)) {
    if (!s.nameKey) {
      problems.push(`STUN server "${s.host}" has no known operator: add it to STUN_PROVIDERS in shared/src/legal.ts (and its name to the string tables) before release`);
      continue;
    }
    for (const [lang, table] of tables) if (!table[s.nameKey]?.trim()) problems.push(`"${s.nameKey}" (the STUN operator's name) is missing in client/src/i18n/${lang}.json`);
  }

  const dir = here('../src/legal/');
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.md'))) {
    const left = placeholdersIn(stripComments(readFileSync(`${dir}${f}`, 'utf8'))).filter((p) => !FILLED.has(p));
    for (const p of new Set(left)) problems.push(`client/src/legal/${f} has {${p}}, which nothing fills in`);
  }
  return problems;
}

/** Prints the problems; returns false if the build must stop. */
export function checkRelease(strict: boolean): boolean {
  const problems = releaseProblems();
  if (problems.length === 0) {
    console.log('[release-check] Privacy, House rules and Credits are complete.');
    return true;
  }
  const bar = '='.repeat(78);
  const lines = problems.map((p) => `  - ${p}`).join('\n');
  if (strict) {
    console.error(`\n${bar}\n[release-check] RELEASE BUILD STOPPED: the legal pages are not complete.\n${lines}\n${bar}\n`);
    return false;
  }
  console.warn(`\n${bar}\n[release-check] WARNING: the legal pages are not complete. This build shows\n"coming soon" in their place. Fix before launch (build:release / build:itch refuse):\n${lines}\n${bar}\n`);
  return true;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!checkRelease(process.argv.includes('--strict'))) process.exit(1);
}
