// The server-side round simulation (Day 1 Block 8, Day 2): avatars, latest inputs, items, the
// door, plate offers, the round clock and the 20 Hz tick. The rules themselves (stepMovement,
// stepPickup, stepGoodbye, findPlateTarget, checkWin) live in shared/; this file only drives them.
import {
  ACTION,
  EATING_MS,
  HOUSE_MAP,
  PLATE_COOLDOWN_MS,
  REFUSAL_IMMUNITY_MS,
  REFUSAL_PRESSES_NEEDED,
  TICK_HZ,
  RESULTS_MIN_MS,
  mostPolite,
  bestFriend,
  canBeComplimented,
  flatter,
  inComplimentReach,
  isFlattered,
  stepCompliment,
  COMPLIMENT_COOLDOWN_MS,
  FLATTERED_MS,
  FLATTERED_SPEED,
  type ComplimentHold,
  type ComplimentMsg,
  type GuestResult,
  type RoundEndMsg,
  eatPlate,
  fullnessSpeed,
  stepDigest,
  assignSpawns,
  atDoor,
  brewTea,
  canStare,
  findStareTargets,
  isFrozen,
  STARE_COOLDOWN_MS,
  STARE_FREEZE_MS,
  canPlate,
  checkRoundEnd,
  guestsCounted,
  countRefusals,
  findPlateTarget,
  hasAction,
  isDoorLocked,
  isMoving,
  isTargetable,
  missingItems,
  pickupTarget,
  refusalWindowMs,
  nextRefusedInRow,
  plateIsForced,
  refusalsLeft,
  roundForSnapshot,
  spawnItems,
  stepGoodbye,
  stepMovement,
  stepPickup,
  type AbilityCounts,
  type Anim,
  type CleanInput,
  type DoorState,
  type GoodbyeHold,
  type GuestEscapedMsg,
  type ItemPickedMsg,
  type ItemState,
  type MapData,
  type MissingItemMsg,
  type Mover,
  type PickupHold,
  type PlateAcceptedMsg,
  type PlateCandidate,
  type PlateOfferedMsg,
  type PlateRefusedMsg,
  type RefusePress,
  type RoundResult,
  type StareCandidate,
  type StareMsg,
  type TeaBlockedMsg,
  type TeaBrewedMsg,
  type Snapshot,
  canCutWatermelon,
  nearTable,
  stepSlice,
  watermelonTable,
  type Rect,
  type SliceEatenMsg,
  type SliceHold,
  type WatermelonBlockedMsg,
  type WatermelonCutMsg,
} from '@yjgh/shared';

/** A plate offer in progress on one Guest (PRD §12.4 PlateOffer). */
export interface PlateOffer {
  id: string;
  hostId: string;
  startedAt: number;
  windowEndsAt: number;
  /** The Guest's Space presses received since the offer started (FR-10). */
  presses: RefusePress[];
  /** No refusing this one: the Guest had refused REFUSAL_LIMIT plates in a row. */
  forced: boolean;
}

/** Per-Guest round state (PRD §12.4 GuestState). Grows block by block. */
export interface GuestState {
  /** FR-06: pickup in progress. */
  pickup: PickupHold;
  /** FR-07: goodbye at the door in progress. */
  goodbye: GoodbyeHold;
  /** E was held last tick (to send the missing-item bubble once per press). */
  usePrev: boolean;
  /** FR-09: the plate offer rooting this Guest, if any. */
  offer: PlateOffer | null;
  /** FR-13: server ms until which the stare freezes this Guest (frozen while now < frozenUntil). */
  frozenUntil: number;
  /** FR-09: server ms until which no new plate can target this Guest (set on refusal). */
  immuneUntil: number;
  /** FR-10: server ms until which the Guest is eating an accepted plate (rooted); 0 = not eating. */
  eatingUntil: number;
  /** FR-11: 0–FULLNESS_MAX; slows the Guest (fullnessSpeed) and digests over time. */
  fullness: number;
  /** FR-11: server ms when the current 45 s digest period began (last plate or last digest step). */
  digestFrom: number;
  /** FR-19: when the compliment (F) is ready again (server ms); 0 = ready. */
  complimentReadyAt: number;
  /** FR-19: compliment (F held next to the Host) in progress. */
  compliment: ComplimentHold;
  /** Plates refused in a row (eating one resets it, a rescue doesn't). Kept while away; 0 each round. */
  refusedInRow: number;
  /** FR-38: still owes a watermelon slice (no goodbye until eaten). Kept while away. */
  owesSlice: boolean;
  /** FR-38: eating the slice (E held at the table) in progress. */
  slice: SliceHold;
  // Escape time lives in RoundSim.escaped (the avatar leaves the sim).
}

