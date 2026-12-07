// Every tunable number lives here (PRD §7, §9.13). Distances are in metres.

/** Server simulation and snapshot rate (Hz). */
export const TICK_HZ = 20;
/** Max client inputs per second; more are dropped by the server. */
export const INPUT_MAX_HZ = 30;
/** Window (ms) over which INPUT_MAX_HZ is counted. */
export const INPUT_RATE_WINDOW_MS = 1000;
/** Smallest gap (ms) between two client inputs, so the client never exceeds INPUT_MAX_HZ. */
export const INPUT_MIN_INTERVAL_MS = Math.ceil(INPUT_RATE_WINDOW_MS / INPUT_MAX_HZ);
/** Snapshot positions are rounded to this many decimals (1 mm; facing to 0.001 rad) to keep packets small. */
export const SNAPSHOT_DECIMALS = 3;
/** How often (ms) the server logs avatar positions while someone is moving. Dev aid. */
export const POSITION_LOG_INTERVAL_MS = 1000;

/** Guest base speed (m/s). */
export const GUEST_SPEED = 3.2;
/** Host speed (m/s). */
export const HOST_SPEED = 3.0;
/** Avatar collision box edge length (m); the box is AVATAR_SIZE × AVATAR_SIZE. */
export const AVATAR_SIZE = 0.7;
/** Longest distance (m) moved in one collision substep; must stay below the thinnest wall (0.25 m) so nothing tunnels. */
export const MOVE_SUBSTEP_M = 0.1;
/** Gap (m) left between an avatar and a wall it stops against, so float rounding never leaves them overlapping. */
export const COLLISION_EPSILON_M = 1e-6;

/** Render scale: pixels per metre. Used only by the Phaser scene. */
export const PX_PER_M = 48;

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 6;

/** Room code letters: A–Z without I and O (24 letters). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 4;

export const NICKNAME_MIN_LEN = 2;
export const NICKNAME_MAX_LEN = 16;

/** Role card + countdown before a round starts (ms) — FR-03 / FR-04. */
export const COUNTDOWN_MS = 3000;

/** A room with no players is deleted after this long (ms). */
export const ROOM_EMPTY_TTL_MS = 5 * 60_000;
/** How often the server looks for empty rooms to delete (ms). */
export const ROOM_SWEEP_INTERVAL_MS = 30_000;

/**
 * Player colours, indexed by PlayerInfo.colorIndex. Okabe–Ito palette (colour-blind safe);
 * avatars also show initials so colour is never the only cue (PRD §10).
 */
export const PLAYER_COLORS = [
  '#E69F00', // orange
  '#56B4E9', // sky blue
  '#009E73', // green
  '#F0E442', // yellow
  '#CC79A7', // pink
  '#D55E00', // vermillion
] as const;

// Networking defaults for local dev. Production overrides them with env vars
// (server: PORT, CLIENT_ORIGIN; client: VITE_SERVER_URL).
/** Game server port. */
export const DEFAULT_SERVER_PORT = 3001;
/** Origin of the Vite dev client, allowed by the server's CORS. */
export const DEFAULT_CLIENT_ORIGIN = 'http://localhost:8080';
