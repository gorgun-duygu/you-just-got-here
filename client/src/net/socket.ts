import { io, type Socket } from 'socket.io-client';
import {
  C2S,
  DEFAULT_SERVER_PORT,
  type ClientToServerEvents,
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
// double-mount can't open a second connection.
export const socket: Socket<ServerToClientEvents, ClientToServerEvents> =
    io(serverUrl, { transports: ['websocket'] });

socket.on('connect', () => {
    console.log('[socket] connected', socket.id);
});

socket.on('disconnect', (reason) => {
    console.log('[socket] disconnected', reason);
});

socket.on('connect_error', (err) => {
    console.warn('[socket] connect error:', err.message);
});

const TIMEOUT: JoinResult = { ok: false, error: { code: 'NO_ANSWER' } };

/** Remembers the session token from a successful answer (FR-17). */
function remember(res: JoinResult, nickname: string): JoinResult {
    if (res.ok) saveResume({ code: res.state.code, nickname, token: res.token });
    return res;
}

export async function createRoom(nickname: string): Promise<JoinResult> {
    try {
        return remember(await socket.timeout(ACK_TIMEOUT_MS).emitWithAck(C2S.RoomCreate, { nickname }), nickname);
    } catch {
        return TIMEOUT;
    }
}

/** Joins a room. A token saved for this code + nickname (FR-17) takes our old place back if we have one. */
export async function joinRoom(code: string, nickname: string, token = tokenFor(code, nickname)): Promise<JoinResult> {
    // Kick: removed from this room in this browser, under any nickname or tab: don't even ask.
    if (kickMinutesLeft(code) > 0) return { ok: false, error: { code: 'KICKED' } };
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

export function setReady(ready: boolean): void {
    socket.emit(C2S.RoomReady, { ready });
}

export function startRound(): void {
    socket.emit(C2S.RoomStart);
}

export function kickPlayer(playerId: string): void {
    socket.emit(C2S.RoomKick, { playerId });
}
