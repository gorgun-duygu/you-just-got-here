import { io, type Socket } from 'socket.io-client';
import {
  C2S,
  DEFAULT_SERVER_PORT,
  HOME_IDLE_DISCONNECT_MS,
  PROTOCOL_VERSION,
  WAKE_WAIT_MS,
  type ClientToServerEvents,
  type ErrorCode,
  type JoinResult,
  type RoomPeekRes,
  type ServerToClientEvents,
} from '@yjgh/shared';
import { loadResume, newestTokenForRoom, saveResume, tokenFor } from './resume';
import { kickMinutesLeft } from './kicked';

// VITE_SERVER_URL wins if set. Otherwise: the dev client (Vite, port 8080) talks to the dev server
// on DEFAULT_SERVER_PORT, and a production build talks to the server it was loaded from.
const serverUrl: string =
    import.meta.env.VITE_SERVER_URL
    ?? (import.meta.env.DEV ? `http://localhost:${DEFAULT_SERVER_PORT}` : window.location.origin);

/** How long create/join wait for the server's answer (ms). */
const ACK_TIMEOUT_MS = 5000;

// The one socket for the whole app. Module-level, so React StrictMode's
// double-mount can't open a second connection. It connects only when needed (create, join, an
// invite link, or a place to take back), so an open Home tab doesn't keep the server awake.
export const socket: Socket<ServerToClientEvents, ClientToServerEvents> =
    io(serverUrl, { transports: ['websocket'], autoConnect: false, auth: { v: PROTOCOL_VERSION } });

/**
 * This page and the server speak different wire formats (PROTOCOL_VERSION: the itch.io page and
 * the server are updated separately). Then nothing more is sent or received: refresh the page.
 */
let outdated = false;
const outdatedListeners = new Set<() => void>();
export function markOutdated(): void {
    if (outdated) return;
    outdated = true;
    console.warn('[socket] this page is older or newer than the server: refresh the page');
    socket.disconnect();
    for (const fn of outdatedListeners) fn();
}
export function onOutdated(fn: () => void): () => void {
    outdatedListeners.add(fn);
    if (outdated) fn();
    return () => outdatedListeners.delete(fn);
}
const OUTDATED: JoinResult = { ok: false, error: { code: 'PROTOCOL_MISMATCH' satisfies ErrorCode } };

/** When the socket was last needed (local ms); on Home with no room it closes after HOME_IDLE_DISCONNECT_MS. */
let lastUsed = performance.now();
/** Does this tab hold a place in a room (or is it about to get one back)? */
const inRoom = (): boolean => loadResume() !== null;

/** How long (ms) a connection takes before we say the server is waking up. */
const WAKE_NOTICE_MS = 800;

/**
 * Connects if needed and waits for it, up to WAKE_WAIT_MS: a server that was asleep (Fly.io stops
 * it when nobody plays) takes a few seconds to start. `onWaking(true)` once it takes a while.
 */
export function ensureConnected(onWaking?: (waking: boolean) => void): Promise<boolean> {
    lastUsed = performance.now();
    if (socket.connected) return Promise.resolve(true);
    if (outdated) return Promise.resolve(false);
    return new Promise((resolve) => {
        const notice = setTimeout(() => onWaking?.(true), WAKE_NOTICE_MS);
        const giveUp = setTimeout(() => done(false), WAKE_WAIT_MS);
        const ok = () => done(true);
        const refused = () => { if (outdated) done(false); };
        function done(connected: boolean) {
            clearTimeout(notice);
            clearTimeout(giveUp);
            socket.off('connect', ok);
            socket.off('connect_error', refused);
            onWaking?.(false);
            lastUsed = performance.now();
            resolve(connected);
        }
        socket.on('connect', ok);
        socket.on('connect_error', refused);
        socket.connect(); // socket.io keeps retrying with backoff until it gets through
    });
}

// A tab that had a place (FR-17, e.g. after a reload) connects at once to take it back.
if (inRoom()) socket.connect();

// On Home with no room: let the connection go after a while unused, so the server can sleep.
setInterval(() => {
    if (socket.connected && !inRoom() && performance.now() - lastUsed > HOME_IDLE_DISCONNECT_MS) socket.disconnect();
}, HOME_IDLE_DISCONNECT_MS / 4);

socket.on('connect', () => {
    console.log('[socket] connected', socket.id);
});

socket.on('disconnect', (reason) => {
    console.log('[socket] disconnected', reason);
    // Without a place to go back to, don't keep knocking (a retry would wake a sleeping server).
    if (!inRoom() && socket.active) socket.disconnect();
});

socket.on('connect_error', (err) => {
    if (err.message === 'PROTOCOL_MISMATCH') return markOutdated();
    console.warn('[socket] connect error:', err.message);
});

const TIMEOUT: JoinResult = { ok: false, error: { code: 'NO_ANSWER' } };

/** Remembers the session token from a successful answer (FR-17). */
function remember(res: JoinResult, nickname: string): JoinResult {
    if (res.ok) saveResume({ code: res.state.code, nickname, token: res.token });
    return res;
}

export async function createRoom(nickname: string, onWaking?: (waking: boolean) => void): Promise<JoinResult> {
    if (!(await ensureConnected(onWaking))) return outdated ? OUTDATED : TIMEOUT;
    try {
        return remember(await socket.timeout(ACK_TIMEOUT_MS).emitWithAck(C2S.RoomCreate, { nickname }), nickname);
    } catch {
        return TIMEOUT;
    }
}

/** Joins a room. A token saved for this code + nickname (FR-17) takes our old place back if we have one. */
export async function joinRoom(code: string, nickname: string, token = tokenFor(code, nickname), onWaking?: (waking: boolean) => void): Promise<JoinResult> {
    // Kick: removed from this room in this browser, under any nickname or tab: don't even ask.
    if (kickMinutesLeft(code) > 0) return { ok: false, error: { code: 'KICKED' } };
    if (!(await ensureConnected(onWaking))) return outdated ? OUTDATED : TIMEOUT;
    try {
        const req = token ? { code, nickname, token } : { code, nickname };
        return remember(await socket.timeout(ACK_TIMEOUT_MS).emitWithAck(C2S.RoomJoin, req), nickname);
    } catch {
        return TIMEOUT;
    }
}

/** Invite link: can we join this room now (or rejoin it with a saved token)? Never joins. */
export async function peekRoom(code: string, token = newestTokenForRoom(code)): Promise<RoomPeekRes> {
    if (kickMinutesLeft(code) > 0) return { status: 'kicked' };
    if (!(await ensureConnected())) return { status: 'limited' };
    try {
        return await socket.timeout(ACK_TIMEOUT_MS).emitWithAck(C2S.RoomPeek, token ? { code, token } : { code });
    } catch {
        return { status: 'limited' }; // no answer: just show the normal form
    }
}

/** FR-17: rejoin the room this tab was in, with its token. Null if there is nothing to rejoin. */
export async function rejoinSaved(): Promise<JoinResult | null> {
    const r = loadResume();
    return r ? joinRoom(r.code, r.nickname, r.token) : null;
}

/** "We're still here!" in a room about to close for being idle. */
export function stillHere(): void {
    socket.emit(C2S.RoomStillHere);
}

export function setReady(ready: boolean): void {
    socket.emit(C2S.RoomReady, { ready });
}

export function startRound(): void {
    socket.emit(C2S.RoomStart);
}

export function kickPlayer(playerId: string): void {
    socket.emit(C2S.RoomKick, { playerId });
}
