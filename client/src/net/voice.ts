// FR-16 voice chat: full-mesh WebRTC between the players of a room. Audio goes straight from
// browser to browser (or through a TURN relay); the game server only relays the set-up messages
// (offers, answers, ICE candidates) over the existing socket. Nothing is recorded or stored.
//
// Who connects to whom and who calls comes from shared/ (voicePlan, offersTo). Renegotiation
// (e.g. the mic is allowed later) uses the "perfect negotiation" pattern: the caller is
// "impolite" and wins a collision, the other side rolls back.
import {
    C2S,
    S2C,
    VOICE_DEFAULT_VOLUME,
    VOICE_LEVEL_INTERVAL_MS,
    VOICE_MIC_SETTINGS,
    VOICE_SPEAKING_HOLD_MS,
    VOICE_SPEAKING_LEVEL,
    offersTo,
    voicePlan,
    type IceServer,
    type RoomState,
    type VoiceSignalIn,
} from '@yjgh/shared';
import { onAudioWake } from '../audio/sfx';
import { socket } from './socket';
import { session } from './session';
import { micMaybeBlockedByFrame } from './frame';

/**
 * unasked: prompt not answered yet; on: mic granted; declined: "Not now"; blocked: the browser refused;
 * frame: refused, and the frame around the game (itch.io) is or may be the reason (see net/frame.ts).
 */
export type MicState = 'unasked' | 'asking' | 'on' | 'declined' | 'blocked' | 'frame';

interface Peer {
    pc: RTCPeerConnection;
    audio: HTMLAudioElement;
    /** I'm the caller (impolite side) for this pair. */
    caller: boolean;
    makingOffer: boolean;
    ignoreOffer: boolean;
    analyser?: AnalyserNode;
}

/** What the UI shows; replaced (not mutated) on every change so React notices. */
export interface VoiceView {
    mic: MicState;
    selfMuted: boolean;
    /** Players I muted locally. */
    muted: ReadonlySet<string>;
    /** Volumes I set (0–1); missing = VOICE_DEFAULT_VOLUME. */
    volume: ReadonlyMap<string, number>;
    /** Players I have an audio stream from. */
    connected: ReadonlySet<string>;
}

let view: VoiceView = { mic: 'unasked', selfMuted: false, muted: new Set(), volume: new Map(), connected: new Set() };
const listeners = new Set<() => void>();
const update = (patch: Partial<VoiceView>) => {
    view = { ...view, ...patch };
    for (const l of listeners) l();
};

export const voiceStore = {
    subscribe(l: () => void): () => void {
        listeners.add(l);
        return () => listeners.delete(l);
    },
    get: (): VoiceView => view,
};

let mic: MediaStream | null = null;
let micAnalyser: AnalyserNode | null = null;
let audioCtx: AudioContext | null = null;
let ice: Promise<IceServer[]> | null = null;
const peers = new Map<string, Peer>();
/** Local ms until which a player's speaking ring shows. Read every frame by the scene. */
export const speaking = new Map<string, number>();

/** Is this player talking right now (for the ring on their token)? */
export const isSpeaking = (id: string, now = performance.now()): boolean => (speaking.get(id) ?? 0) > now;

function getAudioCtx(): AudioContext | null {
    if (!audioCtx && typeof AudioContext !== 'undefined') audioCtx = new AudioContext();
    if (audioCtx && audioCtx.state !== 'running') void audioCtx.resume().catch(() => {});
    return audioCtx;
}

/**
 * On every tap/key and when the tab comes back (via sfx's wake): resume the speaking-ring context and
 * restart any friend's voice that iOS paused (lock screen, background, a call).
 */
onAudioWake(() => {
    if (audioCtx && audioCtx.state !== 'running') void audioCtx.resume().catch(() => {});
    for (const p of peers.values()) if (p.audio.srcObject && p.audio.paused) void p.audio.play().catch(() => {});
});

function analyserFor(stream: MediaStream): AnalyserNode | undefined {
    const ctx = getAudioCtx();
    if (!ctx) return undefined;
    const a = ctx.createAnalyser();
    a.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(a); // not connected to the speakers: measuring only
    return a;
}

