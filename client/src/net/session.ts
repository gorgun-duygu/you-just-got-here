import {
    BUBBLE_MS,
    C2S,
    INTERP_DELAY_MAX_MS,
    INTERP_DELAY_MS,
    S2C,
    SNAPSHOT_BUFFER_SIZE,
    SnapshotBuffer,
    SnapshotDecoder,
    snapshotFitsPhase,
    WATERMELON_BANNER_MS,
    type RoomState,
    type Snapshot,
} from '@yjgh/shared';
import { markOutdated, socket } from './socket';
import { loadResume } from './resume';
import { noteSnapshot, resetSnapshotGaps } from './netDebug';
import { playKettle, playPlateOffer, playSfx, playSliceCrunch, playStare, playWatermelonCut } from '../audio/sfx';

// Latest server state, kept outside React so the Phaser scene can read it every frame.
// Listeners are registered at module load, so nothing is missed while the scene mounts.

/** A speech bubble started by a one-off server event: an en.json key, shown until `until` (local ms). */
export interface Bubble {
    key: string;
    until: number;
    /** Where to draw it (metres) if the speaker is no longer in the snapshot, e.g. a Guest who just escaped. */
    at?: { x: number; y: number };
}

/**
 * FR-28: a one-off visual cue for the Game scene, queued by an event and drained every frame.
 * Purely cosmetic: every rule already happened on the server.
 */
export type Cue =
    | { kind: 'offer' | 'refused' | 'accepted' | 'press'; id: string }
    | { kind: 'tea' }
    | { kind: 'stare'; id: string; frozen: string[] }
    | { kind: 'compliment'; id: string; rescued: string | null }
    | { kind: 'item'; id: string; itemId: string }
    | { kind: 'escape'; at: { x: number; y: number } | null }
    | { kind: 'watermelon' }
    | { kind: 'slice'; id: string };

export const session = {
    /** My player id, set from the create/join answer. */
    me: null as string | null,
    room: null as RoomState | null,
    snapshots: new SnapshotBuffer(SNAPSHOT_BUFFER_SIZE, INTERP_DELAY_MS, INTERP_DELAY_MAX_MS),
    /** Bubbles from discrete events, by player id. (Bubbles that follow state, like the refusal lines, come from the snapshot.) */
    bubbles: new Map<string, Bubble>(),
    cues: [] as Cue[],
    /** FR-38: until when (local ms) my "Eat a slice at the table first!" banner shows. */
    watermelonBannerUntil: 0,
};

/** Queue a visual cue (dropped if nothing draws them, so the queue can't grow without a scene). */
export function cue(c: Cue): void {
    if (session.cues.length < 64) session.cues.push(c);
}

export function setMe(id: string | null): void {
    session.me = id;
}

/** Show `key` above a player's head for BUBBLE_MS. */
export function showBubble(playerId: string, key: string, now = performance.now()): void {
    session.bubbles.set(playerId, { key, until: now + BUBBLE_MS });
}

/** Like showBubble, but remembers the speaker's last known position (for a Guest about to leave the snapshot). */
function showBubbleHere(playerId: string, key: string): void {
    const last = session.snapshots.latest()?.avatars.find((a) => a.id === playerId);
    session.bubbles.set(playerId, {
        key,
        until: performance.now() + BUBBLE_MS,
        ...(last ? { at: { x: last.x, y: last.y } } : {}),
    });
}

const MISSING_KEY = { coat: 'bubble.missingCoat', shoes: 'bubble.missingShoes' } as const;

