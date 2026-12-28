// End-to-end walkable lobby (FR-37): six bots in the living room over real sockets against the
// dev server. They appear at the door, snapshots stop while nobody moves (one last "quiet" one),
// walking runs into the furniture, E sits on a free seat, two bots pressing E at once for the same
// seat get it once, moving stands a sitter up, a dropped player comes back at the door, a round
// starts from the room (and the lobby snapshots stop), "Back to lobby" brings everyone back to
// the door, and "One more round!" still starts a round.
// Run: npm run e2e (needs `npm run dev:server`, without DEV_MIN_PLAYERS / DEV_ROUND_SECONDS).
import { io, type Socket } from 'socket.io-client';
import {
  ACTION,
  PROTOCOL_VERSION,
  decodingListener,
  C2S,
  COUNTDOWN_MS,
  INPUT_MIN_INTERVAL_MS,
  LOBBY,
  LOBBY_MAP,
  MAX_PLAYERS,
  RESULTS_MIN_MS,
  S2C,
  type AvatarState,
  type ClientToServerEvents,
  type JoinResult,
  type RoomState,
  type ServerToClientEvents,
  type Snapshot,
  type Vec2,
} from '@yjgh/shared';

const URL = process.env.E2E_URL ?? 'http://localhost:3001';
const TICK_MS = Math.max(50, INPUT_MIN_INTERVAL_MS);
let failures = 0;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function check(name: string, cond: boolean, extra = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
  if (!cond) failures++;
}
const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
type Sock = Socket<ServerToClientEvents, ClientToServerEvents>;

class Bot {
  id = '';
  token = '';
  room: RoomState | null = null;
  snap: Snapshot | null = null;
  snaps: { at: number; snap: Snapshot }[] = [];
  rounds = 0;
  seq = 0;
  constructor(public name: string, public s: Sock) {
    s.on(S2C.Snapshot, decodingListener((snap) => { this.snap = snap; this.snaps.push({ at: Date.now(), snap }); }, () => s.emit(C2S.SnapshotResync)));
    s.on(S2C.RoomState, (st) => { this.room = st; });
    s.on(S2C.RoundStart, () => { this.rounds++; });
  }
  me(): AvatarState | undefined { return this.snap?.avatars.find((a) => a.id === this.id); }
  send(moveX: number, moveY: number, actions = 0): void {
    this.s.emit(C2S.Input, { seq: ++this.seq, moveX, moveY, actions });
  }
  /** Snapshots received since \`t\`. */
  since(t: number) { return this.snaps.filter((s) => s.at >= t); }
  /** Walks straight towards \`to\` (no path finding: the test routes avoid the furniture). */
  async walkTo(to: Vec2, timeoutMs = 6000): Promise<boolean> {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const p = this.me();
      // Within 10 cm (snapshots carry whole centimetres; a bot standing right beside the spot can stop
      // a neighbour 8 cm short).
      if (p && dist(p, to) < 0.1) { this.send(0, 0); return true; }
      if (p) {
        const dx = to.x - p.x, dy = to.y - p.y, d = Math.hypot(dx, dy);
        this.send(dx / d, dy / d);
      }
      await wait(TICK_MS);
    }
    this.send(0, 0);
    return false;
  }
  /** Presses E for a moment (the server acts on the press). */
  async pressE(): Promise<void> {
    this.send(0, 0, ACTION.use);
    await wait(TICK_MS * 2);
    this.send(0, 0, 0);
  }
}

async function connect(name: string): Promise<Bot> {
  const s: Sock = io(URL, { transports: ['websocket'], forceNew: true, auth: { v: PROTOCOL_VERSION } });
  await new Promise<void>((res, rej) => {
    s.on('connect', () => res());
    s.on('connect_error', (e) => rej(new Error(`Cannot reach ${URL}, is the dev server running? (${e.message})`)));
  });
  return new Bot(name, s);
}
const ackJoin = (b: Bot, ev: typeof C2S.RoomCreate | typeof C2S.RoomJoin, payload: any): Promise<JoinResult> =>
  (b.s.timeout(3000) as any).emitWithAck(ev, payload);
function joined(b: Bot, r: JoinResult): void {
  if (!r.ok) throw new Error(`${b.name} could not join: ${r.error.code}`);
  b.id = r.playerId;
  b.token = r.token;
  b.room = r.state;
}
async function until(cond: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (cond()) return true; await wait(20); }
  return cond();
}

const names = ['Ana', 'Bo', 'Cem', 'Dua', 'Eli', 'Fen'].slice(0, MAX_PLAYERS);
const bots: Bot[] = [];
for (const n of names) bots.push(await connect(n));
const [A, B, C, D, E] = bots as [Bot, Bot, Bot, Bot, Bot, Bot];
joined(A, await ackJoin(A, C2S.RoomCreate, { nickname: A.name }));
const code = A.room!.code;
for (const b of bots.slice(1)) joined(b, await ackJoin(b, C2S.RoomJoin, { code, nickname: b.name }));
await until(() => bots.every((b) => b.snap?.avatars.length === bots.length), 2000);

