# You Just Got Here! — Day 3 plan

Planned: 8 Dec 2026 · Built: —

Day 3 of the 3–4 day build sprint (PRD v0.4, §15): "Abilities, teamwork, online" — FR-12, FR-13, FR-19, FR-17, deploy, and the first online playtest.

## Goal & exit criteria

Today the Host gets the rest of her tricks, the Guests get a way to help each other, the game survives a dropped connection, and it goes online at a real URL — ending with the first playtest with friends. Voice, telemetry, the game-feel pass and the window-fitting layout are Day 4.

**Done when all of these are true:**

- [ ] Q (tea) locks the door for 8 s; R (stare) freezes Guests who meet the Host's eyes; F (compliment) flatters the Host and can rescue a friend from a plate. All three have HUD cooldowns and bubbles.
- [ ] Closing a tab and reopening it within 30 s puts the player back where they were; longer absences are handled by FR-17's rules.
- [ ] The game runs at a public https URL from one server; two people on different networks (e.g. one on phone hotspot) can play a round together.
- [ ] A first online playtest with 4 players, at least 5 rounds, every player Host at least once — with notes written down.
- [ ] `npm test`, `npm run typecheck` and `npm run e2e` pass; committed, pushed, tagged `day-3`.

**Time:** about 7.5 hours of building plus the playtest (\~1–1.5 h). Book the playtest for the evening and build towards it.

## Before you start (15 min)

