// Bot load test (Day 8, part 2). Not part of the game build and not in `npm run e2e`.
// Rooms of 6 bots on the real Socket.io client and messages: create/join, Ready, Start, full
// rounds with changing movement and abilities, "One more round!", again. Rooms are added in steps,
// gradually; the server's numbers come from GET /loadz (load-test mode only), the bots measure
// round trip, bytes per second, disconnects and errors. After the last step every bot leaves and
// the script watches the server until the empty rooms are swept (memory and timers back down?).
//
// The server must run in load-test mode (LOAD_TEST=1), without DEV_MIN_PLAYERS / DEV_ROUND_SECONDS.
//   npx tsx server/scripts/load/load.ts --url http://localhost:3001 --steps 1,10,25,50 --step-min 3
//   Long run:  --steps 2,4,6 --step-min 3 --hold 8 --hold-min 25
//   --report <file.json> writes the numbers too. LOAD_TEST_KEY (env) is sent but never printed.
import { writeFileSync } from 'node:fs';
import { io, type Socket } from 'socket.io-client';
import {
  ACTION,
  C2S,
  INPUT_MIN_INTERVAL_MS,
  MAX_PLAYERS,
  PROTOCOL_VERSION,
  RESULTS_MIN_MS,
  ROOM_EMPTY_TTL_MS,
  ROOM_SWEEP_INTERVAL_MS,
  S2C,
  type ClientToServerEvents,
  type JoinResult,
  type RoundStartMsg,
  type ServerToClientEvents,
} from '@yjgh/shared';

// --- options ------------------------------------------------------------------------------------
const args = process.argv.slice(2);
const opt = (name: string, dflt: string) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] ? args[i + 1]! : dflt; };
const URL_ = opt('url', 'http://localhost:3001').replace(/\/$/, '');
const STEPS = opt('steps', '1,10,25,50').split(',').map(Number).filter((n) => n > 0);
const STEP_MS = Number(opt('step-min', '3')) * 60_000;
const RAMP_MS = Number(opt('ramp-s', '30')) * 1000;
const HOLD = Number(opt('hold', '0'));
const HOLD_MS = Number(opt('hold-min', '0')) * 60_000;
const AFTER_MS = Number(opt('after-min', String((ROOM_EMPTY_TTL_MS + 2 * ROOM_SWEEP_INTERVAL_MS) / 60_000))) * 60_000;
const REPORT = opt('report', '');
const KEY = process.env.LOAD_TEST_KEY ?? '';
const POLL_MS = 10_000;
/** "Clearly struggling": two server windows in a row over either line stop the test after that step. */
const STRUGGLE = { p95Ms: 40, latePct: 5 };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const log = (...a: unknown[]) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a);

// --- the server's numbers -----------------------------------------------------------------------
interface Loadz {
  rooms: number; openRooms: number; players: number; sockets: number; timers: number; uptimeS: number;
  ticks: { ticks: number; avgMs: number; p95Ms: number; maxMs: number; late: number; latePct: number };
  cpu: { cpuPct: number; stealPct: number | null };
  mem: { heapMb: number; rssMb: number };
}
async function loadz(): Promise<Loadz | null> {
  try {
    const res = await fetch(`${URL_}/loadz`, { headers: KEY ? { 'x-load-key': KEY } : {} });
    return res.ok ? ((await res.json()) as Loadz) : null;
  } catch {
    return null;
  }
}

// --- bots ---------------------------------------------------------------------------------------
type Sock = Socket<ServerToClientEvents, ClientToServerEvents>;
/** Bytes received per message type (Socket.io event name, or the engine.io packet type). */
const byType = new Map<string, { bytes: number; count: number }>();
let sample: string | null = null;
const DUMP = opt('dump', '');
function count(data: string): void {
  totals.bytes += data.length;
  const m = /^\d+(?:\/[^,]*,)?\d*\["([^"]+)"/.exec(data);
  const type = m ? m[1]! : data.length < 4 ? `engine ${data}` : `other ${data.slice(0, 2)}`;
  const e = byType.get(type) ?? { bytes: 0, count: 0 };
  e.bytes += data.length; e.count++;
  byType.set(type, e);
  // One snapshot from the middle of a round, for the field-by-field breakdown.
  if (DUMP && !sample && type === S2C.Snapshot && data.includes('"plateReadyAt"') && /"tick":1[2-9]\d\d,/.test(data)) sample = data;
}
const totals = { bytes: 0, disconnects: 0, connectErrors: 0, serverErrors: 0, ackFails: 0, closed: 0, rtts: [] as number[] };

