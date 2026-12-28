// Every tunable number lives here (PRD §7, §9.13). Distances are in metres.

/** Server simulation and snapshot rate (Hz). */
export const TICK_HZ = 20;
/** Max client inputs per second; more are dropped by the server. */
export const INPUT_MAX_HZ = 30;
/** Window (ms) over which INPUT_MAX_HZ is counted. */
export const INPUT_RATE_WINDOW_MS = 1000;
/** Smallest gap (ms) between two client inputs, so the client never exceeds INPUT_MAX_HZ. */
export const INPUT_MIN_INTERVAL_MS = Math.ceil(INPUT_RATE_WINDOW_MS / INPUT_MAX_HZ);
/** Snapshot positions are rounded to this many decimals (1 mm; facing to 0.001 rad) to keep packets small. */
export const SNAPSHOT_DECIMALS = 3;
/** How often (ms) the server logs avatar positions while someone is moving. Dev aid. */
export const POSITION_LOG_INTERVAL_MS = 1000;

/** Guest base speed (m/s). */
export const GUEST_SPEED = 3.2;
/** Host speed (m/s). 3.0 → 3.3 after the first playtest (Guests were too fast to catch). */
export const HOST_SPEED = 3.3;
/** Avatar collision box edge length (m); the box is AVATAR_SIZE × AVATAR_SIZE. */
export const AVATAR_SIZE = 0.7;
/** Longest distance (m) moved in one collision substep; must stay below the thinnest wall (0.25 m) so nothing tunnels. */
export const MOVE_SUBSTEP_M = 0.1;
/** Gap (m) left between an avatar and a wall it stops against, so float rounding never leaves them overlapping. */
export const COLLISION_EPSILON_M = 1e-6;

/**
 * Bits of InputMsg.actions (PRD §12.5). `use` (E) is sent while the key is held;
 * the others are wired up as their blocks are built.
 */
export const ACTION = { plate: 1, refuse: 2, use: 4, tea: 8, stare: 16, compliment: 32, watermelon: 64 } as const;
/** All known action bits; anything else in an input is dropped. */
export const ACTION_MASK = Object.values(ACTION).reduce((m, b) => m | b, 0);

/** A Guest must be this close (m, centre to item) to pick up their own item — FR-06. */
export const PICKUP_RANGE_M = 0.8;
/** How long (ms) E must be held, standing still, to pick an item up — FR-06. */
export const PICKUP_HOLD_MS = 500;
/** An item never spawns within this distance (m) of its owner's starting point (≤ is "within"). */
export const ITEM_MIN_OWNER_DIST_M = 5;

/** A Guest must be this close (m, avatar centre to the door's box) to say goodbye — FR-07. */
export const DOOR_RANGE_M = 1.0;
/** How long (ms) E must be held at the door, standing still, to escape — FR-07. */
export const GOODBYE_HOLD_MS = 2000;

/** "I just brewed tea!": Q locks the front door for this long (ms) — FR-12. */
export const TEA_LOCK_MS = 8000;
/** Host tea cooldown (ms), started when the tea is brewed — FR-12. */
export const TEA_COOLDOWN_MS = 30_000;

/** "You just got here!": eye contact counts up to this distance (m, centre to centre) — FR-13. */
export const STARE_RANGE_M = 7;
/** Eye contact (FR-13): the Host must face the Guest within ±45° (rad)… */
export const STARE_HOST_HALF_ANGLE_RAD = Math.PI / 4;
/**
 * …and the Guest must face the Host within ±90° (rad): running sideways past her doesn't save
 * them, only turning their back does (widened from ±45° after the first playtest).
 */
export const STARE_GUEST_HALF_ANGLE_RAD = Math.PI / 2;
/** A stared-at Guest is frozen this long (ms) — FR-13. */
export const STARE_FREEZE_MS = 2500;
/** Host stare cooldown (ms), started by every stare, hit or miss — FR-13. */
export const STARE_COOLDOWN_MS = 12_000;

/** "Compliment the cook": a Guest must be this close to the Host (m, centre to centre) — FR-19. */
export const COMPLIMENT_RANGE_M = 2;
/** …and facing her within ±60° (rad) — FR-19. */
export const COMPLIMENT_CONE_HALF_ANGLE_RAD = Math.PI / 3;
/** How long (ms) F must be held, standing still, for the compliment to land — FR-19. */
export const COMPLIMENT_HOLD_MS = 1000;
/** A Guest's compliment cooldown (ms), started when a compliment lands — FR-19. */
export const COMPLIMENT_COOLDOWN_MS = 20_000;
/** A complimented Host is Flattered this long (ms): no abilities, slower — FR-19. */
export const FLATTERED_MS = 2500;
/** The Host's speed multiplier while Flattered — FR-19. */
export const FLATTERED_SPEED = 0.5;
/** After a Flattered state ends, the Host can't be complimented for this long (ms) — FR-19. */
export const FLATTER_IMMUNE_MS = 6000;

// FR-38 "We were just about to cut the watermelon!": the Host's F, once per round.
/** Not in the last this-many ms of the round (exactly this much left is too late) — FR-38. */
export const WATERMELON_LATE_MS = 30_000;
/** A Guest holds E this long (ms) at the table to eat their slice — FR-38. */
export const WATERMELON_EAT_MS = 1000;
/** A Guest must be this close (m, centre to the edge of the table's box) to eat — FR-38. */
export const WATERMELON_RANGE_M = 1.2;
/** The furniture (by its name in the map's walls layer) the tray goes on — FR-38. */
export const WATERMELON_TABLE = 'coffee_table';
/** The "Eat a slice at the table first!" banner stays this long (ms). Client only — FR-38. */
export const WATERMELON_BANNER_MS = 3000;

