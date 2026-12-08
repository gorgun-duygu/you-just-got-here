# You Just Got Here! — Day 2 plan

Planned: 7 Dec 2026 · Built: 8 Dec 2026

Day 2 of the 3–4 day build sprint (PRD v0.3, §15): "The round" — FR-06 to FR-11, FR-14, FR-15, plus Host rotation from FR-04.

## Goal & exit criteria

By the end of today, a whole round can be played start to finish: Guests hunt for their coat and shoes and escape through the door, the Host pushes plates on them, refusing takes three quick taps, eating slows you down, and the round ends with a winner and a rematch button. Tea, stare, compliments, disconnects and deploy are Day 3.

**Done when all of these are true** (2 tabs with `DEV_MIN_PLAYERS=2` is enough):

- [ ] The Guest picks up their coat and shoes, walks to the front door, holds E for 2 s and escapes → "Guests win" results screen.
- [ ] The Host offers a plate; tapping Space 3 times in time refuses it; missing the window makes the Guest eat, grow rounder and walk visibly slower.
- [ ] When the timer runs out without enough escapes → "Host wins" results screen.
- [ ] "One more round!" starts a new round with the other player as Host.
- [ ] `npm test` passes, including new tests for range, cone, the refusal window and the win rule; `npm run typecheck` is clean.
- [ ] Everything is committed, pushed and tagged `day-2`.

**Time:** about 7.5 focused hours in 9 blocks. Blocks 4 and 5 (plate + refusal) are the heart of the game — give them your freshest hours.

## Before you start (10 min)

- [ ] Export this doc as Markdown and save it as **`docs/plans/DAY2.md`**. Commit it before Claude touches any code: `git add docs/plans/DAY2.md` → `git commit -m "docs: day 2 plan"`.
- [ ] Fill in the "Built:" date at the top when you finish.
- [ ] Start a fresh Claude Code session (`claude`), plan mode on.

**What Day 1 already gives you** (so nothing gets rebuilt):

- `shared/`: constants, types, event names (the `ev:*` names for today already exist), lobby rules, roles, the house map (`HOUSE_MAP` with coat/shoe spawns, the door and rooms), `stepMovement` with collision, input checks, interpolation.
- `server/`: rooms, lobby, Host pick, the 20 Hz tick in `RoundSim`, snapshots, `npm run e2e` scripts.
- `client/`: Home, Lobby and RoleCard in React, the Phaser scene drawing the house and avatars, the input sender, `en.json` strings.

**Two dev settings that make testing alone bearable** (Block 1 adds the second one):

- `DEV_MIN_PLAYERS=2` → 1 Host + 1 Guest. With one Guest, one escape is already "more than half", so a single escape wins.
- `DEV_ROUND_SECONDS=40` → short rounds, so you don't wait 3 minutes to see "Host wins".

PowerShell: `$env:DEV_MIN_PLAYERS=2; $env:DEV_ROUND_SECONDS=40; npm run dev:server`

## Blocks 1–3: the escape half

### Block 1 — Round timer & win rule: FR-08 (45 min)

- [ ] `ROUND_MS = 180_000` in constants; `DEV_ROUND_SECONDS` env var shortens it for testing.
- [ ] The server's round state gets `roundNo`, `startedAt`, `endsAt`, `guestsAtStart`; snapshots carry `endsAt` (or time left) so clients can show the timer.
- [ ] Pure functions in `shared/`: `majorityNeeded(guests)` (3 → 2, 4 → 3, 5 → 3, 1 → 1) and `checkWin(escaped, guestsAtStart, now, endsAt)` → `'guests' | 'host' | null`.
- [ ] When there's a winner: phase → `results`, the tick stops, `round:end` is sent with `{ winner, reason }` (stats come in Block 8).
- [ ] Tests for both functions, including "exactly at the deadline".

**Done when:** tests pass, and with `DEV_ROUND_SECONDS=20` a round ends by itself after 20 s and the server logs "host wins (timeout)".

### Block 2 — Coat & shoes: FR-06 (60 min)

