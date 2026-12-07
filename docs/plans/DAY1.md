# You Just Got Here! — Day 1 plan

Planned: 22 Nov 2026 · Built: 5–7 Dec 2026 · @duygu

Day 1 of the 3–4 day build sprint (PRD v0.3, §15): "Move together" — FR-01 to FR-05.

## Goal & exit criteria

By the end of today, 4 browser tabs can join one room by code and walk around the house together, with walls that block them. No plates, no doors, no voice yet — just the skeleton everything else hangs on.

**Done when all of these are true:**

- [ ] Tab 1 creates a room and gets a 4-letter code; tabs 2–4 join with it and appear in the lobby within 1 s.
- [ ] The creator presses Start (4 players, all Ready) → everyone sees a role card (1 Host, 3 Guests) and then the map.
- [ ] Each tab moves its own avatar with WASD/arrows; the other 3 move smoothly (no visible teleporting) in every tab.
- [ ] Nobody can walk through a wall or furniture box.
- [ ] `npm test` passes the movement/collision tests in `shared/`.
- [ ] Everything is committed and pushed.

**Time:** about 8 focused hours, in 10 blocks. Times are a guide, not a contract — the order matters more than the minutes.

## Before you start (15 min)

- [ ] **Node.js LTS** installed (`node -v`), plus git and VS Code.
- [ ] **Tiled** map editor installed (mapeditor.org) — only needed from block 5.
- [ ] A new **GitHub repo** named `you-just-got-here` (private is fine for now).
- [ ] **PRD.md** (v0.3) copied into the repo root — Claude Code reads it from there.
- [ ] Optional for streaming: OBS scene ready, a short "Day 1: making the house walkable" title.

Two facts about the official template that shape today's steps:

- The Phaser React + TypeScript template (`phaserjs/template-react-ts`) now ships with **Phaser 4**, React 19, Vite 6 and TypeScript 5.7; its dev server runs on **http://localhost:8080**.
- Its `npm run dev` also runs `log.js`, which sends anonymous usage data to Phaser. Use **`npm run dev-nolog`** instead (or delete `log.js` and the two `node log.js` parts of the scripts) — it fits our zero-data privacy stance.

## Blocks

One scale decision up front: **1 metre = 48 px**. The 20 × 14 m house is then 960 × 672 px and fits the template's 1024 × 768 canvas without zooming. Game logic only ever uses metres (PRD §12.2); pixels exist only in the Phaser scene.

### Block 1 — Monorepo skeleton (45 min)

- [ ] Root `package.json` with npm workspaces `client`, `server`, `shared`; a `tsconfig.base.json`; `.gitignore`.
- [ ] `shared/` package (e.g. `@yjgh/shared`) whose entry is `src/index.ts`, exporting:
  - [ ] `constants.ts` — `TICK_HZ = 20`, `INPUT_MAX_HZ = 30`, `GUEST_SPEED = 3.2`, `HOST_SPEED = 3.0`, `AVATAR_SIZE = 0.7`, `PX_PER_M = 48`, `MIN_PLAYERS = 4`, `MAX_PLAYERS = 6`, `ROOM_CODE_ALPHABET` (A–Z without I and O).
  - [ ] `types.ts` — `Vec2`, `Role`, `Phase`, `PlayerInfo`, `RoomState`, `InputMsg`, `Snapshot`.
  - [ ] `events.ts` — event-name constants from PRD §12.5, so client and server never typo an event.
- [ ] Vitest set up in `shared/`.

**Done when:** `npm install` at the root works and a constant from `shared` can be imported in both client and server.

### Block 2 — Client from the template (30 min)

- [ ] `npx degit phaserjs/template-react-ts client`
- [ ] Delete `log.js` and the `node log.js … &` parts of the scripts; delete the `MainMenu` and `GameOver` scenes and the demo assets.
- [ ] Keep `Boot` → `Preloader` → `Game`; leave `Game` as an empty scene for now.
- [ ] Add `socket.io-client` and the `shared` workspace dependency.