class Bot {
  s: Sock;
  id = '';
  seq = 0;
  spaceDowns = 0;
  role: 'host' | 'guest' = 'guest';
  playing = false;
  dir = { x: 0, y: 0 };
  nextTurn = 0;
  held = 0;
  heldUntil = 0;
  timers: NodeJS.Timeout[] = [];
  gone = false;

  constructor(public name: string) {
    this.s = io(URL_, { transports: ['websocket'], forceNew: true, reconnection: false, auth: { v: PROTOCOL_VERSION, ...(KEY ? { loadKey: KEY } : {}) } });
    // Bytes received: every engine.io packet (snapshots, events) once connected.
    this.s.on('connect', () => this.s.io.engine.on('packet', (p: { type: string; data?: unknown }) => { if (typeof p.data === 'string') count(p.type === 'message' ? p.data : `${p.type}`); else count(p.type); }));
    this.s.on(S2C.LatencyPing, (ack) => ack());
    this.s.on('disconnect', (reason) => { if (!this.gone) { totals.disconnects++; log(`bot ${this.name} disconnected: ${reason}`); } });
    this.s.on('connect_error', () => { totals.connectErrors++; });
    this.s.on(S2C.Error, () => { totals.serverErrors++; });
    this.s.on(S2C.RoomClosed, () => { totals.closed++; });
    this.s.on(S2C.RoundStart, (m: RoundStartMsg) => { this.role = m.hostId === this.id ? 'host' : 'guest'; this.playing = false; setTimeout(() => { this.playing = true; }, m.countdownMs); });
    this.s.on(S2C.RoundEnd, () => { this.playing = false; });
  }

  ready(): Promise<void> {
    return new Promise((res, rej) => { if (this.s.connected) return res(); this.s.once('connect', () => res()); this.s.once('connect_error', rej); });
  }

  /** Movement that keeps changing, and the abilities pressed now and then. */
  start(): void {
    this.timers.push(setInterval(() => this.input(), Math.max(INPUT_MIN_INTERVAL_MS, 100) + Math.random() * 40));
    this.timers.push(setInterval(() => {
      const t0 = performance.now();
      this.s.timeout(5000).emit(C2S.DebugPing, (err: Error | null) => { if (err) totals.ackFails++; else totals.rtts.push(performance.now() - t0); });
    }, 2000 + Math.random() * 500));
  }

  input(): void {
    if (!this.playing) return;
    const now = performance.now();
    if (now > this.nextTurn) {
      const a = Math.random() * Math.PI * 2;
      const still = Math.random() < 0.2;
      this.dir = still ? { x: 0, y: 0 } : { x: Math.round(Math.cos(a) * 100) / 100, y: Math.round(Math.sin(a) * 100) / 100 };
      this.nextTurn = now + rand(400, 2000);
    }
    if (now > this.heldUntil) this.held = 0;
    const r = Math.random();
    let spaceTimes: number[] = [];
    if (this.role === 'host') {
      if (r < 0.03) { this.spaceDowns++; spaceTimes = [Math.round(now)]; } // a plate
      else if (r < 0.04) { this.held = ACTION.tea; this.heldUntil = now + 300; }
      else if (r < 0.05) { this.held = ACTION.stare; this.heldUntil = now + 300; }
      else if (r < 0.052) { this.held = ACTION.watermelon; this.heldUntil = now + 300; }
    } else {
      if (r < 0.08) { this.spaceDowns++; spaceTimes = [Math.round(now)]; } // "No, thank you!"
      else if (r < 0.1) { this.held = ACTION.use; this.heldUntil = now + rand(300, 2500); }
      else if (r < 0.105) { this.held = ACTION.compliment; this.heldUntil = now + 1200; }
    }
    this.s.emit(C2S.Input, { seq: ++this.seq, moveX: this.dir.x, moveY: this.dir.y, actions: this.held, spaceDowns: this.spaceDowns, spaceTimes });
  }

  leave(): void {
    this.gone = true;
    for (const t of this.timers) clearInterval(t);
    this.s.disconnect();
  }
}

