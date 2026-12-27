// npm run build:itch: the client as an itch.io HTML upload, release/you-just-got-here-itch.zip.
// - It talks to the public server and its links (Share, "Open in a new tab") open the public game:
//   VITE_SERVER_URL and VITE_PUBLIC_URL = PUBLIC_GAME_URL.
// - index.html at the root of the ZIP, relative paths (Vite base './'), no source maps, no dotfiles,
//   and none of the values from the repo's .env (TURN secrets) anywhere in it.
// - The legal pages must be complete (release-check --strict).
// Options, for local tests only: --server <url> (another game server), --out <file.zip>,
// --allow-incomplete (build even with empty release-info values).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLIC_GAME_URL } from '@yjgh/shared';
import { checkRelease } from './release-check';
import { listZip, makeZip, type ZipEntry } from './zip';

const clientDir = fileURLToPath(new URL('..', import.meta.url));
const repo = resolve(clientDir, '..');
const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const server = arg('--server') ?? PUBLIC_GAME_URL;
const zipPath = resolve(repo, arg('--out') ?? 'release/you-just-got-here-itch.zip');
const outDir = join(repo, 'release', 'itch-build');

const fail = (msg: string): never => {
  console.error(`\n[build:itch] STOPPED: ${msg}\n`);
  process.exit(1);
};

if (!checkRelease(!process.argv.includes('--allow-incomplete'))) process.exit(1);

// 1. Build.
rmSync(outDir, { recursive: true, force: true });
const vite = join(repo, 'node_modules', 'vite', 'bin', 'vite.js');
const built = spawnSync(process.execPath, [vite, 'build', '--config', 'vite/config.prod.mjs', '--outDir', outDir, '--emptyOutDir'], {
  cwd: clientDir,
  stdio: 'inherit',
  env: { ...process.env, VITE_SERVER_URL: server, VITE_PUBLIC_URL: PUBLIC_GAME_URL },
});
if (built.status !== 0) fail('vite build failed');

// 2. Collect and check the files.
const files: string[] = [];
const walk = (d: string) => {
  for (const name of readdirSync(d)) {
    const p = join(d, name);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(p);
  }
};
walk(outDir);
const names = files.map((f) => relative(outDir, f).split(sep).join('/')).sort();

if (!names.includes('index.html')) fail('no index.html at the root');
if (!names.includes('licenses.txt')) fail('no licenses.txt at the root (Credits links to it)');
const maps = names.filter((n) => n.endsWith('.map'));
if (maps.length) fail(`source maps in the build: ${maps.join(', ')}`);
const dot = names.filter((n) => n.split('/').some((part) => part.startsWith('.')));
if (dot.length) fail(`hidden files in the build: ${dot.join(', ')}`);

const html = readFileSync(join(outDir, 'index.html'), 'utf8');
const absolute = [...html.matchAll(/(?:src|href)="(\/[^"/][^"]*)"/g)].map((m) => m[1]);
if (absolute.length) fail(`index.html uses absolute paths (they break on itch.io): ${absolute.join(', ')}`);

// No value from the repo's .env (e.g. TURN credentials) may end up in a file.
const secrets: string[] = [];
const envFile = join(repo, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = /^\s*[A-Z0-9_]+\s*=\s*["']?(.*?)["']?\s*$/.exec(line);
    if (m && m[1]!.length >= 6) secrets.push(m[1]!);
  }
}
const entries: ZipEntry[] = names.map((name) => ({ name, data: readFileSync(join(outDir, ...name.split('/'))) }));
for (const e of entries) {
  const text = e.data.toString('latin1');
  if (secrets.some((s) => text.includes(s))) fail(`${e.name} contains a value from .env`);
}
const bundle = entries.filter((e) => e.name.endsWith('.js')).map((e) => e.data.toString('utf8')).join('\n');
if (!bundle.includes(server)) fail(`the bundle doesn't contain the server address ${server}`);

// 3. Zip, then read the ZIP back: same names, same case, forward slashes.
mkdirSync(dirname(zipPath), { recursive: true });
const zip = makeZip(entries);
writeFileSync(zipPath, zip);
const listed = listZip(readFileSync(zipPath));
const same = listed.length === names.length && listed.every((l, i) => l.name === names[i]);
if (!same) fail('the ZIP listing does not match the build folder');
if (listed.some((l) => l.name.includes('\\'))) fail('a ZIP path has a backslash');

console.log(`\n[build:itch] ${relative(repo, zipPath).split(sep).join('/')}: ${listed.length} files, ${(zip.length / 1024 / 1024).toFixed(2)} MB`);
console.log(`[build:itch] server ${server}, public address ${PUBLIC_GAME_URL}`);
for (const l of listed) console.log(`  ${l.name}  (${l.size} B)`);
