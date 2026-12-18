// FR-16 voice signalling over sockets: the server relays offers/answers/candidates only between two
// players of the same room, unchanged, with the sender's id, and hands out ICE servers.
// Run: npm run e2e (needs `npm run dev:server`).
import { ack, check, client, done, wait } from './e2e-util.mjs';

const a = await client();
const b = await client();
const c = await client();
const outsider = await client();

const iceBefore = await outsider.timeout(3000).emitWithAck('voice:ice');
check('outside a room: ICE servers are STUN only', iceBefore.iceServers.length === 1 && String(iceBefore.iceServers[0].urls).startsWith('stun:'),
  JSON.stringify(iceBefore));

const ra = await ack(a, 'room:create', { nickname: 'Ana' });
const rb = await ack(b, 'room:join', { code: ra.state.code, nickname: 'Bo' });
const rc = await ack(c, 'room:create', { nickname: 'Cem' }); // a different room
const got = { a: [], b: [], c: [] };
a.on('voice:signal', (m) => got.a.push(m));
b.on('voice:signal', (m) => got.b.push(m));
c.on('voice:signal', (m) => got.c.push(m));

const ice = await a.timeout(3000).emitWithAck('voice:ice');
check('in a room: ICE servers include STUN', ice.iceServers.some((s) => [s.urls].flat().some((u) => u.startsWith('stun:'))));

const offer = { type: 'offer', sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n' };
a.emit('voice:signal', { to: rb.playerId, description: offer, extra: 'dropped' });
const cand = { candidate: 'candidate:1 1 udp 2122260223 10.0.0.1 50000 typ host', sdpMid: '0', sdpMLineIndex: 0, usernameFragment: 'abc' };
b.emit('voice:signal', { to: ra.playerId, candidate: cand });
a.emit('voice:signal', { to: rc.playerId, description: offer }); // other room: never delivered
a.emit('voice:signal', { to: ra.playerId, description: offer }); // to myself: never delivered
a.emit('voice:signal', { to: rb.playerId, description: { type: 'nonsense', sdp: 'x' } }); // invalid
outsider.emit('voice:signal', { to: rb.playerId, description: offer }); // not in a room
await wait(400);

check('B gets A\'s offer, unchanged, from A, nothing extra',
  got.b.length === 1 && got.b[0].from === ra.playerId && JSON.stringify(got.b[0].description) === JSON.stringify(offer)
    && got.b[0].extra === undefined && got.b[0].to === undefined, JSON.stringify(got.b));
check('A gets B\'s ICE candidate, from B', got.a.length === 1 && got.a[0].from === rb.playerId
  && JSON.stringify(got.a[0].candidate) === JSON.stringify(cand), JSON.stringify(got.a));
check('a player in another room never gets it', got.c.length === 0);
check('nothing to myself, nothing invalid, nothing from outside a room', got.a.length === 1 && got.b.length === 1);

for (const s of [a, b, c, outsider]) s.disconnect();
done('voice');
