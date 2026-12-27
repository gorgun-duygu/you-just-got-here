// Which browser pages may talk to the game server (CORS and the Socket.io handshake). Exact origins
// only, never "*" or a suffix: the game's own address, the dev client, and itch.io's game frame.

/**
 * `origin` is the request's Origin header (absent for non-browser clients such as the e2e bots),
 * `host` its Host header. Same-origin pages (the server serving the built client) always pass.
 */
export function isAllowedOrigin(origin: string | undefined, host: string | undefined, allowed: readonly string[]): boolean {
  if (origin === undefined) return true; // not a browser page: no cross-site risk
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  if (host && url.host.toLowerCase() === host.toLowerCase()) return true;
  return allowed.some((a) => a.toLowerCase() === url.origin.toLowerCase());
}
