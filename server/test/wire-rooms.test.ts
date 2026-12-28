// The snapshot wire format on a real Socket.io server (random port): a client with another
// protocol version is refused; joining the lobby, coming back mid-round and watching after
// escaping all start from a full state and then see exactly what everyone else sees.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { Server } from 'socket.io';
import { io as connect, type Socket } from 'socket.io-client';
import {
  C2S,
  COUNTDOWN_MS,
  PROTOCOL_VERSION,
  S2C,
  SnapshotDecoder,
  type JoinResult,
  type Snapshot,
  type WireSnapshot,
} from '@yjgh/shared';
import { registerLobbyHandlers, type GameServer } from '../src/net/lobbyHandlers';
import { RoomStore, keyframeOffset } from '../src/rooms/RoomStore';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 3000): Promise<void> {
  for (const end = Date.now() + ms; !cond() && Date.now() < end; ) await wait(20);
}
let cleanup: (() => void)[] = [];
afterEach(() => { for (const c of cleanup.reverse()) c(); cleanup = []; });

/** A test client: every raw message, and the whole snapshots its decoder rebuilds (by number). */
interface Client {
  s: Socket;
  raw: WireSnapshot[];
  snaps: Map<number, Snapshot>;
  resyncs: number;
  id: string;
  token: string;
}

async function serve() {
  const http = createServer();
  const io: GameServer = new Server(http);
  const store = new RoomStore();
  registerLobbyHandlers(io, store, 3, 60_000);
  await new Promise<void>((r) => http.listen(0, r));
  const url = `http://localhost:${(http.address() as AddressInfo).port}`;
  cleanup.push(() => { io.close(); http.close(); });
  const client = async (): Promise<Client> => {
    const s: Socket = connect(url, { transports: ['websocket'], forceNew: true, reconnection: false, auth: { v: PROTOCOL_VERSION } });
    const c: Client = { s, raw: [], snaps: new Map(), resyncs: 0, id: '', token: '' };
    const dec = new SnapshotDecoder();
    s.on(S2C.LatencyPing, (ack: () => void) => ack());
    s.on(S2C.Snapshot, (w: WireSnapshot) => {
      c.raw.push(w);
      const snap = dec.decode(w);
      if (dec.missed) { dec.missed = false; c.resyncs++; s.emit(C2S.SnapshotResync); }
      if (snap) c.snaps.set(w.n, snap);
    });
    cleanup.push(() => s.disconnect());
    await new Promise<void>((r) => s.on('connect', () => r()));
    return c;
  };
  const create = async () => {
    const c = await client();
    const r = (await c.s.emitWithAck(C2S.RoomCreate, { nickname: 'Ayla' })) as JoinResult;
    if (!r.ok) throw new Error(r.error.code);
    c.id = r.playerId; c.token = r.token;
    return { code: r.state.code, c };
  };
  const join = async (code: string, nickname: string, token?: string) => {
    const c = await client();
    const r = (await c.s.emitWithAck(C2S.RoomJoin, token ? { code, nickname, token } : { code, nickname })) as JoinResult;
    if (!r.ok) throw new Error(r.error.code);
    c.id = r.playerId; c.token = r.token;
    return c;
  };
  return { url, store, client, create, join };
}

/** Both clients rebuilt the same snapshot for every number they both have (at least `min` of them). */
function sameAsEveryone(a: Client, b: Client, min: number): void {
  const both = [...b.snaps.keys()].filter((n) => a.snaps.has(n));
  expect(both.length).toBeGreaterThanOrEqual(min);
  for (const n of both) expect(b.snaps.get(n)).toEqual(a.snaps.get(n));
}

describe('protocol version', () => {
  it('a client with no or another version is refused before it can join', async () => {
    const { url } = await serve();
    for (const auth of [{}, { v: PROTOCOL_VERSION - 1 }, { v: String(PROTOCOL_VERSION) }]) {
      const s = connect(url, { transports: ['websocket'], forceNew: true, reconnection: false, auth });
      cleanup.push(() => s.disconnect());
      const err = await new Promise<Error & { data?: { protocol?: number } }>((r) => s.on('connect_error', r));
      expect(err.message).toBe('PROTOCOL_MISMATCH');
      expect(err.data?.protocol).toBe(PROTOCOL_VERSION);
      expect(s.connected).toBe(false);
    }
  });
});