/** Host round state (PRD §12.4 HostState): cooldowns as "ready at" server ms. */
export interface HostState {
  plateReadyAt: number;
  /** FR-12: when Q (tea) is ready again. */
  teaReadyAt: number;
  /** FR-13: when R (stare) is ready again. */
  stareReadyAt: number;
  /** FR-19: Flattered (no abilities, slower) until this server ms. */
  flatteredUntil: number;
  /** FR-19: no new compliment lands before this server ms (Flattered + 6 s). */
  complimentImmuneUntil: number;
  /** FR-38: the watermelon was cut this round (once per round). */
  watermelonUsed: boolean;
}

/**
 * FR-15 / FR-19: one Guest's round numbers. Offers are counted on their own, when they are
 * decided: offers = platesAccepted + platesRefused + platesRescued.
 */
export interface GuestStats {
  offers: number;
  platesAccepted: number;
  platesRefused: number;
  /** This Guest's plates a friend cancelled with a compliment. */
  platesRescued: number;
  noThankYous: number;
  /** Compliments this Guest landed. */
  compliments: number;
  /** Friends this Guest rescued from a plate. */
  rescues: number;
}

const noStats = (): GuestStats => ({
  offers: 0, platesAccepted: 0, platesRefused: 0, platesRescued: 0, noThankYous: 0, compliments: 0, rescues: 0,
});

export interface SimAvatar {
  id: string;
  /** Join order, for plate ties (PRD §9.5). */
  index: number;
  mover: Mover;
  /** Latest accepted input; applied every tick until the next one arrives. */
  input: CleanInput;
  /** Accept times of recent inputs, for allowInput(). */
  inputStamps: number[];
  /** Highest Space counter seen from this player (InputMsg.spaceDowns). */
  spaceSeen: number;
  /** Space presses not yet used by a tick (receive time + the client's own time if sent). */
  pendingPresses: RefusePress[];
  /** ACTION bits pressed (went down) since the last tick, so a tap shorter than a tick still counts. */
  actionEdges: number;
  /** FR-17: server ms when this player dropped out (frozen, "reconnecting…"); null while connected. */
  awaySince: number | null;
  /** FR-17: server ms of the last accepted input (or play start), for the AFK check. */
  lastInputAt: number;
  /** FR-17: "Still there?" was sent for the current idle stretch. */
  afkPrompted: boolean;
  /** Set for Guests only. */
  guest?: GuestState;
  /** Set for the Host only. */
  host?: HostState;
}

/** Discrete events produced by a tick; the tick loop emits them and clears the lists. */
export interface SimEvents {
  itemPicked: ItemPickedMsg[];
  guestEscaped: GuestEscapedMsg[];
  missingItem: MissingItemMsg[];
  plateOffered: PlateOfferedMsg[];
  plateRefused: PlateRefusedMsg[];
  plateAccepted: PlateAcceptedMsg[];
  teaBrewed: TeaBrewedMsg[];
  teaBlocked: TeaBlockedMsg[];
  stare: StareMsg[];
  compliment: ComplimentMsg[];
  watermelonCut: WatermelonCutMsg[];
  sliceEaten: SliceEatenMsg[];
  watermelonBlocked: WatermelonBlockedMsg[];
}

const noEvents = (): SimEvents => ({
  itemPicked: [], guestEscaped: [], missingItem: [], plateOffered: [], plateRefused: [], plateAccepted: [],
  teaBrewed: [], teaBlocked: [], stare: [], compliment: [], watermelonCut: [], sliceEaten: [], watermelonBlocked: [],
});

