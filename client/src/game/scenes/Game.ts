import { EventBus } from '../EventBus';
import { GameObjects, Input, Scene } from 'phaser';
import {
    ACTION,
    AVATAR_NOSE_RADIUS_M,
    AWAY_AVATAR_ALPHA,
    AVATAR_SIZE,
    BUBBLE_COLORS,
    BUBBLE_STYLE,
    CAMERA_SHAKE,
    CUE_FX,
    FULL_WOBBLE,
    FULLNESS_MAX,
    GULP_SQUASH,
    PALETTE,
    FONTS,
    GAME_RENDER_SCALE,
    FROZEN_RING_GAP_PX,
    HOST_SCARF_INSET,
    HOUSE_RENDER_SCALE,
    ME_HALO_GAP_PX,
    SPEAKING_RING_GAP_PX,
    FULLNESS_RENDER_STEP,
    HOST_CONE_ALPHA,
    HOST_RENDER_SCALE,
    HOUSE_MAP,
    ITEM_RENDER_SIZE_M,
    MY_ITEM_RING,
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
    initialOf,
    type AvatarState,
    type ItemState,
    type Snapshot,
    type Pose,
} from '@yjgh/shared';
import { t } from '../../i18n/t';
import { pressSpace, resetMove, sendInput, stopMoving } from '../../net/input';
import { session, type Cue } from '../../net/session';
import { playSfx } from '../../audio/sfx';
import { getSettings } from '../../settings';
import { isSpeaking } from '../../net/voice';
import { ITEM_VISUAL, TEX } from './Preloader';

type MoveKeys = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd' | 'use' | 'tea' | 'stare' | 'compliment', Input.Keyboard.Key>;

interface AvatarSprite {
    root: GameObjects.Container;
    nose: GameObjects.Arc;
    /** Shown while a plate is being offered to this Guest (anim 'offered'). */
    plate: GameObjects.Image;
    /** State ring: icy while a Guest is frozen (FR-13), pink while the Host is Flattered (FR-19). */
    ring: GameObjects.Arc;
    /** The anim that shows the ring: 'flattered' for the Host, 'frozen' for Guests. */
    ringAnim: 'frozen' | 'flattered';
    /** FR-16: shown while this player is talking on voice chat. */
    talk: GameObjects.Arc;
    radius: number; // px
    /** The plate's display scale, so its pop-in tween knows where to end. */
    plateScale: number;
    /** FR-28 gulp: last fullness seen, and when (local ms) the squash started. */
    fullness: number;
    squashAt: number;
}

/** A coat or pair of shoes on the floor; your own items also get a pulsing ring. */
interface ItemSprite {
    img: GameObjects.Image;
    ring: GameObjects.Graphics | null;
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
    /** "Press SPACE ×3!" under my own avatar while I'm offered a plate. */
    private prompt: { label: Label; dots: GameObjects.Graphics } | null = null;
    /** FR-12: a steaming tea glass over the front door while it is locked. */
    private teapot: { pot: GameObjects.Image; steam: GameObjects.Graphics } | null = null;
    /** Pixel offset that centres the map in the canvas. */
    private ox = 0;
    private oy = 0;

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
        const w = HOUSE_MAP.width * PX_PER_M, h = HOUSE_MAP.height * PX_PER_M;
        this.cameras.main.setZoom(GAME_RENDER_SCALE).centerOn(w / 2, h / 2);
        this.drawHouse();

