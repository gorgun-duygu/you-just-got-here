import { Scene } from 'phaser';
import {
    FONTS,
    HOUSE_RENDER_SCALE,
    KIT_RASTER_SCALE,
    LOBBY_MAP,
    PLAYER_COLORS,
    PLATE_RENDER_RADIUS_M,
    PX_PER_M,
} from '@yjgh/shared';
import { kitSvg, loadKit, svgImage, type KitName } from '../../art/kit';
import { paintFoodPlate, paintHouse } from '../../art/house';
import { alive } from '../characterTextures';
import { session } from '../../net/session';

/** Texture keys. Coat and shoes have one texture per player colour: `coat-0`, `shoes-3`… */
export const TEX = {
    house: 'house',
    /** FR-37: the lobby's living room. */
    lobby: 'lobby',
    plate: 'plate',
    /** FR-36: the plate held out to a Guest, with cookies and lokum on it. */
    foodPlate: 'food-plate',
    teaGlass: 'tea-glass',
    /** FR-38: one watermelon slice. */
    watermelon: 'watermelon',
    coat: (colorIndex: number) => `coat-${colorIndex}`,
    shoes: (colorIndex: number) => `shoes-${colorIndex}`,
} as const;

/** The kit icons' viewBox is 40 × 40. */
const ICON_BOX = 40;

/**
 * Where an item's drawing really sits inside its square box, as fractions of the box size:
 * the centre of its opaque pixels (offset from the box centre) and the radius that covers them.
 * The shoes' weight is in the lower half of their box, so their ring centres on this, not the box.
 */
export interface VisualBounds { dx: number; dy: number; r: number }
export const ITEM_VISUAL: Record<'coat' | 'shoes', VisualBounds> = {
    coat: { dx: 0, dy: 0, r: 0.5 },
    shoes: { dx: 0, dy: 0, r: 0.5 },
};

/** Alpha threshold (0–255) for counting a pixel as part of the drawing. */
const OPAQUE = 24;

function visualBounds (img: HTMLImageElement): VisualBounds
{
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, w, h);
    const data = g.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++)
            if ((data[(y * w + x) * 4 + 3] ?? 0) > OPAQUE)
            {
                if (x < x0) x0 = x;
                if (x > x1) x1 = x;
                if (y < y0) y0 = y;
                if (y > y1) y1 = y;
            }
    if (x1 < 0) return { dx: 0, dy: 0, r: 0.5 };
    const cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2;
    return { dx: cx / w - 0.5, dy: cy / h - 0.5, r: Math.hypot(x1 + 1 - x0, y1 + 1 - y0) / 2 / w };
}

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
        void this.build().then(() => { if (alive(this.textures)) this.scene.start('Game'); });
    }

    private async build ()
    {
        const fonts = [`600 16px ${FONTS.display}`, `700 16px ${FONTS.body}`, `800 16px ${FONTS.body}`];
        await Promise.all([loadKit(), ...fonts.map((f) => document.fonts.load(f))]);
        const size = { w: ICON_BOX * KIT_RASTER_SCALE, h: ICON_BOX * KIT_RASTER_SCALE };
        const icon = (name: KitName, colour?: string) => svgImage(kitSvg(name, colour, size));
        // A game destroyed while this was loading (React remounting it) has nothing to add to.
        const add = (key: string, img: HTMLImageElement) => { if (alive(this.textures) && !this.textures.exists(key)) this.textures.addImage(key, img); };

        const [plate, teaGlass, doily, kilim, watermelon] = await Promise.all([
            icon('plate'), icon('tea-glass'), icon('doily'), icon('kilim-tile'), icon('watermelon'),
        ]);
        add(TEX.plate, plate);
        add(TEX.teaGlass, teaGlass);
        add(TEX.watermelon, watermelon);
        const side = Math.round(PLATE_RENDER_RADIUS_M * 2 * PX_PER_M * KIT_RASTER_SCALE);
        const foodPlate = paintFoodPlate(await icon('plate'), side);
        if (alive(this.textures) && !this.textures.exists(TEX.foodPlate)) this.textures.addCanvas(TEX.foodPlate, foodPlate);
        await Promise.all(PLAYER_COLORS.map(async (colour, i) => {
            const [coat, shoes] = await Promise.all([icon('coat', colour), icon('shoes', colour)]);
            add(TEX.coat(i), coat);
            add(TEX.shoes(i), shoes);
            // Same drawing in every colour: measure it once.
            if (i === 0)
            {
                ITEM_VISUAL.coat = visualBounds(coat);
                ITEM_VISUAL.shoes = visualBounds(shoes);
            }
        }));
        // FR-37: in the lobby, the living room; in a round, the house (only the one shown is painted).
        const lobby = session.room?.phase === 'lobby';
        const key = lobby ? TEX.lobby : TEX.house;
        if (alive(this.textures) && !this.textures.exists(key))
        {
            this.textures.addCanvas(key, lobby
                ? paintHouse({ kilim, doily }, HOUSE_RENDER_SCALE, LOBBY_MAP, LOBBY_MAP.rugs)
                : paintHouse({ kilim, doily }, HOUSE_RENDER_SCALE));
        }
    }
}
