import { Scene } from 'phaser';
import {
    FONTS,
    HOUSE_RENDER_SCALE,
    KIT_RASTER_SCALE,
    PLAYER_COLORS,
} from '@yjgh/shared';
import { kitSvg, loadKit, svgImage, type KitName } from '../../art/kit';
import { paintHouse } from '../../art/house';

/** Texture keys. Coat and shoes have one texture per player colour: `coat-0`, `shoes-3`… */
export const TEX = {
    house: 'house',
    plate: 'plate',
    teaGlass: 'tea-glass',
    coat: (colorIndex: number) => `coat-${colorIndex}`,
    shoes: (colorIndex: number) => `shoes-${colorIndex}`,
} as const;

/** The kit icons' viewBox is 40 × 40. */
const ICON_BOX = 40;

// FR-31: waits for the fonts and the art kit, then builds every texture the Game scene uses
// (the house is painted once into one image). No game state here.
export class Preloader extends Scene
{
    constructor ()
    {
        super('Preloader');
    }

    create ()
    {
        void this.build().then(() => this.scene.start('Game'));
    }

    private async build ()
    {
        const fonts = [`600 16px ${FONTS.display}`, `700 16px ${FONTS.body}`, `800 16px ${FONTS.body}`];
        await Promise.all([loadKit(), ...fonts.map((f) => document.fonts.load(f))]);
        const size = { w: ICON_BOX * KIT_RASTER_SCALE, h: ICON_BOX * KIT_RASTER_SCALE };
        const icon = (name: KitName, colour?: string) => svgImage(kitSvg(name, colour, size));
        const add = (key: string, img: HTMLImageElement) => { if (!this.textures.exists(key)) this.textures.addImage(key, img); };

        const [plate, teaGlass, doily, kilim] = await Promise.all([
            icon('plate'), icon('tea-glass'), icon('doily'), icon('kilim-tile'),
        ]);
        add(TEX.plate, plate);
        add(TEX.teaGlass, teaGlass);
        await Promise.all(PLAYER_COLORS.map(async (colour, i) => {
            const [coat, shoes] = await Promise.all([icon('coat', colour), icon('shoes', colour)]);
            add(TEX.coat(i), coat);
            add(TEX.shoes(i), shoes);
        }));
        if (!this.textures.exists(TEX.house))
        {
            this.textures.addCanvas(TEX.house, paintHouse({ kilim, doily, teaGlass }, HOUSE_RENDER_SCALE));
        }
    }
}
