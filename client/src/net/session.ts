import {
    BUBBLE_MS,
    INTERP_DELAY_MS,
    S2C,
    SNAPSHOT_BUFFER_SIZE,
    SnapshotBuffer,
    type RoomState,
} from '@yjgh/shared';
import { socket } from './socket';

// Latest server state, kept outside React so the Phaser scene can read it every frame.
// Listeners are registered at module load, so nothing is missed while the scene mounts.

/** A speech bubble started by a one-off server event: an en.json key, shown until `until` (local ms). */
export interface Bubble {
    key: string;
    until: number;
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

socket.on(S2C.RoomState, (room) => { session.room = room; });
socket.on(S2C.RoundStart, () => { // new round: forget old positions and bubbles
    session.snapshots.clear();
    session.bubbles.clear();
});
socket.on(S2C.Snapshot, (snap) => session.snapshots.push(snap, performance.now()));
// Latency ping (FR-10 fairness): answer at once so the server can time the round trip.
socket.on(S2C.LatencyPing, (ack) => ack());
// FR-10 outcomes. Block 7 adds bubbles for the other events.
socket.on(S2C.PlateRefused, (ev) => showBubble(ev.guestId, 'bubble.refuse3'));
socket.on(S2C.PlateAccepted, (ev) => showBubble(ev.guestId, 'bubble.accepted'));
socket.on('disconnect', () => {
    session.me = null;
    session.room = null;
    session.snapshots.clear();
    session.bubbles.clear();
});
