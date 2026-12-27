import { EventBus } from '../EventBus';
import { GameObjects, Input, Scene } from 'phaser';
import {
    ACTION,
    AWAY_AVATAR_ALPHA,
    AVATAR_SIZE,
    BUBBLE_COLORS,
    BUBBLE_STYLE,
    CAMERA_SHAKE,
    CUE_FX,
    FULL_WOBBLE,
    HOLD_RING,
    HOLD_RING_COLORS,
    holdRing,
    FULLNESS_MAX,
    GULP_SQUASH,
    PALETTE,
    FONTS,
    GAME_RENDER_SCALE,
    HOUSE_RENDER_SCALE,
    CHARACTER_RENDER,
    CHARACTER_RING,
    NAME_TAG,
    NAME_TAG_COLORS,
    HOST_CONE_ALPHA,
    HOST_RENDER_SCALE,
    HOUSE_MAP,
    LOBBY_MAP,
    ITEM_RENDER_SIZE_M,
    SHOES_RENDER_SCALE,
    MY_ITEM_RING,
    OWN_ITEM_RING_FADE_MS,
    OWN_ITEM_RING_M,
    WATERMELON_TRAY,
    watermelonTable,
    PLATE_CONE_HALF_ANGLE_RAD,
    PLATE_RANGE_M,
    PLATE_RENDER_RADIUS_M,
    PLAYER_COLORS,
    PX_PER_M,
    RENDER_COLORS,
    RENDER_DEPTH,
    REFUSAL_PRESSES_NEEDED,
    TEAPOT_COLORS,
    TEAPOT_RENDER,
    TEAPOT_STEAM_ALPHA,
    RENDER_LINE_PX,
    TOUCH,
    type AvatarState,
    type ItemState,
    type Snapshot,
    type Pose,
} from '@yjgh/shared';
import { t } from '../../i18n/t';
import { resetMove, sendInput, stopMoving } from '../../net/input';
import { clearTouchInput, spacePress, touchInput } from '../../net/touchInput';
import { isSmallTouch, isTouchMode } from '../../ui/touchMode';
import { session, type Cue } from '../../net/session';
import { spectate } from '../../net/spectate';
import { getSettings } from '../../settings';
import { isSpeaking } from '../../net/voice';
import { noteFrame } from '../../net/netDebug';
import { ITEM_VISUAL, TEX } from './Preloader';
import { CHAR_FRAME, CHAR_GROUND_Y, CHAR_SHADOW, CHAR_TOP_Y, SIT_DROP, plateAnchor, stickyView, type Look, type View } from '../../art/characters';
import { CharacterTextures, rasterPxPerUnit, type Part } from '../characterTextures';

type MoveKeys = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd' | 'use' | 'tea' | 'stare' | 'compliment', Input.Keyboard.Key>;

/** FR-36: one drawn character. Positions inside are px; u = px per frame unit (100 units = the frame width). */
interface AvatarSprite {
    /** At the feet (ground point); its depth sorts characters by y. */
    root: GameObjects.Container;
    /** The figure (legs, body, head, plate): mirrored for the left view, squashed for the gulp. */
    fig: GameObjects.Container;
    parts: Record<Part, GameObjects.Image>;
    /** Shown while the hands hold a plate (anim 'offered' / 'eating'). */
    plate: GameObjects.Image;
    plateScale: number;
    /** The facing pointer on the shadow's rim (at the exact angle). */
    pointer: GameObjects.Graphics;
    /** Icy ring at the feet while a Guest is frozen (FR-13), pink while the Host is Flattered (FR-19). */
    ring: GameObjects.Graphics;
    ringAnim: 'frozen' | 'flattered';
    sparkles: GameObjects.Graphics | null;
    tag: NameTag;
    look: Look;
    /** The view shown (with hysteresis), so diagonals don't flicker. */
    view: { view: View; mirror: boolean } | null;
    u: number;
    /** For the FR-28 cues: the old token's radius (px); and the figure's height (px). */
    radius: number;
    heightPx: number;
    /** Walk and idle are offset per character, so a group doesn't move in lockstep. */
    phase: number;
    /** FR-28 gulp: last fullness seen, and when (local ms) the squash started. */
    fullness: number;
    squashAt: number;
}

/** FR-36 Block 2: the nickname over a character's head; my own is saffron. */
interface NameTag {
    bg: GameObjects.Graphics;
    text: GameObjects.Text;
    /** FR-16: a small sound icon at the tag's left while this player talks. */
    icon: GameObjects.Graphics;
    speaking: boolean;
    /** FR-37: a green tick at the tag's right while this player is Ready (lobby only). */
    tick: GameObjects.Graphics;
    ready: boolean;
    isMe: boolean;
    w: number;
    h: number;
    /** Centre (px) this frame, and its eased offset from the spot right over the head. */
    x: number;
    y: number;
    dx: number;
    dy: number;
    placed: boolean;
}

/** A coat or pair of shoes on the floor; your own items also get a pulsing ring. */
interface ItemSprite {
    img: GameObjects.Image;
    ring: GameObjects.Graphics | null;
    /** The ring's fade, 0–1: it shows only while I'm within OWN_ITEM_RING_M (Day 7). */
    fade: number;
    /** Offset (px) from the item's box centre to the centre of its visible drawing. */
    dx: number;
    dy: number;
}

/** A text on a rounded box (speech bubble or prompt). */
interface Label {
    bg: GameObjects.Graphics;
    text: GameObjects.Text;
    /** Text currently drawn, so the box is only redrawn when it changes. */
    shown: string;
    /** The box's size (px), for keeping it on screen. */
    w: number;
    h: number;
}

/** How often (ms) the phone canvas is checked against its container. */
const FIT_CHECK_MS = 250;

/** Is the keyboard focus in a text field, slider or menu (where keys belong to the page)? */
function typingInField (): boolean
{
    const el = document.activeElement;
    return el instanceof HTMLElement && el.matches('input, textarea, select, [contenteditable]');
}

/** '#RRGGBB' → 0xRRGGBB for Phaser fill colours. */
const hex = (c: string): number => parseInt(c.slice(1), 16);

// Renders server state only — no game rules here (CLAUDE.md, PRD §12.2).
// Reads WASD / arrows and hands the raw direction to the network layer; draws the
// house and every avatar (including your own) from interpolated snapshots.
export class Game extends Scene
{
    private keys: MoveKeys | null = null;
    private avatars = new Map<string, AvatarSprite>();
    private items = new Map<string, ItemSprite>();
    /** The Host's own plate cone (120°, PLATE_RANGE_M), drawn only on the Host's screen. */
    private cone: GameObjects.Graphics | null = null;
    /** One speech bubble per player, reused. */
    private bubbles = new Map<string, Label>();
    /** FR-07 / FR-38: the progress ring over a Guest saying goodbye or eating a slice, by player id. */
    private holdRings = new Map<string, { g: GameObjects.Graphics; top: number }>();
    /** "Press SPACE ×3!" under my own avatar while I'm offered a plate. */
    private prompt: { label: Label; dots: GameObjects.Graphics } | null = null;
    /** FR-12: a steaming tea glass over the front door while it is locked. */
    private teapot: { pot: GameObjects.Image; steam: GameObjects.Graphics } | null = null;
    /** Pixel offset that centres the map in the canvas. */
    private ox = 0;
    private oy = 0;
    /** FR-30: the view last applied (mode + container size + overlay insets), to redo it only on change. */
    private viewKey = '';
    /** Follow camera (phones) or the whole house (computers, big tablets). */
    private follow = false;
    /** CSS px covered by the phone overlays on each side of the map (HUD strip, joystick, buttons). */
    private insets = { top: 0, left: 0, right: 0, bottom: 0 };
    private insetsAt = -Infinity;
    /** Last time (local ms) the phone canvas was checked against its container. */
    private fitCheckAt = -Infinity;
    /** FR-30: points to the front door when it is off screen (phones only). */
    private doorArrow: GameObjects.Graphics | null = null;
    /** FR-38: while I owe a slice the arrow points to the table instead, with a small slice on it. */
    private arrowSlice: GameObjects.Image | null = null;
    /** FR-38: the watermelon tray on the coffee table, redrawn when the slices left change. */
    private tray: { g: GameObjects.Graphics; slices: GameObjects.Image[]; left: number } | null = null;
    /** Local ms of the last frame, for the own-item ring's fade. */
    private lastFrameAt = 0;
    /** Dev-only check hook: the follow camera centres on this point (m) instead of me. */
    private followAt: { x: number; y: number } | null = null;
    /** FR-37: the walkable lobby (the living room, everyone a Guest) instead of a round. */
    private lobby = false;

    /** The map shown: the lobby's living room or the house. */
    private get map () { return this.lobby ? LOBBY_MAP : HOUSE_MAP; }

    constructor ()
    {
        super('Game');
    }

