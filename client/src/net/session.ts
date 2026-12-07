import {
    INTERP_DELAY_MS,
    S2C,
    SNAPSHOT_BUFFER_SIZE,
    SnapshotBuffer,
    type RoomState,
} from '@yjgh/shared';
import { socket } from './socket';

// Latest server state, kept outside React so the Phaser scene can read it every frame.
// Listeners are registered at module load, so nothing is missed while the scene mounts.

export const session = {
    /** My player id, set from the create/join answer. */
    me: null as string | null,
    room: null as RoomState | null,
    snapshots: new SnapshotBuffer(SNAPSHOT_BUFFER_SIZE, INTERP_DELAY_MS),
};

export function setMe(id: string | null): void {
    session.me = id;
}

socket.on(S2C.RoomState, (room) => { session.room = room; });
socket.on(S2C.RoundStart, () => session.snapshots.clear()); // new round: forget old positions
socket.on(S2C.Snapshot, (snap) => session.snapshots.push(snap, performance.now()));
// Latency ping (FR-10 fairness): answer at once so the server can time the round trip.
socket.on(S2C.LatencyPing, (ack) => ack());socket.on('disconnect', () => {
    session.me = null;
    session.room = null;
    session.snapshots.clear();
});