// --- 1. Everyone appears at the door, apart, in socks, as a Guest -------------------------------
const door = { x: LOBBY_MAP.door.x + LOBBY_MAP.door.w / 2, y: LOBBY_MAP.door.y };
const all = A.snap?.avatars ?? [];
check('all six are in the living room', all.length === bots.length, String(all.length));
check('everyone appears near the door', all.every((a) => dist(a, door) < 2.2), all.map((a) => `${a.x.toFixed(2)},${a.y.toFixed(2)}`).join(' '));
check('nobody appears on top of someone else', all.every((a) => all.every((b) => a === b || dist(a, b) > 0.4)));
check('no items, no door lock, no timer in the lobby', (A.snap?.items.length ?? 1) === 0 && A.snap?.endsAt === 0);

// --- 2. Nobody moving: no snapshots (the last one was marked quiet) ------------------------------
await wait(400);
let t0 = Date.now();
await wait(1000);
check('idle room: no snapshots for a second', A.since(t0).length === 0, `${A.since(t0).length} snapshots`);
check('the last snapshot before the pause is marked quiet', A.snap?.quiet === true);

// --- 3. Walking: snapshots at 20 Hz while moving, then one quiet one and silence -----------------
t0 = Date.now();
const start = { ...A.me()! };
for (let i = 0; i < 20; i++) { A.send(0, -1); await wait(TICK_MS); }
const walked = A.since(t0);
check('walking: about 20 snapshots a second', walked.length >= 14 && walked.length <= 24, `${walked.length} in ${Date.now() - t0} ms`);
check('walking: the snapshots while moving are not quiet', walked.slice(0, -1).every((s) => !s.snap.quiet));
A.send(0, 0);
await wait(300);
const moved = A.me()!;
check('walking moves the avatar up', moved.y < start.y - 0.8, `${start.y.toFixed(2)} → ${moved.y.toFixed(2)}`);
check('walking stops at the coffee table (same collision as a round)', moved.y > LOBBY_MAP.walls.find((w) => w.name === 'coffee_table')!.y,
  moved.y.toFixed(2));
t0 = Date.now();
await wait(800);
check('after stopping: quiet again, no more snapshots', A.snap?.quiet === true && A.since(t0).length === 0, `${A.since(t0).length}`);
A.send(0, 1);
await wait(TICK_MS * 8);
A.send(0, 0);

// --- 4. Sitting: E near a free seat ---------------------------------------------------------------
const seat = (name: string) => LOBBY_MAP.seats.find((s) => s.name === name)!;
const pouf1 = seat('pouf_1'), pouf2 = seat('pouf_2');
const nearPouf1 = { x: pouf1.x, y: pouf1.y + LOBBY.standOffsetM }, nearPouf2 = { x: pouf2.x, y: pouf2.y + LOBBY.standOffsetM };
check(`${A.name} walks up to the left pouf`, await A.walkTo(nearPouf1));
await A.pressE();
await until(() => A.me()?.anim === 'sitting', 800);
check(`${A.name} sits on the pouf with E`, A.me()?.anim === 'sitting' && A.me()?.seat === 'pouf_1',
  JSON.stringify({ anim: A.me()?.anim, seat: A.me()?.seat }));
check('a sitter sits on the seat', dist(A.me()!, pouf1) < 0.01);
check('everyone else sees it too', B.snap?.avatars.find((a) => a.id === A.id)?.seat === 'pouf_1');

// One seat, one person: B tries the same pouf.
check(`${B.name} walks up to the taken pouf`, await B.walkTo(nearPouf1));
await B.pressE();
await wait(300);
check(`${B.name} can't sit on a taken seat`, B.me()?.anim !== 'sitting' && !B.me()?.seat, JSON.stringify({ anim: B.me()?.anim, seat: B.me()?.seat }));

// A seat fight: C and D press E in the same instant for the other pouf.
check(`${C.name} and ${D.name} walk up to the right pouf`, (await Promise.all([C.walkTo(nearPouf2), D.walkTo({ x: nearPouf2.x + 0.3, y: nearPouf2.y })])).every(Boolean));
C.send(0, 0, ACTION.use);
D.send(0, 0, ACTION.use);
await wait(TICK_MS * 2);
C.send(0, 0);
D.send(0, 0);
await wait(300);
const onPouf2 = (A.snap?.avatars ?? []).filter((a) => a.seat === 'pouf_2');
check('seat fight: exactly one of them gets the seat (the server decides)', onPouf2.length === 1, onPouf2.map((a) => a.id).join(','));

// --- 5. Moving stands a sitter up, next to the seat (never inside the furniture) -----------------
for (let i = 0; i < 4; i++) { A.send(0, 1); await wait(TICK_MS); }
A.send(0, 0);
await wait(300);
check(`moving stands ${A.name} up`, A.me()?.anim !== 'sitting' && !A.me()?.seat);
check('…in front of the pouf, not inside it', A.me()!.y > pouf1.y + 0.5, A.me()!.y.toFixed(2));
check('the seat is free again: B can take it now', await (async () => {
  await B.walkTo(nearPouf1);
  await B.pressE();
  return until(() => B.me()?.seat === 'pouf_1', 800);
})());