class Room {
  bots: Bot[] = [];
  code = '';
  rounds = 0;
  async open(n: number): Promise<void> {
    const creator = new Bot(`r${n}b0`);
    this.bots.push(creator);
    await creator.ready();
    const c = (await creator.s.timeout(10_000).emitWithAck(C2S.RoomCreate, { nickname: `Bot ${n}a` })) as JoinResult;
    if (!c.ok) throw new Error(`create failed: ${c.error.code}`);
    creator.id = c.playerId;
    this.code = c.state.code;
    for (let i = 1; i < MAX_PLAYERS; i++) {
      const b = new Bot(`r${n}b${i}`);
      this.bots.push(b);
      await b.ready();
      const j = (await b.s.timeout(10_000).emitWithAck(C2S.RoomJoin, { code: this.code, nickname: `Bot ${n}${'abcdef'[i]}` })) as JoinResult;
      if (!j.ok) throw new Error(`join failed: ${j.error.code}`);
      b.id = j.playerId;
      b.s.emit(C2S.RoomReady, { ready: true });
    }
    for (const b of this.bots) b.start();
    // "One more round!" a little after each results screen.
    creator.s.on(S2C.RoundEnd, () => { this.rounds++; setTimeout(() => creator.s.emit(C2S.RoomAgain), RESULTS_MIN_MS + rand(1000, 4000)); });
    await wait(300);
    creator.s.emit(C2S.RoomStart);
  }
  close(): void { for (const b of this.bots) b.leave(); }
}

// --- the run ------------------------------------------------------------------------------------
interface StepReport {
  rooms: number; players: number; minutes: number;
  tickAvgMs: number; tickP95Ms: number; tickWorstMs: number; lateTicks: number; latePct: number;
  cpuPct: number; cpuPerRoomPct: number; stealPct: number | null; heapMb: number; rssMb: number;
  bytesPerSecPerPlayer: number; rttAvgMs: number; rttP95Ms: number; rttWorstMs: number;
  disconnects: number; connectErrors: number; serverErrors: number; ackFails: number; roomsClosed: number;
  struggling: boolean;
}
const pct = (a: number[], p: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]!; };
const r1 = (n: number) => Math.round(n * 10) / 10;

const rooms: Room[] = [];
const reports: StepReport[] = [];

async function runStep(target: number, ms: number): Promise<StepReport> {
  log(`step: ${target} rooms (${target * MAX_PLAYERS} bots) for ${r1(ms / 60_000)} min`);
  const toAdd = target - rooms.length;
  const gap = toAdd > 0 ? RAMP_MS / toAdd : 0;
  for (let i = 0; i < toAdd; i++) {
    const room = new Room();
    rooms.push(room);
    room.open(rooms.length).catch((e) => { totals.serverErrors++; log(`room ${rooms.length} failed to open: ${(e as Error).message}`); });
    await wait(gap);
  }
  await wait(5000); // the last rooms' countdown
  await loadz(); // start the server's window here
  const t0 = performance.now();
  const before = { ...totals, rtts: totals.rtts.length };
  const windows: Loadz[] = [];
  let bad = 0, struggling = false;
  while (performance.now() - t0 < ms) {
    await wait(POLL_MS);
    const z = await loadz();
    if (!z) { log('  /loadz did not answer'); bad++; if (bad >= 2) { struggling = true; break; } continue; }
    windows.push(z);
    const t = z.ticks;
    log(`  rooms ${z.openRooms}, players ${z.players}, sockets ${z.sockets}; tick avg ${t.avgMs} / p95 ${t.p95Ms} / worst ${t.maxMs} ms, late ${t.latePct}%; cpu ${z.cpu.cpuPct}%, steal ${z.cpu.stealPct ?? 'n/a'}; heap ${z.mem.heapMb} MB, rss ${z.mem.rssMb} MB, timers ${z.timers}`);
    if (t.p95Ms > STRUGGLE.p95Ms || t.latePct > STRUGGLE.latePct) { bad++; if (bad >= 2) struggling = true; } else bad = 0;
  }
  const secs = (performance.now() - t0) / 1000;
  const players = rooms.reduce((n, r) => n + r.bots.length, 0);
  const rtts = totals.rtts.slice(before.rtts);
  const ticks = windows.reduce((n, w) => n + w.ticks.ticks, 0);
  const cpu = windows.length ? windows.reduce((s, w) => s + w.cpu.cpuPct, 0) / windows.length : 0;
  const steals = windows.flatMap((w) => (w.cpu.stealPct === null ? [] : [w.cpu.stealPct]));
  const rep: StepReport = {
    rooms: target, players, minutes: r1(secs / 60),
    tickAvgMs: ticks ? Math.round((windows.reduce((s, w) => s + w.ticks.avgMs * w.ticks.ticks, 0) / ticks) * 100) / 100 : 0,
    tickP95Ms: Math.max(0, ...windows.map((w) => w.ticks.p95Ms)),
    tickWorstMs: Math.max(0, ...windows.map((w) => w.ticks.maxMs)),
    lateTicks: windows.reduce((n, w) => n + w.ticks.late, 0),
    latePct: ticks ? r1((windows.reduce((n, w) => n + w.ticks.late, 0) / ticks) * 100) : 0,
    cpuPct: r1(cpu), cpuPerRoomPct: target ? Math.round((cpu / target) * 100) / 100 : 0,
    stealPct: steals.length ? r1(steals.reduce((s, x) => s + x, 0) / steals.length) : null,
    heapMb: Math.max(0, ...windows.map((w) => w.mem.heapMb)), rssMb: Math.max(0, ...windows.map((w) => w.mem.rssMb)),
    bytesPerSecPerPlayer: players ? Math.round((totals.bytes - before.bytes) / secs / players) : 0,
    rttAvgMs: rtts.length ? r1(rtts.reduce((s, x) => s + x, 0) / rtts.length) : 0, rttP95Ms: r1(pct(rtts, 95)), rttWorstMs: r1(Math.max(0, ...rtts)),
    disconnects: totals.disconnects - before.disconnects, connectErrors: totals.connectErrors - before.connectErrors,
    serverErrors: totals.serverErrors - before.serverErrors, ackFails: totals.ackFails - before.ackFails, roomsClosed: totals.closed - before.closed,
    struggling,
  };
  log(`  => ${JSON.stringify(rep)}`);
  return rep;
}

