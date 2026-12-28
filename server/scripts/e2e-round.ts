// End-to-end round (Day 2 Block 9): four bot players play a real round over sockets against
// the dev server: a plate refused, a plate eaten, a plate rescued by a compliment (FR-19), a
// missing-item try at the door, a Guest dropping out and coming back with their session token (FR-17),
// both Guests pick up their coat and shoes and escape (2 of 3 Guests is a majority) → "guests win", with
// the right results. Then a second round where the Host drops out for good → void (FR-17).
// Run: npm run e2e (needs `npm run dev:server`, without DEV_MIN_PLAYERS / DEV_ROUND_SECONDS).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { io, type Socket } from 'socket.io-client';
import {
  ACTION,
  PROTOCOL_VERSION,
  decodingListener,
  AVATAR_SIZE,
  C2S,
  COMPLIMENT_HOLD_MS,
  COMPLIMENT_RANGE_M,
  COUNTDOWN_MS,
  FLATTERED_MS,
  GOODBYE_HOLD_MS,
  HOUSE_MAP,
  INPUT_MIN_INTERVAL_MS,
  PICKUP_HOLD_MS,
  PLATE_COOLDOWN_MS,
  RECONNECT_HOST_MS,
  RESULTS_MIN_MS,
  REFUSAL_IMMUNITY_MS,
  REFUSAL_WINDOW_MS,
  REFUSAL_LIMIT,
  PLATE_RANGE_M,
  S2C,
  TELEMETRY_FILE_NAME,
  TELEMETRY_KEYS,
  WATERMELON_EAT_MS,
  boxAround,
  watermelonTable,
  inPlateCone,
  lineOfSight,
  offersBalance,
  rectsOverlap,
  type AvatarState,
  type ClientToServerEvents,
  type ItemKind,
  type JoinResult,
  type RoomState,
  type RoundTelemetry,
  type RoundEndMsg,
  type ServerToClientEvents,
  type Snapshot,
  type Vec2,
} from '@yjgh/shared';
import { makeGrid } from './e2e-path';

const URL = process.env.E2E_URL ?? 'http://localhost:3001';
const TICK_MS = Math.max(50, INPUT_MIN_INTERVAL_MS); // how often a bot sends input
let failures = 0;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function check(name: string, cond: boolean, extra = ''): void {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
  if (!cond) failures++;
}
const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);

type Sock = Socket<ServerToClientEvents, ClientToServerEvents>;
interface Ev { name: string; msg: any; at: number }

/** One fake player: a socket, the newest snapshot, every event it received, and its input state. */
class Bot {
  id = '';
  token = '';
  room: RoomState | null = null;
  snap: Snapshot | null = null;
  events: Ev[] = [];
  seq = 0;
  spaceDowns = 0;
  lastSent = 0;
  move: Vec2 = { x: 0, y: 0 };
  actions = 0;
  constructor(public name: string, public s: Sock) {
    s.on(S2C.Snapshot, decodingListener((snap) => { this.snap = snap; }, () => s.emit(C2S.SnapshotResync)));
    const record = (name: string) => (msg: unknown) => this.events.push({ name, msg, at: Date.now() });
    for (const ev of [S2C.RoundStart, S2C.RoundEnd, S2C.PlateOffered, S2C.PlateRefused, S2C.PlateAccepted,
      S2C.ItemPicked, S2C.GuestEscaped, S2C.MissingItem, S2C.Compliment, S2C.TeaBrewed, S2C.Error,
      S2C.WatermelonCut, S2C.SliceEaten, S2C.WatermelonBlocked] as const) {
      (s as any).on(ev, record(ev));
    }
    (s as any).on(S2C.RoomState, (st: any) => { this.phase = st.phase; this.room = st; });
    s.on(S2C.LatencyPing, (ack) => ack());
  }
  phase = '';
  me(): AvatarState | undefined { return this.snap?.avatars.find((a) => a.id === this.id); }
  pos(): Vec2 { const a = this.me(); if (!a) throw new Error(`${this.name} not in the snapshot`); return a; }