export interface RoundSim {
  map: MapData;
  roundNo: number;
  tick: number;
  /** Server time (ms) when play began (end of the countdown); 0 before that. */
  startedAt: number;
  /** Server time (ms) when the timer runs out; 0 before play begins. */
  endsAt: number;
  /** Guests when the round started; the win majority is based on this (FR-08). */
  guestsAtStart: number;
  /** Escaped Guests → escape time (ms). Also feeds the round stats. */
  escaped: Map<string, number>;
  /** FR-17: Guests removed after being away too long; the majority is recalculated without them. */
  removed: Set<string>;
  /** Every Guest's coat and shoes (FR-06). The single source of what a Guest carries. */
  items: ItemState[];
  /** Front door (FR-07); the Host's tea (FR-12) sets lockedUntil. */
  door: DoorState;
  /** FR-38: the table the watermelon tray goes on, and whether it has been cut. */
  table: Rect;
  watermelonCut: boolean;
  /** Counter for offer ids. */
  offersMade: number;
  /** FR-15: per-Guest numbers for the results screen, in join order. Kept even after a Guest escapes or leaves. */
  stats: Map<string, GuestStats>;
  /** FR-18: the Host's ability uses this round, for telemetry. */
  counts: AbilityCounts;
  events: SimEvents;
  avatars: Map<string, SimAvatar>;
  timer?: NodeJS.Timeout;
}

/** Round-trip time (ms) of a player, if measured. */
export type RttOf = (playerId: string) => number | undefined;

/** Places the Host and Guests at their spawns and the items on the floor. Called before the countdown. */
export function createSim(
  playerIds: readonly string[],
  hostId: string,
  roundNo: number,
  map: MapData = HOUSE_MAP,
  rng: () => number = Math.random,
): RoundSim {
  const avatars = new Map<string, SimAvatar>();
  const starts = assignSpawns(playerIds, hostId, map);
  playerIds.forEach((id, index) => {
    const p = starts.get(id)!;
    const isHost = id === hostId;
    const guest: GuestState = {
      pickup: null,
      goodbye: null,
      usePrev: false,
      offer: null,
      frozenUntil: 0,
      immuneUntil: 0,
      eatingUntil: 0,
      fullness: 0,
      digestFrom: 0,
      complimentReadyAt: 0,
      compliment: null,
      refusedInRow: 0,
      owesSlice: false,
      slice: null,
    };
    avatars.set(id, {
      id,
      index,
      mover: { x: p.x, y: p.y, facing: Math.PI / 2, role: isHost ? 'host' : 'guest' },
      input: { seq: -1, moveX: 0, moveY: 0, actions: 0, spaceDowns: null, spaceTimes: [] },
      inputStamps: [],
      spaceSeen: 0,
      pendingPresses: [],
      actionEdges: 0,
      awaySince: null,
      lastInputAt: 0,
      afkPrompted: false,
      ...(isHost ? { host: { plateReadyAt: 0, teaReadyAt: 0, stareReadyAt: 0, flatteredUntil: 0, complimentImmuneUntil: 0, watermelonUsed: false } } : { guest }),
    });
  });
  const guests = playerIds.filter((id) => id !== hostId).map((id) => ({ id, start: starts.get(id)! }));
  return {
    map,
    roundNo,
    tick: 0,
    startedAt: 0,
    endsAt: 0,
    guestsAtStart: guests.length,
    escaped: new Map(),
    removed: new Set(),
    items: spawnItems(guests, map, rng),
    door: { rect: map.door, lockedUntil: 0 },
    table: watermelonTable(map),
    watermelonCut: false,
    offersMade: 0,
    stats: new Map(guests.map((g) => [g.id, noStats()])),
    counts: { teaUses: 0, stareUses: 0, stareFreezes: 0, watermelonUses: 0, forcedPlates: 0 },
    events: noEvents(),
    avatars,
  };
}

/** Starts the round timer. Called when the countdown ends, so the role card isn't counted. */
export function startClock(sim: RoundSim, now: number, roundMs: number): void {
  sim.startedAt = now;
  sim.endsAt = now + roundMs;
  for (const a of sim.avatars.values()) a.lastInputAt = now; // the AFK clock starts with play
}

const STILL = { moveX: 0, moveY: 0, actions: 0, spaceDowns: null, spaceTimes: [] as number[] };

/**
 * FR-17: the player dropped out. Their avatar freezes where it is (no input, no holds) until they
 * come back or are dropped. An open plate offer runs on; they can't refuse it.
 */
export function markAway(sim: RoundSim, id: string, now: number): void {
  const a = sim.avatars.get(id);
  if (!a || a.awaySince !== null) return;
  a.awaySince = now;
  a.input = { ...STILL, seq: a.input.seq };
  a.pendingPresses = [];
  a.actionEdges = 0;
  if (a.guest) {
    a.guest.pickup = null;
    a.guest.goodbye = null;
    a.guest.compliment = null;
    a.guest.slice = null;
  }
}

