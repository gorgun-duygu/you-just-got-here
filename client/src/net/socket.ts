import { io, type Socket } from 'socket.io-client';
import {
  C2S,
  DEFAULT_SERVER_PORT,
  type ClientToServerEvents,
  type JoinResult,
  type ServerToClientEvents,
} from '@yjgh/shared';

const serverUrl: string =
    import.meta.env.VITE_SERVER_URL ?? `http://localhost:${DEFAULT_SERVER_PORT}`;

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

const TIMEOUT: JoinResult = { ok: false, error: { code: 'ROOM_NOT_FOUND', message: 'Server did not answer' } };

export async function createRoom(nickname: string): Promise<JoinResult> {
    try {
        return await socket.timeout(ACK_TIMEOUT_MS).emitWithAck(C2S.RoomCreate, { nickname });
    } catch {
        return TIMEOUT;
    }
}

export async function joinRoom(code: string, nickname: string): Promise<JoinResult> {
    try {
        return await socket.timeout(ACK_TIMEOUT_MS).emitWithAck(C2S.RoomJoin, { code, nickname });
    } catch {
        return TIMEOUT;
    }
}

export function setReady(ready: boolean): void {
    socket.emit(C2S.RoomReady, { ready });
}

export function startRound(): void {
    socket.emit(C2S.RoomStart);
}
