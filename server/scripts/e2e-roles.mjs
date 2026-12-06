// End-to-end roles check (Block 5, FR-04). Needs the dev server running.
// Run: npm run e2e -w @yjgh/server
import { client, ack, wait, check, done } from './e2e-util.mjs';

async function startRoom() {
  const cs = await Promise.all([client(), client(), client(), client()]);
  const [A, ...rest] = cs;
  const created = await ack(A, 'room:create', { nickname: 'Ana' });
  const ids = [created.playerId];
  for (const [i, s] of rest.entries()) {
    const r = await ack(s, 'room:join', { code: created.state.code, nickname: `P${i}` });
    ids.push(r.playerId);
    s.emit('room:ready', { ready: true });
  }
  await wait(150);
  A.emit('room:start');
  await wait(300);
  return { cs, ids };
}

const { cs, ids } = await startRoom();
check('everyone gets round:start', cs.every((s) => s.round));
const hostId = cs[0].round.hostId;
check('same hostId for all', cs.every((s) => s.round.hostId === hostId));
check('host is one of the players', ids.includes(hostId));
const hosts = ids.filter((id) => id === hostId).length;
check('exactly 1 HOST, 3 GUESTS', hosts === 1 && ids.length - hosts === 3);
check('round 1, countdown 3000 ms', cs[0].round.roundNo === 1 && cs[0].round.countdownMs === 3000);
check('phase is countdown, hostId in room:state', cs[0].last.phase === 'countdown' && cs[0].last.hostId === hostId);

await wait(3000);
check('phase -> playing after ~3 s', cs.every((s) => s.last.phase === 'playing'));
check('sequence lobby > countdown > playing', cs[0].phases.join('>') === 'lobby>countdown>playing', cs[0].phases.join('>'));
for (const s of cs) s.disconnect();

// The Host is random: start 8 rooms and see which join slot became Host.
const slots = new Set();
for (let i = 0; i < 8; i++) {
  const r = await startRoom();
  slots.add(r.ids.indexOf(r.cs[0].round.hostId));
  for (const s of r.cs) s.disconnect();
}
check('host varies across rooms', slots.size > 1, `slots=${[...slots].join(',')}`);

done('roles');
