// Shared types for client and server. All positions are in metres.
import type { BestFriendStat, FunStat, GuestResult } from './results';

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

/** Lobby view broadcast with `room:state`. Players are in join order. */
export interface RoomState {
  code: string;
  creatorId: string;
  phase: Phase;
  players: PlayerInfo[];
  /** Players needed to start (MIN_PLAYERS, or lower with DEV_MIN_PLAYERS). */
  minPlayers: number;
  /** Host of the current round; absent in the lobby before the first round. */
  hostId?: string;
}

/** `round:start` — sent when the creator starts; clients show the role card. */
export interface RoundStartMsg {
  roundNo: number;
  hostId: string;
  /** How long the role card / countdown lasts (ms). A duration, not a timestamp, so clock skew doesn't matter. */
  countdownMs: number;
}

export type ErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'ROUND_IN_PROGRESS'
  | 'INVALID_NICKNAME'
  | 'INVALID_CODE'
  | 'NOT_CREATOR'
  | 'CANNOT_START'
  /** Fewer players than the start minimum (e.g. "One more round!" after someone left). */
  | 'TOO_FEW_PLAYERS'
  | 'RATE_LIMITED'
  /** Kick: removed from this room by its creator, and the 10 minutes aren't over. */
  | 'KICKED'
  /** Creating a room while MAX_ROOMS rooms are open. Joining an open room still works. */
  | 'SERVER_FULL'
  /** Client only: the server closed our room after ROOM_IDLE_CLOSE_MS with no input from anyone. */
  | 'ROOM_CLOSED_IDLE'
  /** Client only: the server closed our room after an error in it (the rest of the server goes on). */
  | 'ROOM_ERROR'
  /** Client only: the server didn't answer in time. */
  | 'NO_ANSWER'
  /** This page and the server speak different versions (PROTOCOL_VERSION): refresh the page. */
  | 'PROTOCOL_MISMATCH';

/** Kick: the room creator removes this player from the lobby. */
export interface KickReq {
  playerId: string;
}

/** Kick: you were removed. The browser remembers the room until the ban ends (banMs from now). */
/** An idle room: closes in closesInMs (a duration, so clock skew doesn't matter), or null once someone is back. */
export interface RoomIdleMsg {
  closesInMs: number | null;
}

export interface RoomClosedMsg {
  reason: 'idle' | 'error';
}

export interface KickedMsg {
  code: string;
  banMs: number;
}

/** FR-21: the server sends a code only, never a sentence; each client shows it in its own language. */
export interface ErrorMsg {
  code: ErrorCode;
}

export interface CreateRoomReq {
  nickname: string;
}

export interface JoinRoomReq {
  code: string;
  nickname: string;
  /** FR-17: the session token from an earlier join. A match takes the player's place back, even mid-round. */
  token?: string;
}

/** Invite link: what Home asks before anyone taps Join. Never joins. */
export interface RoomPeekReq {
  code: string;
  /** This browser's saved session token for the room, if any (FR-17). */
  token?: string;
}

/**
 * - open: there's a free place in the lobby
 * - full / playing: no new player can join now
 * - gone: no such room (closed, or a wrong code)
 * - returning: the token still holds a place (FR-17), so the player can take it back in any phase
 * - limited: too many peeks from this IP; Home just shows the normal form
 */
export type RoomPeekStatus = 'open' | 'full' | 'playing' | 'gone' | 'returning' | 'limited' | 'kicked';

export interface RoomPeekRes {
  status: RoomPeekStatus;
  /** Only with 'returning': the nickname that place belongs to. */
  nickname?: string;
}

/** FR-16: a WebRTC session description, as the browser makes it. */
export interface VoiceDescription {
  type: 'offer' | 'answer';
  sdp: string;
}

/** FR-16: one WebRTC ICE candidate, as the browser makes it. */
export interface VoiceCandidate {
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
  usernameFragment: string | null;
}

/** FR-16: one voice set-up message: a description, or a candidate. The server relays it unread. */
export interface VoiceSignal {
  description?: VoiceDescription;
  candidate?: VoiceCandidate;
}

/** `voice:signal` client → server: for player `to` (same room only). */
export interface VoiceSignalOut extends VoiceSignal {
  to: string;
}

/** `voice:signal` server → client: from player `from`. */
export interface VoiceSignalIn extends VoiceSignal {
  from: string;
}

/** FR-16: one ICE server, in the browser's RTCIceServer shape. */
export interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

/** Answer to `voice:ice`: STUN, plus TURN when the server has credentials. */
export interface IceServersMsg {
  iceServers: IceServer[];
}

/** `net:afk` — no input for a while: "Still there?" (FR-17). Any input answers it. */
export interface AfkPromptMsg {
  /** How long (ms) until the player is treated as disconnected. A duration, so clock skew doesn't matter. */
  dropInMs: number;
}