/** The Host can plate a Guest whose centre is at most this far away (m) — FR-09. */
export const PLATE_RANGE_M = 1.5;
/** Half of the Host's 120° plate cone (rad): ±60° around the facing — FR-09. */
export const PLATE_CONE_HALF_ANGLE_RAD = Math.PI / 3;
/** Slack (rad) so a Guest exactly on a cone's edge (plate or stare) is never lost to float rounding. */
export const CONE_EPSILON_RAD = 1e-9;
/** Host plate cooldown (ms), started when an offer starts — FR-09. */
export const PLATE_COOLDOWN_MS = 3000;
/** After refusing, a Guest can't be offered again for this long (ms) — FR-09. Set from Block 5. */
export const REFUSAL_IMMUNITY_MS = 3000;
/** Base refusal window (ms) before the latency allowance — FR-10. */
export const REFUSAL_WINDOW_MS = 1500;
/** Most extra window (ms) a Guest gets for their one-way latency — FR-10. */
export const LATENCY_ALLOWANCE_MAX_MS = 250;
/** Space presses inside the window that refuse a plate — FR-10. */
export const REFUSAL_PRESSES_NEEDED = 3;
/**
 * A Guest can refuse this many plates in a row; the next one is forced: no refusing, it's eaten
 * when the window ends (a friend's compliment can still rescue it). Eating a plate resets the count.
 */
export const REFUSAL_LIMIT = 2;
/** Presses closer together than this (ms) are ignored (anti-macro floor) — FR-10. */
export const REFUSAL_MIN_GAP_MS = 50;
/** An accepted plate keeps the Guest rooted, eating, for this long (ms) — FR-10. */
export const EATING_MS = 1500;
/** Highest fullness level (0–4) — FR-11. */
export const FULLNESS_MAX = 4;
/** Guest speed multiplier by fullness 0…4 — FR-11. Index = fullness. */
export const FULLNESS_SPEED = [1.0, 0.9, 0.8, 0.7, 0.6] as const;
/** Every this long (ms) without accepting a plate, fullness drops by 1 ("digesting") — FR-11. */
export const DIGEST_MS = 45_000;

/** How often (ms) the server measures each player's round-trip time. */
export const PING_INTERVAL_MS = 2000;
/** A ping not answered within this long (ms) is ignored. */
export const PING_TIMEOUT_MS = 2000;
/** Weight of a new round-trip sample in the smoothed value (exponential moving average). */
export const RTT_SMOOTHING = 0.2;
/** Most Space presses one input may add; more are dropped (a counter jump is not trusted). */
export const MAX_PRESSES_PER_INPUT = 10;

/** Render scale: pixels per metre. Used only by the Phaser scene. */
export const PX_PER_M = 48;
/** The client renders everyone (itself too: no prediction) at least this far in the past, interpolating between snapshots. */
export const INTERP_DELAY_MS = 100;
/**
 * Adaptive delay: on a jittery connection the delay grows up to INTERP_DELAY_MAX_MS, so the
 * interpolation doesn't run out of snapshots; it shrinks back when the jitter goes. Client only.
 * - percentile / windowSnaps: the delay covers this percentile of how late snapshots arrived over
 *   the last windowSnaps snapshots, plus one tick. 100 (the latest one) over 20 s matched a fixed
 *   150 ms on busy home Wi-Fi in a replay, and stayed at 100 ms on good Wi-Fi.
 * - growRate / shrinkRate: the most the render clock may run slower / faster than real time while
 *   the delay changes (0.04 = 4 %), so characters never visibly change speed or jump.
 * - responseMs: a gap this big between the delay and its target uses the full rate.
 * - resyncMs: past this gap (new round, tab asleep) the render clock jumps instead.
 */
export const INTERP_DELAY_MAX_MS = 150;
export const INTERP_ADAPT = {
  percentile: 100,
  windowSnaps: 400,
  growRate: 0.04,
  shrinkRate: 0.01,
  responseMs: 500,
  resyncMs: 300,
} as const;
/** Snapshots the client keeps for interpolation (2 s at 20 Hz). */
export const SNAPSHOT_BUFFER_SIZE = 40;

// Net diagnostics (the server's per-round tick line, telemetry and the client's ?debug=1 overlay).
/** A tick, and so its snapshot, is late when it starts this long (ms) after the one before: 1.5 ticks. */
export const TICK_LATE_MS = 1.5 * (1000 / TICK_HZ);
/** Sampling step (ms) of the server's event-loop delay histogram. */
export const LOOP_DELAY_RESOLUTION_MS = 10;
/** GC pauses older than this (ms) are forgotten; longer than any round. */
export const GC_MEMORY_MS = 10 * 60_000;
/** The debug overlay's stats cover this last stretch of time (ms). */
export const DEBUG_STATS_WINDOW_MS = 5000;
/** The debug overlay measures its own round trip this often (ms). */
export const DEBUG_PING_INTERVAL_MS = 1000;
/** The debug overlay redraws this often (ms). */
export const DEBUG_OVERLAY_REFRESH_MS = 250;
/** The Host is drawn this much larger than Guests (its collision box is the same). */
export const HOST_RENDER_SCALE = 1.15;
/** Radius (m) of the "nose" dot that shows which way an avatar faces. */
export const AVATAR_NOSE_RADIUS_M = 0.1;
/** Corner radius (m) of drawn walls and furniture. */
export const WALL_CORNER_RADIUS_M = 0.06;
/**
 * Direction-B "Auntie's Tablecloth" palette (FR-31, client/public/art/direction-b/README.md).
 * Client rendering only.
 */