        const kb = this.input.keyboard; // KeyboardPlugin | null in Phaser 4 types
        if (kb)
        {
            const K = Input.Keyboard.KeyCodes;
            this.keys = {
                up: kb.addKey(K.UP), down: kb.addKey(K.DOWN), left: kb.addKey(K.LEFT), right: kb.addKey(K.RIGHT),
                w: kb.addKey(K.W), a: kb.addKey(K.A), s: kb.addKey(K.S), d: kb.addKey(K.D),
                use: kb.addKey(K.E), tea: kb.addKey(K.Q), stare: kb.addKey(K.R),
                compliment: kb.addKey(K.F),
            };
            // Space is counted per key-down (not held): Host = offer a plate, Guest = refuse (Block 5).
            // The Key's 'down' event fires once per press (emitOnRepeat defaults to false), and
            // capturing the key stops the page from scrolling.
            kb.addKey(K.SPACE).on('down', () => {
                pressSpace();
                // FR-28: a tick and a plate wiggle, but only while a plate is held out to me.
                const me = session.me;
                const mine = me ? session.snapshots.latest()?.avatars.find((a) => a.id === me) : undefined;
                if (me && mine?.anim === 'offered')
                {
                    playSfx('press');
                    session.cues.push({ kind: 'press', id: me });
                }
            });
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

        EventBus.emit('current-scene-ready', this);
    }

    update ()
    {
        const k = this.keys;
        if (k)
        {
            // Raw direction only (−1, 0, 1 per axis). The server normalises diagonals and applies speed.
            const x = Number(k.right.isDown || k.d.isDown) - Number(k.left.isDown || k.a.isDown);
            const y = Number(k.down.isDown || k.s.isDown) - Number(k.up.isDown || k.w.isDown);
            // Held keys as ACTION bits; the server decides what they do (pickup, goodbye…).
            const actions = (k.use.isDown ? ACTION.use : 0) | (k.tea.isDown ? ACTION.tea : 0)
                | (k.stare.isDown ? ACTION.stare : 0) | (k.compliment.isDown ? ACTION.compliment : 0);
            sendInput(x, y, actions);
        }
        const now = performance.now();
        this.drawItems(session.snapshots.latest()?.items ?? [], now);
        const poses = session.snapshots.sample(now);
        // State that isn't interpolated (refusals, fullness) comes from the newest snapshot, so
        // e.g. the refusing player's dots fill without the interpolation delay.
        const latest = new Map((session.snapshots.latest()?.avatars ?? []).map((a) => [a.id, a]));
        this.drawAvatars(poses, latest, now);
        this.playCues(poses);
        this.drawHostCone(poses);
        this.drawBubbles(poses, latest, now);
        this.drawRefusePrompt(poses, latest);
        this.drawTeapot(session.snapshots.latest(), now);
    }

    /** FR-11: a fuller Guest is drawn rounder (the FR-28 squash and wobble are applied on top in drawAvatars). */
    private fullnessScale (st: AvatarState | undefined): number
    {
        return 1 + FULLNESS_RENDER_STEP * (st?.fullness ?? 0);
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
        return { bg, text, shown: '' };
    }

