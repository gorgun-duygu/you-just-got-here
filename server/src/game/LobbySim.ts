// FR-37: one room's walkable lobby. The rules are in shared/src/lobbyRoom.ts; this runs them.
// The Fly machine has a small CPU budget, so the lobby only ticks while something moves:
// - someone pushes a direction or presses E: wake up (one snapshot of the still room, so the
//   clients' interpolation starts from where everyone stood), then 20 Hz ticks;
// - nobody is moving any more: one last snapshot marked quiet, and the timer stops;
// - a join, a leave or a sit/stand while asleep: one quiet snapshot.
import {
  ACTION,
  TICK_HZ,
  addLobbyAvatar,
  allowInput,
  createLobbyRoom,
  lobbyBusy,
  lobbySnapshot,
  removeLobbyAvatar,
  setLobbyInput,
  stepLobby,
  type CleanInput,
  type LobbyRoom,
  type Snapshot,
} from '@yjgh/shared';

interface InputState {
  seq: number;
  actions: number;
  stamps: number[];
}

export class LobbySim {
  readonly room: LobbyRoom = createLobbyRoom();
  private timer: NodeJS.Timeout | null = null;
  private readonly inputs = new Map<string, InputState>();
  /** Snapshots sent and ticks run since creation (for the load check). */
  readonly stats = { snapshots: 0, ticks: 0 };

  constructor(
    private readonly emit: (snap: Snapshot) => void,
    private readonly now: () => number = Date.now,
    /** An error in a tick: the timer has stopped; the caller closes the room. */
    private readonly onError: (err: unknown) => void = (err) => { throw err; },
  ) {}

  get ticking(): boolean {
    return this.timer !== null;
  }

  add(id: string): void {
    if (this.room.avatars.has(id)) return;
    addLobbyAvatar(this.room, id);
    this.inputs.set(id, { seq: -1, actions: 0, stamps: [] });
    this.changed();
  }

  remove(id: string): void {
    this.inputs.delete(id);
    if (removeLobbyAvatar(this.room, id)) this.changed();
  }

  /** The current state, quiet unless ticking (for a player who just reconnected). */
  snapshot(): Snapshot {
    return lobbySnapshot(this.room, this.now(), !this.ticking);
  }

  /** A validated input from a player in this lobby: stale seqs and floods are dropped. */
  input(id: string, input: CleanInput): void {
    const st = this.inputs.get(id);
    if (!st || input.seq <= st.seq) return;
    if (!allowInput(st.stamps, this.now())) return;
    st.seq = input.seq;
    const usePressed = (input.actions & ACTION.use) !== 0 && (st.actions & ACTION.use) === 0;
    st.actions = input.actions;
    setLobbyInput(this.room, id, input, usePressed);
    if (lobbyBusy(this.room)) this.wake();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private send(quiet: boolean): void {
    this.stats.snapshots += 1;
    this.emit(lobbySnapshot(this.room, this.now(), quiet));
  }

  /** Something changed while asleep: one quiet snapshot (while ticking, the next tick has it). */
  private changed(): void {
    if (!this.timer) this.send(true);
  }

  private wake(): void {
    if (this.timer) return;
    this.send(false); // the still room, now: the movement starts from here
    this.timer = setInterval(() => {
      try {
        this.tick();
      } catch (err) {
        this.stop();
        this.onError(err);
      }
    }, 1000 / TICK_HZ);
  }

  private tick(): void {
    this.stats.ticks += 1;
    stepLobby(this.room);
    const busy = lobbyBusy(this.room);
    this.send(!busy);
    if (!busy) this.stop();
  }
}