export const PALETTE = {
  cini: '#1F5AA6',
  kilim: '#A8323E',
  saffron: '#E8A33D',
  olive: '#6B7F3A',
  lace: '#FFFDF8',
  walnut: '#5A3A22',
  linen: '#EFE6D6',
  /** Darker walnut for text on light fills (the token initials). */
  ink: '#3B2616',
  /** Doily stitching. */
  thread: '#C9B79A',
} as const;
/** In-round colours, built from PALETTE. Client rendering only. */
export const RENDER_COLORS = {
  /** Behind the house (the canvas margin). */
  page: PALETTE.linen,
  /** Base tone of each room's floor; the pattern on top is drawn by client/src/art/house.ts. */
  floor: { bedroom: '#E9D3C0', bathroom: '#DCE6EF', kitchen: '#F3EADB', living: '#F3EADB', hall: '#D9B98F' },
  /** Second tone of each floor pattern (carpet speckle, tile grout, checkers, planks). */
  floorAlt: { bedroom: '#DFC3AD', bathroom: '#1F5AA6', kitchen: '#C8664A', living: '#E7DAC3', hall: '#C79F72' },
  wall: PALETTE.walnut,
  /** The lobby's back wall, seen from the front (FR-37). */
  wallpaper: '#F6E7CC',
  wallpaperStripe: '#EEDAB6',
  /** Wooden furniture; soft furniture uses its own colour below. */
  wood: '#8A5A36',
  woodDark: PALETTE.walnut,
  sofa: PALETTE.olive,
  /** Sofa back and arms. */
  sofaDark: '#5E7033',
  bedSheet: PALETTE.lace,
  blanket: PALETTE.kilim,
  porcelain: PALETTE.lace,
  water: '#9CC3E6',
  stove: '#4A4A4F',
  books: ['#A8323E', '#1F5AA6', '#E8A33D', '#6B7F3A'],
  door: PALETTE.cini,
  /** Hall: the doormat (coir + stripe), the mirror glass, the warm light spilling in by the door. */
  doormat: '#B98A57',
  doormatStripe: PALETTE.walnut,
  mirror: '#CFE3EE',
  doorGlow: PALETTE.saffron,
  /** Slippers lined up by the shoe cabinet, one colour per pair. */
  slippers: ['#A8323E', '#1F5AA6', '#6B7F3A'],
  /** Treats on the tables and the counter: lokum and round cookies on a çini-rimmed dish. */
  lokum: '#E58FA6',
  cookie: '#D9963A',
  dishRim: PALETTE.cini,
  outline: PALETTE.walnut,
  /** Halo at your own character's feet, so you can find yourself. */
  meHalo: PALETTE.lace,
  /** The Auntie's colour (cue rings when she plates or stares). */
  host: PALETTE.kilim,
  /** The Host's own plate cone, drawn faintly in front of them. */
  hostCone: PALETTE.walnut,
  /** Icy ring around a Guest frozen by the stare (FR-13). */
  frozen: '#4FA3E0',
  /** Ring around a Flattered Host (FR-19). */
  flattered: '#E0679B',
  /** Ring around a player who is talking (FR-16). */
  speaking: PALETTE.olive,
} as const;
/** Line widths (px) of the house drawing. Client rendering only. */
export const HOUSE_LINE_PX = { outline: 2.5, detail: 1.5 } as const;
/** Floor pattern cell sizes (m): bathroom tiles, kitchen checkers, hall planks, bedroom carpet speckle. Client rendering only. */
export const FLOOR_PATTERN_M = { bathroom: 0.5, kitchen: 0.75, hallPlank: 0.4, carpet: 0.25, tile: 0.625 } as const;
/** Kilim rugs (m): bedroom, then living room (under the coffee table). x, y, w, h. Client rendering only. */
export const RUGS_M = [
  { x: 2.75, y: 1.25, w: 2.5, h: 2.5 },
  { x: 1.5, y: 8.25, w: 5, h: 2.75 },
  // Hall runner, an L from the living-room doorway to the doormat (floor only, walkable).
  { x: 13.2, y: 9.3, w: 3.75, h: 0.9 },
  { x: 16.05, y: 10.2, w: 0.9, h: 1.85 },
] as const;
/** Size (m) of a kilim motif on a rug. Client rendering only. */
export const KILIM_CELL_M = 0.55;
/** Diameter (m) of a doily on furniture. Client rendering only. */
export const DOILY_M = 0.55;
/**
 * Hall decoration (m), drawing only (the cabinet and mirror are solid furniture in house.json):
 * the doormat inside the front door, the door's frame width (inside its map rect, which is also the goodbye area) and how far it
 * reaches up into the room, the radius of the warm light at the door, and the slippers by the
 * shoe cabinet (pairs, gap between pairs, one slipper's length).
 */
