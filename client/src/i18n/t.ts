import { useSyncExternalStore } from 'react';
import { DEFAULT_LANGUAGE, isLanguage, pickLanguage, type Language } from '@yjgh/shared';
import en from './en.json';
import tr from './tr.json';

// FR-21: every UI string comes from a JSON table, one per language, with the same keys (checked
// by shared/test/i18n.test.ts). The first visit follows the browser; a choice in the picker is
// kept in this browser's localStorage only. Tabs don't follow each other's choice, so one tab can
// stay English while another is Turkish.
export type StringKey = keyof typeof en;

const TABLES: Record<Language, Record<string, string>> = { en, tr };
const KEY = 'yjgh.lang';

function initial(): Language {
    try {
        const saved = localStorage.getItem(KEY);
        if (isLanguage(saved)) return saved;
    } catch { /* storage blocked: follow the browser */ }
    if (typeof navigator === 'undefined') return DEFAULT_LANGUAGE;
    return pickLanguage(navigator.languages?.length ? navigator.languages : [navigator.language]);
}

let lang: Language = initial();
const listeners = new Set<() => void>();
const applyToPage = () => { if (typeof document !== 'undefined') document.documentElement.lang = lang; };
applyToPage();

export const getLanguage = (): Language => lang;

/** Switches the UI language at once (React re-renders; new game bubbles use it) and remembers it. */
export function setLanguage(next: Language): void {
    if (next === lang) return;
    lang = next;
    try { localStorage.setItem(KEY, next); } catch { /* private mode: for this visit only */ }
    applyToPage();
    listeners.forEach((fn) => fn());
}

export function subscribeLanguage(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

/** Re-renders the component when the language changes. */
export function useLanguage(): Language {
    return useSyncExternalStore(subscribeLanguage, getLanguage);
}

/** Looks up a string and fills `{name}` placeholders. Missing in a table: English, then the key. */
export function t(key: StringKey | (string & {}), vars: Record<string, string | number> = {}): string {
    const template = TABLES[lang][key] ?? en[key as StringKey] ?? key;
    return template.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`));
}
