import { useSyncExternalStore } from 'react';
import { legalPageFromPath, type LegalPageName } from '@yjgh/shared';

// Which of Privacy, House rules and Credits is open (one at a time, over whatever screen is showing).
// Opening one is local only: the room, the round and voice carry on underneath.
// A direct address (/privacy, /rules, /credits) opens that page on load; closing it takes the page
// name out of the address, so a reload shows the game.

const fromPath = typeof window !== 'undefined' ? legalPageFromPath(window.location.pathname) : null;
let open: LegalPageName | null = fromPath;
let pathPending = fromPath !== null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

export function openLegal(page: LegalPageName): void {
    open = page;
    emit();
}

export function closeLegal(): void {
    open = null;
    if (pathPending) {
        pathPending = false;
        const url = new URL(window.location.href);
        url.pathname = url.pathname.replace(/(privacy|rules|credits)\/?$/, '');
        window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    }
    emit();
}

const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
};

export const useLegalPage = (): LegalPageName | null => useSyncExternalStore(subscribe, () => open);
