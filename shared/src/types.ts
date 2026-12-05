// Shared types for client and server. All positions are in metres.

export interface Vec2 {
  x: number;
  y: number;
}

export type Role = 'host' | 'guest';

export type Phase = 'lobby' | 'countdown' | 'playing' | 'results';

/** A player as shown in the lobby (no session token — that never leaves the server). */
export interface PlayerInfo {
  id: string;
  nickname: string;
  colorIndex: number;
  isReady: boolean;
  connected: boolean;
}

/** Lobby view broadcast with `room:state`. */
export interface RoomState {
  code: string;
  creatorId: string;
  phase: Phase;
  players: PlayerInfo[];
}

/** Client → server input. moveX/moveY are clamped to length 1 by the server. */
export interface InputMsg {
  seq: number;
  moveX: number;
  moveY: number;
  /** Bitmask of actions (plate, refuse, use, tea, stare) — defined on Day 2. */
  actions: number;
}

/** Animation state; more states (eating, frozen, refusing…) come on later days. */
export type Anim = 'idle' | 'walking';

export interface AvatarState {
  id: string;
  /** Position in metres. */
  x: number;
  y: number;
  /** Facing angle in radians. */
  facing: number;
  anim: Anim;
}

/** Server → client world state, broadcast every tick. */
export interface Snapshot {
  tick: number;
  /** Server time in ms. */
  t: number;
  avatars: AvatarState[];
}