/**
 * Lace antimacassars over sofa and armchair backrests. Client rendering only. One fixed shape,
 * only ever scaled as a whole (never stretched): `aspect` = depth ÷ width; `onBack` = the part of
 * the depth lying on the backrest (the rest hangs onto the seat); `cover` = the share of the
 * backrest (each sofa cushion's, an armchair's between its arms) it covers; `scallopM` = one
 * scallop along the edge (m), the same on every piece so they all read alike.
 */
export const LACE_M = { aspect: 0.36, onBack: 0.6, cover: 0.7, scallopM: 0.085 } as const;
/** The lobby's back wall (FR-37), seen from the front (m, x in map metres). Client rendering only. */
export const LOBBY_DECOR_M = {
  wallTop: 0.25,
  tileBand: 0.22,
  stripe: 0.4,
  window: { x: 1.7, w: 1.5 },
  picture: { cx: 6, w: 1.6 },
  plates: [4.55, 7.45],
  clock: 9.6,
} as const;
export const HALL_DECOR_M = {
  /** The doormat, from the door's rect: a little wider, just inside it. */
  doormat: { dx: -0.1, dy: -1.35, dw: 0.2, h: 0.85 },
  doorFrame: 0.3,
  doorRise: 0.5,
  doorGlowR: 2.8,
  slipperPairs: 3,
  slipperGap: 0.6,
  slipperLen: 0.36,
} as const;
/** Opacity of the warm light at the front door. Client rendering only. */
export const DOOR_GLOW_ALPHA = 0.55;
/**
 * Placeholder colours in the art kit SVGs that are swapped for a player's colour (coat, shoes,
 * the Guest's jumper). Client rendering only.
 */
export const KIT_PLACEHOLDER = { owner: '#E8A33D', ownerDark: '#C98A2E', knit: '#6B7F3A', knitStripe: '#86994F' } as const;
/** The darker shade of a player colour (back shoe, knit stripes) is the colour times this. Client rendering only. */
export const KIT_SHADE = 0.78;
/** Kit icons are rasterised this many times their viewBox size, so they stay sharp. Client rendering only. */
export const KIT_RASTER_SCALE = 3;
/** The house image is painted at this many times its on-screen size, so it stays sharp when scaled up. Client rendering only. */
export const HOUSE_RENDER_SCALE = 2;
/**
 * FR-29: the Phaser canvas renders the house at this many device pixels per game pixel (camera
 * zoom), and text at the same resolution, so the map stays sharp when FIT scales it up to a big
 * window. Client rendering only.
 */
export const GAME_RENDER_SCALE = 2;

/**
 * FR-30 phone play. Client only: the server gets the same input message as from a keyboard.
 * - smallScreenPx: in touch mode, a viewport whose shorter side is under this (CSS px) gets the
 *   phone layout and the follow camera; bigger tablets keep the whole-house view.
 * - viewShortM: the follow camera shows this many metres across the screen's shorter side.
 * - camPadPx: extra room (CSS px) between an overlay (HUD strip, joystick, buttons) and the house
 *   edge when the camera stops there, so nothing in the house is ever hidden under them.
 * - stickRadiusPx / stickDeadZone: joystick knob travel, and the part of it (0…1) that sends no move.
 *   Outside the dead zone the stick always sends length 1 (direction only), as a keyboard does.
 * - doorArrowPx / doorArrowInsetPx: size of the arrow to an off-screen front door, and its gap
 *   from the edge of the clear screen area.
 */
/** FR-37: the walkable living-room lobby. */
export const LOBBY = {
  /** E (or Sit) sits you on the nearest free seat whose point is within this distance (m). */
  sitRangeM: 1.0,
  /** Standing up: you're put this far (m) from the seat, in front of it (or beside it if that's blocked). */
  standOffsetM: 0.85,
  /**
   * Corners kept clear of furniture and seats for the phone's floating controls (m from each
   * corner of the room): code + share, menu + full screen + settings, joystick, Ready + Sit.
   */
  clearCornersM: {
    topLeft: { w: 1.5, h: 1.45 },
    topRight: { w: 1.9, h: 1.45 },
    bottomLeft: { w: 1.4, h: 3.0 },
    bottomRight: { w: 3.0, h: 1.75 },
  },
  /** How often (ms) the phone's Sit button checks for a free seat in range. */
  sitHintMs: 150,
} as const;