socket.on(S2C.RoomState, (room) => {
    // A new phase (lobby ↔ round): the old positions mean nothing in the new map (FR-37).
    if (session.room && session.room.phase !== room.phase && (room.phase === 'lobby' || session.room.phase === 'lobby')) forgetPositions();
    session.room = room;
});
/** New round or back to the lobby: forget old positions, bubbles and cues (the delay starts at its minimum). */
function forgetPositions(): void {
    session.snapshots.clear();
    session.bubbles.clear();
    session.cues.length = 0;
    session.watermelonBannerUntil = 0;
    resetSnapshotGaps();
}
socket.on(S2C.RoundStart, forgetPositions);
// Snapshots come as changes from the previous one (shared/src/wire.ts); this turns them back into
// whole snapshots. A missed one: ask for the whole state once, and use nothing until it comes.
const decoder = new SnapshotDecoder();
socket.on('connect', () => decoder.reset()); // a new connection: the server sends the last state whole
socket.on(S2C.Snapshot, (msg) => {
    if (!SnapshotDecoder.isWire(msg)) return markOutdated(); // an older server: don't play with broken data
    const snap = decoder.decode(msg);
    if (decoder.missed) {
        decoder.missed = false;
        socket.emit(C2S.SnapshotResync);
    }
    if (snap) onSnapshot(snap);
});
/** Returns whether the snapshot was kept (dev builds expose it, to check that a stray one is dropped). */
function onSnapshot(snap: Snapshot): boolean {
    // A late lobby snapshot once the round has started (or a round one back in the lobby) is dropped.
    if (!snapshotFitsPhase(snap, session.room?.phase)) return false;
    const now = performance.now();
    // FR-37: after a quiet lobby snapshot, the silence was on purpose: not a late gap.
    if (session.snapshots.quiet()) resetSnapshotGaps();
    session.snapshots.push(snap, now);
    noteSnapshot(now);
    return true;
}
if (import.meta.env.DEV) (window as unknown as { __yjghFeedSnapshot?: typeof onSnapshot }).__yjghFeedSnapshot = onSnapshot;
// Latency ping (FR-10 fairness): answer at once so the server can time the round trip.
socket.on(S2C.LatencyPing, (ack) => ack());
// FR-14: a bubble for every rule event so far. (The refusal lines 1–2 follow the snapshot.)
// FR-28: each rule event also gets a sound and a visual cue.
socket.on(S2C.PlateOffered, (ev) => {
    // A forced plate (the Guest used up their refusals in a row): Auntie says so.
    showBubble(ev.hostId, ev.forced ? 'bubble.forced' : 'bubble.offer');
    playPlateOffer();
    cue({ kind: 'offer', id: ev.guestId });
});
socket.on(S2C.PlateRefused, (ev) => {
    showBubble(ev.guestId, 'bubble.refuse3');
    playSfx('refused');
    cue({ kind: 'refused', id: ev.guestId });
});
socket.on(S2C.PlateAccepted, (ev) => {
    showBubble(ev.guestId, 'bubble.accepted');
    playSfx('accepted');
    cue({ kind: 'accepted', id: ev.guestId });
});
socket.on(S2C.ItemPicked, (ev) => {
    playSfx('item');
    cue({ kind: 'item', id: ev.guestId, itemId: ev.itemId });
});
socket.on(S2C.MissingItem, (ev) => {
    const [only, ...more] = ev.missing;
    showBubble(ev.guestId, only && more.length === 0 ? MISSING_KEY[only] : 'bubble.missingBoth');
});
socket.on(S2C.GuestEscaped, (ev) => {
    showBubbleHere(ev.guestId, 'bubble.escaped');
    playSfx('escape');
    cue({ kind: 'escape', at: session.bubbles.get(ev.guestId)?.at ?? null });
});
socket.on(S2C.TeaBrewed, (ev) => {
    showBubble(ev.hostId, 'bubble.tea');
    playKettle();
    playSfx('latch');
    cue({ kind: 'tea' });
});
socket.on(S2C.Stare, (ev) => {
    showBubble(ev.hostId, 'bubble.stare');
    playStare(ev.frozenIds.length);
    cue({ kind: 'stare', id: ev.hostId, frozen: ev.frozenIds });
});
socket.on(S2C.Compliment, (ev) => {
    showBubble(ev.guestId, 'bubble.compliment');
    showBubble(ev.hostId, 'bubble.flattered');
    if (ev.rescuedGuestId) showBubble(ev.rescuedGuestId, 'bubble.rescued');
    playSfx('compliment');
    cue({ kind: 'compliment', id: ev.hostId, rescued: ev.rescuedGuestId });
});
// FR-38: the watermelon. The Host's line for everyone; a short banner for the Guests who now owe a slice.
socket.on(S2C.WatermelonCut, (ev) => {
    showBubble(ev.hostId, 'bubble.watermelon');
    playWatermelonCut();
    if (session.me && ev.owing.includes(session.me)) session.watermelonBannerUntil = performance.now() + WATERMELON_BANNER_MS;
    cue({ kind: 'watermelon' });
});
socket.on(S2C.SliceEaten, (ev) => {
    showBubble(ev.guestId, 'bubble.sliceEaten');
    playSliceCrunch();
    cue({ kind: 'slice', id: ev.guestId });
});
socket.on(S2C.WatermelonBlocked, (ev) => showBubble(ev.guestId, 'bubble.butTheWatermelon'));
socket.on(S2C.RoundEnd, () => playSfx('roundEnd'));
socket.on(S2C.TeaBlocked, (ev) => showBubble(ev.guestId, 'bubble.butTheTea'));
socket.on('disconnect', () => {
    // FR-17: if we expect to rejoin, keep who we are; the server keeps our place for a while.
    if (!loadResume()) {
        session.me = null;
        session.room = null;
    }
    session.snapshots.clear();
    session.bubbles.clear();
    session.cues.length = 0;
});
