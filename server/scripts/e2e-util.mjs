// Tiny helpers for the e2e scripts: fake players over real sockets against the dev server.
// Run with tsx (it imports the shared TypeScript).
import { io } from 'socket.io-client';
import { C2S, PROTOCOL_VERSION, S2C, decodingListener } from '@yjgh/shared';

const URL = process.env.E2E_URL ?? 'http://localhost:3001';
let failures = 0;

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
  if (!cond) failures++;
}

/** Connected socket that records the latest room:state, the phase history, round:start and errors. */
export function client() {
  const s = io(URL, { transports: ['websocket'], forceNew: true, auth: { v: PROTOCOL_VERSION } });
  s.last = null;
  s.round = null;
  s.phases = [];
  s.errors = [];
  s.on('room:state', (st) => {
    s.last = st;
    if (s.phases.at(-1) !== st.phase) s.phases.push(st.phase);
  });
  s.on('round:start', (m) => { s.round = m; });
  s.on('error', (e) => s.errors.push(e));
  return new Promise((resolve, reject) => {
    s.on('connect', () => resolve(s));
    s.on('connect_error', (e) => reject(new Error(`Cannot reach ${URL} — is the dev server running? (${e.message})`)));
  });
}

/** Whole snapshots on this socket (the wire sends changes; shared/src/wire.ts). */
export function onSnapshot(s, fn) {
  s.on(S2C.Snapshot, decodingListener(fn, () => s.emit(C2S.SnapshotResync)));
}

export const ack = (s, ev, payload) => s.timeout(3000).emitWithAck(ev, payload);

export function done(name) {
  console.log(failures ? `\n[${name}] ${failures} FAILED\n` : `\n[${name}] ALL PASSED\n`);
  if (failures) process.exitCode = 1;
}
