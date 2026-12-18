// FR-16 voice chat: the pure rules. Who connects to whom, who calls, which set-up messages the
// server may relay, and which ICE servers to hand out. Audio itself never reaches the server.
import {
  VOICE_CANDIDATE_MAX_CHARS,
  VOICE_MAX_PEERS,
  VOICE_SDP_MAX_CHARS,
  VOICE_STUN_URLS,
} from './constants';
import type { IceServer, VoiceCandidate, VoiceDescription, VoiceSignalOut } from './types';

export interface VoicePlan {
  /** Players to open a voice connection to. */
  open: string[];
  /** Players whose voice connection should be closed. */
  close: string[];
}

/**
 * Full mesh (FR-16): I talk to every other connected player in the room, at most VOICE_MAX_PEERS,
 * in join order. Compared with the connections I have now (`current`), returns what to open
 * and what to close (players who left, or are reconnecting after FR-17).
 */
export function voicePlan(
  me: string,
  players: readonly { id: string; connected: boolean }[],
  current: Iterable<string>,
): VoicePlan {
  const want = players.filter((p) => p.id !== me && p.connected).slice(0, VOICE_MAX_PEERS).map((p) => p.id);
  const have = new Set(current);
  const wanted = new Set(want);
  return {
    open: want.filter((id) => !have.has(id)),
    close: [...have].filter((id) => !wanted.has(id)),
  };
}

/** Exactly one side of each pair calls (sends the offer): the smaller player id. So no two calls cross. */
export const offersTo = (me: string, other: string): boolean => me < other;

const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const nullableStr = (v: unknown, max: number): v is string | null => v === null || v === undefined || str(v, max);

/**
 * Validates an untrusted `voice:signal` from a client: a target player id and either a session
 * description (offer/answer) or an ICE candidate, within size limits. Returns a clean copy with
 * only the known fields, or null. The server checks the target is in the sender's room.
 */
export function sanitizeVoiceSignal(raw: unknown): VoiceSignalOut | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { to, description, candidate } = raw as Record<string, unknown>;
  if (!str(to, 64)) return null;
  if (description !== undefined && candidate !== undefined) return null;
  if (description !== undefined) {
    if (typeof description !== 'object' || description === null) return null;
    const { type, sdp } = description as Record<string, unknown>;
    if ((type !== 'offer' && type !== 'answer') || !str(sdp, VOICE_SDP_MAX_CHARS)) return null;
    const d: VoiceDescription = { type, sdp };
    return { to, description: d };
  }
  if (candidate !== undefined) {
    if (typeof candidate !== 'object' || candidate === null) return null;
    const c = candidate as Record<string, unknown>;
    // An empty candidate string is the browser's "no more candidates" marker; allow it.
    const line = c.candidate;
    if (typeof line !== 'string' || line.length > VOICE_CANDIDATE_MAX_CHARS) return null;
    if (!nullableStr(c.sdpMid, 64) || !nullableStr(c.usernameFragment, 256)) return null;
    const idx = c.sdpMLineIndex;
    if (!(idx === null || idx === undefined || (Number.isInteger(idx) && (idx as number) >= 0 && (idx as number) < 16))) return null;
    const out: VoiceCandidate = {
      candidate: line,
      sdpMid: (c.sdpMid as string | null | undefined) ?? null,
      sdpMLineIndex: (idx as number | null | undefined) ?? null,
      usernameFragment: (c.usernameFragment as string | null | undefined) ?? null,
    };
    return { to, candidate: out };
  }
  return null;
}

/** Where TURN credentials come from (server env: TURN_URLS comma-separated, TURN_USERNAME, TURN_CREDENTIAL). */
export interface TurnEnv {
  TURN_URLS?: string;
  TURN_USERNAME?: string;
  TURN_CREDENTIAL?: string;
}

/**
 * ICE servers for voice (FR-16): always the public STUN server; TURN only when all three TURN
 * values are set (otherwise none, rather than a half-configured relay).
 */
export function iceServers(env: TurnEnv): IceServer[] {
  const out: IceServer[] = [{ urls: [...VOICE_STUN_URLS] }];
  const urls = (env.TURN_URLS ?? '').split(',').map((u) => u.trim()).filter(Boolean);
  if (urls.length > 0 && env.TURN_USERNAME && env.TURN_CREDENTIAL) {
    out.push({ urls, username: env.TURN_USERNAME, credential: env.TURN_CREDENTIAL });
  }
  return out;
}