    create ()
    {
        // FR-29: the canvas is the house at GAME_RENDER_SCALE; zoom the camera so the scene keeps
        // drawing in plain game px (0…960 × 0…672) and the house fills the canvas.
        this.ox = 0;
        this.oy = 0;
        this.lobby = session.room?.phase === 'lobby';
        // On phones (FR-30) updateView() switches to the follow camera instead; it runs every frame.
        this.viewKey = '';
        this.updateView(performance.now());
        this.drawHouse();

        const kb = this.input.keyboard; // KeyboardPlugin | null in Phaser 4 types
        if (kb)
        {
            const K = Input.Keyboard.KeyCodes;
            // FR-37: in the lobby the page has text fields and sliders, so keys aren't captured
            // (the browser still gets them); update() ignores them while a field has the focus.
            const cap = !this.lobby;
            const key = (code: number) => kb.addKey(code, cap);
            this.keys = {
                up: key(K.UP), down: key(K.DOWN), left: key(K.LEFT), right: key(K.RIGHT),
                w: key(K.W), a: key(K.A), s: key(K.S), d: key(K.D),
                use: key(K.E), tea: key(K.Q), stare: key(K.R),
                compliment: key(K.F),
            };
            // Space is counted per key-down (not held): Host = offer a plate, Guest = refuse (Block 5).
            // The Key's 'down' event fires once per press (emitOnRepeat defaults to false), and
            // capturing the key stops the page from scrolling.
            // FR-28: spacePress also plays a tick and a plate wiggle while a plate is held out to me.
            // The on-screen "Plate" and "No, thank you!" buttons (FR-30) call the same function.
            if (!this.lobby) kb.addKey(K.SPACE).on('down', () => spacePress());
        }
        resetMove();
        this.cone = this.makeHostCone();

        // Alt-tab / switching tabs: release every held key and tell the server to stop now.
        // (Phaser resets keys on its own blur too, but frames pause in a hidden tab, so
        // update() would never send the zero input.)
        const onBlur = () => this.releaseKeys();
        const onVisibility = () => { if (document.hidden) this.releaseKeys(); };
        window.addEventListener('blur', onBlur);
        document.addEventListener('visibilitychange', onVisibility);
        // Scene stop or the whole game being destroyed (React unmounts it when the round ends).
        const cleanup = () => {
            window.removeEventListener('blur', onBlur);
            document.removeEventListener('visibilitychange', onVisibility);
            stopMoving();
        };
        this.events.once('shutdown', cleanup);
        this.events.once('destroy', cleanup);

        // Dev-only hook for the scripted phone checks (camera vs. overlays); not in production builds.
        if (import.meta.env.DEV) (window as unknown as { __yjghGame?: Game }).__yjghGame = this;

        EventBus.emit('current-scene-ready', this);
    }

    update ()
    {
        // Keys typed into a field (a nickname, a volume slider's arrows) never move the character.
        const k = typingInField() ? null : this.keys;
        // Raw direction only (−1, 0, 1 per axis). The server normalises diagonals and applies speed.
        let x = 0, y = 0, actions = 0;
        if (k)
        {
            x = Number(k.right.isDown || k.d.isDown) - Number(k.left.isDown || k.a.isDown);
            y = Number(k.down.isDown || k.s.isDown) - Number(k.up.isDown || k.w.isDown);
            // Held keys as ACTION bits; the server decides what they do (pickup, goodbye…).
            // F: the Guest's compliment, or the Host's watermelon (FR-38).
            const fBit = this.iAmHost() ? ACTION.watermelon : ACTION.compliment;
            actions = (k.use.isDown ? ACTION.use : 0) | (k.tea.isDown ? ACTION.tea : 0)
                | (k.stare.isDown ? ACTION.stare : 0) | (k.compliment.isDown ? fBit : 0);
        }
        // FR-30: the on-screen joystick and buttons go through the same input message. Keys win
        // for movement if both are used at once; held buttons add their bits.
        if (x === 0 && y === 0)
        {
            x = touchInput.moveX;
            y = touchInput.moveY;
        }
        sendInput(x, y, actions | touchInput.actions);
        const now = performance.now();
        this.updateView(now);
        const poses = session.snapshots.sample(now);
        this.drawItems(session.snapshots.latest()?.items ?? [], now, session.me ? poses.get(session.me) : undefined);
        if (session.room?.phase === 'playing') noteFrame(now, session.snapshots, this.game.loop.actualFps); // ?debug=1 only
        // State that isn't interpolated (refusals, fullness) comes from the newest snapshot, so
        // e.g. the refusing player's dots fill without the interpolation delay.
        const latest = new Map((session.snapshots.latest()?.avatars ?? []).map((a) => [a.id, a]));
        this.drawAvatars(poses, latest, now);
        this.playCues(poses);
        this.drawHostCone(poses);
        this.drawHoldRings(latest);
        this.drawBubbles(poses, latest, now);
        this.drawRefusePrompt(poses, latest);
        this.drawTeapot(session.snapshots.latest(), now);
        this.drawTray(session.snapshots.latest());
        this.followCamera(poses);
        this.drawDoorArrow(latest.get(session.me ?? '')?.owesSlice === true);
    }

    /** In a round, as the Host (in the lobby everyone is a Guest). */
    private iAmHost (): boolean
    {
        return !this.lobby && session.room !== null && session.me !== null && session.room.hostId === session.me;
    }

    /**
     * FR-38: the tray on the coffee table, with one slice per Guest who still owes one. Drawn once
     * the watermelon is cut (the snapshot says how many are left), and redrawn when that changes.
     */
    private drawTray (snap: Snapshot | undefined)
    {
        const left = this.lobby ? undefined : snap?.watermelon?.left;
        if (left === undefined)
        {
            if (this.tray) { this.tray.g.destroy(); for (const s of this.tray.slices) s.destroy(); this.tray = null; }
            return;
        }
        if (this.tray && this.tray.left === left) return;
        const t = watermelonTable(HOUSE_MAP);
        const cx = this.ox + this.px(t.x + t.w / 2), cy = this.oy + this.px(t.y + t.h / 2);
        if (!this.tray)
        {
            const g = this.add.graphics().setDepth(RENDER_DEPTH.tray);
            const w = this.px(WATERMELON_TRAY.wM), h = this.px(WATERMELON_TRAY.hM);
            g.fillStyle(hex(PALETTE.saffron));
            g.fillEllipse(cx, cy, w, h);
            g.lineStyle(WATERMELON_TRAY.rimPx, hex(RENDER_COLORS.outline));
            g.strokeEllipse(cx, cy, w, h);
            g.fillStyle(hex(PALETTE.lace));
            g.fillEllipse(cx, cy, w * 0.84, h * 0.74);
            this.tray = { g, slices: [], left: -1 };
        }
        for (const s of this.tray.slices) s.destroy();
        const size = this.px(WATERMELON_TRAY.sliceM);
        // A row across the tray; with many slices they overlap a little, never past the rim.
        const span = this.px(WATERMELON_TRAY.wM) * 0.84 - size;
        const step = left > 1 ? Math.min(size * 0.9, span / (left - 1)) : 0;
        this.tray.slices = Array.from({ length: left }, (_, i) =>
            this.add.image(cx + (i - (left - 1) / 2) * step, cy, TEX.watermelon).setDisplaySize(size, size).setDepth(RENDER_DEPTH.tray));
        this.tray.left = left;
    }

    // ---- FR-30: view (whole house vs. follow camera) ----------------------------------------

    /**
     * Picks the view for the current screen and applies it when anything changed: the mode, the
     * map container's size (resize, rotation, fullscreen) or the overlays' insets.
     * - Computers and big tablets: the canvas is the whole house at GAME_RENDER_SCALE and FIT
     *   scales it into its cell (FR-29, unchanged).
     * - Phones: the canvas takes the container's shape and the camera follows me, showing
     *   TOUCH.viewShortM metres across the shorter side. Its bounds reach past the house by the
     *   overlays' size, so where the camera stops at a house edge, that edge sits clear of the
     *   HUD strip, the joystick and the buttons.
     */
    private updateView (now: number)
    {
        const parent = this.game.canvas?.parentElement;
        const pw = parent?.clientWidth ?? 0, ph = parent?.clientHeight ?? 0;
        if (!parent || pw === 0 || ph === 0) return;
        const follow = isSmallTouch();
        if (follow && now - this.insetsAt > 500)
        {
            this.insets = this.measureInsets(parent);
            this.insetsAt = now;
        }
        // Phones: if the canvas no longer fills its container, refit it. When the layout changes
        // under it (a computer switching to the phone layout mid-round), Phaser's FIT refresh can
        // measure the container mid-change, then keep that size: its own check sees nothing new.
        if ((follow || this.lobby) && now - this.fitCheckAt > FIT_CHECK_MS)
        {
            this.fitCheckAt = now;
            const r = this.game.canvas.getBoundingClientRect();
            if (Math.abs(r.width - pw) > 2 || Math.abs(r.height - ph) > 2)
            {
                this.scale.getParentBounds();
                this.scale.refresh();
            }
        }
        const i = this.insets;
        const key = this.lobby ? `l|${pw}|${ph}` : follow ? `f|${pw}|${ph}|${i.top}|${i.left}|${i.right}|${i.bottom}` : 'house';
        if (key === this.viewKey) return;
        this.viewKey = key;
        this.follow = follow && !this.lobby;

        const R = GAME_RENDER_SCALE;
        const hw = this.map.width * PX_PER_M, hh = this.map.height * PX_PER_M;
        const cam = this.cameras.main;
        if (this.lobby)
        {
            // FR-37: the whole room, as big as fits, centred: no moving camera, on any screen.
            this.resizeCanvas(Math.round(pw * R), Math.round(ph * R));
            cam.removeBounds();
            cam.setZoom(Math.min(pw / hw, ph / hh) * R).centerOn(hw / 2, hh / 2);
            return;
        }
        if (!follow)
        {
            this.resizeCanvas(hw * R, hh * R);
            cam.removeBounds();
            cam.setZoom(R).centerOn(hw / 2, hh / 2);
            this.doorArrow?.setVisible(false);
            return;
        }
        this.resizeCanvas(Math.round(pw * R), Math.round(ph * R));
        const zoom = Math.min(pw, ph) * R / (TOUCH.viewShortM * PX_PER_M);
        cam.setZoom(zoom);
        const css = zoom / R; // CSS px per world px
        const pad = TOUCH.camPadPx;
        const l = (i.left + pad) / css, r = (i.right + pad) / css;
        const t = (i.top + pad) / css, b = (i.bottom + pad) / css;
        cam.setBounds(-l, -t, hw + l + r, hh + t + b);
    }