export interface ReadyReq {
  ready: boolean;
}

/** Ack for room:create and room:join. */
export type JoinResult =
  | { ok: true; playerId: string; state: RoomState; token: string; resumed: boolean }
  | { ok: false; error: ErrorMsg };

/** Client → server input. moveX/moveY are clamped to length 1 by the server. */
export interface InputMsg {
  seq: number;
  moveX: number;
  moveY: number;
  /** Bitmask of ACTION bits (plate, refuse, use, tea, stare). */
  actions: number;
  /**
   * Space key-downs this session (only ever grows). A counter, so quick taps can't be
   * merged by the input throttle: the server counts the increase. Host: plate; Guest: refuse.
   */
  spaceDowns?: number;
  /**
   * Client times (ms, the client's own clock) of the Space presses new since the last input.
   * Only gaps between them are used (the 50 ms anti-macro floor), so clocks never need to match.
   */
  spaceTimes?: number[];
}

/** Animation state. `offered`: rooted by a plate offer; `eating`: accepted a plate; `frozen`: held by the stare (FR-13); `flattered`: Host after a compliment (FR-19). */
export type Anim = 'idle' | 'walking' | 'offered' | 'eating' | 'frozen' | 'flattered' | 'sitting';

export interface AvatarState {
  id: string;
  /** Position in metres. */
  x: number;
  y: number;
  /** Facing angle in radians. */
  facing: number;
  anim: Anim;
  /** Lobby only (FR-37): the seat this player sits on (a name from LOBBY_MAP.seats), while `sitting`. */
  seat?: string;
  /** While `offered`: refusal presses counted so far (0–3), for the prompt dots and bubbles. */
  refusals?: number;
  /** Guests only: plates they may still refuse in a row (REFUSAL_LIMIT … 0); 0 = the next one is forced. */
  refusalsLeft?: number;
  /** While `offered`: this plate can't be refused (refusalsLeft was 0 when it came). */
  forced?: true;
  /** Guests only: fullness 0–4 (FR-11), for the HUD meter and the rounder avatar. */
  fullness?: number;
  /** Host only: server ms when Space (plate) is ready again, for the HUD cooldown ring (FR-14). */
  plateReadyAt?: number;
  /** Host only: server ms when Q (tea) is ready again, for the HUD cooldown ring (FR-12). */
  teaReadyAt?: number;
  /** Host only: server ms when R (stare) is ready again, for the HUD cooldown ring (FR-13). */
  stareReadyAt?: number;
  /** Host only: server ms until which she is Flattered (no abilities, slower), for the HUD banner (FR-19). */
  flatteredUntil?: number;
  /** Guests only: server ms when F (compliment) is ready again, for the HUD (FR-19). */
  complimentReadyAt?: number;
  /** Guests only, while holding F: how long (ms) the hold has run so far, for the HUD (FR-19). */
  complimentHoldMs?: number;
  /** Guests only (FR-38): set while this Guest still owes a watermelon slice. */
  owesSlice?: true;
  /** Guests only, while eating a slice: how long (ms) the hold has run so far, for the HUD (FR-38). */
  sliceHoldMs?: number;
  /** Host only (FR-38): the watermelon was used this round. */
  watermelonUsed?: true;
  /**
   * Guests only, while saying goodbye at the door (FR-07): how long (ms) E has been held so far, for
   * the ring everyone sees filling up (GOODBYE_HOLD_MS = escaped). Absent when no goodbye is running.
   */
  goodbyeHoldMs?: number;
  /** FR-17: the player dropped out and may come back; the avatar is frozen with a "reconnecting…" tag. */
  away?: boolean;
}

/** Server → client world state, broadcast every tick. */
export interface Snapshot {
  tick: number;
  /** Server time in ms. */
  t: number;
  /** Server time (ms) when the round ends. Time left = endsAt - t (both server clock, so skew doesn't matter). */
  endsAt: number;
  avatars: AvatarState[];
  /** Every Guest's coat and shoes, carried ones included (so the HUD can tick them off). */
  items: ItemState[];
  /** Front door. lockedUntil is server ms (locked while t < lockedUntil; the Host's tea sets it, FR-12). */
  door: { lockedUntil: number };
  /**
   * Escape progress for the HUD: Guests out so far, and Guests at round start (needed = majorityNeeded),
   * minus any removed for being away too long (FR-17).
   */
  escapes: { count: number; guestsAtStart: number };
  /** FR-38: set once the watermelon is cut: slices still on the tray (= Guests in the house who owe one). */
  watermelon?: { left: number };
  /**
   * Lobby only (FR-37): the server sends nothing more until something changes (everyone stood
   * still). The silence after it is not network trouble: clients don't count it as late.
   */
  quiet?: boolean;
}

