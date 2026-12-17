import type { Server, Socket } from 'socket.io';
import {
  C2S,
  COUNTDOWN_MS,
  PING_INTERVAL_MS,
  PING_TIMEOUT_MS,
  POSITION_LOG_INTERVAL_MS,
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
  type ErrorMsg,
  type JoinResult,
  type RoundResult,
  type ServerToClientEvents,
} from '@yjgh/shared';
import { createSim, drainEvents, roundResult, roundSummary, startClock, stepSim, stopSim } from '../game/RoundSim';
import { RoomStore, toRoomState, type Room } from '../rooms/RoomStore';

interface SocketData {
  playerId?: string;
  roomCode?: string;
}

export type GameServer = Server<ClientToServerEvents, ServerToClientEvents, never, SocketData>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, never, SocketData>;

// Player-facing wording from PRD FR-02 / FR-03.
const MESSAGES: Record<ErrorCode, string> = {
  ROOM_NOT_FOUND: 'Room not found',
  ROOM_FULL: 'Room is full',
  ROUND_IN_PROGRESS: 'Round in progress — try again in a moment',
  INVALID_NICKNAME: 'Nickname must be 2–16 characters',
  INVALID_CODE: 'Room codes are 4 letters',
  NOT_CREATOR: 'Only the room creator can do that',
  CANNOT_START: 'Not everyone is ready yet',
};

const err = (code: ErrorCode): ErrorMsg => ({ code, message: MESSAGES[code] });
const nameOf = (room: Room, id: string): string => room.players.find((p) => p.id === id)?.nickname ?? id;
const fail = (code: ErrorCode): JoinResult => ({ ok: false, error: err(code) });

