import type { Server, Socket } from 'socket.io';
import {
  AFK_DROP_MS,
  C2S,
  COUNTDOWN_MS,
  RECONNECT_GUEST_MS,
  afkStage,
  allowJoin,
  againError,
  startError,
  allowPeek,
  peekRoom,
  JOIN_RATE_WINDOW_MS,
  ROOM_SWEEP_INTERVAL_MS,
  isSessionToken,
  roundTelemetry,
  iceServers,
  sanitizeVoiceSignal,
  VOICE_SIGNAL_MAX_HZ,
  PING_INTERVAL_MS,
  PING_TIMEOUT_MS,
  POSITION_LOG_INTERVAL_MS,
  PROTOCOL_VERSION,
  SNAPSHOT_RESYNC_MIN_MS,
  TICK_HZ,
  allowInput,
  isMoving,
  MAX_PLAYERS,
  S2C,
  canStart,
  newPresses,
  nextHost,
  pickFirstHost,
  RESULTS_MIN_MS,
  normalizeRoomCode,
  risingEdges,
  sanitizeInput,
  sanitizeNickname,
  smoothRtt,
  type ClientToServerEvents,
  type ErrorCode,
  type Snapshot,
  type ErrorMsg,
  type JoinResult,
  type RoundResult,
  type ServerToClientEvents,
  KICK_BAN_MS,
  banUntil,
  isBanned,
  kickRefusal,
  pruneBans,
  ROOM_IDLE_CHECK_MS,
  canCreateRoom,
  idleClosesInMs,
  idleStep,
  type RoomClosedMsg,
} from '@yjgh/shared';
import { keyMatches, type LoadTestMode } from '../loadTest';
import { recordTick } from '../status';
import {
  createSim, drainEvents, markAway, markBack, roundResult, roundSummary, startClock, stepSim, stopSim,
} from '../game/RoundSim';
import { rememberRoundPlayers, roundPlayerOf, RoomStore, toRoomState, type Player, type Room } from '../rooms/RoomStore';
import type { Telemetry } from '../telemetry';
import { formatRoundNet, watchRound } from './roundWatch';
import { LobbySim } from '../game/LobbySim';
import { logRedacted, playerTag, roomTag } from '../logTags';

interface SocketData {
  playerId?: string;
  roomCode?: string;
}

export type GameServer = Server<ClientToServerEvents, ServerToClientEvents, never, SocketData>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, never, SocketData>;

/** Same machine: local dev and the e2e bots open many rooms quickly, so they skip the join limit. */
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * The player's IP for the join limit (PRD §9.8). On Fly.io every connection comes through its proxy,
 * which puts the real address in `Fly-Client-IP`; that header is only trusted there (FLY_APP_NAME is set).
 */
function clientIp(socket: GameSocket): string {
  const fly = socket.handshake.headers['fly-client-ip'];
  if (process.env.FLY_APP_NAME && typeof fly === 'string' && fly) return fly;
  return socket.handshake.address;
}

const err = (code: ErrorCode): ErrorMsg => ({ code }); // FR-21: a code, worded by each client
const nameOf = (room: Room, id: string): string => { const p = room.players.find((q) => q.id === id); return p ? playerTag(p) : 'someone'; };
const fail = (code: ErrorCode): JoinResult => ({ ok: false, error: err(code) });

/** FR-17: a dropped socket keeps its place only once roles are dealt (the countdown and the round). */
const keepsPlace = (room: Room): boolean => room.phase === 'countdown' || room.phase === 'playing';

const OUTCOME: Record<RoundResult['reason'], string> = {
  escapes: 'enough Guests escaped',
  timeout: 'time ran out',
  hostLeft: 'void: the Host left',
  tooFewGuests: 'void: fewer than 2 Guests left',
};

