import { describe, expect, it } from 'vitest';
import {
  VOICE_CANDIDATE_MAX_CHARS,
  VOICE_MAX_PEERS,
  VOICE_SDP_MAX_CHARS,
  VOICE_STUN_URLS,
  iceServers,
  offersTo,
  sanitizeVoiceSignal,
  voicePlan,
} from '../src';

const p = (id: string, connected = true) => ({ id, connected });

describe('voicePlan', () => {
  it('opens a connection to every other connected player', () => {
    expect(voicePlan('a', [p('a'), p('b'), p('c')], [])).toEqual({ open: ['b', 'c'], close: [] });
  });
  it('keeps the ones it has, closes players who left or are reconnecting', () => {
    expect(voicePlan('a', [p('a'), p('b'), p('c', false)], ['b', 'c', 'gone'])).toEqual({ open: [], close: ['c', 'gone'] });
  });
  it('never connects to itself, and stops at VOICE_MAX_PEERS', () => {
    const players = ['me', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((id) => p(id));
    const plan = voicePlan('me', players, []);
    expect(plan.open).toHaveLength(VOICE_MAX_PEERS);
    expect(plan.open).not.toContain('me');
  });
});

describe('offersTo', () => {
  it('exactly one side of a pair calls', () => {
    expect(offersTo('a', 'b')).toBe(true);
    expect(offersTo('b', 'a')).toBe(false);
  });
});

describe('sanitizeVoiceSignal', () => {
  const cand = { candidate: 'candidate:1 1 udp 1 1.2.3.4 5 typ host', sdpMid: '0', sdpMLineIndex: 0, usernameFragment: 'u' };

  it('passes an offer or an answer through, known fields only', () => {
    expect(sanitizeVoiceSignal({ to: 'b', description: { type: 'offer', sdp: 'v=0', extra: 1 }, junk: true }))
      .toEqual({ to: 'b', description: { type: 'offer', sdp: 'v=0' } });
    expect(sanitizeVoiceSignal({ to: 'b', description: { type: 'answer', sdp: 'v=0' } })?.description?.type).toBe('answer');
  });
  it('passes a candidate through, including the empty end-of-candidates marker', () => {
    expect(sanitizeVoiceSignal({ to: 'b', candidate: cand })).toEqual({ to: 'b', candidate: cand });
    expect(sanitizeVoiceSignal({ to: 'b', candidate: { candidate: '', sdpMid: null, sdpMLineIndex: null } }))
      .toEqual({ to: 'b', candidate: { candidate: '', sdpMid: null, sdpMLineIndex: null, usernameFragment: null } });
  });
  it('refuses anything else', () => {
    expect(sanitizeVoiceSignal(null)).toBeNull();
    expect(sanitizeVoiceSignal({ description: { type: 'offer', sdp: 'v=0' } })).toBeNull(); // no target
    expect(sanitizeVoiceSignal({ to: 'b' })).toBeNull(); // nothing to send
    expect(sanitizeVoiceSignal({ to: 'b', description: { type: 'pranswer', sdp: 'v=0' } })).toBeNull();
    expect(sanitizeVoiceSignal({ to: 'b', description: { type: 'offer', sdp: 'x'.repeat(VOICE_SDP_MAX_CHARS + 1) } })).toBeNull();
    expect(sanitizeVoiceSignal({ to: 'b', candidate: { ...cand, candidate: 'x'.repeat(VOICE_CANDIDATE_MAX_CHARS + 1) } })).toBeNull();
    expect(sanitizeVoiceSignal({ to: 'b', candidate: { ...cand, sdpMLineIndex: -1 } })).toBeNull();
    expect(sanitizeVoiceSignal({ to: 'b', description: { type: 'offer', sdp: 'v=0' }, candidate: cand })).toBeNull();
  });
});

describe('iceServers', () => {
  it('is STUN only without TURN settings', () => {
    expect(iceServers({})).toEqual([{ urls: [...VOICE_STUN_URLS] }]);
  });
  it('adds TURN only when all three values are set', () => {
    expect(iceServers({ TURN_URLS: 'turn:x:80', TURN_USERNAME: 'u' })).toHaveLength(1);
    expect(iceServers({ TURN_URLS: 'turn:x:80, turns:x:443 ', TURN_USERNAME: 'u', TURN_CREDENTIAL: 'c' })[1])
      .toEqual({ urls: ['turn:x:80', 'turns:x:443'], username: 'u', credential: 'c' });
  });
  it('takes several TURN URLs (UDP, TCP, TLS on 443) as one server entry; spaces and empty items dropped', () => {
    const env = {
      TURN_URLS: ' turn:turn.example.com:3478?transport=udp ,turn:turn.example.com:3478?transport=tcp,, turns:turn.example.com:443?transport=tcp ',
      TURN_USERNAME: 'user',
      TURN_CREDENTIAL: 'secret',
    };
    expect(iceServers(env)).toEqual([
      { urls: [...VOICE_STUN_URLS] },
      {
        urls: [
          'turn:turn.example.com:3478?transport=udp',
          'turn:turn.example.com:3478?transport=tcp',
          'turns:turn.example.com:443?transport=tcp',
        ],
        username: 'user',
        credential: 'secret',
      },
    ]);
  });
});
