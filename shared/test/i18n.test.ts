// FR-21: the English and Turkish string tables (client/src/i18n) must match key for key and
// placeholder for placeholder, so no screen ever shows a raw key or an unfilled {name}.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '../src/language';

const load = (lang: string): Record<string, string> =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../client/src/i18n/${lang}.json`, import.meta.url)), 'utf8'));
const tables = Object.fromEntries(LANGUAGES.map((l) => [l, load(l)]));
const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('string tables', () => {
  const en = tables.en!;
  for (const lang of LANGUAGES.filter((l) => l !== 'en')) {
    const other = tables[lang]!;
    it(`${lang} has exactly the same keys as en`, () => {
      expect(Object.keys(other).filter((k) => !(k in en))).toEqual([]);
      expect(Object.keys(en).filter((k) => !(k in other))).toEqual([]);
    });
    it(`${lang} uses the same {placeholders} as en, key by key`, () => {
      const wrong = Object.keys(en).filter((k) => k in other && holes(en[k]!).join() !== holes(other[k]!).join());
      expect(wrong).toEqual([]);
    });
  }
  it('no value is empty', () => {
    for (const lang of LANGUAGES) {
      const empty = Object.entries(tables[lang]!).filter(([, v]) => !v.trim()).map(([k]) => k);
      expect(empty, lang).toEqual([]);
    }
  });
});

describe('Turkish grammar guards', () => {
  const tr = tables.tr!;
  it('never attaches a suffix to a {placeholder} (it would change with every name: Ali\'yi, Bo\'yu)', () => {
    const bad = Object.entries(tr).filter(([, v]) => /\}['’]?\p{L}/u.test(v)).map(([k, v]) => `${k}: ${v}`);
    expect(bad).toEqual([]);
  });
  it('no plural after a number placeholder ("3 oyuncu", not "3 oyuncular")', () => {
    const bad = Object.entries(tr)
      .filter(([, v]) => /\{(n|count|min|max|guests|need|minutes|seconds|s)\}\s+\p{L}*(lar|ler)\b/u.test(v))
      .map(([k, v]) => `${k}: ${v}`);
    expect(bad).toEqual([]);
  });
});
