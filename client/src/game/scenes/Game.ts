import { EventBus } from '../EventBus';
import { Input, Scene } from 'phaser';
import { resetMove, sendMove } from '../../net/input';

type MoveKeys = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd', Input.Keyboard.Key>;

// Renders server state only — no game rules here (CLAUDE.md, PRD §12.2).
// Block 8: reads WASD / arrow keys every frame and hands the raw direction to the
// network layer. Walls and avatars are drawn in Block 9.
export class Game extends Scene
{
    private keys: MoveKeys | null = null;

    constructor ()
    {
        super('Game');
    }

    create ()
    {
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
        EventBus.emit('current-scene-ready', this);
    }

    update ()
    {
        const k = this.keys;
        if (!k) return;
        // Raw direction only (−1, 0, 1 per axis). The server normalises diagonals and applies speed.
        const x = Number(k.right.isDown || k.d.isDown) - Number(k.left.isDown || k.a.isDown);
        const y = Number(k.down.isDown || k.s.isDown) - Number(k.up.isDown || k.w.isDown);
        sendMove(x, y);
    }
}