/**
 * FR-17: the player is back (same id, position, items). The new page counts its inputs and
 * Space presses from scratch, so both are re-based: seq from -1, the Space counter from the next input.
 */
export function markBack(sim: RoundSim, id: string, now: number): void {
  const a = sim.avatars.get(id);
  if (!a) return;
  a.awaySince = null;
  a.input = { ...STILL, seq: -1 };
  a.spaceSeen = -1;
  a.inputStamps = [];
  a.lastInputAt = now;
  a.afkPrompted = false;
}

/** FR-17: a player away too long leaves the round. A Guest still inside is no longer counted for the majority. */
export function dropFromSim(sim: RoundSim, id: string): void {
  const a = sim.avatars.get(id);
  if (!a) return; // escaped Guests have no avatar and stay counted
  if (a.guest) sim.removed.add(id);
  sim.avatars.delete(id);
}

/** A Guest is rooted (can't move, pick up or say goodbye) while offered a plate or eating one. */
const isRooted = (g: GuestState, now: number): boolean => g.offer !== null || now < g.eatingUntil;

/** Held still: rooted by a plate, or frozen by the stare (FR-13). No moving, pickup or goodbye. */
const isHeld = (g: GuestState, now: number): boolean => isRooted(g, now) || isFrozen(g.frozenUntil, now);

/** FR-06: advance this Guest's pickup; on completion the item is carried and an event queued. */
function stepGuestPickup(sim: RoundSim, a: SimAvatar, g: GuestState, now: number): void {
  const r = stepPickup(g.pickup, {
    now,
    using: hasAction(a.input, ACTION.use),
    moving: isMoving(a.input),
    target: pickupTarget(a.id, a.mover, sim.items),
  });
  g.pickup = r.hold;
  if (!r.picked) return;
  const item = sim.items.find((i) => i.id === r.picked);
  if (!item) return;
  item.carried = true;
  sim.events.itemPicked.push({ guestId: a.id, itemId: item.id, kind: item.kind });
}

/**
 * FR-07: advance this Guest's goodbye. On escape the Guest leaves the simulation (no avatar,
 * inputs ignored) and the escape time is recorded.
 */
function stepGuestGoodbye(sim: RoundSim, a: SimAvatar, g: GuestState, now: number): void {
  const using = hasAction(a.input, ACTION.use);
  const r = stepGoodbye(g.goodbye, {
    now,
    using,
    pressed: using && !g.usePrev,
    moving: isMoving(a.input),
    atDoor: atDoor(a.mover, sim.door),
    missing: missingItems(a.id, sim.items),
    locked: isDoorLocked(sim.door, now),
    owesSlice: g.owesSlice,
  });
  g.goodbye = r.hold;
  if (r.missingBubble) sim.events.missingItem.push({ guestId: a.id, missing: r.missingBubble });
  if (r.teaBubble) sim.events.teaBlocked.push({ guestId: a.id });
  if (r.watermelonBubble) sim.events.watermelonBlocked.push({ guestId: a.id });
  if (!r.escaped) return;
  sim.escaped.set(a.id, now);
  sim.avatars.delete(a.id);
  sim.events.guestEscaped.push({ guestId: a.id, elapsedMs: now - sim.startedAt });
}

/**
 * FR-12: a Q press by the Host, from anywhere, locks the front door if the tea is ready.
 * A press during the cooldown does nothing. Goodbyes reset through stepGoodbye's `locked`.
 */
function stepHostTea(sim: RoundSim, a: SimAvatar, h: HostState, now: number): void {
  if ((a.actionEdges & ACTION.tea) === 0 || isFlattered(h.flatteredUntil, now)) return; // FR-19: no abilities
  const brewed = brewTea(h.teaReadyAt, now);
  if (!brewed) return;
  sim.door.lockedUntil = brewed.lockedUntil;
  h.teaReadyAt = brewed.teaReadyAt;
  sim.counts.teaUses += 1;
  sim.events.teaBrewed.push({ hostId: a.id, lockedUntil: brewed.lockedUntil, lockMs: brewed.lockedUntil - now });
}

/** FR-38: slices still on the tray = Guests in the house (in the sim, away included) who owe one. */
export const slicesLeft = (sim: RoundSim): number =>
  [...sim.avatars.values()].filter((o) => o.guest?.owesSlice).length;