    /** Shows `str` centred at (x, y) px, or hides the label when `str` is null. */
    private placeLabel (label: Label, str: string | null, x: number, y: number, fill: string, border: string = BUBBLE_COLORS.border)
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
        }
        label.bg.setPosition(x, y);
        label.text.setPosition(x, y);
    }

    /** Height (px) from an avatar's centre to the middle of a label stacked above or below it. */
    private labelOffset (scale = 1): number
    {
        return this.px((AVATAR_SIZE / 2) * scale + BUBBLE_STYLE.gapM) + BUBBLE_STYLE.fontPx;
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
            const y = this.oy + this.px(spot.y) - this.labelOffset(this.fullnessScale(st));
            this.placeLabel(label, key === null ? null : t(key), x, y, BUBBLE_COLORS.fill);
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
        dots.setVisible(active);
        if (!active || !pose)
        {
            this.placeLabel(label, null, 0, 0, BUBBLE_COLORS.promptFill, BUBBLE_COLORS.promptBorder);
            return;
        }
        const x = this.ox + this.px(pose.x);
        const y = this.oy + this.px(pose.y) + this.labelOffset(this.fullnessScale(st));
        this.placeLabel(label, t('prompt.refuse'), x, y, BUBBLE_COLORS.promptFill, BUBBLE_COLORS.promptBorder);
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
        if (!room || !session.me || room.hostId !== session.me) return null;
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
        stopMoving();
    }

    private px (m: number) { return m * PX_PER_M; }

    /** Floors, rugs, walls, furniture and the door: painted once by art/house.ts (Preloader). */
    private drawHouse ()
    {
        this.add.image(this.ox, this.oy, TEX.house)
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
        const i = this.colourIndexOf(item.ownerId);
        const img = this.add.image(0, 0, item.kind === 'coat' ? TEX.coat(i) : TEX.shoes(i))
            .setDisplaySize(s, s)
            .setDepth(RENDER_DEPTH.item); // above the floor, under every avatar
        let ring: GameObjects.Graphics | null = null;
        // The ring centres on the drawing's visible bounds, not its square box.
        const vb = ITEM_VISUAL[item.kind];
        if (item.ownerId === session.me)
        {
            ring = this.add.graphics().setDepth(RENDER_DEPTH.item);
            ring.lineStyle(MY_ITEM_RING.linePx, hex(PLAYER_COLORS[i] ?? RENDER_COLORS.outline), MY_ITEM_RING.alpha);
            ring.strokeCircle(0, 0, s * (vb.r + MY_ITEM_RING.pad));
        }
        return { img, ring, dx: vb.dx * s, dy: vb.dy * s };
    }

    /** Items on the floor; carried ones are hidden. Items don't move, so the newest snapshot is enough. */
    private drawItems (items: readonly ItemState[], now: number)
    {
        const seen = new Set<string>();
        const pulse = 1 + MY_ITEM_RING.pulse * Math.sin((now / MY_ITEM_RING.periodMs) * Math.PI * 2);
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
            g.ring?.setPosition(x + g.dx, y + g.dy).setScale(pulse).setVisible(!item.carried);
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
        const at = (id: string) => { const p = poses.get(id); return p ? this.toPx(p) : null; };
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
                this.fly(TEX.plate, this.px(PLATE_RENDER_RADIUS_M) * 2, { x: p.x + rad, y: p.y - rad }, null);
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
                this.fly(item.img.texture.key, this.px(ITEM_RENDER_SIZE_M), { x: item.img.x, y: item.img.y }, at(c.id));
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
        }
    }

    private makeAvatar (id: string): AvatarSprite | null
    {
        const room = session.room;
        const player = room?.players.find((p) => p.id === id);
        if (!room || !player) return null;
        const isHost = room.hostId === id;
        const isMe = session.me === id;
        const radius = this.px(AVATAR_SIZE / 2) * (isHost ? HOST_RENDER_SCALE : 1);
        // Guests keep their player colour (FR-28); the Auntie is kilim red with a lace headscarf ring.
        const colour = hex(isHost ? RENDER_COLORS.host : PLAYER_COLORS[player.colorIndex % PLAYER_COLORS.length] ?? PLAYER_COLORS[0]);
        const outline = hex(RENDER_COLORS.avatarOutline);

        const parts: GameObjects.GameObject[] = [];
        // Your own token: a lace halo with a walnut edge, so you can find yourself.
        if (isMe)
        {
            parts.push(this.add.circle(0, 0, radius + ME_HALO_GAP_PX + RENDER_LINE_PX.me)
                .setStrokeStyle(RENDER_LINE_PX.avatar, outline));
            parts.push(this.add.circle(0, 0, radius + ME_HALO_GAP_PX)
                .setStrokeStyle(RENDER_LINE_PX.me, hex(RENDER_COLORS.meHalo)));
        }
        const body = this.add.circle(0, 0, radius, colour).setStrokeStyle(RENDER_LINE_PX.avatar, outline);
        parts.push(body);
        if (isHost)
        {
            parts.push(this.add.circle(0, 0, radius * HOST_SCARF_INSET, hex(RENDER_COLORS.hostScarf))
                .setStrokeStyle(RENDER_LINE_PX.scarf, hex(RENDER_COLORS.hostScarfStitch)));
        }
        const label = this.add.text(0, 0, initialOf(player.nickname), {
            fontFamily: `"${FONTS.body}", sans-serif`,
            fontSize: `${Math.round(radius * (isHost ? 0.9 : 1))}px`,
            fontStyle: '800',
            color: RENDER_COLORS.initial,
            resolution: GAME_RENDER_SCALE,
        }).setOrigin(0.5);
        const nose = this.add.circle(radius, 0, this.px(AVATAR_NOSE_RADIUS_M), outline);

        // The kit's lace plate, held out at the top-right while this Guest is being offered food.
        const pd = this.px(PLATE_RENDER_RADIUS_M) * 2;
        const plate = this.add.image(radius, -radius, TEX.plate).setDisplaySize(pd, pd).setVisible(false);

        // A ring just outside the body (stroke only): icy while a Guest is frozen (FR-13),
        // pink while the Host is Flattered (FR-19).
        const ringAnim = isHost ? 'flattered' : 'frozen';
        const ring = this.add.circle(0, 0, radius + FROZEN_RING_GAP_PX)
            .setStrokeStyle(RENDER_LINE_PX.frozen, hex(RENDER_COLORS[ringAnim]))
            .setVisible(false);

        // FR-16: an olive ring further out while this player is talking.
        const talk = this.add.circle(0, 0, radius + SPEAKING_RING_GAP_PX)
            .setStrokeStyle(RENDER_LINE_PX.speaking, hex(RENDER_COLORS.speaking))
            .setVisible(false);

        const root = this.add.container(0, 0, [talk, ...parts, label, nose, plate, ring]);
        // Your own avatar always on top.
        root.setDepth(isMe ? RENDER_DEPTH.me : isHost ? RENDER_DEPTH.host : RENDER_DEPTH.guest);
        const st = session.snapshots.latest()?.avatars.find((s) => s.id === id);
        return { root, nose, plate, ring, ringAnim, talk, radius, plateScale: plate.scaleX, fullness: st?.fullness ?? 0, squashAt: -Infinity };
    }

    private drawAvatars (poses: Map<string, Pose>, latest: Map<string, AvatarState>, now: number)
    {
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
            a.root.setPosition(this.ox + this.px(pose.x), this.oy + this.px(pose.y));
            const st = latest.get(id);
            const base = this.fullnessScale(st);
            // FR-28: a gulp squash when fullness rises, and a wobble while walking when full.
            const fullness = st?.fullness ?? 0;
            if (fullness > a.fullness) a.squashAt = now;
            a.fullness = fullness;
            let k = 0;
            const t = (now - a.squashAt) / GULP_SQUASH.ms;
            if (t < 1) k = GULP_SQUASH.amount * (1 - t) * Math.sin(t * Math.PI * 2 * GULP_SQUASH.bounces);
            else if (fullness >= FULLNESS_MAX && pose.anim === 'walking')
                k = FULL_WOBBLE.amount * Math.sin((now / FULL_WOBBLE.periodMs) * Math.PI * 2);
            a.root.setScale(base * (1 + k), base * (1 - k));
            a.nose.setPosition(Math.cos(pose.facing) * a.radius, Math.sin(pose.facing) * a.radius);
            a.plate.setVisible(pose.anim === 'offered' || pose.anim === 'eating');
            // From the newest snapshot, so the state shows without the interpolation delay.
            a.ring.setVisible(latest.get(id)?.anim === a.ringAnim);
            a.root.setAlpha(latest.get(id)?.away ? AWAY_AVATAR_ALPHA : 1); // FR-17: reconnecting
            a.talk.setVisible(isSpeaking(id)); // FR-16, from the local audio level (no game rule)
        }
        for (const [id, a] of this.avatars)
        {
            if (!poses.has(id))
            {
                a.root.destroy();
                this.avatars.delete(id);
            }
        }
    }
}
