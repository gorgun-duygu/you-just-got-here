import { EventBus } from '../EventBus';
import { GameObjects, Input, Scene } from 'phaser';
import {
    ACTION,
    AVATAR_NOSE_RADIUS_M,
    AVATAR_SIZE,
    HOST_RENDER_SCALE,
    HOUSE_MAP,
    ITEM_RENDER_SIZE_M,
    PLAYER_COLORS,
    PX_PER_M,
    RENDER_COLORS,
    RENDER_DEPTH,
    RENDER_LINE_PX,
    WALL_CORNER_RADIUS_M,
    initialOf,
    type ItemState,
    type Pose,
} from '@yjgh/shared';
import { resetMove, sendInput, stopMoving } from '../../net/input';
import { session } from '../../net/session';

type MoveKeys = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd' | 'use', Input.Keyboard.Key>;

interface AvatarSprite {
    root: GameObjects.Container;
    nose: GameObjects.Arc;
    radius: number; // px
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
                use: kb.addKey(K.E),
            };
        }
        resetMove();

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
            const actions = k.use.isDown ? ACTION.use : 0;
            sendInput(x, y, actions);
        }
        this.drawItems(session.snapshots.latest()?.items ?? []);
        this.drawAvatars(session.snapshots.sample(performance.now()));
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

        const root = this.add.container(0, 0, [body, label, nose]);
        // Your own avatar always on top.
        root.setDepth(isMe ? RENDER_DEPTH.me : isHost ? RENDER_DEPTH.host : RENDER_DEPTH.guest);
        return { root, nose, radius };
    }

    private drawAvatars (poses: Map<string, Pose>)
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
            a.nose.setPosition(Math.cos(pose.facing) * a.radius, Math.sin(pose.facing) * a.radius);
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