- [ ] At round start each Guest gets one coat and one pair of shoes in their colour, on random **distinct** points from `coat_spawns` / `shoe_spawns` (seedable random for tests).
- [ ] Pickup: E pressed within 0.8 m of **your own** item, held for 0.5 s. Moving (or, from Block 4, a plate offer) resets it. Other Guests' items ignore you.
- [ ] Items go into the snapshot `{ id, ownerId, kind, x, y, carried }`; `ev:itemPicked` is sent when one is taken.
- [ ] Client: draw items as simple shapes in the owner's colour (a coat on a hanger, a pair of shoes); carried items disappear from the floor.
- [ ] Tests: distinct spawns, range check, the 0.5 s hold, reset on movement, can't take someone else's.

**Done when:** in the browser, your Guest walks to a coat, holds E, and it vanishes from the floor.

### Block 3 — Door & escape: FR-07 (45 min)

- [ ] Escape: carrying both items, within 1.0 m of the door, hold E for 2.0 s. Moving resets it; leave `door.lockedUntil` in the state (always 0 today) so Day 3's tea can lock it.
- [ ] Missing an item: E at the door sends a bubble event ("Where are my shoes?!" / "Where is my coat?!").
- [ ] Escaped Guests leave the simulation, get `escapedAt`, and `ev:guestEscaped` is sent; the escaped player sees a "You escaped!" banner and keeps watching.
- [ ] Block 1's win check now fires on escapes.
- [ ] Tests: needs both items, the 2 s hold, reset on move, win triggers at the majority.

**Done when:** with `DEV_MIN_PLAYERS=2`, the Guest grabs both items, escapes, and the server ends the round with "guests win".

## Blocks 4–6: the plate half

### Block 4 — Offer Plate: FR-09 (60 min)

- [ ] Host presses Space → the server looks for Guests within 1.5 m **and** inside the Host's 120° facing cone (±60°). Cooldown 3.0 s.
- [ ] Not targetable: escaped, frozen (always false today; leave `frozenUntil` in the state for Day 3), already in an offer, or refused less than 3.0 s ago.
- [ ] Several in range → the nearest; a tie goes to the lower player index.
- [ ] The offer roots the Guest and resets any pickup or goodbye in progress. `ev:plateOffered` goes to everyone with `windowEndsAt`.
- [ ] Latency: the server measures each player's round-trip time with a small ack ping every \~2 s and keeps a smoothed value (needed in Block 5).
- [ ] Tests: in range / out of range, inside / outside the cone (just inside and just outside ±60°), cooldown, immunity, nearest target.

**Done when:** tests pass, and in the browser the Host can plate the Guest only when facing them up close.

### Block 5 — "No, thank you!" ×3: FR-10 (60 min)

- [ ] **Don't lose quick taps:** the client keeps a counter of Space key-downs and sends it with every input, so three fast taps can't get merged by the 30/s throttle. The server counts the increase.
- [ ] Window = 1.5 s + min(one-way latency, 0.25 s), from when the server sent the offer.
- [ ] 3 presses inside the window → refused: `ev:plateRefused`, the Guest is released and immune for 3.0 s. Presses before the offer don't count; presses under 50 ms apart are ignored.
- [ ] Window closes with fewer than 3 → accepted: `ev:plateAccepted`, the Guest stays rooted for 1.5 s while eating, fullness +1.
- [ ] Client: a "Press SPACE ×3!" prompt with three dots filling in, and the three refusal bubbles ("No, thank you!" → "Really, I'm full!" → "Thank you, really!").
- [ ] Tests: 3 in time succeeds, 2 fails, early presses ignored, the 50 ms floor, the latency cap.

**Done when:** you can refuse a plate by tapping fast, and fail on purpose by tapping slowly.

### Block 6 — Fullness & digestion: FR-11 (30 min)

- [ ] Speed multiplier by fullness 0–4: 1.0 / 0.9 / 0.8 / 0.7 / 0.6 (in constants), used by `stepMovement`.
- [ ] Every 45 s without accepting a plate, fullness drops by 1; accepting at 4 stays at 4 and resets the timer.
- [ ] Snapshots carry fullness; the client draws the avatar a bit bigger per level (just size today — the bounce and wobble are FR-28 on Day 4).
- [ ] Tests: speeds per level, digestion timing, cap at 4.

