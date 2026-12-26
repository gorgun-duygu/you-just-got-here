// End-to-end lobby check (Block 4, FR-01..03). Needs the dev server running.
// Run: npm run e2e -w @yjgh/server
import { client, ack, wait, check, done } from './e2e-util.mjs';

const [A, B, C, D, E, F, G] = await Promise.all(Array.from({ length: 7 }, client));

const created = await ack(A, 'room:create', { nickname: '  <b>Ali</b> ' });
check('create returns a 4-letter code', created.ok && /^[A-HJ-NP-Z]{4}$/.test(created.state.code), created.state?.code);
check('nickname sanitised', created.state.players[0].nickname === 'Ali');
const code = created.state.code;

const badNick = await ack(B, 'room:join', { code, nickname: 'x' });
check('short nickname rejected', !badNick.ok && badNick.error.code === 'INVALID_NICKNAME');
const notFound = await ack(B, 'room:join', { code: code === 'ZZZZ' ? 'YYYY' : 'ZZZZ', nickname: 'Bea' });
check('unknown room -> ROOM_NOT_FOUND', !notFound.ok && notFound.error.code === 'ROOM_NOT_FOUND');

const jb = await ack(B, 'room:join', { code: code.toLowerCase(), nickname: 'ali' });
check('lowercase code joins', jb.ok);
check('duplicate nickname gets suffix', jb.ok && jb.state.players[1].nickname === 'ali2', jb.state?.players[1]?.nickname);
await ack(C, 'room:join', { code, nickname: 'Can' });
await ack(D, 'room:join', { code, nickname: 'Deniz' });
await wait(150);
check('all 4 see 4 players', [A, B, C, D].every((s) => s.last?.players.length === 4));
check('minPlayers is 3', A.last.minPlayers === 3, '(run the server without DEV_MIN_PLAYERS)');

A.emit('room:start'); await wait(150);
check('start blocked while not ready', A.errors.at(-1)?.code === 'CANNOT_START' && A.last.phase === 'lobby');
B.emit('room:start'); await wait(150);
check('non-creator cannot start', B.errors.at(-1)?.code === 'NOT_CREATOR');

B.emit('room:ready', { ready: true }); C.emit('room:ready', { ready: true }); await wait(150);
check('ready syncs to other clients', D.last.players.filter((p) => p.isReady).length === 2);

await ack(E, 'room:join', { code, nickname: 'Ece' });
await ack(F, 'room:join', { code, nickname: 'Fer' });
const full = await ack(G, 'room:join', { code, nickname: 'Gul' });
check('7th player -> ROOM_FULL', !full.ok && full.error.code === 'ROOM_FULL');
check('colours unique', new Set(A.last.players.map((p) => p.colorIndex)).size === 6);

// Creator leaves -> creator passes to the next in join order (B).
A.disconnect(); await wait(200);
check('creator hand-over to next in join order', B.last.creatorId === jb.playerId && B.last.players.length === 5);

for (const s of [C, D, E, F]) s.emit('room:ready', { ready: true });
await wait(150);
B.emit('room:start'); await wait(150);
check('start succeeds -> countdown', B.last.phase === 'countdown' && F.last.phase === 'countdown');

const late = await ack(G, 'room:join', { code, nickname: 'Gul' });
check('join mid-round -> ROUND_IN_PROGRESS', !late.ok && late.error.code === 'ROUND_IN_PROGRESS');

// Kick: only in the lobby. This room is counting down: the creator can't remove anyone now.
const kickedEvents = [];
C.on('room:kicked', (m) => kickedEvents.push(m));
B.emit('room:kick', { playerId: C.last.players.find((p) => p.nickname === 'Cem')?.id ?? '' }); await wait(200);
check('kick outside the lobby is ignored', kickedEvents.length === 0 && B.last.players.length === 5);

for (const s of [B, C, D, E, F, G]) s.disconnect();

// Kick in the lobby: a fresh room.
const [K1, K2, K3, K4] = await Promise.all([client(), client(), client(), client()]);
const kc = await ack(K1, 'room:create', { nickname: 'Kaya' });
const kcode = kc.state.code;
const k2 = await ack(K2, 'room:join', { code: kcode, nickname: 'Bo' });
const k3 = await ack(K3, 'room:join', { code: kcode, nickname: 'Duru' });
const got = [];
K2.on('room:kicked', (m) => got.push(m));
K2.on('room:state', () => {});
await wait(150);
K3.emit('room:kick', { playerId: k2.playerId }); await wait(200);
check('kick: a non-creator cannot remove anyone', K3.errors.at(-1)?.code === 'NOT_CREATOR' && K1.last.players.length === 3 && got.length === 0);
K1.emit('room:kick', { playerId: kc.playerId }); await wait(150);
check('kick: the creator cannot remove themselves', K1.last.players.length === 3);
K1.emit('room:kick', { playerId: k2.playerId }); await wait(250);
check('kick: the player is told, with the room and the 10-minute ban', got.length === 1 && got[0].code === kcode && got[0].banMs === 10 * 60_000, JSON.stringify(got));
check('kick: the player is gone for everyone else', K1.last.players.length === 2 && K3.last.players.every((p) => p.id !== k2.playerId));
const back = await ack(K2, 'room:join', { code: kcode, nickname: 'Bo', token: k2.token });
check('kick: rejoining with the token is refused (KICKED)', !back.ok && back.error.code === 'KICKED', JSON.stringify(back.error ?? back.ok));
const peek = await ack(K4, 'room:peek', { code: kcode, token: k2.token });
check('kick: the invite link with that token says kicked', peek.status === 'kicked', peek.status);
const other = await ack(K4, 'room:join', { code: kcode, nickname: 'Ece' });
check('kick: others can still join and play on', other.ok && K1.last.players.length === 3);
K3.emit('room:ready', { ready: true }); K4.emit('room:ready', { ready: true }); await wait(150);
K1.emit('room:start'); await wait(200);
check('kick: the room still starts a round', K1.last.phase === 'countdown');
for (const s of [K1, K2, K3, K4]) s.disconnect();
done('lobby');