/**
 * FR-38: an F press by the Host cuts the watermelon, once per round, not in the last 30 s and
 * not while Flattered. Every Guest still in the house (away ones too) owes a slice, and any
 * goodbye in progress resets. Escaped Guests have left the sim, so they owe nothing.
 */
function stepHostWatermelon(sim: RoundSim, a: SimAvatar, h: HostState, now: number): void {
  if ((a.actionEdges & ACTION.watermelon) === 0) return;
  if (!canCutWatermelon({ used: h.watermelonUsed, flattered: isFlattered(h.flatteredUntil, now), now, endsAt: sim.endsAt })) return;
  h.watermelonUsed = true;
  sim.watermelonCut = true;
  sim.counts.watermelonUses += 1;
  const owing: string[] = [];
  for (const o of sim.avatars.values()) {
    if (!o.guest) continue;
    o.guest.owesSlice = true;
    o.guest.goodbye = null;
    owing.push(o.id);
  }
  sim.events.watermelonCut.push({ hostId: a.id, owing });
}

/** FR-38: advance eating this Guest's slice. E picks up an own item in reach first. */
function stepGuestSlice(sim: RoundSim, a: SimAvatar, g: GuestState, now: number): void {
  const r = stepSlice(g.slice, {
    now,
    using: hasAction(a.input, ACTION.use),
    moving: isMoving(a.input),
    inReach: nearTable(a.mover, sim.table),
    owes: g.owesSlice,
    itemInReach: g.pickup !== null || pickupTarget(a.id, a.mover, sim.items) !== null,
  });
  g.slice = r.hold;
  if (!r.eaten) return;
  g.owesSlice = false;
  sim.events.sliceEaten.push({ guestId: a.id, left: slicesLeft(sim) });
}

/**
 * FR-13: an R press by the Host, if the stare is ready, freezes every Guest in mutual eye
 * contact (none = a miss). Hit or miss, the cooldown starts and the Host says her line.
 * Guests in a plate offer are skipped (see findStareTargets). Positions are this tick's
 * start, i.e. what everyone saw last.
 */
function stepHostStare(sim: RoundSim, a: SimAvatar, h: HostState, now: number): void {
  if ((a.actionEdges & ACTION.stare) === 0 || !canStare(h.stareReadyAt, now)) return;
  if (isFlattered(h.flatteredUntil, now)) return; // FR-19: no abilities while Flattered
  const guests: StareCandidate[] = [];
  for (const o of sim.avatars.values()) {
    if (o.guest && o.awaySince === null) guests.push({ id: o.id, x: o.mover.x, y: o.mover.y, facing: o.mover.facing, inOffer: o.guest.offer !== null });
  }
  const frozenIds = findStareTargets(a.mover, guests, sim.map.walls);
  for (const id of frozenIds) {
    const g = sim.avatars.get(id)?.guest;
    if (!g) continue;
    g.frozenUntil = Math.max(g.frozenUntil, now + STARE_FREEZE_MS);
    g.pickup = null; // the freeze interrupts a pickup, goodbye or compliment in progress (FR-07, FR-19)
    g.goodbye = null;
    g.compliment = null;
    g.slice = null; // and eating a slice (FR-38)
  }
  h.stareReadyAt = now + STARE_COOLDOWN_MS;
  sim.counts.stareUses += 1; // a miss counts too
  sim.counts.stareFreezes += frozenIds.length;
  sim.events.stare.push({ hostId: a.id, frozenIds, frozenMs: STARE_FREEZE_MS });
}

/**
 * FR-09: a Space press by the Host offers a plate to the nearest targetable Guest in range
 * and cone. A press with no target does nothing (no cooldown). Presses are used up either way.
 */