  /** Send the current input, respecting the server's rate limit. */
  async send(spaceTimes: number[] = []): Promise<void> {
    const gap = this.lastSent + TICK_MS - Date.now();
    if (gap > 0) await wait(gap);
    this.lastSent = Date.now();
    this.s.emit(C2S.Input, {
      seq: ++this.seq, moveX: this.move.x, moveY: this.move.y, actions: this.actions, spaceDowns: this.spaceDowns, spaceTimes,
    });
  }
  async setInput(move: Vec2, actions = 0): Promise<void> { this.move = move; this.actions = actions; await this.send(); }
  async stop(): Promise<void> { await this.setInput({ x: 0, y: 0 }, 0); }
  async pressSpace(): Promise<void> { this.spaceDowns += 1; await this.send([Math.round(performance.now())]); }

  /** Waits for an event (received after `since`) that matches. */
  async waitFor(name: string, pred: (m: any) => boolean = () => true, timeoutMs = 3000, since = 0): Promise<any | null> {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const ev = this.events.find((e) => e.name === name && e.at >= since && pred(e.msg));
      if (ev) return ev.msg;
      await wait(20);
    }
    return null;
  }
}

const grid = makeGrid(HOUSE_MAP);

// FR-18: the server's telemetry log (default place: telemetry/ at the repo root, i.e. no TELEMETRY_DIR set).
const TELEMETRY = fileURLToPath(new globalThis.URL(`../../telemetry/${TELEMETRY_FILE_NAME}`, import.meta.url));
/** The last telemetry line, read after the server had a moment to write it. */
async function lastTelemetry(): Promise<{ line: RoundTelemetry | null; raw: string }> {
  await wait(300);
  try {
    const raw = readFileSync(TELEMETRY, 'utf8').trim().split('\n').at(-1) ?? '';
    return { line: JSON.parse(raw) as RoundTelemetry, raw };
  } catch {
    return { line: null, raw: '' };
  }
}
/** Nothing personal in a line: no nickname, player id or room code (FR-18). */
function anonymous(raw: string, bots: Bot[], code: string): boolean {
  return raw !== '' && !raw.includes(code) && bots.every((b) => !raw.includes(b.id) && !raw.includes(`"${b.name}"`) && !raw.includes(b.token));
}

/** Walks a bot along a path until it is within `within` m of `target`. Re-plans if stuck. */
async function walkTo(bot: Bot, target: Vec2, within: number, label: string, timeoutMs = 25_000): Promise<void> {
  const end = Date.now() + timeoutMs;
  let path = grid.findPath(bot.pos(), target);
  let i = 0, lastProgress = Date.now(), best = Infinity;
  const trail: string[] = []; let nextMark = 0; // where it was, twice a second (printed if it never arrives)
  while (Date.now() < end) {
    const p = bot.pos();
    if (Date.now() >= nextMark) { nextMark = Date.now() + 500; trail.push(`(${p.x.toFixed(2)},${p.y.toFixed(2)}) ${bot.me()?.anim ?? '?'} wp${i}/${path.length}`); }
    const d = dist(p, target);
    if (d <= within) { await bot.stop(); await wait(120); return; }
    if (d < best - 0.05) { best = d; lastProgress = Date.now(); }
    if (Date.now() - lastProgress > 1500) { path = grid.findPath(p, target); i = 0; lastProgress = Date.now(); best = d; }
    // A waypoint is reached within 0.2 m, or passed once we are nearer the next one than it is. (The
    // snapshot position lags the real one, so a bot could circle a waypoint for ever, never within
    // 0.2 m of it: that was the rare "didn't get within 0.45 m of the coat".)
    while (i < path.length - 1 && (dist(p, path[i]!) < 0.2 || dist(p, path[i + 1]!) < dist(path[i]!, path[i + 1]!))) i++;
    const wp = i >= path.length - 1 ? target : path[i]!;
    const len = dist(p, wp) || 1;
    await bot.setInput({ x: (wp.x - p.x) / len, y: (wp.y - p.y) / len });
  }
  await bot.stop();
  console.log(`walk trail of ${bot.name}: ${trail.slice(-20).join(' → ')}`);
  throw new Error(`${label}: ${bot.name} didn't get within ${within} m of (${target.x.toFixed(2)}, ${target.y.toFixed(2)})`);
}

/** Turns a bot to face a point with one short step towards it, then stands still. */
async function face(bot: Bot, p: Vec2): Promise<void> {
  const me = bot.pos();
  const len = dist(me, p) || 1;
  await bot.setInput({ x: (p.x - me.x) / len, y: (p.y - me.y) / len });
  await bot.stop();
  await wait(150);
}