**Done when:** `npm run dev` in `client/` shows an empty Game scene on localhost:8080 with no console errors.

### Block 3 — Server (30 min)

- [ ] `server/` with Express + Socket.io, run in dev with `tsx watch`.
- [ ] Port 3001; CORS allows `http://localhost:8080`; `GET /health` returns `ok`.
- [ ] Client opens one socket on load and logs its id.

**Done when:** the browser console prints a socket id and the server logs the connection.

### Block 4 — Rooms & lobby: FR-01 to FR-03 (75 min)

Server:

- [ ] In-memory `RoomStore` (a `Map` keyed by code). Code = 4 letters from `ROOM_CODE_ALPHABET`, retried on collision; joining is case-insensitive.
- [ ] Nickname: trimmed, 2–16 characters, HTML stripped; a duplicate gets a number suffix (`Ali2`).
- [ ] Events `room:create`, `room:join`, `room:ready`, `room:start`; the server broadcasts `room:state` after every change.
- [ ] Errors: room not found, room full (6), round in progress.
- [ ] When the creator leaves, creator passes to the next player in join order; an empty room is deleted after 5 min.
- [ ] Start is accepted only with 4–6 players and everyone except the creator Ready; `DEV_MIN_PLAYERS` env var lowers the minimum for solo testing.

Client (React, no Phaser yet):

- [ ] **Home:** nickname field, Create room, Join with code.
- [ ] **Lobby:** big room code + copy button, player list with colour dots, Ready toggle, Start (creator only) disabled with "Need at least 4 players (1 Host + 3 Guests)".

**Done when:** 4 tabs sit in the same lobby, Ready states sync, and Start only unlocks when the rule is met.

### Block 5 — Roles: FR-04 (20 min)

- [ ] On the first Start, pick the Host at random; store `hostOrder` (join order) for later rotation.
- [ ] Emit `round:start` with `hostId`; React shows a 3 s role card ("You are the HOST — keep them here!" / "You are a GUEST — find your coat and shoes and get out!"), then mounts the Phaser game.

**Done when:** exactly one tab says HOST, the other three say GUEST, and all four switch to the game view.

### Block 6 — House map v0 in Tiled (45 min)

- [ ] New map: 20 × 14 tiles, tile size 48 px (so 1 tile = 1 m). No tileset needed today — floors are drawn as plain shapes.
- [ ] Object layers: `walls` (rectangles for walls and furniture), `host_spawn` (1 point, kitchen), `guest_spawns` (5 points), `coat_spawns` and `shoe_spawns` (a few points each, never in the hall), `door` (1 rectangle). Place all of them now even though items and the door are used tomorrow.
- [ ] Rooms from PRD §9.3: entrance hall, living room, kitchen, bedroom, bathroom/corridor.
- [ ] Export as JSON to `shared/maps/house.json`; write `loadMap()` in `shared` that turns pixels into metres and returns `{ walls, hostSpawn, guestSpawns, coatSpawns, shoeSpawns, door }`.
- [ ] One test: `loadMap()` finds 1 host spawn, 5 guest spawns and at least one wall.

**Done when:** the test passes. If Tiled fights you for more than 20 minutes, write `house.json` by hand in the same shape and move on.

### Block 7 — Movement & collision in `shared`: FR-05 (60 min)

- [ ] `stepMovement(avatar, input, dt, walls)`: normalise the input vector, apply role speed, move on X and resolve against wall boxes, then the same on Y (this gives sliding along walls for free).
- [ ] Avatar = 0.7 × 0.7 m box for collision; facing = angle of the last non-zero input.
- [ ] Vitest cases:
  - [ ] A Guest moves 3.2 m in 1 s; the Host 3.0 m.
  - [ ] Diagonal speed equals straight speed.
  - [ ] Running into a wall stops at its edge, never inside it.
  - [ ] Moving diagonally into a wall slides along it.
  - [ ] Facing updates with input and stays put when input is zero.

