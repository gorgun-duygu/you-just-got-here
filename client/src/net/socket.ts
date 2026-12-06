import { io } from 'socket.io-client';
import { DEFAULT_SERVER_PORT } from '@yjgh/shared';

const serverUrl: string =
    import.meta.env.VITE_SERVER_URL ?? `http://localhost:${DEFAULT_SERVER_PORT}`;

// The one socket for the whole app. Module-level, so React StrictMode's
// double-mount can't open a second connection.
export const socket = io(serverUrl, { transports: ['websocket'] });

socket.on('connect', () => {
    console.log('[socket] connected', socket.id);
});

socket.on('disconnect', (reason) => {
    console.log('[socket] disconnected', reason);
});

socket.on('connect_error', (err) => {
    console.warn('[socket] connect error:', err.message);
});
