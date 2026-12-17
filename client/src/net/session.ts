import {
    BUBBLE_MS,
    INTERP_DELAY_MS,
    S2C,
    SNAPSHOT_BUFFER_SIZE,
    SnapshotBuffer,
    type RoomState,
} from '@yjgh/shared';
import { socket } from './socket';
import { loadResume } from './resume';

// Latest server state, kept outside React so the Phaser scene can read it every frame.
// Listeners are registered at module load, so nothing is missed while the scene mounts.

/** A speech bubble started by a one-off server event: an en.json key, shown until `until` (local ms). */
export interface Bubble {
    key: string;
    until: number;
    /** Where to draw it (metres) if the speaker is no longer in the snapshot, e.g. a Guest who just escaped. */
    at?: { x: number; y: number };
}

export const session = {
    /** My player id, set from the create/join answer. */
    me: null as string | null,
    room: null as RoomState | null,
    snapshots: new SnapshotBuffer(SNAPSHOT_BUFFER_SIZE, INTERP_DELAY_MS),
    /** Bubbles from discrete events, by player id. (Bubbles that follow state, like the refusal lines, come from the snapshot.) */
    bubbles: new Map<string, Bubble>(),
};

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

socket.on(S2C.RoomState, (room) => { session.room = room; });
socket.on(S2C.RoundStart, () => { // new round: forget old positions and bubbles
    session.snapshots.clear();
    session.bubbles.clear();
});
socket.on(S2C.Snapshot, (snap) => session.snapshots.push(snap, performance.now()));
// Latency ping (FR-10 fairness): answer at once so the server can time the round trip.
socket.on(S2C.LatencyPing, (ack) => ack());
// FR-14: a bubble for every rule event so far. (The refusal lines 1–2 follow the snapshot.)
socket.on(S2C.PlateOffered, (ev) => showBubble(ev.hostId, 'bubble.offer'));
socket.on(S2C.PlateRefused, (ev) => showBubble(ev.guestId, 'bubble.refuse3'));
socket.on(S2C.PlateAccepted, (ev) => showBubble(ev.guestId, 'bubble.accepted'));
socket.on(S2C.MissingItem, (ev) => {
    const [only, ...more] = ev.missing;
    showBubble(ev.guestId, only && more.length === 0 ? MISSING_KEY[only] : 'bubble.missingBoth');
});
socket.on(S2C.GuestEscaped, (ev) => showBubbleHere(ev.guestId, 'bubble.escaped'));
socket.on(S2C.TeaBrewed, (ev) => showBubble(ev.hostId, 'bubble.tea'));
socket.on(S2C.Stare, (ev) => showBubble(ev.hostId, 'bubble.stare'));
socket.on(S2C.Compliment, (ev) => {
    showBubble(ev.guestId, 'bubble.compliment');
    showBubble(ev.hostId, 'bubble.flattered');
    if (ev.rescuedGuestId) showBubble(ev.rescuedGuestId, 'bubble.rescued');
});
socket.on(S2C.TeaBlocked, (ev) => showBubble(ev.guestId, 'bubble.butTheTea'));
socket.on('disconnect', () => {
    // FR-17: if we expect to rejoin, keep who we are; the server keeps our place for a while.
    if (!loadResume()) {
        session.me = null;
        session.room = null;
    }
    session.snapshots.clear();
    session.bubbles.clear();
});