**Done when:** after eating two plates, the Guest is visibly rounder and the Host can catch them.

## Blocks 7–9: making it a game

### Block 7 — HUD & speech bubbles: FR-14 (60 min)

- [ ] A React overlay on top of the Phaser canvas:
  - [ ] **Guest:** round timer (m:ss), coat ✓/✗, shoes ✓/✗, fullness meter 0–4, "2 / 3 needed" escape count.
  - [ ] **Host:** round timer, an ability bar with the Space cooldown ring (Q and R shown greyed out as "soon"), escape count.
- [ ] Bubbles in Phaser above the speaker's head for every event so far (offer, the three refusal lines, accepted, missing item, escaped), about 1.5–2 s each. Text comes from `en.json` keys, never hard-coded.
- [ ] Leave the compliment cooldown (F) out — that's Day 3.

**Done when:** you can play a round without watching the server log — everything you need is on screen.

### Block 8 — Results & play again: FR-15 + Host rotation from FR-04 (45 min)

- [ ] The server collects round stats: plates accepted and refusals per Guest, who escaped and when.
- [ ] Results screen for at least 5 s: winning side, who escaped and when, plates per Guest, and one fun stat ("Most polite: Elif — 6 refusals"; skip it on a tie or zero).
- [ ] Creator buttons: **"One more round!"** (`room:again`) and **"Back to lobby"** (`room:toLobby`).
- [ ] The next round's Host is the next player in `hostOrder` after the previous Host, skipping disconnected players. Role card → countdown → play, as on Day 1.
- [ ] Tests for the rotation (wraps around, skips the disconnected).

**Done when:** two rounds in a row have different Hosts, and the results screen shows the right numbers.

### Block 9 — Full-round test & wrap-up (45 min)

- [ ] Ask Claude to add a scripted e2e round to `npm run e2e`: pick up both items → escape → "guests win"; and a plate that's refused, then one that's eaten.
- [ ] Play the exit checklist at the top by hand with 2 tabs, then once with 4 tabs.
- [ ] Update the README's Status section (Day 2 done) and save a new screenshot as `docs/images/day2.png`.
- [ ] Fill in "Built:" at the top of this plan.
- [ ] Commit, push, `git tag day-2`, `git push --tags`.
- [ ] Note anything that felt off while playing (too easy, too hard, confusing) in a "Playtest notes" list in the README or a scratch file — Day 3's first playtest builds on it.

**Total:** about 7 h 30 min of blocks + the 10-minute setup.

## Kickoff prompt for Claude Code

CLAUDE.md already holds the architecture rules, so today's prompt is short. Paste it in plan mode:

```text
Today is Day 2 of the build sprint. Read docs/plans/DAY2.md and the FRs it names in
PRD.md (FR-04 Host rotation, FR-06 to FR-11, FR-14, FR-15).

Work block by block, starting with Block 1. Stop at each block's "done when" with the
usual short summary, so I can test before we continue.

Don't build Day 3 features (tea, stare, compliment, disconnect handling, deploy), but
leave clean hooks where they will plug in: door.lockedUntil, frozenUntil, and a place
for the compliment cooldown in the Guest state.
```

After each block: test its "done when" → `git add -A` → `git commit -m "day2: block N …"` → plan mode → "Go for Block N+1" → approve with auto mode.

## If day 2 runs late

The plate and the escape **are** the game, so shrink around them, never cut them:

- **Latency fairness (Block 4–5):** use a flat 1.5 s window today and add the latency allowance on Day 3, before the first online playtest. Note it in the README.
- **Bubbles (Block 7):** start with just the refusal lines and "You escaped!"; add the rest on Day 4 with the game-feel pass (FR-28).
- **Fun stat and escape times (Block 8):** the results screen can show only the winner and plates per Guest.
- **Scripted e2e round (Block 9):** a manual playthrough is enough today; the script can come on Day 3.

Must survive today: timer + win rule, coat and shoes, door + escape, plate + refusal, fullness, a basic HUD (timer, items, fullness), results + "One more round!".

The 5-day cap still holds: anything that slips today comes out of the day 5 buffer, not a 6th day.