const baseline = await loadz();
if (!baseline) {
  console.error(`No /loadz at ${URL_}: is the server running with LOAD_TEST=1 (and the right LOAD_TEST_KEY)?`);
  process.exit(1);
}
log(`baseline: heap ${baseline.mem.heapMb} MB, rss ${baseline.mem.rssMb} MB, timers ${baseline.timers}, rooms ${baseline.rooms}`);
for (const n of STEPS) {
  const rep = await runStep(n, STEP_MS);
  reports.push(rep);
  if (rep.struggling) { log(`the server is struggling at ${n} rooms: stopping the steps here`); break; }
}
if (HOLD > 0 && HOLD_MS > 0) {
  // The long run: fewer or more rooms than the last step, for long enough to use up the CPU burst.
  if (HOLD < rooms.length) for (const r of rooms.splice(HOLD)) r.close();
  reports.push(await runStep(HOLD, HOLD_MS));
}
log(`closing ${rooms.length} rooms`);
for (const r of rooms) r.close();
const peak = { heapMb: Math.max(...reports.map((r) => r.heapMb)), rssMb: Math.max(...reports.map((r) => r.rssMb)) };
// Wait for the sweep (empty rooms go after ROOM_EMPTY_TTL_MS), then compare with the start.
const tEnd = performance.now();
let after: Loadz | null = null;
while (performance.now() - tEnd < AFTER_MS) {
  await wait(30_000);
  after = await loadz();
  if (after) log(`  after: rooms ${after.rooms} (open ${after.openRooms}), sockets ${after.sockets}, timers ${after.timers}, heap ${after.mem.heapMb} MB, rss ${after.mem.rssMb} MB`);
  if (after && after.rooms === 0 && performance.now() - tEnd > 60_000) break;
}
const cleanup = after && {
  roomsLeft: after.rooms, socketsLeft: after.sockets, timersBefore: baseline.timers, timersAfter: after.timers,
  heapBeforeMb: baseline.mem.heapMb, heapPeakMb: peak.heapMb, heapAfterMb: after.mem.heapMb,
  rssBeforeMb: baseline.mem.rssMb, rssPeakMb: peak.rssMb, rssAfterMb: after.mem.rssMb,
};
log(`cleanup: ${JSON.stringify(cleanup)}`);
const players = reports.at(-1)?.players ?? 1;
const allSecs = reports.reduce((n, r) => n + r.minutes * 60, 0);
log('received per player and second, by type (whole run):');
for (const [k, v] of [...byType].sort((a, b) => b[1].bytes - a[1].bytes)) log(`  ${k.padEnd(18)} ${String(Math.round(v.bytes / v.count)).padStart(6)} B each, ${(v.count / allSecs / players).toFixed(2).padStart(6)}/s`);
if (DUMP && sample) writeFileSync(DUMP, sample);
if (REPORT) writeFileSync(REPORT, JSON.stringify({ url: URL_, steps: reports, cleanup }, null, 2));
process.exit(0);
