import { EventBus } from '../EventBus';
import { GameObjects, Input, Scene } from 'phaser';
import {
    ACTION,
    AVATAR_NOSE_RADIUS_M,
    AWAY_AVATAR_ALPHA,
    AVATAR_SIZE,
    BUBBLE_COLORS,
    BUBBLE_STYLE,
    FROZEN_RING_GAP_PX,
    SPEAKING_RING_GAP_PX,
    FULLNESS_RENDER_STEP,
    HOST_CONE_ALPHA,
    HOST_RENDER_SCALE,
    HOUSE_MAP,
    ITEM_RENDER_SIZE_M,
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
    WALL_CORNER_RADIUS_M,
    initialOf,
    type AvatarState,
    type ItemState,
    type Snapshot,
    type Pose,
} from '@yjgh/shared';
import { t } from '../../i18n/t';
import { pressSpace, resetMove, sendInput, stopMoving } from '../../net/input';
import { session } from '../../net/session';
import { isSpeaking } from '../../net/voice';

type MoveKeys = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd' | 'use' | 'tea' | 'stare' | 'compliment', Input.Keyboard.Key>;

interface AvatarSprite {
    root: GameObjects.Container;
    nose: GameObjects.Arc;
    /** Shown while a plate is being offered to this Guest (anim 'offered'). */
    plate: GameObjects.Graphics;
    /** State ring: icy while a Guest is frozen (FR-13), pink while the Host is Flattered (FR-19). */
    ring: GameObjects.Arc;
    /** The anim that shows the ring: 'flattered' for the Host, 'frozen' for Guests. */
    ringAnim: 'frozen' | 'flattered';
    /** FR-16: shown while this player is talking on voice chat. */
    talk: GameObjects.Arc;
    radius: number; // px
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
    private items = new Map<string, GameObjects.Graphics>();
    /** The Host's own plate cone (120°, PLATE_RANGE_M), drawn only on the Host's screen. */
    private cone: GameObjects.Graphics | null = null;
    /** One speech bubble per player, reused. */
    private bubbles = new Map<string, Label>();
    /** "Press SPACE ×3!" under my own avatar while I'm offered a plate. */
    private prompt: { label: Label; dots: GameObjects.Graphics } | null = null;
    /** FR-12: steaming teapot over the front door while it is locked. */
    private teapot: { pot: GameObjects.Graphics; steam: GameObjects.Graphics } | null = null;
    /** Pixel offset that centres the map in the canvas. */
    private ox = 0;
    private oy = 0;

    constructor ()
    {
        super('Game');
    }

    create ()
    {
        this.ox = (this.scale.width - HOUSE_MAP.width * PX_PER_M) / 2;
        this.oy = (this.scale.height - HOUSE_MAP.height * PX_PER_M) / 2;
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
            kb.addKey(K.SPACE).on('down', () => pressSpace());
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
        this.drawItems(session.snapshots.latest()?.items ?? []);
        const now = performance.now();
        const poses = session.snapshots.sample(now);
        // State that isn't interpolated (refusals, fullness) comes from the newest snapshot, so
        // e.g. the refusing player's dots fill without the interpolation delay.
        const latest = new Map((session.snapshots.latest()?.avatars ?? []).map((a) => [a.id, a]));
        this.drawAvatars(poses, latest);
        this.drawHostCone(poses);
        this.drawBubbles(poses, latest, now);
        this.drawRefusePrompt(poses, latest);
        this.drawTeapot(session.snapshots.latest(), now);
    }

    /** FR-11: a fuller Guest is drawn rounder (size only today; the wobble is FR-28). */
    private fullnessScale (st: AvatarState | undefined): number
    {
        return 1 + FULLNESS_RENDER_STEP * (st?.fullness ?? 0);
    }