function stepHostPlate(sim: RoundSim, a: SimAvatar, h: HostState, now: number, rttOf: RttOf): void {
  const pressed = a.pendingPresses.length > 0;
  a.pendingPresses = [];
  // FR-19: no plate while Flattered (the press is used up, so it can't fire later).
  if (!pressed || !canPlate(h.plateReadyAt, now) || isFlattered(h.flatteredUntil, now)) return;
  const candidates: PlateCandidate[] = [];
  for (const o of sim.avatars.values()) {
    if (!o.guest) continue;
    const { frozenUntil, immuneUntil } = o.guest;
    // Eating counts as "in an offer": no chaining a new plate onto one being eaten.
    // An away Guest (FR-17) can't be targeted: they couldn't refuse.
    const targetable = o.awaySince === null && isTargetable({ inOffer: isRooted(o.guest, now), frozenUntil, immuneUntil }, now);
    candidates.push({ id: o.id, index: o.index, x: o.mover.x, y: o.mover.y, targetable });
  }
  const target = findPlateTarget(a.mover, candidates);
  const g = target ? sim.avatars.get(target.id)?.guest : undefined;
  if (!target || !g) return;
  const windowMs = refusalWindowMs(rttOf(target.id));
  const forced = plateIsForced(g.refusedInRow);
  const offer: PlateOffer = {
    id: `o${++sim.offersMade}`, hostId: a.id, startedAt: now, windowEndsAt: now + windowMs, presses: [], forced,
  };
  if (forced) sim.counts.forcedPlates += 1;
  g.offer = offer;
  g.pickup = null; // the offer interrupts a pickup, goodbye or compliment in progress (FR-06, FR-07, FR-19)
  g.goodbye = null;
  g.compliment = null;
  g.slice = null; // and eating a slice (FR-38)
  h.plateReadyAt = now + PLATE_COOLDOWN_MS;
  sim.events.plateOffered.push({
    offerId: offer.id, hostId: a.id, guestId: target.id, windowEndsAt: offer.windowEndsAt, windowMs, forced,
  });
}

/**
 * FR-19: advance this Guest's compliment (F held, standing still, next to the Host and facing
 * her). When it lands the Host is Flattered, and any plate she has open on another Guest is
 * cancelled: a rescue (no fullness, the usual offer immunity). Called only when not rooted or frozen.
 */
function stepGuestCompliment(sim: RoundSim, a: SimAvatar, g: GuestState, now: number): void {
  const hostAv = [...sim.avatars.values()].find((o) => o.host);
  const h = hostAv?.host;
  if (!hostAv || !h) {
    g.compliment = null;
    return;
  }
  const r = stepCompliment(g.compliment, {
    now,
    holding: hasAction(a.input, ACTION.compliment),
    moving: isMoving(a.input),
    inReach: inComplimentReach(a.mover, hostAv.mover),
    held: false,
    readyAt: g.complimentReadyAt,
    hostOpen: canBeComplimented(h, now),
  });
  g.compliment = r.hold;
  if (!r.done) return;
  ({ flatteredUntil: h.flatteredUntil, complimentImmuneUntil: h.complimentImmuneUntil } = flatter(now));
  g.complimentReadyAt = now + COMPLIMENT_COOLDOWN_MS;
  const mine = sim.stats.get(a.id);
  if (mine) mine.compliments += 1;
  const msg: ComplimentMsg = { guestId: a.id, hostId: hostAv.id, flatteredMs: FLATTERED_MS, rescuedGuestId: null, offerId: null };
  for (const o of sim.avatars.values()) {
    const og = o.guest;
    if (!og?.offer || og.offer.hostId !== hostAv.id || o.id === a.id) continue;
    msg.rescuedGuestId = o.id;
    msg.offerId = og.offer.id;
    og.offer = null;
    og.refusedInRow = nextRefusedInRow(og.refusedInRow, 'rescued'); // unchanged: a forced plate stays forced next time
    og.immuneUntil = now + REFUSAL_IMMUNITY_MS;
    o.pendingPresses = [];
    const theirs = sim.stats.get(o.id);
    if (theirs) {
      theirs.offers += 1;
      theirs.platesRescued += 1;
    }
    if (mine) mine.rescues += 1;
  }
  sim.events.compliment.push(msg);
}

/** Refusal presses counted so far on an offer (0–3). */
const refusalsOf = (offer: PlateOffer): number => countRefusals(offer.presses, offer.startedAt, offer.windowEndsAt);

/**
 * FR-10: collects the Guest's presses into their offer, then decides it. 3 counted presses
 * refuse it at once (released, immune); otherwise once the window has closed it is accepted
 * (rooted while eating, fuller). The refusal check comes first, so presses the server
 * received before the close still count even if this tick runs a little after it.
 */