// A spot just inside the front door (well within DOOR_RANGE_M of the door rect).
const door = HOUSE_MAP.door;
const DOOR_SPOT = { x: door.x + door.w / 2, y: door.y - 0.45 };

/**
 * A free spot beside or behind the Host: in compliment reach, but outside her plate cone while
 * she faces `target`, so the plate still goes to the target.
 */
function spotBesideHost(host: Vec2, target: Vec2): Vec2 {
  const facing = Math.atan2(target.y - host.y, target.x - host.x);
  for (const r of [COMPLIMENT_RANGE_M * 0.6, COMPLIMENT_RANGE_M * 0.45]) {
    for (const deg of [180, 150, -150, 120, -120, 100, -100]) {
      const a = facing + (deg * Math.PI) / 180;
      const p = { x: host.x + Math.cos(a) * r, y: host.y + Math.sin(a) * r };
      const inside = p.x > 0 && p.y > 0 && p.x < HOUSE_MAP.width && p.y < HOUSE_MAP.height;
      const box = boxAround(p, AVATAR_SIZE + 0.3);
      if (inside && lineOfSight(host, p, HOUSE_MAP.walls) && !HOUSE_MAP.walls.some((w) => rectsOverlap(box, w))) return p;
    }
  }
  throw new Error('no free spot beside the Host for the compliment');
}

async function pickUp(bot: Bot, kind: ItemKind): Promise<void> {
  const item = bot.snap!.items.find((i) => i.ownerId === bot.id && i.kind === kind)!;
  await walkTo(bot, item, 0.45, `${bot.name} → ${kind}`);
  const since = Date.now();
  await bot.setInput({ x: 0, y: 0 }, ACTION.use);
  const picked = await bot.waitFor(S2C.ItemPicked, (m) => m.guestId === bot.id && m.itemId === item.id, PICKUP_HOLD_MS + 1500, since);
  await bot.stop();
  check(`${bot.name} picks up their ${kind}`, picked !== null);
}

const connect = () => new Promise<Sock>((resolve, reject) => {
  const s: Sock = io(URL, { transports: ['websocket'], forceNew: true, auth: { v: PROTOCOL_VERSION } });
  s.on('connect', () => resolve(s));
  s.on('connect_error', (e) => reject(new Error(`Cannot reach ${URL} — is the dev server running? (${e.message})`)));
});
const ackJoin = (s: Sock, ev: typeof C2S.RoomCreate | typeof C2S.RoomJoin, payload: any) =>
  (s.timeout(3000) as any).emitWithAck(ev, payload) as Promise<JoinResult>;

/** FR-17: a bot drops its connection, then comes back on a new socket with its token. */
async function dropAndReturn(old: Bot, code: string, awayMs: number, check: (away: Bot) => Promise<void>): Promise<{ bot: Bot; res: JoinResult }> {
  old.s.disconnect();
  await wait(300);
  await check(old);
  await wait(awayMs);
  const bot = new Bot(old.name, await connect());
  const res = await ackJoin(bot.s, C2S.RoomJoin, { code, nickname: old.name, token: old.token });
  if (res.ok) { bot.id = res.playerId; bot.token = res.token; }
  return { bot, res };
}