    /** The box is drawn (in its fill colour) by placeLabel, once the text is known. */
    private makeLabel (color: string): Label
    {
        const bg = this.add.graphics().setDepth(RENDER_DEPTH.bubble);
        const text = this.add.text(0, 0, '', {
            fontFamily: 'system-ui, sans-serif',
            fontSize: `${BUBBLE_STYLE.fontPx}px`,
            fontStyle: 'bold',
            color,
        }).setOrigin(0.5).setDepth(RENDER_DEPTH.bubble);
        return { bg, text, shown: '' };
    }

    /** Shows `str` centred at (x, y) px, or hides the label when `str` is null. */
    private placeLabel (label: Label, str: string | null, x: number, y: number, fill: string)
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
            const label = this.makeLabel(BUBBLE_COLORS.promptText);
            const dots = this.add.graphics().setDepth(RENDER_DEPTH.bubble);
            this.prompt = { label, dots };
        }
        const { label, dots } = this.prompt;
        dots.setVisible(active);
        if (!active || !pose)
        {
            this.placeLabel(label, null, 0, 0, BUBBLE_COLORS.promptFill);
            return;
        }
        const x = this.ox + this.px(pose.x);
        const y = this.oy + this.px(pose.y) + this.labelOffset(this.fullnessScale(st));
        this.placeLabel(label, t('prompt.refuse'), x, y, BUBBLE_COLORS.promptFill);
        // Dots under the prompt: filled for each press the server has counted.
        const filled = st?.refusals ?? 0;
        const r = BUBBLE_STYLE.dotPx;
        const step = r * 2 + BUBBLE_STYLE.dotGapPx;
        dots.clear();
        for (let i = 0; i < REFUSAL_PRESSES_NEEDED; i++)
        {
            dots.fillStyle(hex(i < filled ? BUBBLE_COLORS.dotFull : BUBBLE_COLORS.dotEmpty));
            dots.fillCircle((i - (REFUSAL_PRESSES_NEEDED - 1) / 2) * step, 0, r);
        }
        dots.setPosition(x, y + label.text.height / 2 + BUBBLE_STYLE.paddingPx + r + BUBBLE_STYLE.dotGapPx);
    }

    /**
     * FR-12: a steaming teapot just inside the front door while it is locked (snapshot's
     * door.lockedUntil vs its own server time, so clock skew doesn't matter). The pot is drawn
     * once; the steam wisps bob with local time and are redrawn each frame.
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
        const sh = TEAPOT_RENDER.shape;
        const top = -s * (sh.bodyH / 2 + sh.lidH / 2 + sh.knobR * 2); // just above the knob
        steam.clear();
        steam.lineStyle(TEAPOT_RENDER.steamLinePx, hex(TEAPOT_COLORS.steam), TEAPOT_STEAM_ALPHA);
        for (let i = 0; i < TEAPOT_RENDER.wisps; i++)
        {
            const x = (i - (TEAPOT_RENDER.wisps - 1) / 2) * s * sh.wispGap;
            const phase = (now / TEAPOT_RENDER.wispPeriodMs + i / TEAPOT_RENDER.wisps) * Math.PI * 2;
            const bob = Math.sin(phase) * TEAPOT_RENDER.wispBobPx;
            // A wisp: two short strokes leaning opposite ways, so it reads as a wavy line.
            const y0 = top + bob;
            const yMid = y0 - (s * sh.wispLen) / 2;
            const y1 = y0 - s * sh.wispLen;
            steam.lineBetween(x, y0, x + TEAPOT_RENDER.wispBobPx, yMid);
            steam.lineBetween(x + TEAPOT_RENDER.wispBobPx, yMid, x, y1);
        }
    }

    /** The pot (body, lid, knob, spout, handle), centred on its own origin, placed above the door. */
    private makeTeapot (): { pot: GameObjects.Graphics; steam: GameObjects.Graphics }
    {
        const s = this.px(TEAPOT_RENDER.sizeM);
        const sh = TEAPOT_RENDER.shape;
        const d = HOUSE_MAP.door;
        const x = this.ox + this.px(d.x + d.w / 2);
        const y = this.oy + this.px(d.y - TEAPOT_RENDER.gapM) - (s * sh.bodyH) / 2;
        const pot = this.add.graphics({ x, y }).setDepth(RENDER_DEPTH.teapot);
        const body = hex(TEAPOT_COLORS.body);
        const outline = hex(TEAPOT_COLORS.outline);
        const bodyTop = -(s * sh.bodyH) / 2;
        // Handle (behind the body) and spout.
        pot.lineStyle(TEAPOT_RENDER.outlinePx * 2, body);
        pot.strokeEllipse(-s / 2, 0, s * sh.handleW, s * sh.handleH);
        pot.fillStyle(body);
        pot.fillTriangle(s * sh.spoutBaseX, 0, s * sh.spoutX, s * sh.spoutY, s * sh.spoutBaseX, s * sh.spoutBaseY);
        // Body with outline.
        pot.fillEllipse(0, 0, s, s * sh.bodyH);
        pot.lineStyle(TEAPOT_RENDER.outlinePx, outline);
        pot.strokeEllipse(0, 0, s, s * sh.bodyH);
        // Lid (half sunk into the body) and knob on top of it.
        const lidTop = bodyTop - (s * sh.lidH) / 2;
        pot.fillStyle(hex(TEAPOT_COLORS.lid));
        pot.fillRoundedRect(-(s * sh.lidW) / 2, lidTop, s * sh.lidW, s * sh.lidH, (s * sh.lidH) / 2);
        pot.fillCircle(0, lidTop - s * sh.knobR, s * sh.knobR);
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

    /** Floors, walls, furniture and the door: drawn once, they never move. */
    private drawHouse ()
    {
        const g = this.add.graphics({ x: this.ox, y: this.oy }).setDepth(RENDER_DEPTH.house);
        const floors: Record<string, string> = RENDER_COLORS.floor;
        for (const r of HOUSE_MAP.rooms)
        {
            g.fillStyle(hex(floors[r.name] ?? RENDER_COLORS.floor.living));
            g.fillRect(this.px(r.x), this.px(r.y), this.px(r.w), this.px(r.h));
        }
        const d = HOUSE_MAP.door;
        g.fillStyle(hex(RENDER_COLORS.door));
        g.fillRect(this.px(d.x), this.px(d.y), this.px(d.w), this.px(d.h));
        for (const w of HOUSE_MAP.walls)
        {
            const radius = Math.min(this.px(WALL_CORNER_RADIUS_M), this.px(Math.min(w.w, w.h)) / 2);
            g.fillStyle(hex(w.kind === 'furniture' ? RENDER_COLORS.furniture : RENDER_COLORS.wall));
            g.fillRoundedRect(this.px(w.x), this.px(w.y), this.px(w.w), this.px(w.h), radius);
        }
    }

    private colourOf (playerId: string): number
    {
        const player = session.room?.players.find((p) => p.id === playerId);
        return hex(PLAYER_COLORS[(player?.colorIndex ?? 0) % PLAYER_COLORS.length] ?? PLAYER_COLORS[0]);
    }

    /** A coat on a hanger or a pair of shoes, centred on (0, 0), in the owner's colour. */
    private makeItem (item: ItemState): GameObjects.Graphics
    {
        const s = this.px(ITEM_RENDER_SIZE_M);
        const g = this.add.graphics();
        g.fillStyle(this.colourOf(item.ownerId));
        g.lineStyle(RENDER_LINE_PX.avatar, hex(RENDER_COLORS.itemOutline));
        if (item.kind === 'coat')
        {
            // Hanger hook + bar, then the coat as a trapezoid widening downwards.
            g.strokeCircle(0, -s * 0.45, s * 0.08);
            g.lineBetween(-s * 0.3, -s * 0.3, s * 0.3, -s * 0.3);
            g.beginPath();
            g.moveTo(-s * 0.3, -s * 0.3);
            g.lineTo(s * 0.3, -s * 0.3);
            g.lineTo(s * 0.45, s * 0.5);
            g.lineTo(-s * 0.45, s * 0.5);
            g.closePath();
            g.fillPath();
            g.strokePath();
        }
        else
        {
            // Two shoes side by side, slightly offset like a pair left by the door.
            const w = s * 0.38, h = s * 0.7, r = w * 0.4;
            for (const [dx, dy] of [[-s * 0.22, -s * 0.05], [s * 0.22, s * 0.05]] as const)
            {
                g.fillRoundedRect(dx - w / 2, dy - h / 2, w, h, r);
                g.strokeRoundedRect(dx - w / 2, dy - h / 2, w, h, r);
            }
        }
        g.setDepth(RENDER_DEPTH.item); // above the floor, under every avatar
        return g;
    }

    /** Items on the floor; carried ones are hidden. Items don't move, so the newest snapshot is enough. */
    private drawItems (items: readonly ItemState[])
    {
        const seen = new Set<string>();
        for (const item of items)
        {
            seen.add(item.id);
            let g = this.items.get(item.id);
            if (!g)
            {
                g = this.makeItem(item);
                this.items.set(item.id, g);
            }
            g.setPosition(this.ox + this.px(item.x), this.oy + this.px(item.y));
            g.setVisible(!item.carried);
        }
        for (const [id, g] of this.items)
        {
            if (!seen.has(id))
            {
                g.destroy();
                this.items.delete(id);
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
        const colour = hex(PLAYER_COLORS[player.colorIndex % PLAYER_COLORS.length] ?? PLAYER_COLORS[0]);

        const body = this.add.circle(0, 0, radius, colour)
            .setStrokeStyle(
                isMe ? RENDER_LINE_PX.me : RENDER_LINE_PX.avatar,
                hex(isMe ? RENDER_COLORS.meOutline : RENDER_COLORS.avatarOutline),
            );
        const label = this.add.text(0, 0, initialOf(player.nickname), {
            fontFamily: 'system-ui, sans-serif',
            fontSize: `${Math.round(radius)}px`,
            fontStyle: 'bold',
            color: RENDER_COLORS.initial,
        }).setOrigin(0.5);
        const nose = this.add.circle(radius, 0, this.px(AVATAR_NOSE_RADIUS_M), hex(RENDER_COLORS.avatarOutline));

        // A plate held out at the top-right while this Guest is being offered food.
        const pr = this.px(PLATE_RENDER_RADIUS_M);
        const plate = this.add.graphics({ x: radius, y: -radius });
        plate.fillStyle(hex(RENDER_COLORS.plate));
        plate.lineStyle(RENDER_LINE_PX.avatar, hex(RENDER_COLORS.plateRim));
        plate.fillCircle(0, 0, pr);
        plate.strokeCircle(0, 0, pr);
        plate.strokeCircle(0, 0, pr * 0.6);
        plate.setVisible(false);

        // A ring just outside the body (stroke only): icy while a Guest is frozen (FR-13),
        // pink while the Host is Flattered (FR-19).
        const ringAnim = isHost ? 'flattered' : 'frozen';
        const ring = this.add.circle(0, 0, radius + FROZEN_RING_GAP_PX)
            .setStrokeStyle(RENDER_LINE_PX.frozen, hex(RENDER_COLORS[ringAnim]))
            .setVisible(false);

        // FR-16: a green ring further out while this player is talking.
        const talk = this.add.circle(0, 0, radius + SPEAKING_RING_GAP_PX)
            .setStrokeStyle(RENDER_LINE_PX.speaking, hex(RENDER_COLORS.speaking))
            .setVisible(false);

        const root = this.add.container(0, 0, [talk, body, label, nose, plate, ring]);
        // Your own avatar always on top.
        root.setDepth(isMe ? RENDER_DEPTH.me : isHost ? RENDER_DEPTH.host : RENDER_DEPTH.guest);
        return { root, nose, plate, ring, ringAnim, talk, radius };
    }

    private drawAvatars (poses: Map<string, Pose>, latest: Map<string, AvatarState>)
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
            a.root.setScale(this.fullnessScale(latest.get(id)));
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
