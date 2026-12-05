import { EventBus } from '../EventBus';
import { Scene } from 'phaser';

// Renders server state only — no game rules here (CLAUDE.md, PRD §12.2).
// Empty for now; walls and avatars are drawn in Block 9.
export class Game extends Scene
{
    constructor ()
    {
        super('Game');
    }

    create ()
    {
        EventBus.emit('current-scene-ready', this);
    }
}
