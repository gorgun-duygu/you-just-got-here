// The Privacy and House rules texts (Markdown, one file per language, from the release kit) and the
// values filled into them. {NAME}, {EMAIL}, {DATE}: release-info.json, typed in by hand before launch;
// while one is empty the page says "coming soon" (a release build refuses to run: see
// client/scripts/release-check.ts). {STUN}: the STUN servers the voice chat really uses.
import { VOICE_STUN_URLS, fillLegal, stunOperators, type Language, type ReleaseInfo } from '@yjgh/shared';
import { t } from '../i18n/t';
import info from './release-info.json';
import privacyEn from './privacy.en.md?raw';
import privacyTr from './privacy.tr.md?raw';
import rulesEn from './rules.en.md?raw';
import rulesTr from './rules.tr.md?raw';

const TEXTS: Record<'privacy' | 'rules', Record<Language, string>> = {
    privacy: { en: privacyEn, tr: privacyTr },
    rules: { en: rulesEn, tr: rulesTr },
};

const releaseInfo = info as ReleaseInfo;

/** One release-info value, or "coming soon" while it is empty. */
export const releaseValue = (key: keyof ReleaseInfo): string => releaseInfo[key].trim() || t('legal.comingSoon');

/** "Google (USA), stun.l.google.com": each STUN operator in this language, then its server. */
export function stunLabel(): string {
    return stunOperators(VOICE_STUN_URLS)
        .map((s) => (s.nameKey ? `${t(s.nameKey)}, ${s.host}` : s.host))
        .join('; ');
}

/** The page's Markdown in this language, comments dropped and placeholders filled. */
export function legalMarkdown(page: 'privacy' | 'rules', lang: Language): string {
    return fillLegal(TEXTS[page][lang], { ...releaseInfo, STUN: stunLabel() }, t('legal.comingSoon'));
}