export const TOUCH = {
  smallScreenPx: 600,
  viewShortM: 7,
  /** The follow camera aims this far (m) above the character it follows, so name tags clear the HUD. */
  camAimUpM: 0.6,
  camPadPx: 8,
  stickRadiusPx: 52,
  stickDeadZone: 0.25,
  doorArrowPx: 26,
  doorArrowInsetPx: 10,
} as const;
/** Fonts (FR-31): Gluten for titles and bubbles, Nunito for the rest. Self-hosted, no font CDN. */
export const FONTS = { display: 'Gluten', body: 'Nunito' } as const;
/** Opacity of an avatar whose player is reconnecting (FR-17). Client rendering only. */
export const AWAY_AVATAR_ALPHA = 0.45;
/** Opacity of the Host's plate cone. Client rendering only. */
export const HOST_CONE_ALPHA = 0.12;
/** Radius (m) of the plate drawn next to a Guest who is being offered food. Client rendering only. */
export const PLATE_RENDER_RADIUS_M = 0.24;
/** FR-36: the treats on the held plate cover this share of its width; they are drawn as on a dish this big (m), then scaled. Client rendering only. */
export const PLATE_FOOD = { food: 0.66, drawnAsM: 1 } as const;
/** A Guest is drawn this much bigger per fullness level (1 + step × F; collision box unchanged). Client rendering only. */
export const FULLNESS_RENDER_STEP = 0.12;
/** How long (ms) a speech bubble from a one-off event stays up. Client rendering only. */
export const BUBBLE_MS = 1800;
/** The results screen stays up at least this long (ms) before the next round can start (FR-15). */
export const RESULTS_MIN_MS = 5000;
/** The React HUD re-reads the newest snapshot this often (ms). Client rendering only. */
export const HUD_REFRESH_MS = 100;
/** Under this much time left (ms) the HUD timer turns red. Client rendering only. */
export const HUD_TIMER_WARN_MS = 30_000;
/** Size (px) of an ability button's cooldown ring in the Host HUD, and its stroke width. Client rendering only. */
export const HUD_RING_PX = 52;
export const HUD_RING_STROKE_PX = 4;
/** Speech bubble / prompt look. Client rendering only. */
export const BUBBLE_STYLE = {
  fontPx: 16,
  /** Gap (CSS px) kept between a bubble and the edge of what's on screen; near an edge it slides sideways or down. */
  edgeGapPx: 6,
  /** Bubble border width (px). */
  borderPx: 2.5,
  paddingPx: 6,
  cornerPx: 8,
  /** Gap (m) between the top of an avatar and the bubble. */
  gapM: 0.15,
  /** Radius (px) of each "Press SPACE ×3" dot and the gap between them. */
  dotPx: 5,
  dotGapPx: 6,
  /**
   * A bubble slides sideways, off a neighbour's face and name tag, when another avatar stands within
   * this many metres up or down of the speaker (e.g. Auntie close to a Guest during an offer).
   */
  sideStepDyM: 1.6,
  /** Half the width (m) of a face kept clear, when the neighbour's name tag is narrower. */
  faceHalfM: 0.35,
  /** Gap (px) kept between the bubble and that face or tag. */
  sideStepGapPx: 4,
} as const;
/** Colours of bubbles and the refusal prompt. Client rendering only. */
export const BUBBLE_COLORS = {
  fill: PALETTE.lace,
  border: PALETTE.cini,
  text: PALETTE.kilim,
  promptFill: PALETTE.walnut,
  promptBorder: PALETTE.walnut,
  promptText: PALETTE.lace,
  dotEmpty: PALETTE.lace,
  dotFull: PALETTE.saffron,
} as const;
/**
 * Phaser draw order, bottom to top. Client rendering only. Phaser's default depth is 0,
 * so the house sits there and everything that must show on top of it is above 0.
 */
/** Draw order. Characters share one layer and are sorted by their feet (y) inside it. */
/**
 * The ring over a Guest saying goodbye (FR-07) or eating a slice (FR-38), above the name tag:
 * radius and line width (px), gap (px) to the tag. Client rendering only.
 */
export const HOLD_RING = { radiusPx: 15, widthPx: 7, borderPx: 2, gapPx: 3 } as const;
export const HOLD_RING_COLORS = { track: PALETTE.lace, border: PALETTE.walnut, goodbye: PALETTE.olive, slice: PALETTE.kilim } as const;
export const RENDER_DEPTH = { house: 0, item: 1, tray: 1.5, cone: 2, character: 3, teapot: 6, nameTag: 6.5, bubble: 7, doorArrow: 8 } as const;
/**
 * FR-38: the watermelon tray on the coffee table: an oval tray (m) with the slices still owed in a
 * row on it, each sliceM wide; and the small slice drawn on the phone's table arrow (px). Client only.
 */
export const WATERMELON_TRAY = { wM: 1.7, hM: 0.8, rimPx: 3, sliceM: 0.42, arrowSlicePx: 20 } as const;
/** Tea glass drawn over the locked door (FR-12): size (m), and gap (m) between the door and the glass. Client rendering only. */
export const TEAPOT_RENDER = {
  sizeM: 0.7,
  gapM: 0.2,
  /** Steam wisps above the glass, how far each one bobs (px), and one bob's period (ms). */
  wisps: 2,
  wispBobPx: 3,
  wispPeriodMs: 900,
  steamLinePx: 2,
  /** Wisp length and spacing, as fractions of the glass size. */
  wispLen: 0.3,
  wispGap: 0.22,
} as const;
export const TEAPOT_COLORS = { steam: PALETTE.thread } as const;
/** Opacity of the steam wisps. Client rendering only. */
export const TEAPOT_STEAM_ALPHA = 0.9;
/** Drawn size (m) of a coat or a pair of shoes on the floor. Client rendering only. */
export const ITEM_RENDER_SIZE_M = 0.9;
/** The shoes are drawn smaller than that (a pair is narrower than a Guest's body). Drawing only: pickup, spawns and the own-item ring keep ITEM_RENDER_SIZE_M. */
export const SHOES_RENDER_SCALE = 0.75;
/**
 * Your own coat and shoes get a pulsing ring in your colour, centred on the drawing's visible
 * bounds: it reaches pad (fraction of the item size) past them, swings ±pulse, one cycle per periodMs, at this line width (px) and opacity. Client rendering only.
 */
export const MY_ITEM_RING = { pad: 0.08, pulse: 0.08, periodMs: 1400, linePx: 3, alpha: 0.85 } as const;
/** The ring shows only while you are within this distance (m) of the item (Day 7). Client only. */
export const OWN_ITEM_RING_M = 4;
/** The ring fades in or out over this long (ms). Client only. */
export const OWN_ITEM_RING_FADE_MS = 400;