    /** Sets the canvas (game) size and the main camera to match; FIT then fills the container. */
    private resizeCanvas (w: number, h: number)
    {
        if (this.scale.gameSize.width !== w || this.scale.gameSize.height !== h) this.scale.setGameSize(w, h);
        this.cameras.main.setSize(w, h);
    }

    /** CSS px each phone overlay covers from its side of the map container ([data-cam-avoid] on it). */
    private measureInsets (parent: HTMLElement)
    {
        const pr = parent.getBoundingClientRect();
        const out = { top: 0, left: 0, right: 0, bottom: 0 };
        for (const el of document.querySelectorAll<HTMLElement>('[data-cam-avoid]'))
        {
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            switch (el.dataset.camAvoid)
            {
                case 'top': out.top = Math.max(out.top, Math.ceil(r.bottom - pr.top)); break;
                case 'left': out.left = Math.max(out.left, Math.ceil(r.right - pr.left)); break;
                case 'right': out.right = Math.max(out.right, Math.ceil(pr.right - r.left)); break;
                case 'bottom': out.bottom = Math.max(out.bottom, Math.ceil(pr.bottom - r.top)); break;
            }
        }
        return out;
    }

    /**
     * Phones: keep my character in the middle (the camera bounds stop it past the house edges).
     * Once I've escaped (no avatar of mine), follow the player I'm watching, or the free-look point
     * after a drag (both chosen in the "Watching" bar, net/spectate.ts).
     */
    private followCamera (poses: Map<string, Pose>)
    {
        if (!this.follow) return;
        const cam = this.cameras.main;
        const me = session.me ? poses.get(session.me) : undefined;
        let at: { x: number; y: number } | undefined = this.followAt ?? me;
        // Following a character (me, or the player I watch): aim a little above them, so the
        // name tags over a group clear the HUD strip. The bounds below still stop at the house's
        // edges (clear of the overlays), so the character itself stays clear of the buttons.
        let aimUp = this.followAt ? 0 : TOUCH.camAimUpM;
        if (!at)
        {
            const s = spectate.get();
            at = s.free ?? (s.targetId ? poses.get(s.targetId) : undefined);
            if (s.free) aimUp = 0;
        }
        if (at) cam.centerOn(this.px(at.x), this.px(at.y - aimUp));
        else if (!this.spectateStarted) cam.centerOn(this.px(this.map.width / 2), this.px(this.map.height / 2));
        this.spectateStarted = !me;
        // Where the camera really is (after its bounds), so a drag starts from what's on screen.
        const v = cam.worldView;
        spectate.reportView((v.x + v.width / 2) / PX_PER_M, (v.y + v.height / 2) / PX_PER_M, (cam.zoom / GAME_RENDER_SCALE) * PX_PER_M);
    }
    /** True while I have no avatar (escaped): then a lost target keeps the camera where it was. */
    private spectateStarted = false;

    /** The part of the screen not covered by overlays, in world px (phones only). */
    clearView ()
    {
        const cam = this.cameras.main;
        const v = cam.worldView;
        const css = cam.zoom / GAME_RENDER_SCALE;
        const i = this.insets;
        return {
            x: v.x + i.left / css, y: v.y + i.top / css,
            w: v.width - (i.left + i.right) / css, h: v.height - (i.top + i.bottom) / css,
        };
    }

    /**
     * FR-30: an arrow at the edge of the clear screen area, pointing to the front door when it's
     * off screen. FR-38: while I owe a slice it points to the table instead, with a small slice on it.
     */
    private drawDoorArrow (toTable: boolean)
    {
        if (!this.follow)
        {
            this.doorArrow?.setVisible(false);
            this.arrowSlice?.setVisible(false);
            return;
        }
        const d = toTable ? watermelonTable(HOUSE_MAP) : HOUSE_MAP.door;
        const dx = this.px(d.x + d.w / 2), dy = this.px(d.y + d.h / 2);
        const css = this.cameras.main.zoom / GAME_RENDER_SCALE;
        const inset = (TOUCH.doorArrowInsetPx + TOUCH.doorArrowPx / 2) / css;
        const c = this.clearView();
        const inside = dx >= c.x && dx <= c.x + c.w && dy >= c.y && dy <= c.y + c.h;
        if (!this.doorArrow)
        {
            // An arrow pointing along +x, 1 unit long; scaled to TOUCH.doorArrowPx below.
            const g = this.add.graphics().setDepth(RENDER_DEPTH.doorArrow);
            g.fillStyle(hex(PALETTE.saffron));
            g.lineStyle(0.09, hex(RENDER_COLORS.outline));
            g.beginPath();
            g.moveTo(0.5, 0);
            g.lineTo(-0.4, -0.42);
            g.lineTo(-0.2, 0);
            g.lineTo(-0.4, 0.42);
            g.closePath();
            g.fillPath();
            g.strokePath();
            this.doorArrow = g;
        }
        this.doorArrow.setVisible(!inside);
        if (!this.arrowSlice) this.arrowSlice = this.add.image(0, 0, TEX.watermelon).setDepth(RENDER_DEPTH.doorArrow);
        this.arrowSlice.setVisible(!inside && toTable);
        if (inside) return;
        // From the middle of the clear area towards the door, stopped at the area's edge.
        const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
        const vx = dx - cx, vy = dy - cy;
        const hx = Math.max(1, c.w / 2 - inset), hy = Math.max(1, c.h / 2 - inset);
        const k = Math.min(hx / Math.max(1e-6, Math.abs(vx)), hy / Math.max(1e-6, Math.abs(vy)));
        const ax = cx + vx * k, ay = cy + vy * k;
        this.doorArrow
            .setPosition(ax, ay)
            .setRotation(Math.atan2(vy, vx))
            .setScale(TOUCH.doorArrowPx / css);
        if (toTable)
        {
            // The slice sits just inside the arrow's tail, towards the middle of the screen.
            const len = Math.hypot(vx, vy) || 1;
            const back = (TOUCH.doorArrowPx * 0.55 + WATERMELON_TRAY.arrowSlicePx / 2) / css;
            const s = WATERMELON_TRAY.arrowSlicePx / css;
            this.arrowSlice.setPosition(ax - (vx / len) * back, ay - (vy / len) * back).setDisplaySize(s, s);
        }
    }

    /** Dev-only (scripted checks): centre the follow camera on a point (m), or on me again with null. */
    debugFollow (at: { x: number; y: number } | null)
    {
        this.followAt = at;
        this.insetsAt = -Infinity;
    }

    /** The box is drawn (in its fill colour) by placeLabel, once the text is known. */
    private makeLabel (color: string, font: string = FONTS.display): Label
    {
        const bg = this.add.graphics().setDepth(RENDER_DEPTH.bubble);
        const text = this.add.text(0, 0, '', {
            fontFamily: `"${font}", sans-serif`,
            fontSize: `${BUBBLE_STYLE.fontPx}px`,
            fontStyle: font === FONTS.display ? '600' : '800',
            color,
            resolution: GAME_RENDER_SCALE, // sharp under the camera zoom
        }).setOrigin(0.5).setDepth(RENDER_DEPTH.bubble);
        return { bg, text, shown: '', w: 0, h: 0 };
    }

    /**
     * Shows `str` at (x, y) px, or hides the label when `str` is null. `anchor`: y is the
     * label's centre, its bottom edge (above a head) or its top edge (under the feet).
     */
    private placeLabel (label: Label, str: string | null, x: number, y: number, fill: string, border: string = BUBBLE_COLORS.border, anchor: 'centre' | 'bottom' | 'top' = 'centre')
    {
        label.bg.setVisible(str !== null);
        label.text.setVisible(str !== null);
        if (str === null) return;
        if (label.shown !== str)
        {
            label.text.setText(str);
            const w = label.text.width + BUBBLE_STYLE.paddingPx * 2;
            const h = label.text.height + BUBBLE_STYLE.paddingPx * 2;
            label.bg.clear();
            label.bg.fillStyle(hex(fill));
            label.bg.fillRoundedRect(-w / 2, -h / 2, w, h, BUBBLE_STYLE.cornerPx);
            label.bg.lineStyle(BUBBLE_STYLE.borderPx, hex(border));
            label.bg.strokeRoundedRect(-w / 2, -h / 2, w, h, BUBBLE_STYLE.cornerPx);
            label.shown = str;
            label.w = w;
            label.h = h;
        }
        const half = label.text.height / 2 + BUBBLE_STYLE.paddingPx;
        let cy = anchor === 'bottom' ? y - half : anchor === 'top' ? y + half : y;
        let cx = x;
        // Always whole on screen: near an edge the box slides sideways (or down from the top, or
        // up from the bottom). On phones it keeps clear of the HUD strip and the buttons; a box
        // too wide for that gap uses the whole view instead.
        const clear = this.visibleArea();
        const whole = this.cameras.main.worldView;
        const gap = BUBBLE_STYLE.edgeGapPx / (this.cameras.main.zoom / GAME_RENDER_SCALE);
        const fit = (c: number, size: number, spans: [number, number][]) =>
        {
            const [lo, span] = spans.find(([, s]) => size + 2 * gap <= s) ?? spans[spans.length - 1]!;
            return size + 2 * gap >= span ? lo + span / 2 : Math.min(Math.max(c, lo + gap + size / 2), lo + span - gap - size / 2);
        };
        cx = fit(cx, label.w, [[clear.x, clear.w], [whole.x, whole.width]]);
        cy = fit(cy, label.h, [[clear.y, clear.h], [whole.y, whole.height]]);
        label.bg.setPosition(cx, cy);
        label.text.setPosition(cx, cy);
    }

