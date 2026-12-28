// End-to-end movement check (Block 8): spawns, 20 Hz snapshots, inputs, walls, rate limit.
// Needs the dev server running. Run: npm run e2e -w @yjgh/server
import { client, ack, wait, check, done, onSnapshot } from './e2e-util.mjs';

const cs = await Promise.all([client(), client(), client(), client()]);
const [A, ...rest] = cs;
const created = await ack(A, 'room:create', { nickname: 'Ana' });
const ids = [created.playerId];
for (const [i, s] of rest.entries()) {
  const r = await ack(s, 'room:join', { code: created.state.code, nickname: `P${i}` });
  ids.push(r.playerId);
  s.emit('room:ready', { ready: true });
}
// Round snapshots only: the walkable lobby (FR-37) sends its own (endsAt 0), and one of those
// can land just before the round starts. Every check below reads the round's.
const snaps = [];
onSnapshot(A, (s) => { if (s.endsAt > 0) snaps.push(s); });
await wait(150);
A.emit('room:start');
await wait(300);

// Input during the countdown is ignored.
A.emit('input', { seq: 1, moveX: 1, moveY: 0, actions: 0 });
// Wait for the round's first snapshot (after the 5 s countdown, COUNTDOWN_MS), then count 0.5 s of them.
for (const end = Date.now() + 8000; snaps.length === 0 && Date.now() < end; ) await wait(20);
check('phase is playing', A.last.phase === 'playing' && snaps.length > 0);
const n0 = snaps.length;
await wait(500);
check('snapshots arrive (~20 Hz)', snaps.length - n0 >= 7 && snaps.length - n0 <= 13, `${snaps.length - n0} in 0.5 s`);
const hostId = A.round.hostId;
const first = snaps[0];
check('snapshot has all 4 avatars', first?.avatars.length === 4);
const host = first.avatars.find((a) => a.id === hostId);
check('Host starts at the kitchen spawn (18, 4.5)', host?.x === 18 && host?.y === 4.5, JSON.stringify(host));
const guestPos = new Set(first.avatars.filter((a) => a.id !== hostId).map((a) => `${a.x},${a.y}`));
check('Guests start at 3 different spawns', guestPos.size === 3);
const meId = ids[0];
const me0 = snaps.at(-1).avatars.find((a) => a.id === meId);
check('countdown input was ignored (still idle at spawn)', me0.anim === 'idle' && me0.x === first.avatars.find((a) => a.id === meId).x);

// Walk west for 1 s.
A.emit('input', { seq: 2, moveX: -1, moveY: 0, actions: 0 });
await wait(1000);
A.emit('input', { seq: 3, moveX: 0, moveY: 0, actions: 0 });
await wait(200);
const me1 = snaps.at(-1).avatars.find((a) => a.id === meId);
const speed = meId === hostId ? 3.0 : 3.2;
const moved = me0.x - me1.x;
check('moved west while the key was held', moved > 0.5 && moved <= speed * 1.25 + 0.01, `moved ${moved.toFixed(2)} m`);
check('stopped and idle after zero input', me1.anim === 'idle' && Math.abs(me1.facing - Math.PI) < 0.01);
A.emit('input', { seq: 2, moveX: 1, moveY: 0, actions: 0 }); // stale seq
await wait(300);
check('stale seq is ignored (did not move)', snaps.at(-1).avatars.find((a) => a.id === meId).x === me1.x);

// Walk west for a long time: must stop at a wall, never pass x < 0.35 (half the avatar).
A.emit('input', { seq: 10, moveX: -1, moveY: 0, actions: 0 });
await wait(2500);
const me2 = snaps.at(-1).avatars.find((a) => a.id === meId);
const prev = snaps.at(-5).avatars.find((a) => a.id === meId);
check('blocked by a wall: still walking west but x no longer changes', me2.anim === 'walking' && me2.x === prev.x && me2.x >= 0.35, `x=${me2.x}`);

const tickBefore = snaps.at(-1).tick;
// Flood: 200 inputs at once; only ~30 are accepted, the rest dropped (server stays fine).
for (let i = 0; i < 200; i++) A.emit('input', { seq: 100 + i, moveX: i % 2 ? 1 : -1, moveY: 0, actions: 0 });
A.emit('input', { seq: 1000, moveX: 0, moveY: 1, actions: 0 }); // also dropped: over the limit
await wait(400);
check('server keeps ticking after an input flood', snaps.at(-1).tick > tickBefore);
const last = snaps.at(-1).avatars.find((a) => a.id === meId);
check('flood input above 30/s was dropped (no south move)', Math.abs(last.facing - Math.PI / 2) > 0.01, JSON.stringify(last));

for (const s of cs) s.disconnect();
done('move');
