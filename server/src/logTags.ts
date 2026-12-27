// Privacy notice: the server's console goes to the host's log store (Fly.io), so in production a log
// line never carries a nickname, room code, token or IP. Rooms are named by their random id (the
// same one as the anonymous telemetry line, never the code) and players by the start of their random
// id. Local dev (`npm run dev:server`, `npm start` on your machine) keeps the readable names.
const redact = process.env.NODE_ENV === 'production' || Boolean(process.env.FLY_APP_NAME);

/** Short random-id prefix: enough to follow one room or player through the log. */
const short = (id: string): string => id.replace(/-/g, '').slice(0, 8);

export const logRedacted = (): boolean => redact;

/** How a log line names a room. */
export const roomTag = (room: { id: string; code: string }): string => (redact ? short(room.id) : room.code);

/** How a log line names a player. */
export const playerTag = (p: { id: string; nickname: string }): string => (redact ? `p-${short(p.id)}` : p.nickname);
