# You Just Got Here!

A real-time browser party game where one over-hospitable Auntie keeps feeding everyone, and 2–5 guests try to grab their coat and shoes and get out the door.

![A round in progress on Day 2: the Auntie offers a plate while Guests hunt for their coats](docs/images/day2.png)

## How it plays

- One player is the Host, the Auntie, and everyone else is a Guest. The Host role rotates every round.
- Guests search the house for their own coat and shoes, then head for the front door to say goodbye.
- The Auntie offers plates of food. You can't just say no: you have to say "No, thank you!" three times, fast. Miss, and you eat it and slow down.
- The Auntie has a few more tricks to keep everyone from leaving, and Guests can help each other out.
- Rounds last 3 minutes. The Guests win if they get out; the Auntie wins if they don't.

## Status

Day 2 of a short build sprint is done. A whole round can be played from start to finish:

- a lobby with 4-letter room codes, and Host and Guest roles
- server-authoritative movement with wall collision on the house map
- coats and shoes to find, and a front door to say goodbye at
- a 3-minute round timer, and the win rule: most Guests out, or time runs out
- the Auntie's plates, and the "No, thank you!" ×3 refusal
- fullness: every plate eaten makes you rounder and slower, until you digest it
- a HUD and speech bubbles
- a results screen, "One more round!", and a Host that rotates every round

Next up is Day 3: the Auntie's tea and stare, Guests helping each other, reconnects, and going online.

## Tech

Phaser 4, React 19, TypeScript and Vite on the client; Node, Express and Socket.io on the server; Vitest for tests. It's all one npm workspaces monorepo.

The server is authoritative. Clients only send their key presses, and the server runs the game at 20 ticks a second and sends everyone the same picture. That keeps the game fair and hard to cheat.

## Run it locally

You need Node 22 or newer.

```sh
npm install
npm run dev:server   # game server on http://localhost:3001
npm run dev:client   # in a second terminal
```

Then open http://localhost:8080. Create a room in one tab and join it from others with the room code.

A round needs 3 players (1 Host + 2 Guests); it plays best with 4–6. To test with fewer, lower the minimum when you start the server:

```powershell
# PowerShell
$env:DEV_MIN_PLAYERS=1; npm run dev:server
```

```sh
# bash
DEV_MIN_PLAYERS=1 npm run dev:server
```

### One URL, like production

```sh
npm run build   # builds the client to client/dist
npm start       # one process: the game page and the server on http://localhost:3001
```

The server listens on `PORT` (default 3001). Without a build it serves only the game server, and you use `npm run dev:client` instead.

## Deploy

The game runs on [Fly.io](https://fly.io) as one small machine in Frankfurt, built from the `Dockerfile` with the settings in `fly.toml`. Live URL: *(added after the first deploy)*.

```sh
fly deploy      # build the image and roll it out
fly status      # should list exactly 1 machine
fly logs        # server log
```

- **One machine only.** Rooms live in the server's memory, so a second machine would split players into separate sets of rooms. If `fly status` ever shows 2, run `fly scale count 1`.
- **A deploy ends every open room** (the machine restarts). Deploy when nobody is playing.
- No `DEV_*` variables in production: rounds need 3 players and last 180 s.

## Tests

```sh
npm test            # unit tests for the shared game rules (Vitest)
npm run typecheck   # TypeScript in every workspace
npm run e2e         # socket-level checks; start npm run dev:server first
```

## Project structure

- `client/`: the browser game. React handles the menus and Phaser draws the house.
- `server/`: the Node + Socket.io game server that runs rooms and the simulation.
- `shared/`: game rules, types, constants and the map, used by both sides and unit-tested.
- `docs/plans/`: the day-by-day build plans.

Built with AI pair-programming (Claude Code); the rules it works by are in [CLAUDE.md](CLAUDE.md).

---

© 2026 Duygu Görgün. All rights reserved.

The client is based on the Phaser React TypeScript template (MIT, see [client/LICENSE](client/LICENSE)).