// FR-28 cues: client rendering and sound only, no game rule reads these.
/** Master volume (0–1) of the sound effects, and each sound's own level. */
export const SFX_VOLUME = 0.6;
export const SFX_LEVEL = {
  click: 0.5, press: 0.6, offer: 1.3, refused: 0.8, accepted: 1,
  compliment: 0.8, item: 1, latch: 0.9, escape: 0.9, roundEnd: 0.9,
} as const;
/**
 * The synthesized kettle whistle for tea (FR-12): length (ms), pitch glide from→to (Hz), a second
 * voice this many Hz above, vibrato speed (Hz) and depth (Hz), attack and release (ms), level.
 */
export const KETTLE = {
  ms: 1200, fromHz: 1500, toHz: 2100, detuneHz: 9, vibratoHz: 7, vibratoDepthHz: 35,
  attackMs: 120, releaseMs: 250, level: 0.07,
} as const;
/**
 * One-off visual cues: an expanding ring (ms, how far it grows px, line px), a pop-in (ms),
 * the plate's wiggle on a refusal press (ms, radians), a thing flying away or to a player (ms, px up).
 */
export const CUE_FX = {
  ringMs: 480, ringGrowPx: 28, ringLinePx: 3,
  popMs: 240,
  wiggleMs: 70, wiggleRad: 0.35,
  flyMs: 380, flyUpPx: 26,
} as const;
/** FR-28 gulp: when fullness rises, the token squashes (±amount) and bounces this many times over ms. */
export const GULP_SQUASH = { ms: 420, amount: 0.22, bounces: 2 } as const;
/** FR-28: at full fullness a moving token wobbles (±amount of its scale, one cycle per periodMs). */
export const FULL_WOBBLE = { periodMs: 280, amount: 0.07 } as const;
/**
 * The plate offer's porcelain ring, played right after the "tak" of the plate set down: a few
 * inharmonic partials (Hz) that ring out over ms, starting delayMs after the tak, at this level.
 */
export const PLATE_RING = { partialsHz: [2350, 3720, 5480], ms: 650, delayMs: 35, level: 0.16 } as const;
/**
 * The stare's cartoon "whoop": a quick rising slide (triangle wave, from→to Hz over ms) with a
 * little vibrato (Hz, depth Hz), at this level. Bright and comic, never a "you lost" sound.
 */
export const STARE_WHOOP = { fromHz: 380, toHz: 1250, ms: 300, vibratoHz: 18, vibratoDepthHz: 25, level: 0.2 } as const;
/** An icy chime on each frozen Guest: partials (Hz), ring-out ms, ms between Guests, delay after the sting starts, level. */
export const ICE_CHIME = { partialsHz: [1975, 2960, 3950], ms: 420, staggerMs: 90, delayMs: 300, level: 0.09 } as const;
/**
 * FR-38, synthesized: the watermelon being cut (a few knife chops: band-passed noise bursts with a
 * low "thunk" on the board) and a slice eaten (a short crunch of noise grains). Counts, ms, Hz, levels.
 */
export const WATERMELON_CHOP = { chops: 3, gapMs: 150, ms: 70, bandHz: 2600, q: 1.4, thunkHz: 150, thunkMs: 90, level: 0.5 } as const;
export const SLICE_CRUNCH = { grains: 4, gapMs: 55, ms: 40, bandHz: 3400, q: 0.9, level: 0.35 } as const;
/** FR-28: camera shake when the door locks or a Guest escapes (≤ 150 ms; intensity is a fraction of the view). */
export const CAMERA_SHAKE = { ms: 140, intensity: 0.006 } as const;
/**
 * FR-36: the drawn characters (client/src/art/characters.ts). Client rendering only: the collision
 * box stays AVATAR_SIZE, and nothing here changes a rule.
 * - widthM: the drawing's frame width (m) for a Guest (the Auntie × HOST_RENDER_SCALE). A Guest at
 *   fullness 4 is about 0.8 m wide, narrower than every doorway (1.25 m and up).
 * - groundOffsetM: the feet stand this far below the collision box's centre (top-down "standing" look).
 * - rasterScale: textures are drawn at this many px per game px (sharp under the camera zoom).
 * - viewHysteresisRad: the view (front / back / side) only changes this far past a sector edge,
 *   so a Guest walking on a diagonal doesn't flicker between two views.
 * - walk: one step's length (ms), the body bob and foot lift (frame units, 100 = frame width).
 * - idle: a slow breath (period ms, head rise in frame units).
 * - pointerMinCssPx: the facing pointer is never drawn shorter than this on screen.
 * - frozenSparkleMs: the two ice sparkles twinkle with this period.
 */