async function main(): Promise<void> {
  // --- Room with 4 players ---------------------------------------------------------------
  const socks = await Promise.all([0, 1, 2, 3].map(() => connect()));
  const bots = socks.map((s, i) => new Bot(['Ana', 'Bo', 'Cem', 'Dee'][i]!, s));
  const created = await ackJoin(bots[0]!.s, C2S.RoomCreate, { nickname: 'Ana' });
  if (!created.ok) throw new Error('create failed');
  bots[0]!.id = created.playerId;
  bots[0]!.token = created.token;
  const code = created.state.code;
  for (const b of bots.slice(1)) {
    const r = await ackJoin(b.s, C2S.RoomJoin, { code, nickname: b.name });
    if (!r.ok) throw new Error(`join failed: ${r.error.code}`);
    b.id = r.playerId;
    b.token = r.token;
    b.s.emit(C2S.RoomReady, { ready: true });
  }
  await wait(200);
  bots[0]!.s.emit(C2S.RoomStart);
  const start = await bots[0]!.waitFor(S2C.RoundStart);
  check('round starts', start !== null);
  const host = bots.find((b) => b.id === start.hostId)!;
  let [A, B, C] = bots.filter((b) => b !== host) as [Bot, Bot, Bot];
  // C stays put all round; a real idle player would get "Still there?" at 60 s (FR-17), so C sends
  // an unchanged input now and then.
  const keepAlive = setInterval(() => void C.send(), 20_000);
  console.log(`      Host: ${host.name}, Guests: ${A.name} (plates), ${B.name}, ${C.name} (stays)`);
  await wait(COUNTDOWN_MS + 400);
  check('phase playing with snapshots', bots.every((b) => b.phase === 'playing' && b.me()));

  // --- 1. Plate refused ---------------------------------------------------------------------
  await walkTo(host, A.pos(), 1.0, 'Host → Guest A');
  await face(host, A.pos());
  let since = Date.now();
  await host.pressSpace();
  const offer = await A.waitFor(S2C.PlateOffered, (m) => m.guestId === A.id, 1500, since);
  check(`Host offers ${A.name} a plate`, offer !== null, offer ? '' : 'no ev:plateOffered for A');
  for (let i = 0; i < 3; i++) { await A.pressSpace(); await wait(120); }
  const refused = await A.waitFor(S2C.PlateRefused, (m) => m.guestId === A.id, 1500, since);
  check(`${A.name} refuses with 3 taps`, refused !== null);
  await wait(300);
  check(`${A.name} is free again (not offered/eating)`, ['idle', 'walking'].includes(A.me()?.anim ?? ''), A.me()?.anim);

  // --- 2. Plate eaten -------------------------------------------------------------------------
  await wait(Math.max(PLATE_COOLDOWN_MS, REFUSAL_IMMUNITY_MS) + 300);
  await face(host, A.pos());
  since = Date.now();
  await host.pressSpace();
  const offer2 = await A.waitFor(S2C.PlateOffered, (m) => m.guestId === A.id, 1500, since);
  check(`Host offers ${A.name} a second plate`, offer2 !== null);
  const accepted = await A.waitFor(S2C.PlateAccepted, (m) => m.guestId === A.id, REFUSAL_WINDOW_MS + 1500, since);
  check(`${A.name} doesn't tap → eats it`, accepted !== null);
  await wait(150);
  check(`${A.name} is eating, fullness 1`, A.me()?.anim === 'eating' && A.me()?.fullness === 1, `${A.me()?.anim} / ${A.me()?.fullness}`);
  await wait(accepted?.eatingMs ?? 1500);

  // --- 2b. Plate rescued: B's compliment lands while the Host's offer on A is open (FR-19) --------
  await walkTo(B, spotBesideHost(host.pos(), A.pos()), 0.15, `${B.name} → beside the Host`);
  await face(host, A.pos());
  await face(B, host.pos());
  const fullnessBefore = A.me()?.fullness;
  check(`${B.name} is in reach of the Host but out of their plate cone`,
    dist(B.pos(), host.pos()) <= COMPLIMENT_RANGE_M && !inPlateCone(host.me()!, B.pos()));
  since = Date.now();
  await B.setInput({ x: 0, y: 0 }, ACTION.compliment); // hold F…
  await wait(COMPLIMENT_HOLD_MS * 0.4);
  await host.pressSpace(); // …and the plate comes while B is still holding
  const offer3 = await A.waitFor(S2C.PlateOffered, (m) => m.guestId === A.id, 1000, since);
  check(`Host offers ${A.name} a third plate while ${B.name} holds F`, offer3 !== null);
  const rescue = await A.waitFor(S2C.Compliment, (m) => m.guestId === B.id, COMPLIMENT_HOLD_MS + 1000, since);
  check(`${B.name}'s compliment lands and rescues ${A.name} from that plate`,
    offer3 !== null && rescue?.rescuedGuestId === A.id && rescue.offerId === offer3.offerId, JSON.stringify(rescue));
  await wait(100);
  const h = host.me();
  check('the Host is Flattered', h?.anim === 'flattered' && (h.flatteredUntil ?? 0) > host.snap!.t, h?.anim);
  await host.setInput({ x: 0, y: 0 }, ACTION.tea); // Q was never used, so only Flattered can block it
  await B.stop();
  await wait(300);
  await host.stop();
  check('a Flattered Host can\'t brew tea', !host.events.some((e) => e.name === S2C.TeaBrewed) && host.me()?.teaReadyAt === 0);
  check(`${A.name} is free at once`, A.me()?.anim === 'idle', A.me()?.anim);
  // Wait until well after the plate's window would have closed (and the Flattered state is over).
  await wait(Math.max(REFUSAL_WINDOW_MS, FLATTERED_MS) + 500);
  const decided = A.events.some((e) => (e.name === S2C.PlateAccepted || e.name === S2C.PlateRefused) && e.msg.offerId === offer3?.offerId);
  check('the rescued plate is neither eaten nor refused', offer3 !== null && !decided);
  check(`${A.name} gained no fullness`, fullnessBefore === 1 && A.me()?.fullness === fullnessBefore, `${fullnessBefore} → ${A.me()?.fullness}`);
  check('the Host is no longer Flattered', host.me()?.anim !== 'flattered', host.me()?.anim);

  // --- 2c. Refusal limit: the eaten plate reset A's count, the rescue didn't change it. A refuses
  // REFUSAL_LIMIT plates in a row; the next one is forced: Space does nothing, it's eaten. -------
  // Each face() is a one-tick step towards A, so before every plate the Host steps back to 1 m.
  const squareUp = async () => {
    const a = A.pos(), h0 = host.pos(); const d = dist(a, h0);
    const ux = d > 0.3 ? (h0.x - a.x) / d : -1, uy = d > 0.3 ? (h0.y - a.y) / d : 0;
    await walkTo(host, { x: a.x + ux * 1.1, y: a.y + uy * 1.1 }, 0.15, 'Host → 1 m from A');
    await face(host, A.pos());
  };
  await pickUp(B, 'coat'); // B leaves the Host's side first, so every plate here goes to A
  check(`${B.name} is out of the Host's plate range`, dist(B.pos(), host.pos()) > PLATE_RANGE_M, dist(B.pos(), host.pos()).toFixed(2));
  check(`${A.name} may refuse ${REFUSAL_LIMIT} again (eaten reset it, the rescue kept it)`, A.me()?.refusalsLeft === REFUSAL_LIMIT, String(A.me()?.refusalsLeft));
  for (let n = 1; n <= REFUSAL_LIMIT; n++) {
    await wait(Math.max(PLATE_COOLDOWN_MS, REFUSAL_IMMUNITY_MS) + 300);
    await squareUp();
    since = Date.now();
    await host.pressSpace();
    const o = await A.waitFor(S2C.PlateOffered, (m) => m.guestId === A.id, 1500, since);
    for (let i = 0; i < 3; i++) { await A.pressSpace(); await wait(120); }
    const r = await A.waitFor(S2C.PlateRefused, (m) => m.guestId === A.id, 1500, since);
    await wait(150);
    check(`refusal ${n} of ${REFUSAL_LIMIT} in a row: refused, ${REFUSAL_LIMIT - n} left`, o?.forced === false && r !== null && A.me()?.refusalsLeft === REFUSAL_LIMIT - n, `${o?.forced} / ${A.me()?.refusalsLeft}`);
  }
  await wait(Math.max(PLATE_COOLDOWN_MS, REFUSAL_IMMUNITY_MS) + 300);
  await squareUp();
  since = Date.now();
  await host.pressSpace();
  const forcedOffer = await A.waitFor(S2C.PlateOffered, (m) => m.guestId === A.id, 1500, since);
  check(`the next plate is forced (ev:plateOffered.forced)`, forcedOffer?.forced === true, JSON.stringify(forcedOffer));
  await wait(100);
  check('… the snapshot says so too', A.me()?.anim === 'offered' && A.me()?.forced === true);
  for (let i = 0; i < 3; i++) { await A.pressSpace(); await wait(120); }
  const forcedEaten = await A.waitFor(S2C.PlateAccepted, (m) => m.guestId === A.id, REFUSAL_WINDOW_MS + 1500, since);
  check(`${A.name}'s 3 taps do nothing: the forced plate is eaten`, forcedEaten !== null && forcedEaten.offerId === forcedOffer?.offerId
    && !A.events.some((e) => e.name === S2C.PlateRefused && e.msg.offerId === forcedOffer?.offerId));
  await wait(150);
  check(`${A.name}: fullness 2, ${REFUSAL_LIMIT} refusals left again`, A.me()?.fullness === 2 && A.me()?.refusalsLeft === REFUSAL_LIMIT, `${A.me()?.fullness} / ${A.me()?.refusalsLeft}`);
  await wait(forcedEaten?.eatingMs ?? 1500);

  // --- 3–4. Items, and a missing-item try at the door ------------------------------------------
  await pickUp(A, 'coat');
  await pickUp(A, 'shoes');
  await walkTo(B, DOOR_SPOT, 0.2, `${B.name} → door (no shoes yet)`);
  since = Date.now();
  await B.setInput({ x: 0, y: 0 }, ACTION.use);
  const missing = await B.waitFor(S2C.MissingItem, (m) => m.guestId === B.id, 1500, since);
  await B.stop();
  check(`${B.name} at the door without shoes → "Where are my shoes?!"`, JSON.stringify(missing?.missing) === '["shoes"]', JSON.stringify(missing));
  await pickUp(B, 'shoes');

  // --- 4b. A drops out and comes back with the session token (FR-17) ----------------------------
  const aBefore = { ...A.pos() };
  const aIdx = bots.indexOf(A);
  const back = await dropAndReturn(A, code, 1500, async (away) => {
    const seen = B.snap?.avatars.find((a) => a.id === away.id);
    check(`${away.name} drops out: frozen in place with "reconnecting…"`,
      seen?.away === true && dist(seen, aBefore) < 0.05, JSON.stringify(seen && { away: seen.away, x: seen.x, y: seen.y }));
    check(`the lobby list shows ${away.name} as not connected`,
      B.room?.players.find((p) => p.id === away.id)?.connected === false);
    const stranger = await connect();
    const noToken = await ackJoin(stranger, C2S.RoomJoin, { code, nickname: 'Eve' });
    const badToken = await ackJoin(stranger, C2S.RoomJoin, { code, nickname: away.name, token: 'x'.repeat(24) });
    check('mid-round joins without the right token are still refused',
      !noToken.ok && noToken.error.code === 'ROUND_IN_PROGRESS' && !badToken.ok && badToken.error.code === 'ROUND_IN_PROGRESS');
    stranger.disconnect();
  });
  check(`${A.name} comes back with the token: same player id`,
    back.res.ok && back.res.resumed && back.res.playerId === A.id, JSON.stringify(back.res.ok ? { resumed: back.res.resumed } : back.res.error));
  A = back.bot;
  bots[aIdx] = A;
  await wait(300);
  check(`${A.name} is back where they were, no longer away`,
    A.me() !== undefined && !A.me()!.away && dist(A.pos(), aBefore) < 0.05, JSON.stringify(A.me()));
  check(`${A.name} still carries coat and shoes`,
    A.snap!.items.filter((i) => i.ownerId === A.id && i.carried).length === 2);
  check(`${A.name} shows as connected again`, B.room?.players.find((p) => p.id === A.id)?.connected === true);
  check(`the snapshot shows ${A.name}'s and ${B.name}'s 4 items carried, nobody else's`,
    A.snap!.items.filter((i) => i.carried).every((i) => i.ownerId === A.id || i.ownerId === B.id)
      && A.snap!.items.filter((i) => i.carried).length === 4);

  // --- 4c. The watermelon (FR-38), cut together with tea while B is mid-goodbye ----------------------
  await walkTo(B, DOOR_SPOT, 0.2, `${B.name} → door (for the goodbye)`);
  await B.setInput({ x: 0, y: 0 }, ACTION.use);
  await wait(GOODBYE_HOLD_MS * 0.5); // half-way through the goodbye…
  since = Date.now();
  await host.setInput({ x: 0, y: 0 }, ACTION.watermelon | ACTION.tea); // …the Host presses F and Q at once
  await host.stop();
  const cut = await B.waitFor(S2C.WatermelonCut, () => true, 1500, since);
  const tea = await B.waitFor(S2C.TeaBrewed, () => true, 1500, since);
  check('F cuts the watermelon: every Guest in the house owes a slice',
    cut !== null && cut.hostId === host.id && [A.id, B.id, C.id].every((id) => cut.owing.includes(id)), JSON.stringify(cut));
  check('tea in the same moment works too', tea !== null);
  await wait(GOODBYE_HOLD_MS); // B still holds E at the door, long enough to have escaped
  check(`${B.name}'s goodbye was reset: still in the house`, !B.events.some((e) => e.name === S2C.GuestEscaped));
  await B.stop();
  since = Date.now();
  await B.setInput({ x: 0, y: 0 }, ACTION.use); // a new E press at the (locked) door
  const blocked = await B.waitFor(S2C.WatermelonBlocked, (m) => m.guestId === B.id, 1500, since);
  await B.stop();
  check(`${B.name} at the door owing a slice → "But the watermelon…!"`, blocked !== null);
  check('the snapshot shows the slices and who owes one',
    B.snap?.watermelon?.left === 3 && B.me()?.owesSlice === true && host.me()?.watermelonUsed === true, JSON.stringify(B.snap?.watermelon));
  await host.setInput({ x: 0, y: 0 }, ACTION.watermelon); // once per round
  await host.stop();
  await wait(300);
  check('a second F does nothing', host.events.filter((e) => e.name === S2C.WatermelonCut).length === 1);
  const table = watermelonTable(HOUSE_MAP);
  const sides = [{ x: table.x - 0.6, y: table.y + table.h / 2 }, { x: table.x + table.w + 0.6, y: table.y + table.h / 2 }];
  for (const [i, g] of [A, B].entries()) {
    await walkTo(g, sides[i]!, 0.2, `${g.name} → the watermelon table`);
    since = Date.now();
    const full = g.me()?.fullness;
    await g.setInput({ x: 0, y: 0 }, ACTION.use);
    const ate = await g.waitFor(S2C.SliceEaten, (m) => m.guestId === g.id, WATERMELON_EAT_MS + 1500, since);
    await g.stop();
    await wait(150);
    check(`${g.name} holds E at the table for 1 s and eats a slice (${2 - i} left), no fullness`,
      ate?.left === 2 - i && g.me()?.owesSlice === undefined && (g.me()?.fullness ?? 0) <= (full ?? 0), `${JSON.stringify(ate)} fullness ${full} → ${g.me()?.fullness} (a digest step may fall in the second)`);
  }
  await wait(200);
  check(`${C.name} (never at the table) still owes one; the tray shows 1`, C.me()?.owesSlice === true && C.snap?.watermelon?.left === 1);
  // The tea's lock is still on: wait it out, then the door lets them go.
  while (host.snap && host.snap.t < host.snap.door.lockedUntil) await wait(100);

  // --- 5. Escapes → guests win ------------------------------------------------------------------
  for (const g of [A, B]) {
    await walkTo(g, DOOR_SPOT, 0.2, `${g.name} → door`);
    since = Date.now();
    await g.setInput({ x: 0, y: 0 }, ACTION.use);
    const esc = await g.waitFor(S2C.GuestEscaped, (m) => m.guestId === g.id, GOODBYE_HOLD_MS + 1500, since);
    check(`${g.name} holds E for 2 s and escapes`, esc !== null && esc.elapsedMs > 0, esc ? `${(esc.elapsedMs / 1000).toFixed(1)} s` : '');
  }
  const end: RoundEndMsg | null = await host.waitFor(S2C.RoundEnd, () => true, 1500);
  check('round:end → guests win by escapes', end?.winner === 'guests' && end?.reason === 'escapes', JSON.stringify(end && { w: end.winner, r: end.reason }));
  await wait(200);
  check('phase results', bots.every((b) => b.phase === 'results'));

  // --- 6. Results -----------------------------------------------------------------------------
  const ra = end?.guests.find((g) => g.id === A.id);
  const rb = end?.guests.find((g) => g.id === B.id);
  check(`${A.name}: 2 eaten (1 forced), ${1 + REFUSAL_LIMIT} refused, ${3 * (1 + REFUSAL_LIMIT)} × "No, thank you!"`, ra?.platesAccepted === 2 && ra.platesRefused === 1 + REFUSAL_LIMIT && ra.noThankYous === 3 * (1 + REFUSAL_LIMIT), JSON.stringify(ra));
  check(`${B.name}: 0 / 0 / 0`, rb?.platesAccepted === 0 && rb.platesRefused === 0 && rb.noThankYous === 0, JSON.stringify(rb));
  check(`${A.name}: ${4 + REFUSAL_LIMIT} offers = 2 eaten + ${1 + REFUSAL_LIMIT} refused + 1 rescued`, ra?.offers === 4 + REFUSAL_LIMIT && ra.platesRescued === 1 && offersBalance(ra));
  check('offers = eaten + refused + rescued for every Guest', end?.guests.length === 3 && end.guests.every(offersBalance));
  check(`${B.name}: 1 compliment, 1 rescue → best friend`,
    rb?.compliments === 1 && rb.rescues === 1 && end?.bestFriend?.id === B.id && end.bestFriend.rescues === 1);
  const rc = end?.guests.find((g) => g.id === C.id);
  check(`${C.name} stayed: no escape time`, rc !== undefined && rc.escapedAtMs === null);
  check('both escape times on the results', ra?.escapedAtMs != null && rb?.escapedAtMs != null && ra.escapedAtMs < rb.escapedAtMs);
  check(`most polite: ${A.name} with ${3 * (1 + REFUSAL_LIMIT)}`, end?.mostPolite?.id === A.id && end.mostPolite.noThankYous === 3 * (1 + REFUSAL_LIMIT));
  check('no errors from the server', bots.every((b) => !b.events.some((e) => e.name === S2C.Error)));

  // --- 6b. Telemetry line for round 1 (FR-18) -------------------------------------------------------
  const t1 = await lastTelemetry();
  check('telemetry: a line for round 1 with exactly the §13 keys',
    t1.line !== null && t1.line.roundNo === 1 && JSON.stringify(Object.keys(t1.line)) === JSON.stringify([...TELEMETRY_KEYS]), t1.raw || TELEMETRY);
  check('telemetry: round 1 numbers match the results',
    t1.line?.winner === 'guests' && t1.line.reason === 'escapes' && t1.line.guestsAtStart === 3 && t1.line.escapes === 2
      && t1.line.offers === 4 + REFUSAL_LIMIT && t1.line.platesAccepted === 2 && t1.line.refusals === 1 + REFUSAL_LIMIT && t1.line.forcedPlates === 1
      && t1.line.compliments === 1 && t1.line.rescues === 1 && t1.line.teaUses === 1 && t1.line.stareUses === 0
      && t1.line.watermelonUses === 1
      && t1.line.durationS > 0 && typeof t1.line.avgRttMs === 'number');
  check('telemetry: no nickname, player id, token or room code in it', anonymous(t1.raw, bots, code));

  clearInterval(keepAlive);

  // --- 7. Round 2: the Host drops out for good → void after 15 s (FR-17) ----------------------
  await wait(RESULTS_MIN_MS + 200);
  since = Date.now();
  bots[0]!.s.emit(C2S.RoomAgain);
  const start2 = await bots[0]!.waitFor(S2C.RoundStart, () => true, 2000, since);
  check('round 2 starts', start2 !== null);
  const host2 = bots.find((b) => b.id === start2?.hostId);
  if (!host2) throw new Error('no Host in round 2');
  const watcher = bots.find((b) => b !== host2)!;
  await wait(COUNTDOWN_MS + 400);
  const leftAt = Date.now();
  host2.s.disconnect();
  await wait(500);
  check(`round 2: the Host (${host2.name}) drops out → shown as away`,
    watcher.snap?.avatars.find((a) => a.id === host2.id)?.away === true);
  const end2: RoundEndMsg | null = await watcher.waitFor(S2C.RoundEnd, () => true, RECONNECT_HOST_MS + 3000, since);
  const after = (Date.now() - leftAt) / 1000;
  check('round 2 is void: "The Host left — no winner"', end2?.winner === 'none' && end2.reason === 'hostLeft',
    JSON.stringify(end2 && { w: end2.winner, r: end2.reason }));
  check('…after the Host was gone more than 15 s', after > RECONNECT_HOST_MS / 1000 && after < RECONNECT_HOST_MS / 1000 + 2, `${after.toFixed(1)} s`);
  await wait(200);
  check('round 2: phase results', bots.filter((b) => b !== host2).every((b) => b.phase === 'results'));
  const t2 = await lastTelemetry();
  check('telemetry: round 2 is logged as void / hostLeft, same room id',
    t2.line?.roundNo === 2 && t2.line.winner === 'void' && t2.line.reason === 'hostLeft' && t2.line.roomId === t1.line?.roomId, t2.raw);
  check('telemetry: round 2 has nothing personal either', anonymous(t2.raw, bots, code));

  for (const b of bots) b.s.disconnect();
}

const t0 = Date.now();
try {
  await main();
} catch (e) {
  check('round script finished', false, (e as Error).message);
}
console.log(`      (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
console.log(failures ? `\n[round] ${failures} FAILED\n` : '\n[round] ALL PASSED\n');
process.exit(failures ? 1 : 0);
