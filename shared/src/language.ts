// FR-21: the UI languages and how the first visit picks one. Pure, so it is unit-tested.

/** The languages the UI ships in (each has a full string table in client/src/i18n). */
export const LANGUAGES = ['en', 'tr'] as const;
export type Language = (typeof LANGUAGES)[number];
export const DEFAULT_LANGUAGE: Language = 'en';

export const isLanguage = (v: unknown): v is Language => typeof v === 'string' && (LANGUAGES as readonly string[]).includes(v);

/**
 * The first browser language we support, by its base tag, in the browser's order:
 * ["en-US", "tr"] → en, ["tr-TR", "en"] → tr, ["de"] → en (the default).
 */
export function pickLanguage(preferred: readonly string[] | undefined): Language {
  for (const tag of preferred ?? []) {
    const base = String(tag).trim().toLowerCase().split(/[-_]/)[0];
    if (isLanguage(base)) return base;
  }
  return DEFAULT_LANGUAGE;
}
