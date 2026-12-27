// Which pages may open a connection to the game server: exact origins, never a lookalike.
import { describe, expect, it } from 'vitest';
import { EXTRA_ALLOWED_ORIGINS, PUBLIC_GAME_URL } from '../src/constants';
import { isAllowedOrigin } from '../src/origins';

const allowed = ['http://localhost:8080', new URL(PUBLIC_GAME_URL).origin, ...EXTRA_ALLOWED_ORIGINS];
const ok = (origin: string | undefined, host = 'you-just-got-here.fly.dev') => isAllowedOrigin(origin, host, allowed);

describe('allowed origins', () => {
  it('lets in the game itself, the dev client and the itch.io frame', () => {
    expect(ok('https://you-just-got-here.fly.dev')).toBe(true);
    expect(ok('http://localhost:8080', 'localhost:3001')).toBe(true);
    expect(ok('https://html-classic.itch.zone')).toBe(true);
    expect(ok('http://localhost:3001', 'localhost:3001')).toBe(true); // npm start: same origin
  });

  it('lets in clients that send no Origin (not a browser page)', () => {
    expect(ok(undefined)).toBe(true);
  });

  it('turns away lookalikes and other sites', () => {
    for (const o of [
      'https://evil.example',
      'https://html-classic.itch.zone.evil.example',
      'https://evilhtml-classic.itch.zone',
      'https://sub.html-classic.itch.zone',
      'http://html-classic.itch.zone',
      'https://you-just-got-here.fly.dev.evil.example',
      'null',
      'file://',
    ]) expect(ok(o), o).toBe(false);
  });
});