const buf = new Float32Array(512);
function level(a: AnalyserNode): number {
    a.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    return Math.sqrt(sum / buf.length);
}

// Speaking rings: measure every stream a few times a second.
setInterval(() => {
    const now = performance.now();
    const mark = (id: string | null, a: AnalyserNode | null | undefined) => {
        if (id && a && level(a) > VOICE_SPEAKING_LEVEL) speaking.set(id, now + VOICE_SPEAKING_HOLD_MS);
    };
    if (!view.selfMuted) mark(session.me, micAnalyser);
    for (const [id, p] of peers) mark(id, p.analyser);
}, VOICE_LEVEL_INTERVAL_MS);

/** ICE servers from our server (STUN, plus TURN if it has credentials). Asked once per room. */
function iceServers(): Promise<IceServer[]> {
    ice ??= socket.timeout(5000).emitWithAck(C2S.VoiceIce)
        .then((r) => r.iceServers)
        .catch(() => { ice = null; return []; });
    return ice;
}

const send = (to: string, signal: Omit<VoiceSignalIn, 'from'>) => socket.emit(C2S.VoiceSignal, { to, ...signal });

function applyVolume(id: string, audio: HTMLAudioElement): void {
    audio.muted = view.muted.has(id);
    audio.volume = view.volume.get(id) ?? VOICE_DEFAULT_VOLUME;
}

/** Puts my mic (if any) on the connection's audio transceiver and says which way audio flows. */
function attachMic(transceiver: RTCRtpTransceiver): void {
    const track = mic?.getAudioTracks()[0] ?? null;
    void transceiver.sender.replaceTrack(track);
    transceiver.direction = track ? 'sendrecv' : 'recvonly';
    if (track && mic) transceiver.sender.setStreams?.(mic);
}

async function openPeer(id: string, me: string): Promise<Peer> {
    const pc = new RTCPeerConnection({ iceServers: await iceServers() });
    const audio = new Audio();
    audio.autoplay = true;
    audio.setAttribute('playsinline', ''); // iOS: play in the page, never take over the screen
    const peer: Peer = { pc, audio, caller: offersTo(me, id), makingOffer: false, ignoreOffer: false };
    peers.set(id, peer);

    pc.onicecandidate = (e) => {
        if (e.candidate) send(id, { candidate: e.candidate.toJSON() as VoiceSignalIn['candidate'] });
    };
    pc.ontrack = (e) => {
        const stream = e.streams[0] ?? new MediaStream([e.track]);
        audio.srcObject = stream;
        applyVolume(id, audio);
        void audio.play().catch(() => { /* needs a click first; the mic prompt gives one */ });
        peer.analyser = analyserFor(stream);
        update({ connected: new Set([...view.connected, id]) });
    };
    pc.onnegotiationneeded = async () => {
        try {
            peer.makingOffer = true;
            await pc.setLocalDescription();
            if (pc.localDescription) send(id, { description: pc.localDescription.toJSON() as VoiceSignalIn['description'] });
        } catch (err) {
            console.warn('[voice] offer failed', err);
        } finally {
            peer.makingOffer = false;
        }
    };
    pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') pc.restartIce();
    };
    // Only the caller adds the audio line; the other side gets it from the offer (no crossing calls).
    if (peer.caller) attachMic(pc.addTransceiver('audio'));
    return peer;
}

function closePeer(id: string): void {
    const p = peers.get(id);
    if (!p) return;
    peers.delete(id);
    p.pc.close();
    p.audio.srcObject = null;
    speaking.delete(id);
    const connected = new Set(view.connected);
    connected.delete(id);
    update({ connected });
}

