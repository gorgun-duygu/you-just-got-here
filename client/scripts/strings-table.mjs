// FR-21: writes every UI string as one Markdown table (key | English | Turkish), for reading the
// translation in one place. Optional: a JSON file of notes ({ "key": "why I'm unsure" }); those
// keys come first, under their own heading.
// Run: node client/scripts/strings-table.mjs <out.md> [notes.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const en = JSON.parse(readFileSync(here('../src/i18n/en.json'), 'utf8'));
const tr = JSON.parse(readFileSync(here('../src/i18n/tr.json'), 'utf8'));
const [out, notesFile] = process.argv.slice(2);
if (!out) throw new Error('usage: node client/scripts/strings-table.mjs <out.md> [notes.json]');
const notes = notesFile ? JSON.parse(readFileSync(notesFile, 'utf8')) : {};

const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const rows = (keys, withNote) => keys.map((k) => `| \`${k}\` | ${cell(en[k])} | ${cell(tr[k])} |${withNote ? ` ${cell(notes[k])} |` : ''}`);

const unsure = Object.keys(notes).filter((k) => k in en);
const lines = ['# You Just Got Here! — all UI strings', ''];
if (unsure.length) {
  lines.push(`## Not sure about these (${unsure.length})`, '', '| Key | English | Turkish | Why |', '| --- | --- | --- | --- |', ...rows(unsure, true), '');
}
lines.push(`## All strings (${Object.keys(en).length})`, '', '| Key | English | Turkish |', '| --- | --- | --- |', ...rows(Object.keys(en), false), '');
writeFileSync(out, lines.join('\n'));
console.log(`${out}: ${Object.keys(en).length} strings, ${unsure.length} flagged`);