function stepOffer(sim: RoundSim, a: SimAvatar, g: GuestState, now: number): void {
  const offer = g.offer;
  if (!offer) {
    a.pendingPresses = []; // presses before an offer never count (§9.5)
    return;
  }
  // A frozen Guest can't refuse (FR-13). (The stare skips offered Guests, so this is a safety net.)
  // Nor can anyone on a forced plate: their presses are dropped (REFUSAL_LIMIT).
  if (!isFrozen(g.frozenUntil, now) && !offer.forced) offer.presses.push(...a.pendingPresses);
  a.pendingPresses = [];
  const msg = { offerId: offer.id, hostId: offer.hostId, guestId: a.id };
  const stats = sim.stats.get(a.id);
  if (refusalsOf(offer) >= REFUSAL_PRESSES_NEEDED) {
    if (stats) {
      stats.offers += 1;
      stats.platesRefused += 1;
      stats.noThankYous += refusalsOf(offer);
    }
    g.offer = null;
    g.refusedInRow = nextRefusedInRow(g.refusedInRow, 'refused');
    g.immuneUntil = now + REFUSAL_IMMUNITY_MS;
    sim.events.plateRefused.push(msg);
  } else if (now >= offer.windowEndsAt) {
    if (stats) {
      stats.noThankYous += refusalsOf(offer); // the lines said before giving in still count
      stats.offers += 1;
      stats.platesAccepted += 1;
    }
    g.offer = null;
    g.refusedInRow = nextRefusedInRow(g.refusedInRow, 'eaten');
    g.eatingUntil = now + EATING_MS;
    ({ fullness: g.fullness, digestFrom: g.digestFrom } = eatPlate(g, now));
    sim.events.plateAccepted.push({ ...msg, eatingMs: EATING_MS });
  }
}

function animOf(a: SimAvatar, now: number): Anim {
  if (a.host && isFlattered(a.host.flatteredUntil, now)) return 'flattered';
  if (a.guest?.offer) return 'offered';
  if (a.guest && isFrozen(a.guest.frozenUntil, now)) return 'frozen';
  if (a.guest && now < a.guest.eatingUntil) return 'eating';
  return isMoving(a.input) ? 'walking' : 'idle';
}

/**
 * One fixed-step tick:
 * 0. the Host's tea (so a goodbye this tick already sees the locked door) and stare (so it
 *    resolves before the plate: a Guest frozen now can't be plated this tick),
 * 1. movement (rooted or frozen Guests stay put; a Flattered Host at half speed),
 * 2. Guest actions (pickup, goodbye, compliment — a landed compliment blocks this tick's plate),
 * 3. the Host's plate, 4. offers decided (refused / accepted); then the snapshot.
 */
export function stepSim(sim: RoundSim, now: number, rttOf: RttOf = () => undefined): Snapshot {
  const dt = 1 / TICK_HZ;
  sim.tick += 1;
  for (const a of sim.avatars.values()) {
    if (!a.host || a.awaySince !== null) continue;
    stepHostTea(sim, a, a.host, now);
    stepHostWatermelon(sim, a, a.host, now);
    stepHostStare(sim, a, a.host, now);
  }
  // Copy: an escaping Guest is deleted from the map during the loop.
  for (const a of [...sim.avatars.values()]) {
    const g = a.guest;
    if (g) ({ fullness: g.fullness, digestFrom: g.digestFrom } = stepDigest(g, now)); // FR-11
    const away = a.awaySince !== null; // FR-17: frozen in place while reconnecting
    if (away) {
      if (g) {
        g.pickup = null;
        g.goodbye = null;
        g.compliment = null;
        g.slice = null;
      }
    } else if (g && isHeld(g, now)) {
      g.pickup = null;
      g.goodbye = null;
      g.compliment = null;
      g.slice = null;
    } else {
      const mul = g ? fullnessSpeed(g.fullness) : a.host && isFlattered(a.host.flatteredUntil, now) ? FLATTERED_SPEED : 1;
      a.mover = stepMovement(a.mover, a.input, dt, sim.map.walls, mul);
    }
    if (!g) continue;
    if (!away && !isHeld(g, now)) {
      // Pickup and goodbye never both progress: items aren't in the hall, and a Guest
      // carrying both has nothing left to pick up.
      stepGuestPickup(sim, a, g, now);
      stepGuestSlice(sim, a, g, now);
      stepGuestGoodbye(sim, a, g, now);
      if (sim.avatars.has(a.id)) stepGuestCompliment(sim, a, g, now); // not if they just escaped
    }
    g.usePrev = hasAction(a.input, ACTION.use);
  }
  for (const a of sim.avatars.values()) if (a.host && a.awaySince === null) stepHostPlate(sim, a, a.host, now, rttOf);
  // Guest Space presses are used after the Host's plate. A press received in the same tick as a
  // new offer lands before the offer's start time, so countRefusals ignores it (§9.5).
  for (const a of sim.avatars.values()) if (a.guest) stepOffer(sim, a, a.guest, now);
  for (const a of sim.avatars.values()) a.actionEdges = 0; // presses are used by this tick or dropped

  return {
    tick: sim.tick,
    t: now,
    endsAt: sim.endsAt,
    avatars: [...sim.avatars.values()].map((a) => ({
      id: a.id,
      x: roundForSnapshot(a.mover.x),
      y: roundForSnapshot(a.mover.y),
      facing: roundForSnapshot(a.mover.facing),
      anim: animOf(a, now),
      ...(a.guest?.offer ? { refusals: refusalsOf(a.guest.offer) } : {}),
      ...(a.guest?.offer?.forced ? { forced: true as const } : {}),
      ...(a.guest ? { refusalsLeft: refusalsLeft(a.guest.refusedInRow) } : {}),
      ...(a.guest ? { fullness: a.guest.fullness, complimentReadyAt: a.guest.complimentReadyAt } : {}),
      ...(a.guest?.compliment ? { complimentHoldMs: now - a.guest.compliment.since } : {}),
      ...(a.guest?.owesSlice ? { owesSlice: true as const } : {}),
      ...(a.guest?.slice ? { sliceHoldMs: now - a.guest.slice.since } : {}),
      ...(a.guest?.goodbye ? { goodbyeHoldMs: now - a.guest.goodbye.since } : {}),
      ...(a.host?.watermelonUsed ? { watermelonUsed: true as const } : {}),
      ...(a.awaySince !== null ? { away: true } : {}),
      ...(a.host ? {
        plateReadyAt: a.host.plateReadyAt,
        teaReadyAt: a.host.teaReadyAt,
        stareReadyAt: a.host.stareReadyAt,
        flatteredUntil: a.host.flatteredUntil,
      } : {}),
    })),
    items: sim.items.map((i) => ({ ...i, x: roundForSnapshot(i.x), y: roundForSnapshot(i.y) })),
    door: { lockedUntil: sim.door.lockedUntil },
    escapes: { count: sim.escaped.size, guestsAtStart: guestsCounted(sim.guestsAtStart, sim.removed.size) },
    ...(sim.watermelonCut ? { watermelon: { left: slicesLeft(sim) } } : {}),
  };
}