export function registerLobbyHandlers(
  io: GameServer,
  store: RoomStore,
  minPlayers: number,
  roundMs: number,
): void {
  const broadcast = (room: Room) => {
    io.to(room.code).emit(S2C.RoomState, toRoomState(room, minPlayers));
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
    console.log(`[room ${room.code}] left (${room.players.length} players)`);
    if (room.players.length > 0) broadcast(room);
  };

  /** FR-08 + FR-15: the round is over — stop the tick, send who won and the stats, switch to results. */
  const endRound = (room: Room, result: RoundResult) => {
    room.phase = 'results';
    room.resultsAt = Date.now();
    stopSim(room.sim);
    console.log(`[room ${room.code}] round ${room.roundNo}: ${result.winner} wins (${result.reason})`);
    if (room.sim) {
      const summary = roundSummary(room.sim, result, room.hostId ?? '', (id) => room.roundNames?.get(id) ?? nameOf(room, id));
      for (const g of summary.guests) {
        const out = g.escapedAtMs === null ? 'stayed' : `escaped at ${(g.escapedAtMs / 1000).toFixed(1)} s`;
        console.log(`[room ${room.code}]   ${g.nickname}: ${out}, ${g.offers} offers: ${g.platesAccepted} eaten, ${g.platesRefused} refused, ${g.platesRescued} rescued; ${g.noThankYous}× 'No, thank you!', ${g.rescues} rescues`);
      }
      io.to(room.code).emit(S2C.RoundEnd, summary);
    }
    broadcast(room);
  };

  /** 20 Hz loop: move avatars, broadcast a snapshot, check the win rule, log positions about once a second. */
  const startTicking = (room: Room) => {
    const sim = room.sim;
    if (!sim) return;
    stopSim(sim);
    let lastLog = 0;
    sim.timer = setInterval(() => {
      if (room.phase !== 'playing' || room.players.length === 0) return stopSim(sim);
      const now = Date.now();
      const snap = stepSim(sim, now, (id) => room.players.find((p) => p.id === id)?.rttMs);
      io.to(room.code).emit(S2C.Snapshot, snap);
      const events = drainEvents(sim);
      for (const ev of events.itemPicked) {
        io.to(room.code).emit(S2C.ItemPicked, ev);
        console.log(`[room ${room.code}] ${nameOf(room, ev.guestId)} picked up ${ev.kind}`);
      }
      for (const ev of events.plateOffered) {
        io.to(room.code).emit(S2C.PlateOffered, ev);
        const window = (ev.windowMs / 1000).toFixed(2);
        console.log(`[room ${room.code}] ${nameOf(room, ev.hostId)} offers a plate to ${nameOf(room, ev.guestId)} (window ${window} s)`);
      }
      for (const ev of events.plateRefused) {
        io.to(room.code).emit(S2C.PlateRefused, ev);
        console.log(`[room ${room.code}] ${nameOf(room, ev.guestId)} refused the plate`);
      }
      for (const ev of events.plateAccepted) {
        io.to(room.code).emit(S2C.PlateAccepted, ev);
        const fullness = sim.avatars.get(ev.guestId)?.guest?.fullness;
        console.log(`[room ${room.code}] ${nameOf(room, ev.guestId)} ate the plate (fullness ${fullness})`);
      }
      for (const ev of events.teaBrewed) {
        io.to(room.code).emit(S2C.TeaBrewed, ev);
        console.log(`[room ${room.code}] ${nameOf(room, ev.hostId)} brewed tea: door locked for ${(ev.lockMs / 1000).toFixed(1)} s`);
      }
      for (const ev of events.stare) {
        io.to(room.code).emit(S2C.Stare, ev);
        const who = ev.frozenIds.map((id) => nameOf(room, id)).join(', ');
        console.log(`[room ${room.code}] ${nameOf(room, ev.hostId)} stares: ${who ? `froze ${who}` : 'missed'}`);
      }
      for (const ev of events.compliment) {
        io.to(room.code).emit(S2C.Compliment, ev);
        const rescue = ev.rescuedGuestId ? ` — rescued ${nameOf(room, ev.rescuedGuestId)}` : '';
        console.log(`[room ${room.code}] ${nameOf(room, ev.guestId)} compliments ${nameOf(room, ev.hostId)}${rescue}`);
      }
      for (const ev of events.teaBlocked) {
        io.to(room.code).emit(S2C.TeaBlocked, ev);
        console.log(`[room ${room.code}] ${nameOf(room, ev.guestId)}: …but the tea!`);
      }
      for (const ev of events.missingItem) {
        io.to(room.code).emit(S2C.MissingItem, ev);
        console.log(`[room ${room.code}] ${nameOf(room, ev.guestId)}: missing ${ev.missing.join(', ')}`);
      }
      // Escapes go out before the win check, so clients get them before round:end.
      for (const ev of events.guestEscaped) {
        io.to(room.code).emit(S2C.GuestEscaped, ev);
        console.log(`[room ${room.code}] ${nameOf(room, ev.guestId)} escaped (${(ev.elapsedMs / 1000).toFixed(1)} s)`);
      }
      const result = roundResult(sim, now);
      if (result) return endRound(room, result);
      const moving = [...sim.avatars.values()].some((a) => isMoving(a.input));
      if (moving && now - lastLog >= POSITION_LOG_INTERVAL_MS) {
        lastLog = now;
        const names = new Map(room.players.map((p) => [p.id, p.nickname]));
        const where = snap.avatars.map((a) => `${names.get(a.id)} (${a.x.toFixed(2)}, ${a.y.toFixed(2)})`).join('  ');
        console.log(`[room ${room.code}] tick ${snap.tick}: ${where}`);
      }
    }, 1000 / TICK_HZ);
  };

  /** FR-04: pick the Host, send round:start (role card), switch to playing after the countdown. */
  const startRound = (room: Room) => {
    const ids = room.players.map((p) => p.id);
    // Join order for rotation; players who joined since (via "Back to lobby") go at the end.
    for (const id of ids) if (!room.hostOrder.includes(id)) room.hostOrder.push(id);
    // FR-04: random first Host, then the next player in join order, skipping anyone who left.
    room.hostId = room.roundNo === 0 ? pickFirstHost(ids) : nextHost(room.hostOrder, room.hostId, ids);
    room.roundNames = new Map(room.players.map((p) => [p.id, p.nickname]));
    room.roundNo += 1;
    room.phase = 'countdown';
    stopSim(room.sim);
    room.sim = createSim(ids, room.hostId, room.roundNo); // everyone at their spawn before the countdown
    const host = room.players.find((p) => p.id === room.hostId);
    console.log(`[room ${room.code}] round ${room.roundNo}: ${room.players.length} players, Host = ${host?.nickname}`);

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
      console.log(`[room ${room.code}] playing (${roundMs / 1000} s)`);
      broadcast(room);
      startTicking(room);
    }, COUNTDOWN_MS);
  };

  const enter = (socket: GameSocket, room: Room, nickname: string): JoinResult => {
    const player = store.addPlayer(room, socket.id, nickname);
    socket.data = { playerId: player.id, roomCode: room.code };
    socket.join(room.code);
    console.log(`[room ${room.code}] ${player.nickname} joined (${room.players.length} players)`);
    broadcast(room);
    return { ok: true, playerId: player.id, state: toRoomState(room, minPlayers) };
  };

  io.on('connection', (socket) => {
    socket.on(C2S.RoomCreate, (req, ack) => {
      if (typeof ack !== 'function') return;
      const nickname = sanitizeNickname(req?.nickname);
      if (!nickname) return ack(fail('INVALID_NICKNAME'));
      leaveCurrentRoom(socket);
      const room = store.create();
      console.log(`[room ${room.code}] created`);
      ack(enter(socket, room, nickname));
    });

    socket.on(C2S.RoomJoin, (req, ack) => {
      if (typeof ack !== 'function') return;
      const nickname = sanitizeNickname(req?.nickname);
      if (!nickname) return ack(fail('INVALID_NICKNAME'));
      const code = normalizeRoomCode(req?.code);
      if (!code) return ack(fail('INVALID_CODE'));
      const room = store.get(code);
      if (!room) return ack(fail('ROOM_NOT_FOUND'));
      if (room.phase !== 'lobby') return ack(fail('ROUND_IN_PROGRESS'));
      if (room.players.length >= MAX_PLAYERS) return ack(fail('ROOM_FULL'));
      leaveCurrentRoom(socket);
      ack(enter(socket, room, nickname));
    });

    socket.on(C2S.RoomReady, (req) => {
      const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
      const player = room?.players.find((p) => p.id === socket.data.playerId);
      if (!room || !player || room.phase !== 'lobby') return;
      player.isReady = Boolean(req?.ready);
      broadcast(room);
    });

    socket.on(C2S.RoomStart, () => {
      const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
      if (!room || room.phase !== 'lobby') return;
      if (room.creatorId !== socket.data.playerId) return socket.emit(S2C.Error, err('NOT_CREATOR'));
      const check = canStart(room.players, room.creatorId, minPlayers);
      if (!check.ok) return socket.emit(S2C.Error, err('CANNOT_START'));
      startRound(room);
    });

    // FR-15: the creator's buttons on the results screen.
    socket.on(C2S.RoomAgain, () => {
      const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
      if (!room || room.phase !== 'results') return;
      if (room.creatorId !== socket.data.playerId) return socket.emit(S2C.Error, err('NOT_CREATOR'));
      if (Date.now() - (room.resultsAt ?? 0) < RESULTS_MIN_MS) return; // results stay up at least 5 s
      if (room.players.length < minPlayers) return socket.emit(S2C.Error, err('CANNOT_START'));
      startRound(room); // no Ready check: everyone just played
    });

    socket.on(C2S.RoomToLobby, () => {
      const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
      if (!room || room.phase !== 'results') return;
      if (room.creatorId !== socket.data.playerId) return socket.emit(S2C.Error, err('NOT_CREATOR'));
      room.phase = 'lobby';
      for (const p of room.players) p.isReady = false;
      stopSim(room.sim);
      delete room.sim;
      // hostId stays, so the next Start rotates on from it.
      console.log(`[room ${room.code}] back to the lobby`);
      broadcast(room);
    });

    // Movement input: only while playing; validated, clamped, rate-limited, stale seqs dropped.
    socket.on(C2S.Input, (raw) => {
      const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
      const avatar = room?.sim?.avatars.get(socket.data.playerId ?? '');
      if (!room || !avatar || room.phase !== 'playing') return;
      const input = sanitizeInput(raw);
      if (!input || input.seq <= avatar.input.seq) return;
      const now = Date.now();
      if (!allowInput(avatar.inputStamps, now)) return;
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
    });

    // FR-10 latency fairness: measure the round trip every PING_INTERVAL_MS and keep it smoothed.
    const pinger = setInterval(() => {
      const sentAt = Date.now();
      socket.timeout(PING_TIMEOUT_MS).emit(S2C.LatencyPing, (timedOut: Error | null) => {
        if (timedOut) return;
        const room = socket.data.roomCode ? store.get(socket.data.roomCode) : undefined;
        const player = room?.players.find((p) => p.id === socket.data.playerId);
        if (player) player.rttMs = smoothRtt(player.rttMs, Date.now() - sentAt);
      });
    }, PING_INTERVAL_MS);

    socket.on('disconnect', () => {
      clearInterval(pinger);
      leaveCurrentRoom(socket);
    });
  });
}