    /** What's on screen (world px): on phones the part clear of the HUD strip and buttons, else the whole view. */
    private visibleArea (): { x: number; y: number; w: number; h: number }
    {
        if (this.follow) return this.clearView();
        const v = this.cameras.main.worldView;
        return { x: v.x, y: v.y, w: v.width, h: v.height };
    }

    /**
     * FR-07 / FR-38: a ring over the name tag, filling up while a Guest says goodbye at the door or
     * eats a watermelon slice. Everyone sees it (so the Host knows to hurry); it goes when the hold
     * stops, finished or interrupted (the snapshot only carries the progress while it runs).
     */
    private drawHoldRings (latest: Map<string, AvatarState>)
    {
        const r = HOLD_RING.radiusPx;
        for (const [id, a] of this.avatars)
        {
            const hold = holdRing(latest.get(id));
            let ring = this.holdRings.get(id);
            if (!hold || !a.tag.placed)
            {
                ring?.g.setVisible(false);
                continue;
            }
            if (!ring)
            {
                ring = { g: this.add.graphics().setDepth(RENDER_DEPTH.nameTag + 0.02), top: 0 };
                this.holdRings.set(id, ring);
            }
            const cy = a.tag.y - a.tag.h / 2 - HOLD_RING.gapPx - r - HOLD_RING.borderPx;
            ring.top = cy - r - HOLD_RING.borderPx;
            const g = ring.g.clear().setVisible(true).setPosition(a.tag.x, cy);
            g.fillStyle(hex(HOLD_RING_COLORS.border));
            g.fillCircle(0, 0, r + HOLD_RING.borderPx);
            g.fillStyle(hex(HOLD_RING_COLORS.track));
            g.fillCircle(0, 0, r);
            if (hold.fill > 0)
            {
                // A pie from 12 o'clock, clockwise, with the inside cut out again: a filling ring.
                g.fillStyle(hex(HOLD_RING_COLORS[hold.kind]));
                g.beginPath();
                g.moveTo(0, 0);
                g.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + hold.fill * Math.PI * 2, false);
                g.closePath();
                g.fillPath();
                g.fillStyle(hex(HOLD_RING_COLORS.track));
                g.fillCircle(0, 0, r - HOLD_RING.widthPx);
            }
        }
        for (const [id, ring] of this.holdRings)
        {
            if (!this.avatars.has(id))
            {
                ring.g.destroy();
                this.holdRings.delete(id);
            }
        }
    }

    /** Screen y (px) where a bubble's bottom edge goes: just over the speaker's name tag. */
    private bubbleBase (id: string, spot: { x: number; y: number }): number
    {
        const ring = this.holdRings.get(id);
        if (ring?.g.visible) return ring.top - HOLD_RING.gapPx;
        const a = this.avatars.get(id);
        if (a?.tag.placed) return a.tag.y - a.tag.h / 2 - NAME_TAG.gapPx;
        // A speaker no longer in the snapshot (a goodbye at the door): over where its head was.
        return this.oy + this.px(spot.y + CHARACTER_RENDER.groundOffsetM) - (CHAR_GROUND_Y - CHAR_TOP_Y) * this.unitPx('guest') - NAME_TAG.gapPx;
    }

    /**
     * Above every avatar: the refusal line for the presses counted so far ("No, thank you!" →
     * "Really, I'm full!" → …) while offered, otherwise a bubble from a recent event.
     */
    private drawBubbles (poses: Map<string, Pose>, latest: Map<string, AvatarState>, now: number)
    {
        // Speakers: everyone in the snapshot, plus anyone who left it with a bubble still running
        // at a stored spot (a Guest's goodbye at the door).
        const spots = new Map<string, { x: number; y: number }>(poses);
        for (const [id, b] of session.bubbles)
        {
            if (b.until <= now) session.bubbles.delete(id);
            else if (!spots.has(id) && b.at) spots.set(id, b.at);
        }
        // Bubbles already placed this frame: a later one that would overlap one goes up above it.
        const placed: { x: number; y: number; w: number; h: number }[] = [];
        for (const [id, spot] of spots)
        {
            const st = latest.get(id);
            const n = st?.anim === 'offered' ? st.refusals ?? 0 : 0;
            const fromEvent = session.bubbles.get(id);
            // FR-17: a player who dropped out shows "reconnecting…" instead of any bubble.
            const key = st?.away ? 'tag.reconnecting' : n > 0 ? `bubble.refuse${n}` : fromEvent ? fromEvent.key : null;
            let label = this.bubbles.get(id);
            if (!label)
            {
                if (key === null) continue;
                label = this.makeLabel(BUBBLE_COLORS.text);
                this.bubbles.set(id, label);
            }
            const x = this.ox + this.px(spot.x);
            const str = key === null ? null : t(key);
            const base = this.bubbleBase(id, spot);
            this.placeLabel(label, str, x, base, BUBBLE_COLORS.fill, BUBBLE_COLORS.border, 'bottom');
            if (str !== null)
            {
                const cx = this.sideStep(id, spot, x, label.w, poses);
                let bottom = base;
                for (let i = 0; i <= placed.length; i++)
                {
                    const over = placed.find((r) => Math.abs(r.x - cx) * 2 < r.w + label.w + BUBBLE_STYLE.sideStepGapPx * 2
                        && bottom > r.y - r.h / 2 && bottom - label.h < r.y + r.h / 2);
                    if (!over) break;
                    bottom = over.y - over.h / 2 - BUBBLE_STYLE.sideStepGapPx;
                }
                if (cx !== x || bottom !== base) this.placeLabel(label, str, cx, bottom, BUBBLE_COLORS.fill, BUBBLE_COLORS.border, 'bottom');
                placed.push({ x: label.bg.x, y: label.bg.y, w: label.w, h: label.h });
            }
        }
        for (const [id, label] of this.bubbles)
        {
            if (!spots.has(id))
            {
                label.bg.destroy();
                label.text.destroy();
                this.bubbles.delete(id);
            }
        }
    }

    /**
     * Where a bubble's centre goes (px) so it keeps off the faces and name tags of avatars standing
     * close beside the speaker (Auntie next to a Guest during an offer). It slides away from them but
     * always stays over the speaker's own head, so two neighbours' bubbles meet without covering.
     */
    private sideStep (id: string, spot: { x: number; y: number }, x: number, w: number, poses: Map<string, Pose>): number
    {
        let left = x - w / 2;
        let right = x + w / 2;
        for (const [other, p] of poses)
        {
            if (other === id || Math.abs(p.y - spot.y) > BUBBLE_STYLE.sideStepDyM) continue;
            const ox = this.ox + this.px(p.x);
            const tag = this.avatars.get(other)?.tag;
            const half = Math.max(tag?.placed ? tag.w / 2 : 0, this.px(BUBBLE_STYLE.faceHalfM)) + BUBBLE_STYLE.sideStepGapPx;
            if (ox >= x) right = Math.min(right, Math.max(x, ox - half));
            else left = Math.max(left, Math.min(x, ox + half));
        }
        if (right - left >= w) return Math.min(Math.max(x, left + w / 2), right - w / 2);
        // Crowded on both sides: centred in the room there is, still over the speaker's head.
        return right === x + w / 2 ? left + w / 2 : left === x - w / 2 ? right - w / 2 : (left + right) / 2;
    }

    /** Under my own avatar while I'm offered a plate: "Press SPACE ×3!" and three dots filling in. */
    private drawRefusePrompt (poses: Map<string, Pose>, latest: Map<string, AvatarState>)
    {
        const meId = session.me;
        const st = meId ? latest.get(meId) : undefined;
        const pose = meId ? poses.get(meId) : undefined;
        const active = st?.anim === 'offered' && pose !== undefined;
        if (!active && !this.prompt) return;
        if (!this.prompt)
        {
            const label = this.makeLabel(BUBBLE_COLORS.promptText, FONTS.body);
            const dots = this.add.graphics().setDepth(RENDER_DEPTH.bubble);
            this.prompt = { label, dots };
        }
        const { label, dots } = this.prompt;
        // A forced plate (REFUSAL_LIMIT used up): no press count to show, only who can still help.
        const forced = st?.forced === true;
        dots.setVisible(active && !forced);
        if (!active || !pose)
        {
            this.placeLabel(label, null, 0, 0, BUBBLE_COLORS.promptFill, BUBBLE_COLORS.promptBorder);
            return;
        }
        const x = this.ox + this.px(pose.x);
        // Under the feet and the shadow.
        const u = this.avatars.get(meId ?? '')?.u ?? this.unitPx('guest');
        const top = this.oy + this.px(pose.y + CHARACTER_RENDER.groundOffsetM + BUBBLE_STYLE.gapM) + (CHAR_SHADOW.cy + CHAR_SHADOW.ry - CHAR_GROUND_Y) * u;
        const text = forced ? t('prompt.forced') : t(isTouchMode() ? 'prompt.refuseTouch' : 'prompt.refuse');
        this.placeLabel(label, text, x, top, BUBBLE_COLORS.promptFill, BUBBLE_COLORS.promptBorder, 'top');
        if (forced) return;
        const y = label.text.y;
        // Dots under the prompt: filled for each press the server has counted.
        const filled = st?.refusals ?? 0;
        const r = BUBBLE_STYLE.dotPx;
        const step = r * 2 + BUBBLE_STYLE.dotGapPx;
        dots.clear();
        for (let i = 0; i < REFUSAL_PRESSES_NEEDED; i++)
        {
            dots.fillStyle(hex(i < filled ? BUBBLE_COLORS.dotFull : BUBBLE_COLORS.dotEmpty));
            dots.fillCircle((i - (REFUSAL_PRESSES_NEEDED - 1) / 2) * step, 0, r);
            dots.lineStyle(RENDER_LINE_PX.avatar, hex(RENDER_COLORS.outline));
            dots.strokeCircle((i - (REFUSAL_PRESSES_NEEDED - 1) / 2) * step, 0, r);
        }
        dots.setPosition(x, y + label.text.height / 2 + BUBBLE_STYLE.paddingPx + r + BUBBLE_STYLE.dotGapPx);
    }

    /**
     * FR-12: a steaming tea glass just inside the front door while it is locked (snapshot's
     * door.lockedUntil vs its own server time, so clock skew doesn't matter). The glass is the
     * kit icon; the steam wisps bob with local time and are redrawn each frame.
     */
    private drawTeapot (snap: Snapshot | undefined, now: number)
    {
        const locked = snap !== undefined && snap.t < snap.door.lockedUntil;
        if (!locked && !this.teapot) return;
        if (!this.teapot) this.teapot = this.makeTeapot();
        const { pot, steam } = this.teapot;
        pot.setVisible(locked);
        steam.setVisible(locked);
        if (!locked) return;

        const s = this.px(TEAPOT_RENDER.sizeM);
        const top = -s / 2; // the rim of the glass
        steam.clear();
        steam.lineStyle(TEAPOT_RENDER.steamLinePx, hex(TEAPOT_COLORS.steam), TEAPOT_STEAM_ALPHA);
        for (let i = 0; i < TEAPOT_RENDER.wisps; i++)
        {
            const x = (i - (TEAPOT_RENDER.wisps - 1) / 2) * s * TEAPOT_RENDER.wispGap;
            const phase = (now / TEAPOT_RENDER.wispPeriodMs + i / TEAPOT_RENDER.wisps) * Math.PI * 2;
            const bob = Math.sin(phase) * TEAPOT_RENDER.wispBobPx;
            // A wisp: two short strokes leaning opposite ways, so it reads as a wavy line.
            const y0 = top + bob;
            const yMid = y0 - (s * TEAPOT_RENDER.wispLen) / 2;
            const y1 = y0 - s * TEAPOT_RENDER.wispLen;
            steam.lineBetween(x, y0, x + TEAPOT_RENDER.wispBobPx, yMid);
            steam.lineBetween(x + TEAPOT_RENDER.wispBobPx, yMid, x, y1);
        }
    }

    /** The kit's tulip tea glass, placed just above the door. */
    private makeTeapot (): { pot: GameObjects.Image; steam: GameObjects.Graphics }
    {
        const s = this.px(TEAPOT_RENDER.sizeM);
        const d = HOUSE_MAP.door;
        const x = this.ox + this.px(d.x + d.w / 2);
        const y = this.oy + this.px(d.y - TEAPOT_RENDER.gapM) - s / 2;
        const pot = this.add.image(x, y, TEX.teaGlass).setDisplaySize(s, s).setDepth(RENDER_DEPTH.teapot);
        const steam = this.add.graphics({ x, y }).setDepth(RENDER_DEPTH.teapot);
        return { pot, steam };
    }

    /** A faint 120° wedge of radius PLATE_RANGE_M pointing east; rotated to the Host's facing each frame. */
    private makeHostCone (): GameObjects.Graphics | null
    {
        const room = session.room;
        if (this.lobby || !room || !session.me || room.hostId !== session.me) return null;
        const g = this.add.graphics();
        g.fillStyle(hex(RENDER_COLORS.hostCone), HOST_CONE_ALPHA);
        g.slice(0, 0, this.px(PLATE_RANGE_M), -PLATE_CONE_HALF_ANGLE_RAD, PLATE_CONE_HALF_ANGLE_RAD, false);
        g.fillPath();
        g.setDepth(RENDER_DEPTH.cone);
        g.setVisible(false);
        return g;
    }

    /** Shows the Host where Space will work: same geometry the server uses (range + ±60°). */
    private drawHostCone (poses: Map<string, Pose>)
    {
        if (!this.cone || !session.me) return;
        const me = poses.get(session.me);
        this.cone.setVisible(Boolean(me));
        if (!me) return;
        this.cone.setPosition(this.ox + this.px(me.x), this.oy + this.px(me.y));
        this.cone.setRotation(me.facing);
    }

    private releaseKeys ()
    {
        this.input.keyboard?.resetKeys();
        clearTouchInput();
        stopMoving();
    }

    private px (m: number) { return m * PX_PER_M; }

    /** Floors, rugs, walls, furniture and the door: painted once by art/house.ts (Preloader). */
    private drawHouse ()
    {
        this.add.image(this.ox, this.oy, this.lobby ? TEX.lobby : TEX.house)
            .setOrigin(0)
            .setScale(1 / HOUSE_RENDER_SCALE)
            .setDepth(RENDER_DEPTH.house);
    }

    private colourIndexOf (playerId: string): number
    {
        const player = session.room?.players.find((p) => p.id === playerId);
        return (player?.colorIndex ?? 0) % PLAYER_COLORS.length;
    }

    /**
     * The kit's coat on a hanger or pair of trainers, in the owner's colour (FR-31). Your own
     * items also get a ring in your colour, drawn once and pulsed by scaling (no per-frame redraw).
     */
    private makeItem (item: ItemState): ItemSprite
    {
        const s = this.px(ITEM_RENDER_SIZE_M);
        const drawn = item.kind === 'shoes' ? s * SHOES_RENDER_SCALE : s;
        const i = this.colourIndexOf(item.ownerId);
        const img = this.add.image(0, 0, item.kind === 'coat' ? TEX.coat(i) : TEX.shoes(i))
            .setDisplaySize(drawn, drawn)
            .setDepth(RENDER_DEPTH.item); // above the floor, under every avatar
        let ring: GameObjects.Graphics | null = null;
        // The ring centres on the drawing's visible bounds, not its square box; its size stays that
        // of a full ITEM_RENDER_SIZE_M item, also around the smaller shoes.
        const vb = ITEM_VISUAL[item.kind];
        if (item.ownerId === session.me)
        {
            ring = this.add.graphics().setDepth(RENDER_DEPTH.item);
            ring.lineStyle(MY_ITEM_RING.linePx, hex(PLAYER_COLORS[i] ?? RENDER_COLORS.outline), MY_ITEM_RING.alpha);
            ring.strokeCircle(0, 0, s * (vb.r + MY_ITEM_RING.pad));
        }
        ring?.setAlpha(0);
        return { img, ring, fade: 0, dx: vb.dx * drawn, dy: vb.dy * drawn };
    }

    /**
     * Items on the floor; carried ones are hidden. Items don't move, so the newest snapshot is enough.
     * My own items' ring fades in while I'm within OWN_ITEM_RING_M of them and out beyond that.
     */
    private drawItems (items: readonly ItemState[], now: number, mePos: { x: number; y: number } | undefined)
    {
        const seen = new Set<string>();
        const pulse = 1 + MY_ITEM_RING.pulse * Math.sin((now / MY_ITEM_RING.periodMs) * Math.PI * 2);
        const fadeStep = Math.min(1, Math.max(0, now - this.lastFrameAt) / OWN_ITEM_RING_FADE_MS);
        this.lastFrameAt = now;
        for (const item of items)
        {
            seen.add(item.id);
            let g = this.items.get(item.id);
            if (!g)
            {
                g = this.makeItem(item);
                this.items.set(item.id, g);
            }
            const x = this.ox + this.px(item.x), y = this.oy + this.px(item.y);
            g.img.setPosition(x, y).setVisible(!item.carried);
            if (g.ring)
            {
                const near = mePos !== undefined && Math.hypot(mePos.x - item.x, mePos.y - item.y) <= OWN_ITEM_RING_M;
                g.fade = near ? Math.min(1, g.fade + fadeStep) : Math.max(0, g.fade - fadeStep);
                g.ring.setPosition(x + g.dx, y + g.dy).setScale(pulse).setAlpha(g.fade).setVisible(!item.carried && g.fade > 0);
            }
        }
        for (const [id, g] of this.items)
        {
            if (!seen.has(id))
            {
                g.img.destroy();
                g.ring?.destroy();
                this.items.delete(id);
            }
        }
    }

    /** px position of a metre point on the canvas. */
    private toPx (p: { x: number; y: number }): { x: number; y: number }
    {
        return { x: this.ox + this.px(p.x), y: this.oy + this.px(p.y) };
    }

    /** An expanding, fading ring (one Graphics, one tween, destroyed after): the basic FR-28 "pop". */
    private burst (x: number, y: number, colour: string, radius: number, grow: number = CUE_FX.ringGrowPx)
    {
        const g = this.add.graphics({ x, y }).setDepth(RENDER_DEPTH.bubble);
        g.lineStyle(CUE_FX.ringLinePx, hex(colour));
        g.strokeCircle(0, 0, radius);
        this.tweens.add({
            targets: g, scale: (radius + grow) / radius, alpha: 0,
            duration: CUE_FX.ringMs, ease: 'Quad.easeOut', onComplete: () => g.destroy(),
        });
    }

    /** A copy of a texture flying to a point (or up and away), shrinking and fading. */
    private fly (key: string, size: number, from: { x: number; y: number }, to: { x: number; y: number } | null)
    {
        const img = this.add.image(from.x, from.y, key).setDisplaySize(size, size).setDepth(RENDER_DEPTH.bubble);
        this.tweens.add({
            targets: img,
            x: to?.x ?? from.x, y: to?.y ?? from.y - CUE_FX.flyUpPx,
            scale: img.scaleX * 0.4, alpha: 0,
            duration: CUE_FX.flyMs, ease: 'Quad.easeOut', onComplete: () => img.destroy(),
        });
    }

    /** FR-28: a short camera shake, unless it is switched off in the settings. */
    private shake ()
    {
        if (getSettings().shake) this.cameras.main.shake(CAMERA_SHAKE.ms, CAMERA_SHAKE.intensity);
    }

    /** FR-28: one visual cue per rule event (sounds are played where the event arrives). */
    private playCues (poses: Map<string, Pose>)
    {
        for (const c of session.cues.splice(0)) this.playCue(c, poses);
    }

    private playCue (c: Cue, poses: Map<string, Pose>)
    {
        // Cues centre on the character's body (about half-way up the drawing), not its feet.
        const at = (id: string) => {
            const p = poses.get(id);
            if (!p) return null;
            const q = this.toPx(p), a = this.avatars.get(id);
            return a ? { x: q.x, y: a.root.y - a.heightPx * 0.45 } : q;
        };
        const r = (id: string) => this.avatars.get(id)?.radius ?? this.px(AVATAR_SIZE / 2);
        const door = this.toPx({ x: HOUSE_MAP.door.x + HOUSE_MAP.door.w / 2, y: HOUSE_MAP.door.y });
        switch (c.kind)
        {
            case 'offer': {
                // The plate pops into the Guest's hand.
                const a = this.avatars.get(c.id);
                if (!a) break;
                a.plate.setScale(0);
                this.tweens.add({ targets: a.plate, scale: a.plateScale, duration: CUE_FX.popMs, ease: 'Back.easeOut' });
                break;
            }
            case 'press': {
                // My refusal press: the plate wiggles.
                const a = this.avatars.get(c.id);
                if (!a) break;
                this.tweens.add({
                    targets: a.plate, rotation: CUE_FX.wiggleRad, duration: CUE_FX.wiggleMs,
                    yoyo: true, onComplete: () => a.plate.setRotation(0),
                });
                break;
            }
            case 'refused': {
                // The plate is pushed away: it flies up and fades, with a saffron puff.
                const p = at(c.id);
                if (!p) break;
                const rad = r(c.id);
                this.fly(TEX.foodPlate, this.px(PLATE_RENDER_RADIUS_M) * 2, { x: p.x, y: p.y }, null);
                this.burst(p.x, p.y, PALETTE.saffron, rad);
                break;
            }
            case 'accepted': {
                // The squash comes with the fullness change; this is the kilim "gulp" ring.
                const p = at(c.id);
                if (p) this.burst(p.x, p.y, RENDER_COLORS.host, r(c.id));
                break;
            }
            case 'tea': {
                // The door locks: a çini ring at the door, the tea glass pops in, a small shake.
                this.burst(door.x, door.y, RENDER_COLORS.door, this.px(HOUSE_MAP.door.w / 2));
                if (!this.teapot) this.teapot = this.makeTeapot();
                const pot = this.teapot.pot;
                const s = pot.scaleX || 1;
                pot.setScale(0);
                this.tweens.add({ targets: pot, scale: s, duration: CUE_FX.popMs, ease: 'Back.easeOut' });
                this.shake();
                break;
            }
            case 'stare': {
                // A wide kilim ring from the Auntie, an icy one on each frozen Guest.
                const p = at(c.id);
                if (p) this.burst(p.x, p.y, RENDER_COLORS.host, r(c.id), CUE_FX.ringGrowPx * 2);
                for (const id of c.frozen)
                {
                    const f = at(id);
                    if (f) this.burst(f.x, f.y, RENDER_COLORS.frozen, r(id));
                }
                break;
            }
            case 'compliment': {
                // A pink ring on the flattered Auntie; an olive one on a rescued Guest.
                const p = at(c.id);
                if (p) this.burst(p.x, p.y, RENDER_COLORS.flattered, r(c.id));
                const rescued = c.rescued;
                const s = rescued ? at(rescued) : null;
                if (rescued && s) this.burst(s.x, s.y, RENDER_COLORS.speaking, r(rescued));
                break;
            }
            case 'item': {
                // The coat or shoes jump from the floor to the Guest.
                const item = this.items.get(c.itemId);
                if (!item) break;
                this.fly(item.img.texture.key, item.img.displayWidth, { x: item.img.x, y: item.img.y }, at(c.id));
                break;
            }
            case 'escape': {
                // Out of the door: saffron and lace rings, and a small shake.
                const p = c.at ? this.toPx(c.at) : door;
                this.burst(p.x, p.y, PALETTE.saffron, this.px(AVATAR_SIZE / 2), CUE_FX.ringGrowPx * 1.5);
                this.burst(door.x, door.y, PALETTE.lace, this.px(HOUSE_MAP.door.w / 2));
                this.shake();
                break;
            }
            case 'watermelon': {
                // FR-38: the tray lands on the table with a red and green ring.
                const tb = watermelonTable(HOUSE_MAP);
                const p = this.toPx({ x: tb.x + tb.w / 2, y: tb.y + tb.h / 2 });
                this.burst(p.x, p.y, PALETTE.kilim, this.px(WATERMELON_TRAY.wM / 2));
                this.burst(p.x, p.y, PALETTE.olive, this.px(WATERMELON_TRAY.wM / 2), CUE_FX.ringGrowPx * 1.5);
                break;
            }
            case 'slice': {
                // A slice flies from the tray to the Guest who ate it.
                const tb = watermelonTable(HOUSE_MAP);
                const from = this.toPx({ x: tb.x + tb.w / 2, y: tb.y + tb.h / 2 });
                this.fly(TEX.watermelon, this.px(WATERMELON_TRAY.sliceM), from, at(c.id));
                break;
            }
        }
    }

    // ---- FR-36: characters ----------------------------------------------------------------------

    private chars: CharacterTextures | null = null;
    private charTextures (): CharacterTextures
    {
        this.chars ??= new CharacterTextures(this.textures);
        return this.chars;
    }

    /** px per frame unit (the frame is 100 units wide) for a role. */
    private unitPx (role: Look['role']): number
    {
        return rasterPxPerUnit(role) / CHARACTER_RENDER.rasterScale;
    }

    private makeAvatar (id: string): AvatarSprite | null
    {
        const room = session.room;
        const player = room?.players.find((p) => p.id === id);
        if (!room || !player) return null;
        const isHost = !this.lobby && room.hostId === id; // in the lobby everyone is a Guest (FR-37)
        const isMe = session.me === id;
        const role: Look['role'] = isHost ? 'host' : 'guest';
        const u = this.unitPx(role);
        const colour = PLAYER_COLORS[player.colorIndex % PLAYER_COLORS.length] ?? PLAYER_COLORS[0];
        const look: Look = { role, view: 'front', colour, fullness: 0, shoes: false, coat: false, holding: false, eating: false, frozen: false };
        const { cx, cy, rx, ry } = CHAR_SHADOW;
        // Frame units → px from the feet (the container's origin).
        const fx = (x: number) => (x - cx) * u, fy = (y: number) => (y - CHAR_GROUND_Y) * u;
        const ink = hex(PALETTE.walnut);

        // Under the figure and never mirrored: the shadow, my own halo, the state ring, the pointer.
        const floor = this.add.graphics();
        floor.fillStyle(ink, 0.18);
        floor.fillEllipse(0, fy(cy), rx * 2 * u, ry * 2 * u);
        if (isMe)
        {
            const w = (rx + 3) * 2 * u, h = (ry + 1.5) * 2 * u;
            floor.lineStyle(CHARACTER_RING.meEdge * u, ink);
            floor.strokeEllipse(0, fy(cy), w, h);
            floor.lineStyle(CHARACTER_RING.meLace * u, hex(RENDER_COLORS.meHalo));
            floor.strokeEllipse(0, fy(cy), w, h);
        }
        const ringAnim = isHost ? 'flattered' : 'frozen';
        const ring = this.add.graphics().setVisible(false);
        ring.lineStyle(CHARACTER_RING.state * u, hex(RENDER_COLORS[ringAnim]));
        // Outside my halo when it's mine, so both stay visible.
        ring.strokeEllipse(0, fy(cy), (rx + (isMe ? 9 : 3)) * 2 * u, (ry + (isMe ? 4 : 1.5)) * 2 * u);
        // The facing pointer: a walnut wedge with a lace edge along +x from its base, turned each frame.
        const pointer = this.add.graphics();
        pointer.fillStyle(ink);
        pointer.lineStyle(1.6 * u, hex(PALETTE.lace));
        pointer.beginPath();
        pointer.moveTo(0, -7 * u);
        pointer.lineTo(13 * u, 0);
        pointer.lineTo(0, 7 * u);
        pointer.closePath();
        pointer.fillPath();
        pointer.strokePath();

        // The figure: each part is a texture in the same frame, standing on the feet.
        const part = () => this.add.image(0, 0, '__DEFAULT')
            .setOrigin(0.5, CHAR_GROUND_Y / CHAR_FRAME.h)
            .setScale(1 / CHARACTER_RENDER.rasterScale)
            .setVisible(false);
        const parts: Record<Part, GameObjects.Image> = { a: part(), b: part(), body: part(), head: part() };
        const pd = this.px(PLATE_RENDER_RADIUS_M) * 2;
        const plate = this.add.image(0, 0, TEX.foodPlate).setDisplaySize(pd, pd).setVisible(false);
        const fig = this.add.container(0, 0, [parts.a, parts.b, parts.body, plate, parts.head]);

        // Frozen: two small ice sparkles beside the figure.
        let sparkles: GameObjects.Graphics | null = null;
        if (!isHost)
        {
            sparkles = this.add.graphics().setVisible(false);
            sparkles.fillStyle(hex(PALETTE.lace));
            sparkles.lineStyle(1.6 * u, hex(RENDER_COLORS.frozen));
            for (const [x, y, s] of [[23, 60, 1], [82, 96, 0.8]] as const)
            {
                sparkles.beginPath();
                sparkles.moveTo(fx(x - 3 * s), fy(y));
                sparkles.lineTo(fx(x), fy(y - 7 * s));
                sparkles.lineTo(fx(x + 3 * s), fy(y));
                sparkles.lineTo(fx(x), fy(y + 7 * s));
                sparkles.closePath();
                sparkles.fillPath();
                sparkles.strokePath();
            }
        }
        const root = this.add.container(0, 0, [floor, ring, pointer, fig, ...(sparkles ? [sparkles] : [])]);

        const st = session.snapshots.latest()?.avatars.find((s) => s.id === id);
        let phase = 0;
        for (const ch of id) phase = (phase * 31 + ch.charCodeAt(0)) % 1000;
        this.charTextures().warm(look);
        return {
            root, fig, parts, plate, plateScale: plate.scaleX, pointer, ring, ringAnim, sparkles,
            tag: this.makeNameTag(player.nickname, isMe),
            look, view: null, u,
            radius: this.px(AVATAR_SIZE / 2) * (isHost ? HOST_RENDER_SCALE : 1),
            heightPx: (CHAR_GROUND_Y - CHAR_TOP_Y) * u,
            phase: (phase / 1000) * Math.PI * 2,
            fullness: st?.fullness ?? 0, squashAt: -Infinity,
        };
    }

    /** The full nickname (very long ones end in "…"), and a sound icon for FR-16, hidden for now. */
    private makeNameTag (nickname: string, isMe: boolean): NameTag
    {
        const text = this.add.text(0, 0, nickname, {
            fontFamily: `"${FONTS.body}", sans-serif`,
            fontSize: `${NAME_TAG.fontPx}px`,
            fontStyle: '800',
            color: isMe ? NAME_TAG_COLORS.meText : NAME_TAG_COLORS.text,
            resolution: GAME_RENDER_SCALE,
        }).setOrigin(0.5).setDepth(RENDER_DEPTH.nameTag + 0.01); // over its box
        const chars = [...nickname];
        for (let n = chars.length - 1; text.width > NAME_TAG.maxWidthPx && n > 0; n--)
            text.setText(`${chars.slice(0, n).join('').trimEnd()}…`);
        const bg = this.add.graphics().setDepth(RENDER_DEPTH.nameTag);
        // A speaker with two sound waves, centred on (0, 0).
        const s = NAME_TAG.iconPx;
        const icon = this.add.graphics().setDepth(RENDER_DEPTH.nameTag + 0.01).setVisible(false);
        icon.fillStyle(hex(NAME_TAG_COLORS.icon));
        icon.beginPath();
        icon.moveTo(-s * 0.5, -s * 0.17);
        icon.lineTo(-s * 0.28, -s * 0.17);
        icon.lineTo(-s * 0.04, -s * 0.42);
        icon.lineTo(-s * 0.04, s * 0.42);
        icon.lineTo(-s * 0.28, s * 0.17);
        icon.lineTo(-s * 0.5, s * 0.17);
        icon.closePath();
        icon.fillPath();
        icon.lineStyle(1.6, hex(NAME_TAG_COLORS.icon));
        for (const r of [0.24, 0.44])
        {
            icon.beginPath();
            icon.arc(0, 0, s * r, -0.85, 0.85);
            icon.strokePath();
        }
        // FR-37: a green tick in a circle, centred on (0, 0).
        const tick = this.add.graphics().setDepth(RENDER_DEPTH.nameTag + 0.01).setVisible(false);
        tick.fillStyle(hex(NAME_TAG_COLORS.ready));
        tick.fillCircle(0, 0, s * 0.5);
        tick.lineStyle(1.7, hex(PALETTE.lace));
        tick.beginPath();
        tick.moveTo(-s * 0.24, s * 0.02);
        tick.lineTo(-s * 0.06, s * 0.2);
        tick.lineTo(s * 0.26, -s * 0.16);
        tick.strokePath();
        const tag: NameTag = { bg, text, icon, speaking: false, tick, ready: false, isMe, w: 0, h: 0, x: 0, y: 0, dx: 0, dy: 0, placed: false };
        this.drawTagBox(tag);
        return tag;
    }

    /** The tag's box; wider while the sound icon shows. Redrawn only when that changes. */
    private drawTagBox (tag: NameTag)
    {
        const iconW = (tag.speaking ? NAME_TAG.iconPx + NAME_TAG.iconGapPx : 0) + (tag.ready ? NAME_TAG.iconPx + NAME_TAG.iconGapPx : 0);
        tag.w = tag.text.width + NAME_TAG.paddingX * 2 + iconW;
        tag.h = tag.text.height + NAME_TAG.paddingY * 2;
        tag.bg.clear();
        tag.bg.fillStyle(hex(tag.isMe ? NAME_TAG_COLORS.meFill : NAME_TAG_COLORS.fill));
        tag.bg.fillRoundedRect(-tag.w / 2, -tag.h / 2, tag.w, tag.h, NAME_TAG.cornerPx);
        tag.bg.lineStyle(NAME_TAG.borderPx, hex(NAME_TAG_COLORS.border));
        tag.bg.strokeRoundedRect(-tag.w / 2, -tag.h / 2, tag.w, tag.h, NAME_TAG.cornerPx);
        tag.icon.setVisible(tag.speaking);
        tag.tick.setVisible(tag.ready);
    }

    private destroyAvatar (a: AvatarSprite)
    {
        a.root.destroy();
        a.tag.bg.destroy();
        a.tag.text.destroy();
        a.tag.icon.destroy();
        a.tag.tick.destroy();
    }

    private drawAvatars (poses: Map<string, Pose>, latest: Map<string, AvatarState>, now: number)
    {
        const chars = this.charTextures();
        // Worn items (drawing only): the snapshot says who carries what.
        const worn = new Map<string, { coat: boolean; shoes: boolean }>();
        for (const item of session.snapshots.latest()?.items ?? [])
        {
            if (!item.carried) continue;
            const w = worn.get(item.ownerId) ?? { coat: false, shoes: false };
            w[item.kind] = true;
            worn.set(item.ownerId, w);
        }
        // The pointer keeps a minimum size on screen (CSS px per game px = zoom ÷ canvas px per CSS px).
        const cssPerGamePx = this.cameras.main.zoom / (this.scale.displayScale.x || 1);
        const W = CHARACTER_RENDER.walk, I = CHARACTER_RENDER.idle;
        for (const [id, pose] of poses)
        {
            let a = this.avatars.get(id);
            if (!a)
            {
                const made = this.makeAvatar(id);
                if (!made) continue;
                a = made;
                this.avatars.set(id, a);
            }
            const st = latest.get(id);
            const u = a.u;
            const gx = this.ox + this.px(pose.x), gy = this.oy + this.px(pose.y + CHARACTER_RENDER.groundOffsetM);
            a.root.setPosition(gx, gy).setDepth(RENDER_DEPTH.character + gy / 10000); // sorted by the feet

            // The look: view from the facing (with hysteresis), worn items, plate, frozen.
            const view = stickyView(pose.facing, a.view, CHARACTER_RENDER.viewHysteresisRad);
            a.view = view;
            const guest = a.look.role === 'guest';
            const w = worn.get(id);
            const fullness = st?.fullness ?? 0;
            const look: Look = {
                ...a.look,
                view: view.view,
                fullness: guest ? fullness : 0,
                shoes: guest && (w?.shoes ?? false),
                coat: guest && (w?.coat ?? false),
                holding: pose.anim === 'offered' || pose.anim === 'eating',
                eating: pose.anim === 'eating',
                // From the newest snapshot, so the state shows without the interpolation delay.
                frozen: guest && st?.anim === 'frozen',
                sitting: pose.anim === 'sitting', // FR-37
            };
            const prev = a.look;
            if (look.fullness !== prev.fullness || look.shoes !== prev.shoes || look.coat !== prev.coat || look.holding !== prev.holding || look.eating !== prev.eating || look.sitting !== prev.sitting)
                chars.warm(look);
            a.look = look;
            for (const p of ['a', 'b', 'body', 'head'] as const)
            {
                const key = chars.get(p, look); // null while it is being drawn: keep the last one
                const img = a.parts[p];
                if (key && img.texture.key !== key) img.setTexture(key).setVisible(true);
            }

            // Walk: the feet lift in turn and the body bobs. Idle: a slow breath. Frozen: still.
            let liftA = 0, liftB = 0, bob = 0, rise = 0;
            if (pose.anim === 'walking')
            {
                const s = Math.sin((now / W.stepMs) * Math.PI + a.phase);
                liftA = Math.max(0, s) * W.footLift * u;
                liftB = Math.max(0, -s) * W.footLift * u;
                bob = Math.abs(s) * W.bob * u;
            }
            else if (!look.frozen)
                rise = (0.5 + 0.5 * Math.sin((now / I.periodMs) * Math.PI * 2 + a.phase)) * I.rise * u;
            a.parts.a.y = -liftA;
            a.parts.b.y = -liftB;
            a.parts.body.y = -bob;
            a.parts.head.y = -bob - rise;
            const anchor = plateAnchor(look);
            a.plate.setPosition((anchor.x - CHAR_SHADOW.cx) * u, (anchor.y - CHAR_GROUND_Y) * u - bob)
                .setVisible(look.holding && view.view !== 'back');

            // FR-28: a gulp squash when fullness rises, and a wobble while walking when full.
            if (fullness > a.fullness) a.squashAt = now;
            a.fullness = fullness;
            let k = 0;
            const t = (now - a.squashAt) / GULP_SQUASH.ms;
            if (t < 1) k = GULP_SQUASH.amount * (1 - t) * Math.sin(t * Math.PI * 2 * GULP_SQUASH.bounces);
            else if (fullness >= FULLNESS_MAX && pose.anim === 'walking')
                k = FULL_WOBBLE.amount * Math.sin((now / FULL_WOBBLE.periodMs) * Math.PI * 2);
            a.fig.setScale((view.mirror ? -1 : 1) * (1 + k), 1 - k);

            // The pointer on the shadow's rim, at the exact facing angle.
            a.pointer.setScale(Math.max(1, CHARACTER_RENDER.pointerMinCssPx / (13 * u * cssPerGamePx)));
            a.pointer.setPosition(
                Math.cos(pose.facing) * (CHAR_SHADOW.rx + 1) * u,
                (CHAR_SHADOW.cy - CHAR_GROUND_Y) * u + Math.sin(pose.facing) * (CHAR_SHADOW.ry + 1) * u,
            ).setRotation(pose.facing).setVisible(!look.sitting);

            a.ring.setVisible(st?.anim === a.ringAnim);
            if (a.sparkles)
            {
                a.sparkles.setVisible(look.frozen === true);
                if (look.frozen) a.sparkles.setAlpha(0.65 + 0.35 * Math.sin((now / CHARACTER_RENDER.frozenSparkleMs) * Math.PI * 2));
            }
            const alpha = st?.away ? AWAY_AVATAR_ALPHA : 1; // FR-17: reconnecting
            a.root.setAlpha(alpha);
            const speaking = isSpeaking(id); // FR-16, from the local audio level (no game rule)
            const ready = this.lobby && (session.room?.players.find((p) => p.id === id)?.isReady ?? false); // FR-37
            if (speaking !== a.tag.speaking || ready !== a.tag.ready)
            {
                a.tag.speaking = speaking;
                a.tag.ready = ready;
                this.drawTagBox(a.tag);
            }
            a.tag.bg.setAlpha(alpha);
            a.tag.text.setAlpha(alpha);
            a.tag.icon.setAlpha(alpha);
            a.tag.tick.setAlpha(alpha);
        }
        for (const [id, a] of this.avatars)
        {
            if (!poses.has(id))
            {
                this.destroyAvatar(a);
                this.avatars.delete(id);
            }
        }
        this.placeNameTags(now);
    }

    /** Local ms of the last name-tag pass, for the easing. */
    private tagsAt = -Infinity;

    /**
     * FR-36 Block 2: each tag sits just above its head. Where tags would overlap, the character
     * further down the screen (in front) keeps its spot; the others slide sideways a little (still
     * over their own head) or, failing that, stack upwards. A tag glides to a new spot (exponential
     * easing of its offset from the head), so tags never jump or flicker as players walk past.
     */
    private placeNameTags (now: number)
    {
        const dt = Math.min(100, Math.max(0, now - this.tagsAt));
        this.tagsAt = now;
        const ease = 1 - Math.exp(-dt / NAME_TAG.easeMs);
        const gap = NAME_TAG.gapPx;
        // A sitter's head is lower (FR-37).
        const top = (a: AvatarSprite) => a.heightPx - (a.look.sitting ? SIT_DROP * a.u : 0);
        const list = [...this.avatars.values()].map((a) => ({ a, x: a.root.x, want: a.root.y - top(a) - gap - a.tag.h / 2 }));
        list.sort((p, q) => q.want - p.want);
        const placed: { x: number; y: number; w: number; h: number }[] = [];
        const hits = (x: number, y: number, w: number, h: number) =>
            placed.some((p) => Math.abs(x - p.x) < (w + p.w) / 2 + gap - 0.01 && Math.abs(y - p.y) < (h + p.h) / 2 + gap - 0.01);
        for (const { a, x, want } of list)
        {
            const tag = a.tag;
            const { w, h } = tag;
            const maxDx = w * NAME_TAG.maxShift;
            // Candidate spots: its own, beside each placed tag, above each placed tag (never lower).
            const xs = [x], ys = [want];
            for (const p of placed)
            {
                xs.push(p.x - (w + p.w) / 2 - gap, p.x + (w + p.w) / 2 + gap);
                const above = p.y - (h + p.h) / 2 - gap;
                if (above < want) ys.push(above);
            }
            let best: { x: number; y: number; cost: number } | null = null;
            for (const cx of xs)
            {
                if (Math.abs(cx - x) > maxDx) continue;
                for (const cy of ys)
                {
                    const cost = Math.abs(cx - x) * NAME_TAG.sideCost + (want - cy);
                    if ((!best || cost < best.cost) && !hits(cx, cy, w, h)) best = { x: cx, y: cy, cost };
                }
            }
            let tx = best?.x ?? x, ty = best?.y ?? want;
            if (!best)
            {
                // Nothing free nearby: stack straight up (only ever moves up, so this ends).
                for (let moved = true; moved;)
                {
                    moved = false;
                    for (const p of placed)
                        if (Math.abs(tx - p.x) < (w + p.w) / 2 + gap - 0.01 && Math.abs(ty - p.y) < (h + p.h) / 2 + gap - 0.01)
                        {
                            ty = p.y - (h + p.h) / 2 - gap;
                            moved = true;
                        }
                }
            }
            placed.push({ x: tx, y: ty, w, h });
            // Ease the offset from the head, so the tag follows its player exactly but glides when it re-stacks.
            const dx = tx - x, dy = ty - want;
            if (tag.placed)
            {
                tag.dx += (dx - tag.dx) * ease;
                tag.dy += (dy - tag.dy) * ease;
            }
            else
            {
                tag.dx = dx;
                tag.dy = dy;
            }
            tag.placed = true;
            // Never past the edge of the view (a sitter in a side armchair, a player by a wall).
            const view = this.cameras.main.worldView, edge = gap;
            tag.x = Math.min(Math.max(x + tag.dx, view.x + w / 2 + edge), view.right - w / 2 - edge);
            tag.y = Math.max(want + tag.dy, view.y + h / 2 + edge);
            const slot = NAME_TAG.iconPx + NAME_TAG.iconGapPx;
            const left = tag.speaking ? slot : 0, right = tag.ready ? slot : 0;
            tag.bg.setPosition(tag.x, tag.y);
            tag.text.setPosition(tag.x + (left - right) / 2, tag.y);
            tag.icon.setPosition(tag.x - w / 2 + NAME_TAG.paddingX + NAME_TAG.iconPx / 2, tag.y);
            tag.tick.setPosition(tag.x + w / 2 - NAME_TAG.paddingX - NAME_TAG.iconPx / 2, tag.y);
        }
    }
}