/** `ev:guestEscaped` — a Guest got out (FR-07). */
export interface GuestEscapedMsg {
  guestId: string;
  /** Time into the round (ms since play began), for the results screen. */
  elapsedMs: number;
}

/** `ev:plateOffered` — the Host offers a plate; the Guest is rooted until the window closes (FR-09/10). */
export interface PlateOfferedMsg {
  offerId: string;
  hostId: string;
  guestId: string;
  /** Server ms when the refusal window closes. */
  windowEndsAt: number;
  /** Window length (ms), so a client can show the prompt without syncing clocks. */
  windowMs: number;
  /** The Guest has used up their refusals in a row (REFUSAL_LIMIT): this plate can't be refused. */
  forced: boolean;
}

/** `ev:plateRefused` — the Guest tapped 3 times in time: released, immune for a while (FR-10). */
export interface PlateRefusedMsg {
  offerId: string;
  hostId: string;
  guestId: string;
}

/** `ev:plateAccepted` — the window closed: the Guest eats (rooted) and gets fuller (FR-10/11). */
export interface PlateAcceptedMsg {
  offerId: string;
  hostId: string;
  guestId: string;
  /** How long the Guest stays rooted, eating (ms). */
  eatingMs: number;
}

/** `ev:missingItem` — a Guest pressed E at the door without both items ("Where are my shoes?!"). */
export interface MissingItemMsg {
  guestId: string;
  missing: ItemKind[];
}

/** `ev:teaBrewed` — "I just brewed tea!": the front door is locked (FR-12). */
export interface TeaBrewedMsg {
  hostId: string;
  /** Server ms when the door unlocks. */
  lockedUntil: number;
  /** Lock length (ms), so a client needn't sync clocks. */
  lockMs: number;
}

/** `ev:stare` — "You just got here!": the Host stared; these Guests are frozen (may be none: a miss) (FR-13). */
export interface StareMsg {
  hostId: string;
  frozenIds: string[];
  /** Freeze length (ms). */
  frozenMs: number;
}

/** `ev:compliment` — a Guest's compliment landed: the Host is Flattered; maybe a friend was rescued from a plate (FR-19). */
export interface ComplimentMsg {
  guestId: string;
  hostId: string;
  /** How long (ms) the Host is Flattered. */
  flatteredMs: number;
  /** The Guest whose plate offer was cancelled (a rescue), or null. */
  rescuedGuestId: string | null;
  offerId: string | null;
}

/** `ev:teaBlocked` — a Guest with both items pressed E at the locked door ("…but the tea!"). */
export interface TeaBlockedMsg {
  guestId: string;
}

/** `ev:watermelonCut` — FR-38: the Host cut the watermelon; these Guests now owe a slice. */
export interface WatermelonCutMsg {
  hostId: string;
  owing: string[];
}

/** `ev:sliceEaten` — FR-38: a Guest ate their slice; `left` slices remain on the tray. */
export interface SliceEatenMsg {
  guestId: string;
  left: number;
}

/** `ev:watermelonBlocked` — FR-38: E at the door while owing a slice ("But the watermelon…!"). */
export interface WatermelonBlockedMsg {
  guestId: string;
}

export type ItemKind = 'coat' | 'shoes';

/** A coat or pair of shoes (FR-06). Position in metres; it stays where it spawned until carried. */
export interface ItemState {
  id: string;
  ownerId: string;
  kind: ItemKind;
  x: number;
  y: number;
  carried: boolean;
}

/** `ev:itemPicked` — a Guest picked up one of their items. */
export interface ItemPickedMsg {
  guestId: string;
  itemId: string;
  kind: ItemKind;
}

/** Which side won a round (FR-08). */
export type Winner = 'guests' | 'host' | 'none';
/**
 * Why the round ended: a majority of Guests escaped, or the timer ran out. Void rounds
 * (winner 'none', FR-17): the Host left, or fewer than 2 Guests were left.
 */
export type RoundEndReason = 'escapes' | 'timeout' | 'hostLeft' | 'tooFewGuests';

export interface RoundResult {
  winner: Winner;
  reason: RoundEndReason;
}

/** `round:end` — the round is over: who won, plus the results screen's numbers (FR-15). */
export interface RoundEndMsg extends RoundResult {
  roundNo: number;
  hostId: string;
  /** Guests in join order. */
  guests: GuestResult[];
  /** "Most polite" fun stat, or null (nobody refused, or a tie). */
  mostPolite: FunStat | null;
  /** "Best friend" fun stat (most rescues, FR-19), or null (nobody rescued, or a tie). */
  bestFriend: BestFriendStat | null;
  /** The results screen stays up at least this long (ms) before "One more round!" works. A duration, so clock skew doesn't matter. */
  resultsMinMs: number;
}
