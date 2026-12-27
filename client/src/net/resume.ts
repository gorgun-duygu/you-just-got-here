// FR-17: where the client keeps its session token, so it can take its place back after a
// dropped connection. The token is a random secret from the server, nothing else is stored.
//
// - sessionStorage (this tab): the room we are in, so a dropped socket or a reload rejoins on its own.
// - localStorage, by room code + nickname: so the same player can reopen a closed tab and
//   rejoin by typing the same code and name. Entries older than TOKEN_KEEP_MS are thrown away.
import { ROOM_EMPTY_TTL_MS } from '@yjgh/shared';

export interface Resume {
    code: string;
    nickname: string;
    token: string;
}

const TAB_KEY = 'yjgh.resume';
const TOKENS_KEY = 'yjgh.tokens';
/** A room with nobody left is gone after ROOM_EMPTY_TTL_MS, so older tokens can't work anyway. */
const TOKEN_KEEP_MS = ROOM_EMPTY_TTL_MS;

type Tokens = Record<string, { token: string; at: number }>;

const keyOf = (code: string, nickname: string): string => `${code.toUpperCase()}/${nickname.trim().toLowerCase()}`;

type Kind = 'local' | 'session';
/** The storage, or null where even touching it throws (storage blocked, e.g. in a third-party frame). */
function storage(kind: Kind): Storage | null {
    try {
        return kind === 'local' ? window.localStorage : window.sessionStorage;
    } catch {
        return null;
    }
}

function read<T>(kind: Kind, key: string): T | null {
    try {
        const raw = storage(kind)?.getItem(key);
        return raw ? (JSON.parse(raw) as T) : null;
    } catch {
        return null; // storage blocked or junk: behave as if nothing was saved
    }
}

function write(kind: Kind, key: string, value: unknown): void {
    try {
        storage(kind)?.setItem(key, JSON.stringify(value));
    } catch {
        // storage blocked: reconnect just won't survive a reload
    }
}

function freshTokens(now = Date.now()): Tokens {
    const all = read<Tokens>('local', TOKENS_KEY) ?? {};
    for (const k of Object.keys(all)) if (now - (all[k]?.at ?? 0) > TOKEN_KEEP_MS) delete all[k];
    return all;
}

/** Start-up: drop expired tokens now, not only when one is next looked up (privacy notice). */
export function pruneTokens(): void {
    const all = read<Tokens>('local', TOKENS_KEY);
    if (!all) return;
    const fresh = freshTokens();
    if (Object.keys(fresh).length === Object.keys(all).length) return;
    if (Object.keys(fresh).length) write('local', TOKENS_KEY, fresh);
    else {
        try { storage('local')?.removeItem(TOKENS_KEY); } catch { /* blocked */ }
    }
}

/** Remember the room this tab is in (after a successful create/join). */
export function saveResume(r: Resume): void {
    write('session', TAB_KEY, r);
    const all = freshTokens();
    all[keyOf(r.code, r.nickname)] = { token: r.token, at: Date.now() };
    write('local', TOKENS_KEY, all);
}

/** The room this tab was in, if any. */
export function loadResume(): Resume | null {
    return read<Resume>('session', TAB_KEY);
}

/** A token saved earlier for this code + nickname (e.g. from a tab that was closed). */
export function tokenFor(code: string, nickname: string): string | undefined {
    return freshTokens()[keyOf(code, nickname)]?.token;
}

/** Invite link: the newest token this browser saved for a room, under any nickname. */
export function newestTokenForRoom(code: string): string | undefined {
    const prefix = `${code.toUpperCase()}/`;
    let best: { token: string; at: number } | undefined;
    for (const [k, v] of Object.entries(freshTokens())) if (k.startsWith(prefix) && (!best || v.at > best.at)) best = v;
    return best?.token;
}

/** Forget the room (we left on purpose, or the server no longer knows us). */
export function clearResume(): void {
    const r = loadResume();
    try {
        storage('session')?.removeItem(TAB_KEY);
    } catch {
        // nothing to do
    }
    if (!r) return;
    const all = freshTokens();
    delete all[keyOf(r.code, r.nickname)];
    write('local', TOKENS_KEY, all);
}
