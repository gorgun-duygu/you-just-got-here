// Local preferences (FR-28): sound on/off and camera shake on/off. Kept in this browser's
// localStorage only; never sent anywhere (no cookies, no tracking).

export interface Settings {
    sound: boolean;
    shake: boolean;
}

const KEY = 'yjgh.settings';
// Camera shake starts off for people who ask their system for reduced motion.
const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEFAULTS: Settings = { sound: true, shake: !reducedMotion };

function load(): Settings {
    try {
        const raw = localStorage.getItem(KEY);
        const saved = raw ? (JSON.parse(raw) as Partial<Settings>) : {};
        return {
            sound: typeof saved.sound === 'boolean' ? saved.sound : DEFAULTS.sound,
            shake: typeof saved.shake === 'boolean' ? saved.shake : DEFAULTS.shake,
        };
    } catch {
        return { ...DEFAULTS };
    }
}

let current = load();
const listeners = new Set<() => void>();

export const getSettings = (): Settings => current;

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
    current = { ...current, [key]: value };
    try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* private mode: keep it in memory */ }
    listeners.forEach((fn) => fn());
}

// Keep every tab of this browser in step: another tab saving the settings fires 'storage' here.
if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
        if (e.key !== KEY) return;
        current = load();
        listeners.forEach((fn) => fn());
    });
}

/** For React's useSyncExternalStore. */
export function subscribeSettings(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
}
