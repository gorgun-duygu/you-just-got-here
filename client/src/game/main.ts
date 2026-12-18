import { Boot } from './scenes/Boot';
import { Game as MainGame } from './scenes/Game';
import { AUTO, Game } from 'phaser';
import { RENDER_COLORS } from '@yjgh/shared';
import { Preloader } from './scenes/Preloader';

// 1024 × 768 fits the 20 × 14 m house at PX_PER_M = 48 (960 × 672 px) without zooming.
// Game config reference: https://docs.phaser.io/api-documentation/typedef/types-core#gameconfig
const config: Phaser.Types.Core.GameConfig = {
    type: AUTO,
    width: 1024,
    height: 768,
    parent: 'game-container',
    backgroundColor: RENDER_COLORS.page,
    scene: [
        Boot,
        Preloader,
        MainGame
    ]
};

const StartGame = (parent: string) => {

    return new Game({ ...config, parent });

}

export default StartGame;