export const CHARACTER_RENDER = {
  widthM: 0.92,
  groundOffsetM: 0.15,
  rasterScale: 3,
  viewHysteresisRad: Math.PI / 18,
  walk: { stepMs: 260, bob: 3, footLift: 4.5 },
  idle: { periodMs: 2600, rise: 1.2 },
  pointerMinCssPx: 11,
  frozenSparkleMs: 900,
} as const;
/** Outline width (px) of the refusal prompt's dots. */
export const RENDER_LINE_PX = { avatar: 2.5 } as const;
/** Ring widths (frame units) at the feet: own halo (lace on walnut), frozen (icy), flattered (pink). */
export const CHARACTER_RING = { meLace: 3, meEdge: 5.6, state: 3.4 } as const;
/**
 * FR-36 Block 2: name tags above the heads. maxWidthPx: longer names end in "…". gapPx: between
 * the head and the tag, and between tags. Where tags would overlap, a tag first slides sideways (at
 * most maxShift × its width, so it stays over its own head; sideCost weighs a px sideways against a
 * px upwards), else stacks upwards. easeMs: how fast a tag glides to a new spot (exponential, so
 * tags never jump). Speaking (FR-16) shows as a small sound icon in the tag.
 */
export const NAME_TAG = {
  fontPx: 12,
  paddingX: 5,
  paddingY: 2,
  cornerPx: 6,
  borderPx: 1.5,
  maxWidthPx: 118,
  gapPx: 3,
  easeMs: 110,
  maxShift: 0.5,
  sideCost: 0.5,
  iconPx: 11,
  iconGapPx: 3,
} as const;
export const NAME_TAG_COLORS = {
  fill: PALETTE.lace,
  text: PALETTE.ink,
  border: PALETTE.walnut,
  meFill: PALETTE.saffron,
  meText: PALETTE.ink,
  icon: PALETTE.olive,
  /** FR-37: the Ready tick in the lobby. */
  ready: PALETTE.olive,
} as const;

/** FR-03: 1 Host + 2 Guests. With 2 Guests the win rule (more than half) means both must escape. */
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;
/** Kick: a player the room creator removed from the lobby can't rejoin that room for this long (ms). */
export const KICK_BAN_MS = 10 * 60_000;
/** Home re-counts the minutes left of a kick ban this often (ms). */
export const KICK_WAIT_TICK_MS = 15_000;
/** Lobby hint only: below this many players the lobby says "Best with … or more" (Start still works). */
export const RECOMMENDED_PLAYERS = 4;

/** Room code letters: A–Z without I and O (24 letters). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 4;

export const NICKNAME_MIN_LEN = 2;
export const NICKNAME_MAX_LEN = 16;

/** Role card + countdown before a round starts (ms) — FR-03 / FR-04. */
export const COUNTDOWN_MS = 5000;
/** Round length (ms), counted from the end of the countdown — FR-08. DEV_ROUND_SECONDS overrides it on the server. */
export const ROUND_MS = 180_000;

/** A room with no players is deleted after this long (ms). */
export const ROOM_EMPTY_TTL_MS = 5 * 60_000;
/** How often the server looks for empty rooms to delete (ms). */
export const ROOM_SWEEP_INTERVAL_MS = 30_000;

/**
 * Most rooms with players open at once; MAX_ROOMS on the server overrides it. When full, only
 * creating a room is refused (joining, rejoining and "One more round!" keep working). Provisional
 * until the Fly load test (fly.toml's connection limit is sized from it).
 */
export const MAX_ROOMS_DEFAULT = 20;
/** A room where nobody sent anything for this long (ms) is closed: friends may only be talking. */
export const ROOM_IDLE_CLOSE_MS = 30 * 60_000;
/** "Still here?" goes to everyone in an idle room this long (ms) before it closes. */
export const ROOM_IDLE_WARN_MS = 2 * 60_000;
/** How often the server looks for idle rooms (ms). */
export const ROOM_IDLE_CHECK_MS = 10_000;
/** The server's status line ([load]): how often (ms) while at least one room is open. */
export const STATUS_LOG_INTERVAL_MS = 60_000;
/** The same in load-test mode (ms). */
export const STATUS_LOG_INTERVAL_LOAD_TEST_MS = 10_000;
/** On Fly.io: with no rooms and no connections for this long (ms), the server exits and the machine stops. */
export const SERVER_IDLE_EXIT_MS = 10 * 60_000;
/** How often the server checks whether it may exit (ms). */
export const SERVER_IDLE_CHECK_MS = 30_000;
/** The only Fly app where load-test mode (LOAD_TEST, LOAD_TEST_KEY) may run. */
export const LOAD_TEST_APP = 'yjgh-loadtest';
/** A load-test key on Fly must be at least this long (characters). */
export const LOAD_TEST_KEY_MIN_LENGTH = 32;

// --- Wire format (Day 8 part 2b) ---------------------------------------------------------------
/**
 * Client and server must speak the same wire format. The itch.io page and the Fly server are
 * updated separately: a client with another version is refused and asked to refresh the page.
 * Bump it whenever a message changes shape.
 */
export const PROTOCOL_VERSION = 2;
/** Snapshot positions travel as whole centimetres (1 m = 100), i.e. at most 0.5 cm (0.24 px) off. */
export const WIRE_POS_PER_M = 100;
/** Facing angles travel as whole degrees. */
export const WIRE_DEG_PER_RAD = 180 / Math.PI;
/**
 * Every this many snapshots (2 s at TICK_HZ) a room sends its whole state again instead of only
 * what changed. Each room starts at its own offset, so the rooms don't all send it in one tick.
 */
