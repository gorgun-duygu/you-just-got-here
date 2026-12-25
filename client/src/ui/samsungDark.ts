import { useState, useSyncExternalStore } from 'react';

/**
 * FR-37 extra: Samsung Internet darkens pages that say they're light only ("only light" doesn't
 * stop its dark mode). There we declare dark support instead, while every colour stays the same
 * light one (the stylesheet sets them all explicitly), which its dark mode should leave alone.
 * It can't be tested headless: check it on a Samsung phone with dark mode on.
 */
export const isSamsungInternet = typeof navigator !== 'undefined' && /SamsungBrowser/i.test(navigator.userAgent);

export function installSamsungColorScheme(): void {
    if (!isSamsungInternet) return;
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', 'light dark');
    document.documentElement.classList.add('samsung');
}

const DISMISS_KEY = 'yjgh.samsungDarkTip';
const dark = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
function subscribe(l: () => void): () => void {
    dark?.addEventListener('change', l);
    return () => dark?.removeEventListener('change', l);
}

/** The one-line Home tip: Samsung Internet with dark mode on, until dismissed (kept on this device only). */
export function useSamsungDarkTip(): { show: boolean; dismiss: () => void } {
    const isDark = useSyncExternalStore(subscribe, () => dark?.matches ?? false);
    const [dismissed, setDismissed] = useState(() => {
        try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; }
    });
    const dismiss = () => {
        setDismissed(true);
        try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* private mode: hide for now */ }
    };
    return { show: isSamsungInternet && isDark && !dismissed, dismiss };
}
