import { Scene } from 'phaser';

export class Boot extends Scene
{
    constructor ()
    {
        super('Boot');
    }

    preload ()
    {
        // Assets the Preloader itself needs go here. None yet.
    }

    create ()
    {
        this.scene.start('Preloader');
    }
}