export const SNAPSHOT_KEYFRAME_EVERY = 2 * TICK_HZ;
/** A client that missed a snapshot asks for the whole state; at most this often (ms) per player. */
export const SNAPSHOT_RESYNC_MIN_MS = 500;
/** Client: create/join wait this long (ms) for a sleeping server to wake up before failing. */
export const WAKE_WAIT_MS = 30_000;
/** Client: on Home with no room, the connection closes after this long (ms) unused, so the server can sleep. */
export const HOME_IDLE_DISCONNECT_MS = 2 * 60_000;
/** Client: after a dropped connection, stop retrying this long (ms) after the server has let our place go. */
export const RECONNECT_GIVE_UP_MARGIN_MS = 15_000;

/** FR-17: a Guest who drops out keeps their place this long (ms); after it they leave the round (and the room). */
export const RECONNECT_GUEST_MS = 30_000;
/** FR-17: the round is voided once the Host has been gone longer than this (ms). */
export const RECONNECT_HOST_MS = 15_000;
/** FR-17: no input for this long (ms) while playing → "Still there?". */
export const AFK_PROMPT_MS = 60_000;
/** FR-17: no input for this long (ms) while playing → treated as disconnected. */
export const AFK_DROP_MS = 90_000;
/**
 * PRD §9.8: create/join attempts allowed per IP in JOIN_RATE_WINDOW_MS. Raised from 10: friends on one
 * Wi-Fi share an IP, so 6 joins, a couple of code typos each and a router blip's rejoins must all fit.
 */
export const JOIN_RATE_MAX = 30;
/** PRD §9.8: the join rate-limit window (ms). */
export const JOIN_RATE_WINDOW_MS = 60_000;
/**
 * Invite link: room peeks allowed per IP in JOIN_RATE_WINDOW_MS (counted apart from joins). Six friends
 * on one Wi-Fi each re-peeking every PEEK_REPEAT_MS is 24 a minute, plus page loads.
 */
export const PEEK_RATE_MAX = 60;
/** Invite link: how often Home asks again while the room is full or mid-round (ms). */
export const PEEK_REPEAT_MS = 15_000;

// FR-16 voice chat. Audio goes player to player (WebRTC); the server only relays the set-up messages.
/** Public STUN server(s): lets each browser find its public address. It sees players' IPs, as STUN does. */
export const VOICE_STUN_URLS = ['stun:stun.l.google.com:19302'] as const;
/** Voice peers per player: everyone else in a full room (full mesh). */
export const VOICE_MAX_PEERS = 5;
/** Longest session description (SDP) the server relays, in characters. */
export const VOICE_SDP_MAX_CHARS = 20_000;
/** Longest ICE candidate line the server relays, in characters. */
export const VOICE_CANDIDATE_MAX_CHARS = 1_000;
/** Voice set-up messages one socket may send per second; more are dropped. */
export const VOICE_SIGNAL_MAX_HZ = 100;
/** Microphone processing asked of the browser. */
export const VOICE_MIC_SETTINGS = { echoCancellation: true, noiseSuppression: true, autoGainControl: true } as const;
/** Volume of a player you haven't changed (0–1). */
export const VOICE_DEFAULT_VOLUME = 1;
/** Step of the per-player volume slider (0–1). Client only. */
export const VOICE_VOLUME_STEP = 0.05;
/** Audio level (RMS, 0–1) above which a player counts as talking, for the speaking ring. Client only. */
export const VOICE_SPEAKING_LEVEL = 0.03;
/** The speaking ring stays this long (ms) after the level drops, so it doesn't flicker. Client only. */
export const VOICE_SPEAKING_HOLD_MS = 300;
/** How often (ms) the client measures audio levels. Client only. */
export const VOICE_LEVEL_INTERVAL_MS = 100;

// FR-18 round telemetry: one anonymous JSON line per round, kept on the server for 90 days.
/** Days a telemetry line is kept; older lines are dropped (PRD §11). */
export const TELEMETRY_KEEP_DAYS = 90;
/** How often (ms) the server drops old telemetry lines (also once at start-up). */
export const TELEMETRY_PRUNE_INTERVAL_MS = 24 * 60 * 60_000;
/** The telemetry file's name, inside TELEMETRY_DIR (server env) or `telemetry/` at the repo root. */
export const TELEMETRY_FILE_NAME = 'rounds.jsonl';

/** FR-17: random bytes in a session token (shown as base64url). */
export const SESSION_TOKEN_BYTES = 18;

/**
 * Player colours, indexed by PlayerInfo.colorIndex. Okabe–Ito palette (colour-blind safe);
 * avatars also show initials so colour is never the only cue (PRD §10).
 */
export const PLAYER_COLORS = [
  '#E69F00', // orange
  '#56B4E9', // sky blue
  '#009E73', // green
  '#F0E442', // yellow
  '#CC79A7', // pink
  '#D55E00', // vermillion
] as const;

// Networking defaults for local dev. Production overrides them with env vars
// (server: PORT, CLIENT_ORIGIN; client: VITE_SERVER_URL).
/** Game server port. */
export const DEFAULT_SERVER_PORT = 3001;
/** Origin of the Vite dev client, allowed by the server's CORS. */
export const DEFAULT_CLIENT_ORIGIN = 'http://localhost:8080';

/** The public game address (Fly.io). The itch.io build connects here, and its links open it. */
export const PUBLIC_GAME_URL = 'https://you-just-got-here.fly.dev';
/**
 * Browser origins (besides the game's own and CLIENT_ORIGIN) whose pages may open a Socket.io
 * connection: the host itch.io serves uploaded HTML games from, inside its iframe. Exact matches only.
 */
export const EXTRA_ALLOWED_ORIGINS = ['https://html-classic.itch.zone'] as const;
