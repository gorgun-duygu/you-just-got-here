# You Just Got Here! — instructions for Claude Code

## Project
A real-time, top-down 2D browser party game: 1 Host ("Auntie") vs 2–5 Guests trying to grab their coat and shoes and get out the door.

- **`PRD.md` (v0.3, repo root) is the source of truth.** Read it before working. It is gitignored on purpose: it stays local and is never committed, linked from the README or quoted in public docs.
- The current day's plan sets the scope: `docs/plans/DAY1.md`, and future plans go in the same folder (`docs/plans/DAY2.md`, `DAY3.md`, …). Build only the FRs of the current sprint day. Never build ahead into a later day.

## Architecture rules (non-negotiable, PRD §12.2)
1. **npm workspaces monorepo:** `client/` (Phaser 4 + React + TS, from `phaserjs/template-react-ts`), `server/` (Node + Socket.io, run with `tsx`), `shared/` (pure TS rules + types + constants, tested with Vitest).
2. **Server-authoritative:** clients send inputs only. The server runs the simulation at 20 Hz and broadcasts snapshots. **No game rules inside Phaser scenes.** Scenes only render server state and read input.
3. **All game positions are in metres.** Only the Phaser scene converts to pixels (`PX_PER_M` = 48, so 1 m = 48 px).
4. **No Phaser physics.** Movement and AABB collision live in `shared/` and are unit-tested.
5. **Event names come only from `shared/src/events.ts`.** Every tunable number comes only from `shared/src/constants.ts`. No magic numbers anywhere else.
6. **No analytics, no cookies, no tracking.** The template's `log.js` stays deleted (and so do its `node log.js` script parts).

Also from PRD §12.2:
- The server sends state (position, facing angle, anim state such as `walking`/`eating`/`frozen`), never sprite frames.
- Discrete game events (plate offered, door locked, …) are separate messages, not inferred from snapshots.
- Ranges and eye contact are geometry computed on the server, never screen-based.

## Map
- `shared/maps/house.json` is a Tiled JSON map (open/edit it in Tiled). 48 px tiles, **1 tile = 1 m**; no tilesets, object layers only.
- Object layers (names are read by code): `rooms`, `walls` (object type `wall` or `furniture`), `door` (1 rect), `host_spawn` (1 point), `guest_spawns`, `coat_spawns`, `shoe_spawns` (points; never in the hall).
- `loadMap()` in `shared/src/map.ts` converts it to metres (`HOUSE_MAP`); `shared/test/map.test.ts` checks spawns, the hall rule and that every spawn and the door are reachable. Run `npm test` after editing the map.

## Phaser 4, not Phaser 3
The client uses **Phaser 4**. Most examples online are for Phaser 3, and some APIs changed. Before using any Phaser API, check it against the Phaser 4 docs or the installed type definitions (`client/node_modules/phaser/types`). If you're unsure whether an API exists or behaves the same in Phaser 4, say so.

## Working style
- Work in small steps, one block at a time from the day plan. Stop when a block's "done when" check passes, so the user can run it before continuing.
- **At the end of each block, give a short summary (5–6 lines):** what was created, why, and anything the user should understand before the next block.
- Commit only when the user asks.

## Commands
- `npm install`: install all workspaces (run from the repo root)
- `npm test`: Vitest in `shared/`
- `npm run e2e`: socket-level end-to-end checks in `server/scripts/` (start `npm run dev:server` first, without `DEV_MIN_PLAYERS` or `DEV_ROUND_SECONDS`). The last one, `e2e-round.ts`, plays two rounds with 4 bots (a full round, then one the Host leaves) and takes about 1.5 minutes.
- `npm run typecheck`: `tsc` in every workspace
- `npm run dev:server`: game server with `tsx watch` on http://localhost:3001 (`GET /health` → `ok`)
- `npm run dev:client`: Vite dev server on http://localhost:8080 (no `log.js`, no telemetry)
- Env overrides: server `PORT`, `CLIENT_ORIGIN`; client `VITE_SERVER_URL`. Defaults live in `shared/src/constants.ts`.
- `npm run build`: builds the client to `client/dist/`; then `npm start` runs one process on `PORT` (default 3001) that serves the game page and Socket.io from the same origin, as in production.
- `npm run build:itch`: the itch.io upload, `release/you-just-got-here-itch.zip` (gitignored), talking to the Fly server. `npm run build:release` is the same check plus the normal build. Both stop while `client/src/legal/release-info.json` (`NAME`, `EMAIL`, `DATE`) has an empty value; `npm run build` only warns, and the pages say "coming soon".
- Solo/small testing: `DEV_MIN_PLAYERS` lowers the start minimum (1–3). PowerShell: `$env:DEV_MIN_PLAYERS=1; npm run dev:server`. `DEV_ROUND_SECONDS` shortens the round (default 180 s), e.g. `$env:DEV_ROUND_SECONDS=40`. Never set either in production.

## Deploy (Fly.io)
- `Dockerfile` (Node 22) builds every workspace and runs `npm start`; `fly.toml` runs it as **one** `shared-cpu-1x` machine in `fra`, `PORT=8080`, health check on `/health`, never auto-stopped.
- **Keep it to one machine.** Rooms live in memory; a second machine splits players into separate rooms. Never add autoscaling or a second region.
- `fly deploy` restarts the machine and ends every open room. The user runs every `fly` command; don't run them yourself.
- Never set `DEV_MIN_PLAYERS` or `DEV_ROUND_SECONDS` in `fly.toml`.
- In production the client connects to its own origin (`VITE_SERVER_URL` only overrides it). Create/join attempts are limited to 30 per minute per IP (`JOIN_RATE_MAX`, PRD §9.8), using Fly's `Fly-Client-IP` header; localhost is exempt so the e2e bots and dev tabs keep working.