**Done when:** `npm test` is green.

### Block 8 — Server tick & inputs (60 min)

- [ ] On `round:start`, place the Host at `hostSpawn` and Guests at `guestSpawns`.
- [ ] Tick every 50 ms (20 Hz): apply each player's latest input with `stepMovement`, then broadcast a `snapshot` `{ tick, t, avatars: [{ id, x, y, facing, anim }] }`.
- [ ] Input handling: clamp the vector to length 1, drop inputs above 30/s, ignore inputs outside the Playing phase.
- [ ] Client: read keys every frame; send `input` only when it changes, and never more than 30/s.

**Done when:** the server log shows positions changing as you press keys in one tab.

### Block 9 — Draw it in Phaser, with interpolation (60 min)

- [ ] `Game` scene draws `walls` as rounded rectangles in muted tones (the start of the FR-28 look).
- [ ] Avatars: a circle in the player's colour, their initial in the middle, a small "nose" showing facing; the Host slightly larger.
- [ ] Keep a buffer of recent snapshots; render at *now − 100 ms*, interpolating position and facing (shortest-angle) between the two snapshots around that time.
- [ ] Your own avatar is drawn from snapshots too (no prediction yet — that's FR-23).

**Done when:** in 4 tabs, all avatars move smoothly. Try Chrome DevTools → Network → "Fast 4G": movement should still look smooth, just a bit delayed.

### Block 10 — Wrap up (20 min)

- [ ] Run through the exit checklist at the top.
- [ ] Commit and push; tag `day-1`.
- [ ] Write tomorrow's first task in the README ("Day 2: items + door, FR-06/07").

**Total:** about 7 h 40 min of blocks + the 15-minute setup.

## Kickoff prompt for Claude Code

Paste this at the start of the session (with PRD.md and this plan in the repo). Then work block by block: ask for one block, run it, check its "done when", commit, move on.

```text
We're building "You Just Got Here!", a real-time top-down 2D browser party game.
Read PRD.md first (v0.3) — it is the source of truth. Today is Day 1 of the build
sprint: FR-01 to FR-05 only (rooms, lobby, roles, movement, collision, snapshots).

Non-negotiable architecture rules (PRD §12.2):
- npm workspaces monorepo: client/ (Phaser 4 + React + TS, from phaserjs/template-react-ts),
  server/ (Node + Socket.io, run with tsx), shared/ (pure TS rules + types + constants, Vitest).
- Server-authoritative: clients send inputs only; the server runs the simulation at 20 Hz
  and broadcasts snapshots. No game rules inside Phaser scenes.
- All game positions are in metres. Only the Phaser scene converts to pixels (1 m = 48 px).
- Don't use Phaser physics. Movement + AABB collision live in shared/ and are unit-tested.
- Event names come from shared/src/events.ts; all tunable numbers from shared/src/constants.ts.
- No analytics, no cookies; remove the template's log.js.

Work in small steps. Start with Block 1 of DAY1.md (monorepo skeleton) and stop when its
"done when" check passes, so I can run it before we continue. Don't build anything from
Day 2 (items, door, plates) yet.
```

## If day 1 runs late

Day 1 is the foundation, so don't cut it — shrink it:

- **Lobby looks rough?** Fine. Plain buttons and a list are enough today; styling belongs to FR-28 on day 4.
- **Tiled slowing you down?** Hand-write `house.json` (Block 6 fallback). The map can be redrawn any time because both sides read the same file.
- **Interpolation buggy?** Ship it with plain "jump to latest snapshot" today and fix interpolation first thing on day 2 — but note it in the README so it isn't forgotten.
- **Room cleanup and creator hand-over** can slip to day 2; they don't block the exit test.

If blocks 1–8 are done and only block 9's polish is missing, day 1 still counts as done. The 5-day cap stays: anything that slips today eats into day 5's buffer, not a 6th day.
