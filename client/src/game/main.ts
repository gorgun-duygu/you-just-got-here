import { Boot } from './scenes/Boot';
import { Game as MainGame } from './scenes/Game';
import { AUTO, Game, Scale } from 'phaser';
import { GAME_RENDER_SCALE, HOUSE_MAP, PX_PER_M, RENDER_COLORS } from '@yjgh/shared';
import { Preloader } from './scenes/Preloader';

// FR-29: the canvas is exactly the 20 × 14 m house (960 × 672 game px at PX_PER_M = 48), rendered
// at GAME_RENDER_SCALE (the Game scene zooms its camera to match). Scale.FIT then fits it into its
// parent, the map cell between the two HUD columns, and follows window resizes mid-round.
// Game config reference: https://docs.phaser.io/api-documentation/typedef/types-core#gameconfig
const config: Phaser.Types.Core.GameConfig = {
    type: AUTO,
    width: HOUSE_MAP.width * PX_PER_M * GAME_RENDER_SCALE,
    height: HOUSE_MAP.height * PX_PER_M * GAME_RENDER_SCALE,
    parent: 'game-container',
    backgroundColor: RENDER_COLORS.page,
    scale: {
        mode: Scale.FIT,
        autoCenter: Scale.CENTER_BOTH,
    },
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