export function registerLobbyHandlers(
  io: GameServer,
  store: RoomStore,
  minPlayers: number,
  roundMs: number,
  telemetry?: Telemetry,
  opts: { maxRooms?: number; loadTest?: LoadTestMode } = {},
): void {
  const maxRooms = opts.maxRooms ?? Infinity;
  // The wire format must match (the itch.io page and the Fly server are updated separately): a
  // client with another PROTOCOL_VERSION is refused before it can join, and asked to refresh.
  io.use((socket, next) => {
    const v = (socket.handshake.auth as { v?: unknown } | undefined)?.v;
    if (v === PROTOCOL_VERSION) return next();
    next(Object.assign(new Error('PROTOCOL_MISMATCH'), { data: { protocol: PROTOCOL_VERSION } }));
  });
  const loadTest: LoadTestMode = opts.loadTest ?? { enabled: false };
  /** PRD §9.8: recent create/join attempt times per IP. Never logged or stored anywhere else. */
  const joinStamps = new Map<string, number[]>();
  /** Invite-link peeks per IP, counted apart from joins. Same rules: never logged or stored anywhere else. */
  const peekStamps = new Map<string, number[]>();
  setInterval(() => {
    const now = Date.now();
    for (const map of [joinStamps, peekStamps]) {
      for (const [ip, stamps] of map) if (now - (stamps.at(-1) ?? 0) >= JOIN_RATE_WINDOW_MS) map.delete(ip);
    }
  }, ROOM_SWEEP_INTERVAL_MS).unref();
  /** Counts one peek; false if this IP is over PEEK_RATE_MAX. */
  const peekAllowed = (socket: GameSocket): boolean => {
    const ip = clientIp(socket);
    if (LOOPBACK.has(ip)) return true;
    let stamps = peekStamps.get(ip);
    if (!stamps) peekStamps.set(ip, (stamps = []));
    return allowPeek(stamps, Date.now());
  };
  /** Counts one create/join attempt; false if this IP is over the limit. */
  const joinAllowed = (socket: GameSocket): boolean => {
    const ip = clientIp(socket);
    if (LOOPBACK.has(ip)) return true;
    // Load-test bots (only where load-test mode may run, see loadTest.ts) carry the key.
    if (keyMatches(loadTest, (socket.handshake.auth as { loadKey?: unknown } | undefined)?.loadKey)) return true;
    let stamps = joinStamps.get(ip);
    if (!stamps) joinStamps.set(ip, (stamps = []));
    return allowJoin(stamps, Date.now());
  };

  const broadcast = (room: Room) => {
    io.to(room.code).emit(S2C.RoomState, toRoomState(room, minPlayers));
  };

  /** FR-37: the room's walkable lobby, made when it is first needed; everyone in it at the door. */
  /**
   * Closes one room now: everyone in it goes back to Home with the reason (idle, or an error in
   * this room). The rest of the server goes on.
   */
  const closeRoom = (room: Room, reason: RoomClosedMsg['reason']) => {
    if (store.get(room.code) !== room) return;
    io.to(room.code).emit(S2C.RoomClosed, { reason });
    for (const p of room.players) {
      const s = io.sockets.sockets.get(p.socketId);
      if (s) {
        s.leave(room.code);
        s.data = {};
      }
    }
    const n = room.players.length;
    store.close(room);
    console.log(`[room ${roomTag(room)}] closed (${reason === 'idle' ? 'idle' : 'error'}, ${n} players)`);
  };

  /** An error inside one room: log what and where (no names), and close only that room. */
  const roomFailed = (room: Room | undefined, where: string, e: unknown) => {
    const what = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    const at = e instanceof Error ? (e.stack ?? '').split('\n').slice(1, 4).map((l) => l.trim()).join(' | ') : '';
    console.error(`[room ${room ? roomTag(room) : '-'}] error in ${where}: ${what}${at ? ` (${at})` : ''}`);
    if (!room) return;
    try {
      closeRoom(room, 'error');
    } catch (again) {
      console.error(`[room ${roomTag(room)}] closing after the error failed too: ${again instanceof Error ? again.message : String(again)}`);
    }
  };

  /** One snapshot to everyone in the room: encoded once, as a change from the last one (or whole). */
  const sendSnapshot = (room: Room, snap: Snapshot) => io.to(room.code).emit(S2C.Snapshot, room.wire.encode(snap));
  /** A socket that just joined the room's channel: the whole last state, so the next changes apply. */
  const sendLastSnapshot = (socket: GameSocket, room: Room) => {
    const last = room.wire.last();
    if (last) socket.emit(S2C.Snapshot, last);
  };

  const ensureLobby = (room: Room): LobbySim => {
    if (!room.lobby) {
      room.wire.reset(); // a new phase: the lobby stream starts with a full state
      room.lobby = new LobbySim((snap) => sendSnapshot(room, snap), Date.now, (e) => roomFailed(room, 'lobby tick', e));
      for (const p of room.players) room.lobby.add(p.id);
    }
    return room.lobby;
  };

  /** Removes the socket's player from its current room, if any. */
  const leaveCurrentRoom = (socket: GameSocket) => {
    const { playerId, roomCode } = socket.data;
    if (!playerId || !roomCode) return;
    const room = store.get(roomCode);
    socket.leave(roomCode);
    socket.data = {};
    if (!room) return;
    store.removePlayer(room, playerId);
    console.log(`[room ${roomTag(room)}] left (${room.players.length} players)`);
    if (room.players.length > 0) broadcast(room);
  };

  /** FR-08 + FR-15: the round is over — stop the tick, send who won and the stats, switch to results. */
  const endRound = (room: Room, result: RoundResult) => {
    room.phase = 'results';
    room.resultsAt = Date.now();
    stopSim(room.sim);
    const net = room.watch?.finish();
    delete room.watch;
    const who = result.winner === 'none' ? 'no winner' : `${result.winner} win${result.winner === 'host' ? 's' : ''}`;
    console.log(`[room ${roomTag(room)}] round ${room.roundNo}: ${who} (${OUTCOME[result.reason]})`);
    if (net) console.log(`[room ${roomTag(room)}] round ${room.roundNo} ${formatRoundNet(net)}`);
    if (room.sim) {
      const summary = roundSummary(room.sim, result, room.hostId ?? '', (id) => roundPlayerOf(room, id));
      for (const g of summary.guests) {
        const out = g.escapedAtMs === null ? 'stayed' : `escaped at ${(g.escapedAtMs / 1000).toFixed(1)} s`;
        console.log(`[room ${roomTag(room)}]   ${playerTag(g)}: ${out}, ${g.offers} offers: ${g.platesAccepted} eaten, ${g.platesRefused} refused, ${g.platesRescued} rescued; ${g.noThankYous}× 'No, thank you!', ${g.rescues} rescues`);
      }
      room.lastResult = summary;
      // FR-18: one anonymous line for the round (totals only; see shared/src/telemetry.ts).
      const now = Date.now();
      telemetry?.record(roundTelemetry(summary, {
        roomId: room.id,
        playedMs: room.sim.startedAt > 0 ? now - room.sim.startedAt : 0,
        counts: room.sim.counts,
        rttsMs: room.players.flatMap((p) => (p.rttMs === undefined ? [] : [p.rttMs])),
        worstRttMs: net?.worstRttMs ?? null,
        lateSnapshotPct: net && net.ticks.ticks > 1 ? net.ticks.latePct : null,
        now,
      }));
      io.to(room.code).emit(S2C.RoundEnd, summary);
    }
    broadcast(room);
  };

  /** 20 Hz loop: move avatars, broadcast a snapshot, check the win rule, log positions about once a second. */
  const startTicking = (room: Room) => {
    const sim = room.sim;
    if (!sim) return;
    stopSim(sim);
    room.watch?.finish();
    room.watch = watchRound();
    const watch = room.watch;
    let lastLog = 0;
    let lastStart: number | null = null;
    sim.timer = setInterval(() => {
      const t0 = performance.now();
      try {
        tickOnce();
      } catch (e) {
        roomFailed(room, `round tick ${sim.tick}`, e);
      } finally {
        const t1 = performance.now();
        watch.tick(t0, t1);
        recordTick(t1 - t0, lastStart === null ? null : t0 - lastStart);
        lastStart = t0;
      }
    }, 1000 / TICK_HZ);
    const tickOnce = () => {
      if (room.phase !== 'playing' || room.players.length === 0) {
        if (room.watch === watch) { watch.finish(); delete room.watch; }
        return stopSim(sim);
      }
      const now = Date.now();
      const snap = stepSim(sim, now, (id) => room.players.find((p) => p.id === id)?.rttMs);
      sendSnapshot(room, snap);
      const events = drainEvents(sim);
      for (const ev of events.itemPicked) {
        io.to(room.code).emit(S2C.ItemPicked, ev);
        console.log(`[room ${roomTag(room)}] ${nameOf(room, ev.guestId)} picked up ${ev.kind}`);
      }
      for (const ev of events.plateOffered) {
        io.to(room.code).emit(S2C.PlateOffered, ev);
        const window = (ev.windowMs / 1000).toFixed(2);
        console.log(`[room ${roomTag(room)}] ${nameOf(room, ev.hostId)} offers a plate to ${nameOf(room, ev.guestId)} (window ${window} s${ev.forced ? ', forced: no refusing' : ''})`);
      }
      for (const ev of events.plateRefused) {
        io.to(room.code).emit(S2C.PlateRefused, ev);
        console.log(`[room ${roomTag(room)}] ${nameOf(room, ev.guestId)} refused the plate`);
      }
      for (const ev of events.plateAccepted) {
        io.to(room.code).emit(S2C.PlateAccepted, ev);
        const fullness = sim.avatars.get(ev.guestId)?.guest?.fullness;
        console.log(`[room ${roomTag(room)}] ${nameOf(room, ev.guestId)} ate the plate (fullness ${fullness})`);
      }
      for (const ev of events.teaBrewed) {
        io.to(room.code).emit(S2C.TeaBrewed, ev);
        console.log(`[room ${roomTag(room)}] ${nameOf(room, ev.hostId)} brewed tea: door locked for ${(ev.lockMs / 1000).toFixed(1)} s`);
      }
      for (const ev of events.stare) {
        io.to(room.code).emit(S2C.Stare, ev);
        const who = ev.frozenIds.map((id) => nameOf(room, id)).join(', ');
        console.log(`[room ${roomTag(room)}] ${nameOf(room, ev.hostId)} stares: ${who ? `froze ${who}` : 'missed'}`);
      }
      for (const ev of events.compliment) {
        io.to(room.code).emit(S2C.Compliment, ev);
        const rescue = ev.rescuedGuestId ? ` — rescued ${nameOf(room, ev.rescuedGuestId)}` : '';
        console.log(`[room ${roomTag(room)}] ${nameOf(room, ev.guestId)} compliments ${nameOf(room, ev.hostId)}${rescue}`);
      }
      for (const ev of events.teaBlocked) {
        io.to(room.code).emit(S2C.TeaBlocked, ev);
        console.log(`[room ${roomTag(room)}] ${nameOf(room, ev.guestId)}: …but the tea!`);
      }
      for (const ev of events.watermelonCut) {
        io.to(room.code).emit(S2C.WatermelonCut, ev);
        console.log(`[room ${roomTag(room)}] ${nameOf(room, ev.hostId)} cuts the watermelon: ${ev.owing.length} slices owed`);
      }
      for (const ev of events.sliceEaten) {
        io.to(room.code).emit(S2C.SliceEaten, ev);
        console.log(`[room ${roomTag(room)}] ${nameOf(room, ev.guestId)} ate a slice (${ev.left} left)`);
      }
      for (const ev of events.watermelonBlocked) {
        io.to(room.code).emit(S2C.WatermelonBlocked, ev);
        console.log(`[room ${roomTag(room)}] ${nameOf(room, ev.guestId)}: but the watermelon…!`);
      }
      for (const ev of events.missingItem) {
        io.to(room.code).emit(S2C.MissingItem, ev);
        console.log(`[room ${roomTag(room)}] ${nameOf(room, ev.guestId)}: missing ${ev.missing.join(', ')}`);
      }
      // Escapes go out before the win check, so clients get them before round:end.
      for (const ev of events.guestEscaped) {
        io.to(room.code).emit(S2C.GuestEscaped, ev);
        console.log(`[room ${roomTag(room)}] ${nameOf(room, ev.guestId)} escaped (${(ev.elapsedMs / 1000).toFixed(1)} s)`);
      }
      const result = roundResult(sim, now);
      if (result) return endRound(room, result);
      checkAfk(room, now);
      // Positions once a second, for local debugging only: never in production (too many lines).
      if (logRedacted()) return;
      const moving = [...sim.avatars.values()].some((a) => isMoving(a.input));
      if (moving && now - lastLog >= POSITION_LOG_INTERVAL_MS) {
        lastLog = now;
        const names = new Map(room.players.map((p) => [p.id, playerTag(p)]));
        const where = snap.avatars.map((a) => `${names.get(a.id)} (${a.x.toFixed(2)}, ${a.y.toFixed(2)})`).join('  ');
        console.log(`[room ${roomTag(room)}] tick ${snap.tick}: ${where}`);
      }
    };
  };

  /**
   * FR-17: a player's socket dropped mid-round. They keep their place (avatar frozen, "reconnecting…")
   * for RECONNECT_GUEST_MS; the Host's 15 s limit is checked by the tick (roundResult).
   */
  const goAway = (room: Room, player: Player) => {
    const now = Date.now();
    player.awaySince = now;
    if (room.sim) markAway(room.sim, player.id, now);
    clearTimeout(player.awayTimer);
    player.awayTimer = setTimeout(() => {
      if (player.awaySince === undefined || !room.players.includes(player)) return;
      store.removePlayer(room, player.id);
      console.log(`[room ${roomTag(room)}] ${playerTag(player)} did not come back: removed (${room.players.length} players)`);
      if (room.players.length > 0) broadcast(room);
    }, RECONNECT_GUEST_MS);
    console.log(`[room ${roomTag(room)}] ${playerTag(player)} dropped out: reconnecting…`);
    broadcast(room);
  };

  /** FR-17: the player came back with their token: same id, role, position and items. */
  const resume = (socket: GameSocket, room: Room, player: Player): JoinResult => {
    const wasAway = player.awaySince !== undefined;
    if (socket.data.playerId !== player.id) {
      // The old socket (if the server hasn't noticed it's dead yet) loses the seat quietly.
      const old = io.sockets.sockets.get(player.socketId);
      if (old && old.id !== socket.id) {
        // Show them away for a moment, so the others drop their stale voice connection (FR-16) and
        // make a new one; the server hadn't noticed the old socket was gone.
        player.awaySince = Date.now();
        broadcast(room);
        old.leave(room.code);
        old.data = {};
        old.disconnect(true);
      }
      leaveCurrentRoom(socket);
    }
    clearTimeout(player.awayTimer);
    delete player.awayTimer;
    delete player.awaySince;
    player.socketId = socket.id;
    if (room.sim) markBack(room.sim, player.id, Date.now());
    socket.data = { playerId: player.id, roomCode: room.code };
    socket.join(room.code);
    sendLastSnapshot(socket, room);
    console.log(`[room ${roomTag(room)}] ${playerTag(player)} is back${wasAway ? '' : ' (new connection)'}`);
    broadcast(room);
    if (room.phase === 'lobby') ensureLobby(room); // (a new lobby sends its full state to everyone)
    return { ok: true, playerId: player.id, state: toRoomState(room, minPlayers), token: player.token, resumed: true };
  };

  /** What a returning player missed that the snapshots don't repeat: their own escape, the results. */
  const catchUp = (socket: GameSocket, room: Room, playerId: string) => {
    const at = room.sim?.escaped.get(playerId);
    if (room.sim && at !== undefined && room.phase === 'playing') {
      socket.emit(S2C.GuestEscaped, { guestId: playerId, elapsedMs: at - room.sim.startedAt });
    }
    if (room.phase === 'results' && room.lastResult) socket.emit(S2C.RoundEnd, room.lastResult);
  };

  /** FR-17 AFK: no input for 60 s → "Still there?"; 90 s → dropped like a lost connection. */
  const checkAfk = (room: Room, now: number) => {
    for (const a of room.sim?.avatars.values() ?? []) {
      if (a.awaySince !== null) continue;
      const stage = afkStage(a.lastInputAt, now);
      if (stage === 'active') continue;
      const player = room.players.find((p) => p.id === a.id);
      const sock = player ? io.sockets.sockets.get(player.socketId) : undefined;
      if (!player || !sock) continue;
      if (stage === 'drop') {
        console.log(`[room ${roomTag(room)}] ${playerTag(player)} idle for ${AFK_DROP_MS / 1000} s`);
        sock.disconnect(true); // → the disconnect handler marks them away
      } else if (!a.afkPrompted) {
        a.afkPrompted = true;
        sock.emit(S2C.AfkPrompt, { dropInMs: AFK_DROP_MS - (now - a.lastInputAt) });
      }
    }
  };

  /** FR-04: pick the Host, send round:start (role card), switch to playing after the countdown. */
  const startRound = (room: Room) => {
    const ids = room.players.map((p) => p.id);
    // FR-04: "skipping disconnected players" (FR-17: someone still reconnecting can't be the Host).
    const live = room.players.filter((p) => p.awaySince === undefined).map((p) => p.id);
    const candidates = live.length > 0 ? live : ids;
    // Join order for rotation; players who joined since (via "Back to lobby") go at the end.
    for (const id of ids) if (!room.hostOrder.includes(id)) room.hostOrder.push(id);
    // FR-04: random first Host, then the next player in join order, skipping anyone who left.
    room.hostId = room.roundNo === 0 ? pickFirstHost(candidates) : nextHost(room.hostOrder, room.hostId, candidates);
    rememberRoundPlayers(room);
    room.roundNo += 1;
    room.phase = 'countdown';
    room.lobby?.stop();
    delete room.lobby;
    stopSim(room.sim);
    room.sim = createSim(ids, room.hostId, room.roundNo); // everyone at their spawn before the countdown
    delete room.lastResult;
    for (const p of room.players) if (p.awaySince !== undefined) markAway(room.sim, p.id, p.awaySince);
    const host = room.players.find((p) => p.id === room.hostId);
    console.log(`[room ${roomTag(room)}] round ${room.roundNo}: ${room.players.length} players, Host = ${host ? playerTag(host) : "?"}`);

    room.wire.reset(); // the round's first snapshot is a full one
    io.to(room.code).emit(S2C.RoundStart, {
      roundNo: room.roundNo,
      hostId: room.hostId,
      countdownMs: COUNTDOWN_MS,
    });
    broadcast(room);

    clearTimeout(room.countdownTimer);
    room.countdownTimer = setTimeout(() => {
      delete room.countdownTimer;
      if (room.phase !== 'countdown' || room.players.length === 0 || !room.sim) return;
      room.phase = 'playing';
      startClock(room.sim, Date.now(), roundMs);
      console.log(`[room ${roomTag(room)}] playing (${roundMs / 1000} s)`);
      broadcast(room);
      startTicking(room);
    }, COUNTDOWN_MS);
  };

  const enter = (socket: GameSocket, room: Room, nickname: string): JoinResult => {
    const player = store.addPlayer(room, socket.id, nickname);
    socket.data = { playerId: player.id, roomCode: room.code };
    socket.join(room.code);
    sendLastSnapshot(socket, room);
    touch(socket); // a join counts as someone doing something
    console.log(`[room ${roomTag(room)}] ${playerTag(player)} joined (${room.players.length} players)`);
    broadcast(room);
    if (room.phase === 'lobby') ensureLobby(room).add(player.id); // appears at the door
    return { ok: true, playerId: player.id, state: toRoomState(room, minPlayers), token: player.token, resumed: false };
  };

  /** Someone in the room did something: the idle clock starts over, and "Still here?" goes away. */
  const touch = (socket: GameSocket) => {
    const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
    if (!room || !socket.data.playerId) return;
    room.lastActivity = Date.now();
    if (room.idleWarned) {
      room.idleWarned = false;
      io.to(room.code).emit(S2C.RoomIdle, { closesInMs: null });
    }
  };

  // Idle rooms: "Still here?" ROOM_IDLE_WARN_MS before closing, closed after ROOM_IDLE_CLOSE_MS
  // with nothing from anyone (friends may sit in the lobby and only talk, so it is long).
  setInterval(() => {
    const now = Date.now();
    for (const room of [...store.all()]) {
      if (room.players.length === 0) continue;
      const step = idleStep(room.lastActivity, room.idleWarned, now);
      if (step === 'warn') {
        room.idleWarned = true;
        io.to(room.code).emit(S2C.RoomIdle, { closesInMs: idleClosesInMs(room.lastActivity, now) });
        console.log(`[room ${roomTag(room)}] idle: asking "Still here?"`);
      } else if (step === 'close') {
        closeRoom(room, 'idle');
      }
    }
  }, ROOM_IDLE_CHECK_MS).unref();

  io.on('connection', (socket) => {
    /**
     * socket.on, but an error in the handler closes only the socket's room (with a message to its
     * players) instead of the whole server. `active`: the message counts as someone doing something.
     */
    const on = <E extends keyof ClientToServerEvents>(ev: E, fn: ClientToServerEvents[E], active = false) => {
      socket.on(ev, ((...args: unknown[]) => {
        try {
          if (active) touch(socket);
          (fn as (...a: unknown[]) => void)(...args);
        } catch (e) {
          roomFailed(socket.data.roomCode ? store.get(socket.data.roomCode) : undefined, `handler ${ev}`, e);
        }
      }) as never);
    };

    on(C2S.RoomCreate, (req, ack) => {
      if (typeof ack !== 'function') return;
      if (!joinAllowed(socket)) return ack(fail('RATE_LIMITED'));
      const nickname = sanitizeNickname(req?.nickname);
      if (!nickname) return ack(fail('INVALID_NICKNAME'));
      // Full: only new rooms are refused; joining, rejoining and "One more round!" go on.
      if (!canCreateRoom(store.openRooms, maxRooms)) {
        console.log(`[server] full: a new room was refused (${store.openRooms} of ${maxRooms} open)`);
        return ack(fail('SERVER_FULL'));
      }
      leaveCurrentRoom(socket);
      const room = store.create();
      console.log(`[room ${roomTag(room)}] created`);
      ack(enter(socket, room, nickname));
    });

    on(C2S.RoomJoin, (req, ack) => {
      if (typeof ack !== 'function') return;
      if (!joinAllowed(socket)) return ack(fail('RATE_LIMITED'));
      const nickname = sanitizeNickname(req?.nickname);
      if (!nickname) return ack(fail('INVALID_NICKNAME'));
      const code = normalizeRoomCode(req?.code);
      if (!code) return ack(fail('INVALID_CODE'));
      const room = store.get(code);
      if (!room) return ack(fail('ROOM_NOT_FOUND'));
      // Kick: a removed player's token stays out of this room until the ban ends.
      pruneBans(room.bans, Date.now());
      if (isSessionToken(req?.token) && isBanned(room.bans.get(req.token), Date.now())) return ack(fail('KICKED'));
      // FR-17: a known token takes the player's place back, in any phase.
      const returning = isSessionToken(req?.token) ? room.players.find((p) => p.token === req.token) : undefined;
      if (returning) {
        ack(resume(socket, room, returning));
        return catchUp(socket, room, returning.id);
      }
      if (room.phase !== 'lobby') return ack(fail('ROUND_IN_PROGRESS'));
      if (room.players.length >= MAX_PLAYERS) return ack(fail('ROOM_FULL'));
      leaveCurrentRoom(socket);
      ack(enter(socket, room, nickname));
    });

    // Invite link: can this browser join (or, with its saved token, rejoin) the room? Never joins.
    // The ?debug=1 overlay times its own round trip: just answer.
    on(C2S.DebugPing, (ack) => {
      if (typeof ack === 'function') ack();
    });

    on(C2S.RoomPeek, (req, ack) => {
      if (typeof ack !== 'function') return;
      if (!peekAllowed(socket)) return ack({ status: 'limited' });
      const code = normalizeRoomCode(req?.code);
      if (!code) return ack({ status: 'gone' });
      ack(peekRoom(store.get(code), isSessionToken(req?.token) ? req.token : undefined));
    });

    on(C2S.RoomReady, (req) => {
      const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
      const player = room?.players.find((p) => p.id === socket.data.playerId);
      if (!room || !player || room.phase !== 'lobby') return;
      player.isReady = Boolean(req?.ready);
      broadcast(room);
    }, true);

    on(C2S.RoomStart, () => {
      const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
      if (!room || room.phase !== 'lobby') return;
      if (room.creatorId !== socket.data.playerId) return socket.emit(S2C.Error, err('NOT_CREATOR'));
      const check = canStart(room.players, room.creatorId, minPlayers);
      const refused = startError(check);
      if (refused) return socket.emit(S2C.Error, err(refused));
      startRound(room);
    }, true);

    // FR-15: the creator's buttons on the results screen.
    on(C2S.RoomAgain, () => {
      const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
      if (!room || room.phase !== 'results') return;
      if (room.creatorId !== socket.data.playerId) return socket.emit(S2C.Error, err('NOT_CREATOR'));
      if (Date.now() - (room.resultsAt ?? 0) < RESULTS_MIN_MS) return; // results stay up at least 5 s
      const tooFew = againError(room.players.length, minPlayers);
      if (tooFew) return socket.emit(S2C.Error, err(tooFew));
      startRound(room); // no Ready check: everyone just played
    }, true);

    // Kick: the room creator removes a player from the lobby. The player is told, leaves the
    // room, and their token is banned for KICK_BAN_MS (their browser remembers it too).
    on(C2S.RoomKick, (req) => {
      const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
      const by = socket.data.playerId;
      if (!room || !by) return;
      const targetId = typeof req?.playerId === 'string' ? req.playerId : '';
      const refused = kickRefusal(room, by, targetId);
      if (refused === 'NOT_CREATOR') return socket.emit(S2C.Error, err('NOT_CREATOR'));
      if (refused) return; // not in the lobby, themselves, or already gone
      const target = room.players.find((p) => p.id === targetId)!;
      const now = Date.now();
      pruneBans(room.bans, now);
      room.bans.set(target.token, banUntil(now));
      const sock = io.sockets.sockets.get(target.socketId);
      if (sock) {
        sock.emit(S2C.Kicked, { code: room.code, banMs: KICK_BAN_MS });
        sock.leave(room.code);
        sock.data = {};
      }
      clearTimeout(target.awayTimer);
      store.removePlayer(room, target.id);
      console.log(`[room ${roomTag(room)}] ${playerTag(target)} removed by the creator (${room.players.length} players)`);
      broadcast(room);
    }, true);

    on(C2S.RoomToLobby, () => {
      const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
      if (!room || room.phase !== 'results') return;
      if (room.creatorId !== socket.data.playerId) return socket.emit(S2C.Error, err('NOT_CREATOR'));
      room.phase = 'lobby';
      for (const p of room.players) p.isReady = false;
      stopSim(room.sim);
      delete room.sim;
      // hostId stays, so the next Start rotates on from it.
      console.log(`[room ${roomTag(room)}] back to the lobby`);
      broadcast(room);
      room.lobby?.stop();
      delete room.lobby;
      ensureLobby(room); // a fresh room, everyone at the door
    }, true);

    // Movement input: only while playing; validated, clamped, rate-limited, stale seqs dropped.
    on(C2S.Input, (raw) => {
      const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
      if (room?.phase === 'lobby') { // FR-37: walking and sitting in the lobby
        const input = sanitizeInput(raw);
        if (input && socket.data.playerId) room.lobby?.input(socket.data.playerId, input);
        return;
      }
      const avatar = room?.sim?.avatars.get(socket.data.playerId ?? '');
      if (!room || !avatar || room.phase !== 'playing' || avatar.awaySince !== null) return;
      const input = sanitizeInput(raw);
      if (!input || input.seq <= avatar.input.seq) return;
      const now = Date.now();
      if (!allowInput(avatar.inputStamps, now)) return;
      avatar.lastInputAt = now; // FR-17 AFK
      avatar.afkPrompted = false;
      // Back from a reconnect (FR-17): the new page's Space counter is the new baseline.
      if (avatar.spaceSeen < 0) avatar.spaceSeen = input.spaceDowns ?? 0;
      // Keys that went down (Q, R…) are kept until the next tick, even if already let go.
      avatar.actionEdges |= risingEdges(avatar.input.actions, input.actions);
      avatar.input = input;
      // Space presses: count how much the counter grew. A rate-limited input loses nothing,
      // because the next one carries the total.
      const fresh = newPresses(avatar.spaceSeen, input.spaceDowns);
      if (input.spaceDowns !== null) avatar.spaceSeen = Math.max(avatar.spaceSeen, input.spaceDowns);
      // Pair the new presses with the client's times for them (the newest ones), if it sent enough.
      const times = input.spaceTimes.slice(-fresh);
      for (let i = 0; i < fresh; i++) {
        const clientAt = times.length === fresh ? times[i] : undefined;
        avatar.pendingPresses.push(clientAt === undefined ? { at: now } : { at: now, clientAt });
      }
    }, true);

    // FR-16 voice: relay WebRTC set-up messages (offer/answer/ICE candidate) to one player in the
    // same room. The contents are never read beyond validation, never logged; audio never comes here.
    const voiceStamps: number[] = [];
    on(C2S.VoiceSignal, (raw) => {
      if (!allowInput(voiceStamps, Date.now(), VOICE_SIGNAL_MAX_HZ)) return;
      const msg = sanitizeVoiceSignal(raw);
      const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
      const from = socket.data.playerId;
      const target = room?.players.find((p) => p.id === msg?.to);
      if (!msg || !from || !target || target.id === from || target.awaySince !== undefined) return;
      const { to: _to, ...signal } = msg;
      io.to(target.socketId).emit(S2C.VoiceSignal, { ...signal, from });
    });

    // FR-16: the ICE servers for voice. TURN credentials (from the server's env) only go to players in a room.
    on(C2S.VoiceIce, (ack) => {
      if (typeof ack !== 'function') return;
      ack({ iceServers: iceServers(socket.data.roomCode ? process.env : {}) });
    });

    // FR-10 latency fairness: measure the round trip every PING_INTERVAL_MS and keep it smoothed.
    const pinger = setInterval(() => {
      const sentAt = Date.now();
      socket.timeout(PING_TIMEOUT_MS).emit(S2C.LatencyPing, (timedOut: Error | null) => {
        if (timedOut) return;
        const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
        const player = room?.players.find((p) => p.id === socket.data.playerId);
        const ms = Date.now() - sentAt;
        if (player) player.rttMs = smoothRtt(player.rttMs, ms);
        if (player && room?.phase === 'playing') room.watch?.rtt(ms);
      });
    }, PING_INTERVAL_MS);

    // "We're still here!" in an idle room: one press by anyone keeps it open.
    on(C2S.RoomStillHere, () => {}, true);
    // A client missed a snapshot (it can't apply the next change): the whole last state again.
    let lastResync = -Infinity;
    on(C2S.SnapshotResync, () => {
      const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
      const now = Date.now();
      if (!room || now - lastResync < SNAPSHOT_RESYNC_MIN_MS) return;
      lastResync = now;
      sendLastSnapshot(socket, room);
    });

    socket.on('disconnect', () => {
      clearInterval(pinger);
      try {
        onDisconnect();
      } catch (e) {
        roomFailed(socket.data.roomCode ? store.get(socket.data.roomCode) : undefined, 'disconnect', e);
      }
    });
    const onDisconnect = () => {
      const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
      const player = room?.players.find((p) => p.id === socket.data.playerId);
      if (room && player && keepsPlace(room)) {
        socket.data = {};
        return goAway(room, player); // FR-17: keep the place for a while
      }
      leaveCurrentRoom(socket);
    };
  });
}
