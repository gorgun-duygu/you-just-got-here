# You Just Got Here! — Day 4 & 5 plan

Planned: 17 Dec 2026 · Built: —

The lean finish from PRD v0.5: Day 4 makes it sound and look like a real game, Day 5 puts it on itch.io. Voice stays in v0.1.

## Goal and exit criteria

By the end of Day 5 the game is live on itch.io, with voice chat, the direction-B look and anonymous round telemetry. That keeps the whole build inside the 5-day cap.

| Day | Ends when | Covers |
| --- | --- | --- |
| Day 4 — Voice, look & feel | A deployed build on Fly.io has voice, telemetry, the direction-B look and fits any desktop window | FR-16, FR-18, FR-28, FR-29, FR-31, playtest fixes |
| Day 5 — Release | The itch page is public and one full round has been played from it | Privacy + KVKK text, credits, itch page, launch |

Rules for both days:

- No new features. If an idea comes up, it goes to a `docs/ideas.md` list for v1.
- Each block ends with a hand test and a commit you make yourself.
- If Day 4 overruns, use the cut list at the end of this plan. Voice is not on it.

## Before you start

- [ ] Day 3 is finished: Block 3 hand-checked and committed, Blocks 4+5 (reconnect + one-URL build) and Block 6 (Fly.io deploy) done, the playtest held.
- [ ] `art-kit-direction-b.zip` unpacked to `client/public/art/direction-b/` and committed (`art: add direction-B kit`).
- [ ] `PRD.md` v0.5 copied over your local one. It stays private and untracked.
- [ ] Playtest notes written down as a short list: what broke, what felt unfair, the funniest moment.
- [ ] Whisplot’s voice code is open in another window, so Claude Code can copy its approach.
- [ ] A TURN option ready: a free Metered Open Relay account, with the credentials in `.env` (never committed).
- [ ] An itch.io account. Day 5 needs it; creating it early avoids waiting on e-mail confirmation.

## Day 4 — Voice, look & feel

Six blocks, about 8 hours. Voice goes first because it is the riskiest; the art comes after, when the rules are settled.

| # | Build | Hand test | Time |
| --- | --- | --- | --- |
| 1 | **Playtest fixes.** Only bugs and clear unfairness from the Day 3 notes. Balance tweaks stay small (one constant at a time). | Re-run the e2e bot round; replay the moment that broke | 1 h max |
| 2 | **Voice chat (FR-16).** Full-mesh WebRTC for up to 6 peers, reusing Whisplot’s approach. Signalling over the existing Socket.io connection or a self-hosted PeerServer, never PeerJS Cloud. STUN + Metered TURN from env vars. Mic prompt with a one-line explanation; declining still lets you play and hear. Self-mute (M), per-player mute and volume in the lobby and HUD, speaking ring on tokens. Audio never touches the game server. | Two browsers on two networks (phone hotspot for one): hear both ways, mute works, declining the mic still works | 2.5 h |
| 3 | **Telemetry (FR-18).** One JSON line per round in a log file: the §13 fields only, no nicknames, IPs or voice. Lines older than 90 days are dropped. | Play one round, open the log, check no personal data is in it | 30 min |
| 4 | **Look & feel (FR-28 + FR-31).** Use the art kit: coat, shoes, plate and tea-glass icons recoloured to the player colour; kilim and tile floors per room; doilies on furniture; walnut outlines; Gluten + Nunito fonts. Front-view Auntie and Guest on the role card and results screen. A sound and a visual cue for every rule event; fullness squash; door-lock shake (with an off switch). | 3 tabs, one full round: every event has a cue, rooms are recognisable without labels, 60 fps in the browser’s performance panel | 3 h |
| 5 | **Window fit (FR-29).** Phaser scale FIT, no scrollbars from 1280×720 to 2560×1440, resize mid-round without reload. On touch devices the Home screen shows “Best on a computer for now — phone version coming!”. | Resize the window mid-round; open the URL on your phone | 45 min |
| 6 | **Deploy and smoke test.** Push to Fly.io, play one round on the live URL with a friend or two devices. Tag `day-4`. | One full round on the live URL with voice | 30 min |

## Day 5 — Release

Five blocks, about 5 hours. Only fixes today. The biggest unknown is whether the microphone works inside itch.io’s embed frame, so it is tested first.

| # | Do | Check | Time |
| --- | --- | --- | --- |
| 1 | **Itch embed test.** Make a draft (restricted) itch project. Upload the client build as an HTML5 zip, pointed at the Fly.io server; allow the itch origins in the server’s CORS/WebSocket check. | Mic prompt appears and voice works inside the itch page. If it doesn’t: the itch page gets a big “Play” button that opens the Fly.io URL in a new tab, and the HTML5 upload is dropped. | 1 h |
| 2 | **Privacy & credits screens.** I draft the privacy notice + KVKK aydınlatma metni (EN + TR) from PRD §11; you add your contact e-mail. Short version next to the mic prompt; age limit 13 on Home. Credits: fonts (Gluten, Nunito, SIL OFL), sounds with their licences, Phaser and the template (MIT). Short community rules page. | Links work from Home and Lobby | 1 h |
| 3 | **Name check.** Search itch.io, Steam and the web for “You Just Got Here” once more; pick the itch URL slug. | Nothing with the same title in games | 15 min |
| 4 | **Itch page.** Cover image (630×500) and 3–5 screenshots from the live build, one short GIF of a plate offer and an escape, a 3-line pitch, controls, “3–6 players, voice built in, best on a computer”. The front-view Auntie and Guest drawings go on the cover. | Page reads well on a phone screen too | 1.5 h |
| 5 | **Launch.** Set the page public, play one full round from the itch page with friends, then post the link. Tag `v0.1`. | Telemetry shows the round; nothing personal in it | 1 h |

## Kickoff prompts for Claude Code

Start each day with `/plan`, read the plan, then approve. One block at a time; commit after each hand test.

Day 4:

```
/plan Read docs/plans/DAY4-5.md, PRD.md (FR-16, FR-18, FR-28, FR-29, FR-31) and client/public/art/direction-b/README.md. We do Day 4 block by block; start with Block 1 using my playtest notes below, then stop for my test before Block 2. For Block 2 (voice), first show me how Whisplot did it and propose the smallest port. Keep rules in shared/, keep the server authoritative, add no analytics or tracking, put TURN credentials only in .env. Playtest notes: <paste>
```

Day 5:

```
/plan Read docs/plans/DAY4-5.md and PRD.md §11. Day 5 is release day: no new features. Start with Block 1: build the client as an itch.io HTML5 zip pointed at our Fly.io server, and allow the itch.io origins on the server. Then stop so I can test the mic inside the itch page.
```

## If it runs late

Cut in this order, and stop as soon as the day fits:

1. FR-28 extras beyond one cue per event (particles, the wobble at fullness 4, camera shake).
2. Front-view Auntie and Guest on the role card and results screen. Keep the item icons and floors.
3. Telemetry (FR-18). Rounds can be counted by hand for the first week.
4. The GIF on the itch page. Screenshots are enough to launch.

Voice chat, the core loop and the compliment-and-rescue mechanic are not on the list. Anything unfinished at the end of Day 5 goes into `docs/ideas.md` for after launch.
