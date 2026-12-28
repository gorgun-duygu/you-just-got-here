// Socket.io event names (PRD §12.5). Client and server use only these constants.
import type {
  KickReq,
  KickedMsg,
  AfkPromptMsg,
  ComplimentMsg,
  CreateRoomReq,
  ErrorMsg,
  GuestEscapedMsg,
  IceServersMsg,
  VoiceSignalIn,
  VoiceSignalOut,
  InputMsg,
  ItemPickedMsg,
  MissingItemMsg,
  PlateAcceptedMsg,
  PlateOfferedMsg,
  PlateRefusedMsg,
  JoinResult,
  JoinRoomReq,
  ReadyReq,
  RoomState,
  RoundEndMsg,
  RoundStartMsg,
  StareMsg,
  TeaBlockedMsg,
  TeaBrewedMsg,
  WatermelonCutMsg,
  SliceEatenMsg,
  WatermelonBlockedMsg,
  RoomPeekReq,
  RoomPeekRes,
  RoomIdleMsg,
  RoomClosedMsg,
} from './types';
import type { WireSnapshot } from './wire';

/** Client → server. */
export const C2S = {
  RoomCreate: 'room:create',
  RoomJoin: 'room:join',
  /** Not in PRD §12.5: the invite link asks whether a room can be joined (or rejoined), without joining. */
  RoomPeek: 'room:peek',
  RoomReady: 'room:ready',
  /** Not in PRD §12.5: the ?debug=1 overlay times its own round trip (the server just answers). */
  DebugPing: 'debug:ping',
  RoomStart: 'room:start',
  RoomAgain: 'room:again',
  RoomToLobby: 'room:toLobby',
  /** Kick: the room creator removes a player from the lobby (not in PRD §12.5's payloads). */
  RoomKick: 'room:kick',
  Input: 'input',
  /** Not in PRD §12.5 (which has PeerJS's voice:peerId): a WebRTC offer/answer/ICE candidate for one player (FR-16). */
  VoiceSignal: 'voice:signal',
  /** Not in PRD §12.5: asks for the ICE servers (STUN, TURN if configured) for voice (FR-16). */
  VoiceIce: 'voice:ice',
  /** Not in PRD §12.5: "We're still here!" in an idle room, so it stays open. */
  RoomStillHere: 'room:stillHere',
  /** A snapshot was missed: send me the whole state again. */
  SnapshotResync: 'snap:resync',
} as const;

/** Server → client. */
export const S2C = {
  RoomState: 'room:state',
  RoundStart: 'round:start',
  Snapshot: 'snapshot',
  PlateOffered: 'ev:plateOffered',
  PlateRefused: 'ev:plateRefused',
  PlateAccepted: 'ev:plateAccepted',
  TeaBrewed: 'ev:teaBrewed',
  /** Not in PRD §12.5: FR-12's "…but the tea!" bubble, sent as a discrete event. */
  TeaBlocked: 'ev:teaBlocked',
  Stare: 'ev:stare',
  /** Not in PRD §12.5: FR-19's compliment (and rescue), sent as a discrete event. */
  Compliment: 'ev:compliment',
  /** Not in PRD §12.5: FR-38's watermelon, a slice eaten, and "But the watermelon…!" at the door. */
  WatermelonCut: 'ev:watermelonCut',
  SliceEaten: 'ev:sliceEaten',
  WatermelonBlocked: 'ev:watermelonBlocked',
  ItemPicked: 'ev:itemPicked',
  GuestEscaped: 'ev:guestEscaped',
  /** Not in PRD §12.5: FR-07's "Where are my shoes?!" bubble, sent as a discrete event. */
  MissingItem: 'ev:missingItem',
  /** Not in PRD §12.5: round-trip measurement (FR-10 latency fairness). The client acks at once. */
  LatencyPing: 'net:ping',
  /** Not in PRD §12.5: a relayed WebRTC offer/answer/ICE candidate from another player (FR-16). */
  VoiceSignal: 'voice:signal',
  /** Not in PRD §12.5: FR-17's "Still there?" prompt, to one idle player. */
  AfkPrompt: 'net:afk',
  RoundEnd: 'round:end',
  /** Not in PRD §12.5: to the player the room creator removed from the lobby (Kick). */
  Kicked: 'room:kicked',
  /** Not in PRD §12.5: the room is about to close for being idle ("Still here?"), or not any more. */
  RoomIdle: 'room:idle',
  /** Not in PRD §12.5: the server closed the room (idle, or an error in it); everyone goes back to Home. */
  RoomClosed: 'room:closed',
  Error: 'error',
} as const;

