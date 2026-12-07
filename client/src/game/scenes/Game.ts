import { EventBus } from '../EventBus';
import { GameObjects, Input, Scene } from 'phaser';
import {
    AVATAR_NOSE_RADIUS_M,
    AVATAR_SIZE,
    HOST_RENDER_SCALE,
    HOUSE_MAP,
    PLAYER_COLORS,
    PX_PER_M,
    RENDER_COLORS,
    RENDER_LINE_PX,
    WALL_CORNER_RADIUS_M,
    initialOf,
    type Pose,
} from '@yjgh/shared';
import { resetMove, sendMove, stopMoving } from '../../net/input';
import { session } from '../../net/session';

type MoveKeys = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd', Input.Keyboard.Key>;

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
            sendMove(x, y);
        }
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
        const g = this.add.graphics({ x: this.ox, y: this.oy });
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
        root.setDepth(isMe ? 2 : isHost ? 1 : 0); // your own avatar always on top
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
