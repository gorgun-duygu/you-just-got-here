// On a real Socket.io server (random port): an error in one room closes only that room, the room
// limit refuses only new rooms, and an idle room asks "Still here?" and then closes.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { Server } from 'socket.io';
import { io as connect, type Socket } from 'socket.io-client';
import { C2S, COUNTDOWN_MS, PROTOCOL_VERSION, ROOM_IDLE_CHECK_MS, ROOM_IDLE_CLOSE_MS, ROOM_IDLE_WARN_MS, S2C, type JoinResult } from '@yjgh/shared';
import { registerLobbyHandlers, type GameServer } from '../src/net/lobbyHandlers';
import { RoomStore } from '../src/rooms/RoomStore';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let cleanup: (() => void)[] = [];
afterEach(() => { for (const c of cleanup.reverse()) c(); cleanup = []; });

async function serve(maxRooms?: number) {
  const http = createServer();
  const io: GameServer = new Server(http);
  const store = new RoomStore();
  registerLobbyHandlers(io, store, 3, 60_000, undefined, maxRooms ? { maxRooms } : {});
  await new Promise<void>((r) => http.listen(0, r));
  const url = `http://localhost:${(http.address() as AddressInfo).port}`;
  cleanup.push(() => { io.close(); http.close(); });
  const client = async () => {
    const s: Socket = connect(url, { transports: ['websocket'], forceNew: true, reconnection: false, auth: { v: PROTOCOL_VERSION } });
    s.on(S2C.LatencyPing, (ack: () => void) => ack());
    cleanup.push(() => s.disconnect());
    await new Promise<void>((r) => s.on('connect', () => r()));
    return s;
  };
  /** A room of n clients, everyone Ready; returns the code and the sockets. */
  const room = async (n: number) => {
    const a = await client();
    const c = (await a.emitWithAck(C2S.RoomCreate, { nickname: 'Ayla' })) as JoinResult;
    if (!c.ok) throw new Error(c.error.code);
    const all = [a];
    for (let i = 1; i < n; i++) {
      const s = await client();
      const j = (await s.emitWithAck(C2S.RoomJoin, { code: c.state.code, nickname: `P${i}` })) as JoinResult;
      if (!j.ok) throw new Error(j.error.code);
      s.emit(C2S.RoomReady, { ready: true });
      all.push(s);
    }
    await wait(50);
    return { code: c.state.code, socks: all };
  };
  return { store, client, room };
}
const closedReason = (s: Socket) => new Promise<string>((r) => s.once(S2C.RoomClosed, (m: { reason: string }) => r(m.reason)));

describe('one room fails, the others go on', () => {
  it('an error in a round tick closes only that room, with the reason', async () => {
    const { store, room } = await serve();
    const a = await room(3), b = await room(3);
    a.socks[0]!.emit(C2S.RoomStart);
    b.socks[0]!.emit(C2S.RoomStart);
    await wait(COUNTDOWN_MS + 300);
    const simA = store.get(a.code)!.sim!;
    // Break room A's simulation: the next tick throws inside stepSim.
    (simA as unknown as { avatars: unknown }).avatars = { values() { throw new Error('boom'); }, get() { throw new Error('boom'); } };
    const reason = await closedReason(a.socks[1]!);
    expect(reason).toBe('error');
    expect(store.get(a.code)).toBeUndefined();
    // Room B still plays: snapshots keep coming.
    let snaps = 0;
    b.socks[1]!.on(S2C.Snapshot, () => { snaps++; });
    await wait(300);
    expect(snaps).toBeGreaterThan(2);
    expect(store.get(b.code)?.phase).toBe('playing');
  }, 20_000);

  it('an error in a message handler closes only that room', async () => {
    const { store, room } = await serve();
    const a = await room(3), b = await room(3);
    store.get(a.code)!.lobby!.input = () => { throw new Error('bad input path'); };
    const reason = closedReason(a.socks[2]!);
    a.socks[0]!.emit(C2S.Input, { seq: 1, moveX: 1, moveY: 0, actions: 0 });
    expect(await reason).toBe('error');
    expect(store.get(a.code)).toBeUndefined();
    expect(store.get(b.code)?.players.length).toBe(3);
  });
});

describe('room limit', () => {
  it('refuses a new room when full; joining an open room still works', async () => {
    const { client, room } = await serve(1);
    const a = await room(1);
    const late = await client();
    const refused = (await late.emitWithAck(C2S.RoomCreate, { nickname: 'Mert' })) as JoinResult;
    expect(refused).toEqual({ ok: false, error: { code: 'SERVER_FULL' } });
    const joined = (await late.emitWithAck(C2S.RoomJoin, { code: a.code, nickname: 'Mert' })) as JoinResult;
    expect(joined.ok).toBe(true);
  });
});

describe('idle rooms', () => {
  it('asks "Still here?", one press keeps it open, then it closes when nobody answers', async () => {
    const { store, room } = await serve();
    const a = await room(2);
    const r = store.get(a.code)!;
    const idle: (number | null)[] = [];
    a.socks[1]!.on(S2C.RoomIdle, (m: { closesInMs: number | null }) => idle.push(m.closesInMs));
    // As if nobody did anything for 28 minutes.
    r.lastActivity = Date.now() - (ROOM_IDLE_CLOSE_MS - ROOM_IDLE_WARN_MS);
    await wait(ROOM_IDLE_CHECK_MS + 500);
    expect(idle.length).toBe(1);
    expect(idle[0]).toBeGreaterThan(ROOM_IDLE_WARN_MS - ROOM_IDLE_CHECK_MS - 1000);
    // "We're still here!" from anyone: the prompt goes for everyone.
    a.socks[0]!.emit(C2S.RoomStillHere);
    await wait(100);
    expect(idle[1]).toBeNull();
    expect(Date.now() - r.lastActivity).toBeLessThan(500);
    // Nobody answers this time: closed.
    r.lastActivity = Date.now() - ROOM_IDLE_CLOSE_MS;
    expect(await closedReason(a.socks[1]!)).toBe('idle');
    expect(store.get(a.code)).toBeUndefined();
  }, 30_000);
});
