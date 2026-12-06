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
check('minPlayers is 4', A.last.minPlayers === 4, '(run the server without DEV_MIN_PLAYERS)');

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

for (const s of [B, C, D, E, F, G]) s.disconnect();
done('lobby');