export type C2SEvent = (typeof C2S)[keyof typeof C2S];
export type S2CEvent = (typeof S2C)[keyof typeof S2C];

// Typed Socket.io maps — used as generics on the server's `Server` and the client's `Socket`,
// so a wrong event name or payload is a compile error. Grows as blocks add events.

export interface ClientToServerEvents {
  [C2S.RoomCreate]: (req: CreateRoomReq, ack: (res: JoinResult) => void) => void;
  [C2S.RoomJoin]: (req: JoinRoomReq, ack: (res: JoinResult) => void) => void;
  [C2S.RoomPeek]: (req: RoomPeekReq, ack: (res: RoomPeekRes) => void) => void;
  [C2S.DebugPing]: (ack: () => void) => void;
  [C2S.RoomReady]: (req: ReadyReq) => void;
  [C2S.RoomStart]: () => void;
  /** Creator, on the results screen: next round with the next Host (FR-15). */
  [C2S.RoomAgain]: () => void;
  /** Creator, on the results screen: everyone back to the lobby (FR-15). */
  [C2S.RoomToLobby]: () => void;
  [C2S.RoomKick]: (req: KickReq) => void;
  [C2S.Input]: (msg: InputMsg) => void;
  [C2S.VoiceSignal]: (msg: VoiceSignalOut) => void;
  [C2S.VoiceIce]: (ack: (msg: IceServersMsg) => void) => void;
  [C2S.RoomStillHere]: () => void;
  [C2S.SnapshotResync]: () => void;
}

export interface ServerToClientEvents {
  [S2C.RoomState]: (state: RoomState) => void;
  [S2C.RoundStart]: (msg: RoundStartMsg) => void;
  [S2C.Snapshot]: (snap: WireSnapshot) => void;
  [S2C.ItemPicked]: (msg: ItemPickedMsg) => void;
  [S2C.GuestEscaped]: (msg: GuestEscapedMsg) => void;
  [S2C.MissingItem]: (msg: MissingItemMsg) => void;
  [S2C.PlateOffered]: (msg: PlateOfferedMsg) => void;
  [S2C.PlateRefused]: (msg: PlateRefusedMsg) => void;
  [S2C.PlateAccepted]: (msg: PlateAcceptedMsg) => void;
  [S2C.TeaBrewed]: (msg: TeaBrewedMsg) => void;
  [S2C.TeaBlocked]: (msg: TeaBlockedMsg) => void;
  [S2C.WatermelonCut]: (msg: WatermelonCutMsg) => void;
  [S2C.SliceEaten]: (msg: SliceEatenMsg) => void;
  [S2C.WatermelonBlocked]: (msg: WatermelonBlockedMsg) => void;
  [S2C.Stare]: (msg: StareMsg) => void;
  [S2C.Compliment]: (msg: ComplimentMsg) => void;
  [S2C.LatencyPing]: (ack: () => void) => void;
  [S2C.VoiceSignal]: (msg: VoiceSignalIn) => void;
  [S2C.AfkPrompt]: (msg: AfkPromptMsg) => void;
  [S2C.RoundEnd]: (msg: RoundEndMsg) => void;
  [S2C.Kicked]: (msg: KickedMsg) => void;
  [S2C.RoomIdle]: (msg: RoomIdleMsg) => void;
  [S2C.RoomClosed]: (msg: RoomClosedMsg) => void;
  [S2C.Error]: (err: ErrorMsg) => void;
}
