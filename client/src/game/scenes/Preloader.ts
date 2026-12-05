import { Scene } from 'phaser';

export class Preloader extends Scene
{
    constructor ()
    {
        super('Preloader');
    }

    preload ()
    {
        // Game assets load here. None yet: Day 1 draws everything as plain shapes.
    }

    create ()
    {
        this.scene.start('Game');
    }
}