/** Incoming offer/answer/candidate from another player (perfect negotiation). */
async function onSignal(msg: VoiceSignalIn): Promise<void> {
    const me = session.me;
    if (!me || !session.room?.players.some((p) => p.id === msg.from)) return;
    const peer = peers.get(msg.from) ?? await openPeer(msg.from, me);
    const { pc } = peer;
    try {
        if (msg.description) {
            const collision = msg.description.type === 'offer' && (peer.makingOffer || pc.signalingState !== 'stable');
            peer.ignoreOffer = peer.caller && collision;
            if (peer.ignoreOffer) return;
            await pc.setRemoteDescription(msg.description);
            if (msg.description.type === 'offer') {
                const t = pc.getTransceivers()[0];
                if (t && !peer.caller) attachMic(t);
                await pc.setLocalDescription();
                if (pc.localDescription) send(msg.from, { description: pc.localDescription.toJSON() as VoiceSignalIn['description'] });
            }
        } else if (msg.candidate) {
            try {
                await pc.addIceCandidate(msg.candidate);
            } catch (err) {
                if (!peer.ignoreOffer) throw err;
            }
        }
    } catch (err) {
        console.warn('[voice] signal failed', err);
    }
}

// One sync at a time, so two room updates can't open the same connection twice.
let syncing: Promise<void> = Promise.resolve();

/** Opens/closes voice connections to match the room (call when the room or my id changes). */
export function syncVoice(room: RoomState | null = session.room, me: string | null = session.me): void {
    syncing = syncing.then(async () => {
        if (!room || !me) {
            for (const id of [...peers.keys()]) closePeer(id);
            ice = null;
            return;
        }
        const plan = voicePlan(me, room.players, peers.keys());
        for (const id of plan.close) closePeer(id);
        for (const id of plan.open) if (!peers.has(id)) await openPeer(id, me);
    }).catch((err) => console.warn('[voice] sync failed', err));
}

/** "Allow": ask the browser for the mic, then send it on every open connection. */
export async function allowMic(): Promise<void> {
    getAudioCtx(); // this click also unlocks audio playback
    update({ mic: 'asking' });
    try {
        mic = await navigator.mediaDevices.getUserMedia({ audio: { ...VOICE_MIC_SETTINGS }, video: false });
    } catch (err) {
        update({ mic: micMaybeBlockedByFrame(err) ? 'frame' : 'blocked' });
        return;
    }
    for (const track of mic.getAudioTracks()) track.enabled = !view.selfMuted;
    micAnalyser = analyserFor(mic) ?? null;
    update({ mic: 'on' });
    for (const p of peers.values()) {
        const t = p.pc.getTransceivers()[0];
        if (t) attachMic(t); // direction change → renegotiation on that connection
    }
    for (const p of peers.values()) void p.audio.play().catch(() => {});
}

/** "Not now": listen only. Still unlocks audio playback. */
export function declineMic(): void {
    getAudioCtx();
    update({ mic: 'declined' });
    for (const p of peers.values()) void p.audio.play().catch(() => {});
}

/** M: mute or unmute myself (the track keeps running, silent, so nothing renegotiates). */
export function toggleSelfMute(): void {
    const selfMuted = !view.selfMuted;
    for (const track of mic?.getAudioTracks() ?? []) track.enabled = !selfMuted;
    if (selfMuted && session.me) speaking.delete(session.me);
    update({ selfMuted });
}

/** Mute or unmute one player, for me only. */
export function togglePlayerMute(id: string): void {
    const muted = new Set(view.muted);
    if (muted.has(id)) muted.delete(id);
    else muted.add(id);
    update({ muted });
    const p = peers.get(id);
    if (p) applyVolume(id, p.audio);
}

/** One player's volume (0–1), for me only. */
export function setPlayerVolume(id: string, v: number): void {
    const volume = new Map(view.volume);
    volume.set(id, Math.min(1, Math.max(0, v)));
    update({ volume });
    const p = peers.get(id);
    if (p) applyVolume(id, p.audio);
}

socket.on(S2C.VoiceSignal, (msg) => void onSignal(msg));
socket.on(S2C.RoomState, (room) => syncVoice(room, session.me));
// A dropped socket: the others close their side too (we show as reconnecting). Rejoin re-syncs.
socket.on('disconnect', () => syncVoice(null, null));