// --- 6. A dropped player comes back (in the lobby nobody keeps a place: back at the door) --------
const eId = E.id;
E.s.disconnect();
await until(() => !(A.snap?.avatars ?? []).some((a) => a.id === eId), 1500);
check(`${E.name} drops out: gone from the room`, !(A.snap?.avatars ?? []).some((a) => a.id === eId));
const E2 = await connect('Eli');
E2.s.on(S2C.Snapshot, () => {});
const back = await ackJoin(E2, C2S.RoomJoin, { code, nickname: 'Eli', token: E.token });
joined(E2, back);
await until(() => E2.me() !== undefined, 1000);
check(`${E.name} rejoins and gets the room straight away`, E2.me() !== undefined);
check('…at the door', E2.me() !== undefined && dist(E2.me()!, door) < 2.2);
bots[4] = E2;

// --- 7. Start a round from the living room --------------------------------------------------------
for (const b of bots.slice(1)) b.s.emit(C2S.RoomReady, { ready: true });
await until(() => (A.room?.players ?? []).filter((p) => p.id !== A.id).every((p) => p.isReady), 1500);
check('Ready shows for everyone', (A.room?.players ?? []).filter((p) => p.id !== A.id).every((p) => p.isReady));
A.s.emit(C2S.RoomStart);
await until(() => A.rounds === 1, 2000);
check('a round starts from the living room', A.rounds === 1);
const startedAt = Date.now();
await until(() => (A.snap?.endsAt ?? 0) > 0, COUNTDOWN_MS + 2000);
check('no lobby snapshots once the round starts', A.since(startedAt).every((s) => s.snap.endsAt > 0 && !s.snap.quiet));
const roundSnap = A.snap;
check('round snapshots are not lobby ones', !!roundSnap && !roundSnap.quiet && roundSnap.endsAt > 0 && !roundSnap.avatars.some((a) => a.anim === 'sitting'),
  JSON.stringify(roundSnap && { quiet: roundSnap.quiet, endsAt: roundSnap.endsAt, anims: roundSnap.avatars.map((a) => a.anim) }));

/** The Host leaves for good (opens a room of their own): the round is void at once → results. */
async function voidRound(): Promise<Bot[]> {
  await wait(300);
  const hostId = bots[0]!.room?.hostId;
  const host = bots.find((b) => b.id === hostId)!;
  await ackJoin(host, C2S.RoomCreate, { nickname: host.name });
  host.s.disconnect();
  bots.splice(bots.indexOf(host), 1);
  const ok = await until(() => bots.every((b) => b.room?.phase === 'results'), 20_000);
  check(`the Host (${host.name}) leaves → results`, ok, bots[0]!.room?.phase);
  return bots;
}
await voidRound();
await wait(RESULTS_MIN_MS + 200);

// --- 8. "Back to lobby": everyone in the living room again, standing by the door -----------------
const creator = () => bots.find((b) => b.id === bots[0]!.room?.creatorId)!;
const before = Date.now();
creator().s.emit(C2S.RoomToLobby);
await until(() => bots.every((b) => b.room?.phase === 'lobby' && b.snaps.some((s) => s.at >= before && s.snap.endsAt === 0)), 2000);
const lobbyAgain = creator().snap?.avatars ?? [];
check('"Back to lobby": the living room again, everyone in it', lobbyAgain.length === bots.length && creator().snap?.endsAt === 0, String(lobbyAgain.length));
check('…by the door, nobody sitting', lobbyAgain.every((a) => dist(a, door) < 2.2 && !a.seat));
const w = bots[1]!;
t0 = Date.now();
for (let i = 0; i < 10; i++) { w.send(0, -1); await wait(TICK_MS); }
w.send(0, 0);
check('walking works in the lobby after a round', w.since(t0).length >= 6);

// --- 9. "One more round!" from the results ----------------------------------------------------------
for (const b of bots) if (b !== creator()) b.s.emit(C2S.RoomReady, { ready: true });
await wait(300);
const r0 = creator().rounds;
creator().s.emit(C2S.RoomStart);
await until(() => creator().rounds === r0 + 1, 2000);
check('round 2 starts from the living room', creator().rounds === r0 + 1);
await voidRound();
await wait(RESULTS_MIN_MS + 200);
const r1 = creator().rounds;
creator().s.emit(C2S.RoomAgain);
await until(() => creator().rounds === r1 + 1, 2000);
check('"One more round!" starts round 3 (no lobby in between)', creator().rounds === r1 + 1 && creator().room?.phase !== 'lobby');

for (const b of bots) b.s.disconnect();
E.s.disconnect();
console.log(failures ? `\n[e2e-living-room] ${failures} FAILED\n` : '\n[e2e-living-room] ALL PASSED\n');
process.exit(failures ? 1 : 0);