- [ ] Replace your local `PRD.md` with **v0.4** (it stays gitignored).
- [ ] Export this doc as Markdown to **`docs/plans/DAY3.md`** and commit it: `git commit -m "docs: day 3 plan"`.
- [ ] **Book the playtest.** 3 friends + you, on computers (phones aren't supported yet), for the evening, \~1–1.5 h. Voice chat arrives on Day 4, so use a WhatsApp or phone group call for this one.
- [ ] **Fly.io account.** Sign up at fly.io and install `flyctl`. Fly asks for a payment card; the PRD's estimate is about $2 a month for one small machine — check the current pricing when you sign up. Do this early: account checks can take a while.
- [ ] Optional: start OBS recording for the playtest — the funniest moments become itch GIFs.

**Notes carried over from Day 2:**

- Plates rescued by a compliment count as neither eaten nor refused, so offers get their own counter (PRD v0.4, FR-19 "Stats").
- FR-17's "fewer than 2 Guests → void" rule would break your 2-tab tests: it must respect `DEV_MIN_PLAYERS`.
- The join rate limit (10 tries a minute per IP, §9.8) was saved for deploy day — it's in Block 5.

## Blocks 1–3: the rest of the abilities

### Block 1 — "I just brewed tea!": FR-12 (45 min)

- [ ] Host presses Q anywhere → `door.lockedUntil = now + 8 s` (the hook from Day 2), cooldown 30 s.
- [ ] A locked door blocks and resets any goodbye (already wired) and shows "…but the tea!" to a Guest pressing E there.
- [ ] `ev:teaBrewed` to everyone; a teapot icon with steam over the door while locked; the Host's "I just brewed tea!" bubble.
- [ ] HUD: Q gets a real cooldown ring (no longer "soon").
- [ ] Tests: lock length, cooldown, goodbye reset, escape blocked while locked.

**Done when:** the Guest is mid-goodbye, the Host presses Q from the kitchen, and the goodbye resets with the teapot over the door.

### Block 2 — "You just got here!" stare: FR-13 (60 min)

- [ ] Host presses R → every Guest in **mutual eye contact** is frozen for 2.5 s; cooldown 12 s.
- [ ] Mutual eye contact, on the server: distance ≤ 7 m, the Guest faces the Host within ±45°, the Host faces the Guest within ±45°, and the line between them crosses no wall or furniture box (segment–box test in `shared/`).
- [ ] Frozen (`frozenUntil`, the Day 2 hook): can't move, pick up, refuse or compliment; can't be offered a plate. Stare resolves before a plate in the same tick.
- [ ] `ev:stare` with the frozen Guests; "You just got here!" bubble; frozen Guests get a visible frozen look (e.g. pale outline).
- [ ] HUD: R cooldown ring.
- [ ] Tests: each eye-contact condition on its own (too far, Guest looking away, Host looking away, wall in between), several Guests frozen at once.

**Done when:** facing each other across the living room freezes the Guest; turning away first means the stare misses.

### Block 3 — Compliment & rescue: FR-19 (60 min)

- [ ] Guest holds F for 1.0 s within 2.0 m of the Host, facing her (±60°), not rooted or frozen, cooldown ready (20 s, the `complimentReadyAt` hook) → the Host is **Flattered** for 2.5 s: no abilities, 50% speed.
- [ ] If the Host has a plate offer open on another Guest, the compliment cancels it: a **rescue**, no fullness, the rescued Guest gets the usual 3 s immunity.
- [ ] A plate or a stare on the complimenting Guest cancels the hold. After a Flattered state the Host is immune to compliments for 6 s.
- [ ] **Stats:** count offers on their own, plus rescues per Guest; rescued plates are neither eaten nor refused. Add a "Rescues" column to the results table and a fun stat ("Best friend: Maya — 2 rescues").
- [ ] Bubbles: "This is delicious — can I have the recipe?" and the Host's flattered reaction. HUD: F cooldown for Guests, a "Flattered!" banner for the Host.
- [ ] Tests: range, facing, hold time, cancel by plate/stare, rescue, the 6 s immunity, the stats arithmetic (offers = eaten + refused + rescued).

**Done when:** with 3 tabs, Guest A is plated, Guest B compliments the Host in time, and A walks away free.

## Blocks 4–6: surviving the real internet

### Block 4 — Disconnects & reconnect: FR-17 (60 min)

- [ ] A random session token per player, kept in `sessionStorage`; `room:join` accepts it. Reconnecting with it within 30 s gives back the same player id, role, position and items.
- [ ] While a Guest is away, their avatar freezes with a "reconnecting…" tag. After 30 s they're removed and the majority is recalculated from the remaining Guests (minimum 1 needed).
- [ ] Host away more than 15 s → round voided ("The Host left — no winner") → results screen. Fewer than 2 Guests left → void too, **but** only when the room started with 2+ Guests, so 2-tab tests with `DEV_MIN_PLAYERS=2` still work.
- [ ] AFK: no input for 60 s → "Still there?" prompt; 90 s → treated as disconnected. (First thing to cut if the block runs long.)
- [ ] Client: a "Reconnecting…" overlay with a countdown; Socket.io's own reconnect does the retrying.
- [ ] e2e: a bot disconnects and comes back within 30 s and keeps its items; the Host disconnects and the round is voided.

**Done when:** mid-round, close the Guest's tab, reopen the URL within 30 s, rejoin with the same code — you're back where you were, coat still in hand.

### Block 5 — One URL for everything (45 min)

- [ ] Production: the Node server also serves the built client (`client/dist`) and the Socket.io endpoint from the **same origin**, so friends open one link. In dev, Vite and the server stay separate as now.
- [ ] The client connects to its own origin in production (`VITE_SERVER_URL` only overrides it); WebSocket-only transport as before.
- [ ] Join rate limit: 10 `room:join` attempts per minute per IP (§9.8), with a clear error.
- [ ] `.gitattributes` with `* text=auto eol=lf` before the first Linux build.
- [ ] One command builds everything (`npm run build`), one starts it (`npm start`); the server listens on `PORT`.

**Done when:** `npm run build` then `npm start` on your laptop serves the game at http://localhost:3001 from a single process, and a round works there.

### Block 6 — Deploy to Fly.io (60 min)

- [ ] A `Dockerfile` (Node 22, builds the workspaces, runs `npm start`) and `fly.toml` (one small shared-CPU machine, a region close to Turkey such as Frankfurt, internal port = `PORT`, health check on `/health`).
- [ ] Keep it to **one machine**: rooms live in memory, so two machines would split players across different rooms. Don't let it auto-scale.
- [ ] `fly launch` (once) and `fly deploy`; no secrets are needed yet.
- [ ] Check: the https URL loads, `/health` says ok, and a round works between your computer and a second device on a **different network** (phone hotspot on a laptop, or a friend).
- [ ] Add the live URL and a "Deploy" section to the README (`fly deploy`), and to CLAUDE.md.

**Done when:** you and one other person on another network finish a round at the public URL.

> Claude Code can write the Dockerfile and fly.toml, but `fly auth login` and the first `fly launch` need you in the terminal.

## Blocks 7–9: the first playtest

### Block 7 — Playtest prep (30 min)

- [ ] Production settings: no `DEV_*` variables, 180 s rounds, minimum 4 players.
- [ ] A short "How to play" on the Home screen or role card: Guests (find coat + shoes, hold E at the door, tap Space ×3 to refuse, F to compliment), Host (Space plate, Q tea, R stare). Ask Claude to add it; strings in `en.json`.
- [ ] A `docs/playtests/2026-12-XX.md` file from the checklist in PRD §9.13, ready to fill in during the session.
- [ ] Send friends the link 10 minutes early with one line: "open on a computer, Chrome or Edge, join the call".

### Block 8 — First online playtest (60–90 min)

- [ ] Round 1: explain nothing beyond the how-to-play text. Watch who gets confused and where.
- [ ] At least 5 rounds so everyone is Host at least once (the rotation does this for you).
- [ ] Fill in the playtest file as you go:
  - [ ] Who won each round (Host or Guests), and how?
  - [ ] Plates eaten / refused per round (from the results screen).
  - [ ] Did one strategy dominate (door camping, tea + stare combo, everyone rushing the kitchen)?
  - [ ] Did anyone ask "what do I do?"
  - [ ] Any lag, rubber-banding or disconnects? Note who and from where.
  - [ ] The funniest moment (for the itch page).
- [ ] Last 10 minutes: ask each friend "one thing you loved, one thing that annoyed you".

### Block 9 — Wrap-up (20 min)

- [ ] Turn the notes into a short "Fix on Day 4" list at the bottom of the playtest file: bugs first, then balance tweaks (numbers in `constants.ts`), then nice-to-haves.
- [ ] README Status → Day 3 done, with the live URL; a screenshot as `docs/images/day3.png`.
- [ ] Fill in "Built:" at the top of this plan.
- [ ] Commit, push, `git tag day-3`, `git push --tags`.

**Total:** about 7.5 h of blocks + the playtest.

## Kickoff prompt for Claude Code

Paste in plan mode, after saving this file as `docs/plans/DAY3.md` and PRD v0.4 as `PRD.md`:

```text
Today is Day 3 of the build sprint. Read docs/plans/DAY3.md and the FRs it names in
PRD.md (now v0.4): FR-12, FR-13, FR-19, FR-17, plus the deploy blocks.

Work block by block, starting with Block 1. Stop at each block's "done when" with the
usual short summary, so I can test before we continue.

Things carried over from Day 2:
- Count plate offers on their own. A rescued plate is neither eaten nor refused, so
  offers = eaten + refused + rescued (PRD v0.4, FR-19 "Stats").
- FR-17's "fewer than 2 Guests -> void" rule must not void rounds that started with
  only 1 Guest, so DEV_MIN_PLAYERS=2 tests keep working.
- Build on the hooks that already exist: door.lockedUntil, frozenUntil,
  complimentReadyAt.

Don't build Day 4 features (voice, telemetry, FR-28 polish, FR-29 window fitting).
For Block 6 I'll run fly auth login and fly launch myself; tell me exactly what to type.
```

After each block: test its "done when" → `git add -A` → `git commit -m "day3: block N …"` → plan mode → "Go for Block N+1".

## If day 3 runs late

The playtest is the point of today, so protect it:

- **Cut first: the stare (Block 2).** The game works without it, and the playtest will tell you whether it's needed. Cut second: AFK detection inside Block 4.
- **Never cut:** the compliment (Block 3 — it's the teamwork the game was promised), reconnect (friends' Wi-Fi will drop), and Blocks 5–6 (no URL, no playtest).
- **Deploy fighting you?** As a fallback for tonight only, play over your local network or a tunnel and deploy properly first thing on Day 4. Write it in the README so it doesn't slip.
- **Friends can't make it tonight?** Move the playtest to the start of Day 4 and keep going with Day 4's blocks around it. Don't skip it — Day 4's fixes depend on it.

The 5-day cap still holds: anything that slips comes out of day 5's buffer.
