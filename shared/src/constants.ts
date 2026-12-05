// Every tunable number lives here (PRD §7, §9.13). Distances are in metres.

/** Server simulation and snapshot rate (Hz). */
export const TICK_HZ = 20;
/** Max client inputs per second; more are dropped by the server. */
export const INPUT_MAX_HZ = 30;

/** Guest base speed (m/s). */
export const GUEST_SPEED = 3.2;
/** Host speed (m/s). */
export const HOST_SPEED = 3.0;
/** Avatar collision box edge length (m); the box is AVATAR_SIZE × AVATAR_SIZE. */
export const AVATAR_SIZE = 0.7;

/** Render scale: pixels per metre. Used only by the Phaser scene. */
export const PX_PER_M = 48;

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 6;

/** Room code letters: A–Z without I and O (24 letters). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
