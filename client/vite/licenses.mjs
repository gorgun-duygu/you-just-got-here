// Writes licenses.txt next to index.html in every production build (Fly.io and the itch.io ZIP): the
// full licence text and copyright notice of each npm package whose code or files reach the browser,
// found from the bundle itself (modules that render code, and CSS such as the @fontsource fonts),
// plus the project template's licence. A package with no licence file stops the build.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const LICENSE_FILE = /^(licen[cs]e|copying|ofl)(\.(md|txt))?$/i;
/** The template this client started from (phaserjs/template-react-ts); its licence is client/LICENSE. */
const TEMPLATE = { name: 'phaserjs/template-react-ts', note: 'Project template the game client started from', file: join(here, '..', 'LICENSE') };

/** "C:/x/node_modules/@scope/pkg/dist/a.js?x" → the package's folder, or null outside node_modules. */
function packageRoot(id) {
    const path = id.replace(/^\0/, '').split('?')[0].replace(/\\/g, '/');
    const i = path.lastIndexOf('/node_modules/');
    if (i < 0) return null;
    const rest = path.slice(i + '/node_modules/'.length).split('/');
    const name = rest[0].startsWith('@') ? `${rest[0]}/${rest[1]}` : rest[0];
    return { name, dir: `${path.slice(0, i)}/node_modules/${name}` };
}

/**
 * Packages shipped as one pre-built file with other people's code inside (the minifier strips their
 * comments): which of their npm dependencies are inlined, extra licence files in the package, and
 * the built file whose copyright comments are copied out. A change in the dependencies stops the
 * build, so an update gets looked at again.
 */
const PREBUILT = {
    phaser: { deps: ['eventemitter3'], files: [['Matter.js (modified copy inside Phaser)', 'src/physics/matter-js/lib/license.js']], dist: 'dist/phaser.esm.js' },
};
const OWN_NOTICE = /phaser studio|photon storm/i;

/** Every comment in `file` with a copyright line not by the package's own authors, in order, once each. */
function copyrightComments(file) {
    const lines = readFileSync(file, 'utf8').split(/\r?\n/);
    const out = [];
    let until = -1;
    for (let i = 0; i < lines.length; i++) {
        if (i <= until || !/copyright/i.test(lines[i]) || OWN_NOTICE.test(lines[i])) continue;
        let a = i, b = i;
        if (/^\s*\/\//.test(lines[i])) {
            while (a > 0 && /^\s*\/\//.test(lines[a - 1])) a--;
            while (b < lines.length - 1 && /^\s*\/\//.test(lines[b + 1])) b++;
        } else {
            while (a > 0 && !/\/\*/.test(lines[a])) a--;
            while (b < lines.length - 1 && !/\*\//.test(lines[b])) b++;
        }
        until = b;
        const text = lines.slice(a, b + 1).map((l) => l.replace(/^\s*(\/\*+|\*\/|\*(?!\/)|\/\/)\s?/, '').replace(/\s*\*\/\s*$/, '').trimEnd()).join('\n').trim();
        if (!out.includes(text)) out.push(text);
    }
    return out;
}

/** The licence sections for code inlined in a pre-built package (empty for any other package). */
function inlined(name, dir, pj) {
    const p = PREBUILT[name];
    if (!p) return [];
    const deps = Object.keys(pj.dependencies ?? {}).sort();
    if (deps.join() !== [...p.deps].sort().join()) throw new Error(`licenses.txt: ${name} now depends on ${deps.join(', ') || 'nothing'}; review PREBUILT in client/vite/licenses.mjs`);
    const parts = [];
    for (const dep of p.deps) {
        const ddir = join(dir, '..', dep);
        const dpj = JSON.parse(readFileSync(join(ddir, 'package.json'), 'utf8'));
        parts.push({ title: `${dep} ${dpj.version} (${dpj.license}), inlined in ${name}`, text: licenceText(ddir, dep) });
    }
    for (const [title, file] of p.files) {
        // The licence is a JS comment: drop the comment marks, keep the lines.
        const text = readFileSync(join(dir, file), 'utf8').split(/\r?\n/).map((l) => l.replace(/^[ \t]*\/?\*+\/?[ \t]?/, '').trimEnd()).join('\n').trim();
        parts.push({ title, text });
    }
    const notices = copyrightComments(join(dir, p.dist));
    if (notices.length) parts.push({ title: `other open-source code inside ${name}, with its notices as they appear in the source`, text: notices.join('\n\n---\n\n') });
    return parts;
}

function licenceText(dir, name) {
    const file = readdirSync(dir).find((f) => LICENSE_FILE.test(f));
    if (!file) throw new Error(`licenses.txt: ${name} has no licence file in ${dir}; add its text by hand before shipping`);
    return readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n').trim();
}

export function licenses() {
    return {
        name: 'yjgh-licenses',
        apply: 'build',
        generateBundle(_options, bundle) {
            const roots = new Map();
            const add = (id) => { const r = packageRoot(id); if (r && !roots.has(r.name)) roots.set(r.name, r.dir); };
            for (const chunk of Object.values(bundle)) {
                if (chunk.type !== 'chunk') continue;
                for (const [id, m] of Object.entries(chunk.modules)) if (m.renderedLength > 0) add(id);
            }
            // CSS (the fonts) leaves no rendered JS behind, but its files are shipped.
            for (const id of this.getModuleIds()) if (/\.css($|\?)/.test(id)) add(id);
            const pkgs = [...roots].map(([name, dir]) => {
                const pj = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
                const repo = typeof pj.repository === 'string' ? pj.repository : pj.repository?.url;
                return { name, version: pj.version, license: pj.license ?? 'see below', repo, text: licenceText(dir, name), inside: inlined(name, dir, pj) };
            }).sort((a, b) => a.name.localeCompare(b.name));
            if (!existsSync(TEMPLATE.file)) throw new Error(`licenses.txt: ${TEMPLATE.file} is missing`);
            const rule = '='.repeat(72);
            const out = [
                'You Just Got Here! - third-party software in this game',
                rule,
                '',
                'The game page includes the following open-source software. Each one\'s full licence text',
                'and copyright notice follow below, as found in the installed package.',
                '',
                ...pkgs.flatMap((p) => [`- ${p.name} ${p.version} (${p.license})`, ...p.inside.map((x) => `    includes ${x.title}`)]),
                `- ${TEMPLATE.name} (MIT): ${TEMPLATE.note.toLowerCase()}`,
                '',
                ...pkgs.flatMap((p) => [rule, `${p.name} ${p.version}`, `Licence: ${p.license}`, ...(p.repo ? [`Source: ${p.repo.replace(/^git\+/, '')}`] : []), rule, '', p.text, '', ...p.inside.flatMap((x) => ['-'.repeat(72), x.title, '-'.repeat(72), '', x.text, '']), '']),
                rule, TEMPLATE.name, TEMPLATE.note, 'Licence: MIT', 'Source: https://github.com/phaserjs/template-react-ts', rule, '',
                readFileSync(TEMPLATE.file, 'utf8').replace(/\r\n/g, '\n').trim(), '',
            ].join('\n');
            this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: out });
        },
    };
}
