// The legal pages: direct addresses, STUN operator names, placeholders and hidden comments.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { VOICE_STUN_URLS } from '../src/constants';
import {
  fillLegal, legalPageFromPath, missingReleaseInfo, placeholdersIn, stripComments, stunHost, stunOperators,
} from '../src/legal';

const legalDir = fileURLToPath(new URL('../../client/src/legal/', import.meta.url));
const table = (l: string): Record<string, string> =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../client/src/i18n/${l}.json`, import.meta.url)), 'utf8'));

describe('legal pages', () => {
  it('opens a page from its direct address only', () => {
    expect(legalPageFromPath('/privacy')).toBe('privacy');
    expect(legalPageFromPath('/rules/')).toBe('rules');
    expect(legalPageFromPath('/credits')).toBe('credits');
    expect(legalPageFromPath('/')).toBeNull();
    expect(legalPageFromPath('/privacyx')).toBeNull();
    expect(legalPageFromPath('/html/123/index.html')).toBeNull();
  });

  it('names the operator of every STUN server the voice uses, in English and Turkish', () => {
    expect(stunHost('stun:stun.l.google.com:19302')).toBe('stun.l.google.com');
    const ops = stunOperators(VOICE_STUN_URLS);
    expect(ops.every((o) => o.nameKey !== null)).toBe(true);
    for (const o of ops) {
      expect(table('en')[o.nameKey!]).toBe('Google (USA)');
      expect(table('tr')[o.nameKey!]).toBe('Google (ABD)');
    }
    expect(stunOperators(['stun:stun.example.org:3478'])[0]!.nameKey).toBeNull();
  });

  it('fills placeholders, says "coming soon" for an empty one and drops HTML comments', () => {
    const md = 'By {NAME} ({EMAIL}).\n<!-- ONLY WITH TURN: - **{TURN}** relays. -->\nEnd {OTHER}';
    const out = fillLegal(md, { NAME: 'Ayşe', EMAIL: ' ' }, 'coming soon');
    expect(out).toBe('By Ayşe (coming soon).\nEnd {OTHER}');
    expect(out).not.toContain('TURN');
  });

  it('lists the empty release values', () => {
    expect(missingReleaseInfo({ NAME: 'A', EMAIL: '', DATE: '  ' })).toEqual(['EMAIL', 'DATE']);
    expect(missingReleaseInfo({ NAME: 'A', EMAIL: 'a@b.c', DATE: '1 Jan' })).toEqual([]);
  });

  it('the page texts only use placeholders that get filled, outside comments', () => {
    const files = readdirSync(legalDir).filter((f) => f.endsWith('.md'));
    expect(files.sort()).toEqual(['privacy.en.md', 'privacy.tr.md', 'rules.en.md', 'rules.tr.md']);
    for (const f of files) {
      const left = placeholdersIn(stripComments(readFileSync(`${legalDir}${f}`, 'utf8')));
      expect(left.filter((p) => !['NAME', 'EMAIL', 'DATE', 'STUN'].includes(p)), f).toEqual([]);
    }
  });

  it('release-info.json has exactly NAME, EMAIL and DATE', () => {
    const info = JSON.parse(readFileSync(`${legalDir}release-info.json`, 'utf8')) as object;
    expect(Object.keys(info).sort()).toEqual(['DATE', 'EMAIL', 'NAME']);
  });
});