describe('snapshot stream', () => {
  it('joining the lobby: the first snapshot is a full state, then the same changes as everyone', async () => {
    const { create, join } = await serve();
    const { code, c: a } = await create();
    await until(() => a.snaps.size > 0);
    const b = await join(code, 'Bora');
    await until(() => [...b.snaps.values()].some((s) => s.avatars.length === 2));
    expect(b.raw[0]!.f).toBe(1);
    expect(b.resyncs).toBe(0);
    // Bora walks a little: both see the same lobby.
    b.s.emit(C2S.Input, { seq: 1, moveX: 1, moveY: 0, actions: 0 });
    await wait(400);
    b.s.emit(C2S.Input, { seq: 2, moveX: 0, moveY: 0, actions: 0 });
    await wait(300);
    sameAsEveryone(a, b, 5);
    const last = [...a.snaps.values()].at(-1)!;
    expect(last.endsAt).toBe(0);
    expect(last.avatars.map((x) => x.id).sort()).toEqual([a.id, b.id].sort());
  });

  it('coming back mid-round (new connection, same token): a full state first, then in step', async () => {
    const { create, join } = await serve();
    const { code, c: a } = await create();
    const b = await join(code, 'Bora');
    const c = await join(code, 'Cem');
    for (const x of [b, c]) x.s.emit(C2S.RoomReady, { ready: true });
    await wait(100);
    a.s.emit(C2S.RoomStart);
    await until(() => [...a.snaps.values()].some((s) => s.endsAt > 0), COUNTDOWN_MS + 2000);
    c.s.disconnect();
    await wait(300);
    const c2 = await join(code, 'Cem', c.token);
    expect(c2.id).toBe(c.id);
    await until(() => c2.snaps.size >= 10);
    expect(c2.raw[0]!.f).toBe(1);
    expect(c2.resyncs).toBe(0);
    sameAsEveryone(a, c2, 10);
    expect([...c2.snaps.values()].at(-1)!.avatars.some((x) => x.id === c.id && !x.away)).toBe(true);
  }, 20_000);

  it('watching after escaping: the avatar is gone, the snapshots go on, the same as everyone', async () => {
    const { store, create, join } = await serve();
    const { code, c: a } = await create();
    const b = await join(code, 'Bora');
    const c = await join(code, 'Cem');
    for (const x of [b, c]) x.s.emit(C2S.RoomReady, { ready: true });
    await wait(100);
    a.s.emit(C2S.RoomStart);
    await until(() => [...a.snaps.values()].some((s) => s.endsAt > 0), COUNTDOWN_MS + 2000);
    const sim = store.get(code)!.sim!;
    const guest = [b, c].find((x) => x.id !== store.get(code)!.hostId)!;
    // As stepGuestGoodbye does on escape: out of the simulation, the socket stays in the room.
    sim.escaped.set(guest.id, Date.now());
    sim.avatars.delete(guest.id);
    const from = Math.max(...a.snaps.keys());
    await wait(600);
    const after = [...guest.snaps.entries()].filter(([n]) => n > from);
    expect(after.length).toBeGreaterThanOrEqual(8);
    for (const [, s] of after) expect(s.avatars.some((x) => x.id === guest.id)).toBe(false);
    expect(after.at(-1)![1].escapes.count).toBe(1);
    expect(guest.resyncs).toBe(0);
    sameAsEveryone(a, guest, 10);
  }, 20_000);

  it('a client that asks again gets the whole last state', async () => {
    const { create, join } = await serve();
    const { code, c: a } = await create();
    const b = await join(code, 'Bora');
    await until(() => b.snaps.size > 0);
    const before = b.raw.length;
    b.s.emit(C2S.SnapshotResync);
    await until(() => b.raw.length > before);
    const w = b.raw.at(-1)!;
    expect(w.f).toBe(1);
    expect(b.snaps.get(w.n)).toEqual(a.snaps.get(w.n));
  });

  it('rooms send their full states at different ticks', () => {
    const offsets = new Set(['ABCD', 'BCDE', 'KQRT', 'MNPX', 'ZZZZ', 'HJKL'].map(keyframeOffset));
    expect(offsets.size).toBeGreaterThan(3);
  });
});