/** Hands over this tick's events and clears the queue. */
export function drainEvents(sim: RoundSim): SimEvents {
  const out = sim.events;
  sim.events = noEvents();
  return out;
}

/**
 * The end check for this tick: a void (FR-17: the Host gone more than 15 s, or too few Guests
 * left), else the win rule (FR-08) with the majority from the Guests still counted. A result
 * ends the round, null means play on.
 */
export function roundResult(sim: RoundSim, now: number): RoundResult | null {
  const host = [...sim.avatars.values()].find((a) => a.host);
  return checkRoundEnd({
    hostAwaySince: host ? host.awaySince : 0, // no Host avatar: gone for good
    guestsAtStart: sim.guestsAtStart,
    guestsRemoved: sim.removed.size,
    escaped: sim.escaped.size,
    now,
    endsAt: sim.endsAt,
  });
}

/**
 * FR-15: everything the results screen shows. `who` gives each Guest's nickname and colour from the
 * start of the round, also for Guests who left (they're no longer in the room's player list).
 */
export function roundSummary(
  sim: RoundSim,
  result: RoundResult,
  hostId: string,
  who: (id: string) => { nickname: string; colorIndex: number },
): RoundEndMsg {
  const guests: GuestResult[] = [...sim.stats].map(([id, s]) => {
    const at = sim.escaped.get(id);
    return {
      id,
      nickname: who(id).nickname,
      colorIndex: who(id).colorIndex,
      escapedAtMs: at === undefined ? null : at - sim.startedAt,
      offers: s.offers,
      platesAccepted: s.platesAccepted,
      platesRefused: s.platesRefused,
      platesRescued: s.platesRescued,
      noThankYous: s.noThankYous,
      compliments: s.compliments,
      rescues: s.rescues,
    };
  });
  return {
    ...result,
    roundNo: sim.roundNo,
    hostId,
    guests,
    mostPolite: mostPolite(guests),
    bestFriend: bestFriend(guests),
    resultsMinMs: RESULTS_MIN_MS,
  };
}

export function stopSim(sim: RoundSim | undefined): void {
  if (sim?.timer) clearInterval(sim.timer);
  if (sim) delete sim.timer;
}
