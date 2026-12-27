// Kick: this browser remembers being removed from a room, so neither another nickname nor another
// tab (nor the invite link) can get back in before the ban ends. localStorage only: the room code
// and when it ends, nothing is sent anywhere. Entries go once their time is up.
import { banMinutesLeft, isBanned, normalizeRoomCode } from '@yjgh/shared';

const KEY = 'yjgh.kicked';
type Kicks = Record<string, number>; // room code → local ms when the ban ends

function read(now = Date.now()): Kicks {
    let all: Kicks = {};
    try { all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Kicks; } catch { /* blocked or junk */ }
    let changed = false;
    for (const [code, until] of Object.entries(all)) if (!isBanned(until, now)) { delete all[code]; changed = true; }
    if (changed) write(all);
    return all;
}
function write(all: Kicks): void {
    try {
        if (Object.keys(all).length) localStorage.setItem(KEY, JSON.stringify(all));
        else localStorage.removeItem(KEY);
    } catch { /* private mode: the server's token check still holds for this tab */ }
}

/** The room creator removed us: remember the room until the ban ends. */
export function rememberKick(code: string, banMs: number, now = Date.now()): void {
    const all = read(now);
    all[code.toUpperCase()] = now + banMs;
    write(all);
}

/** Whole minutes this browser must still wait to join `code` (0 if it may join). */
export function kickMinutesLeft(code: string | null | undefined, now = Date.now()): number {
    const c = normalizeRoomCode(code ?? '');
    const until = c ? read(now)[c] : undefined;
    return until !== undefined && isBanned(until, now) ? banMinutesLeft(until, now) : 0;
}

/** The room we were last removed from (this visit), for Home's message. */
let lastKick: string | null = null;
export const lastKickedRoom = (): string | null => lastKick;
export function noteKicked(code: string): void { lastKick = code.toUpperCase(); }

/** Start-up: forget bans that have ended now, not only when a room code is next checked (privacy notice). */
export function pruneKicks(): void { read(); }
