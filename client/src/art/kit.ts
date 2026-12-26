import { KIT_PLACEHOLDER, KIT_SHADE } from '@yjgh/shared';

// FR-31: the direction-B art kit (client/public/art/direction-b/). The SVG files are fetched once
// as text, so they can be recoloured to a player's colour before being drawn. Rendering only.

export type KitName = 'coat' | 'shoes' | 'plate' | 'tea-glass' | 'doily' | 'kilim-tile' | 'auntie' | 'guest' | 'eye' | 'watermelon';
const NAMES: readonly KitName[] = ['coat', 'shoes', 'plate', 'tea-glass', 'doily', 'kilim-tile', 'auntie', 'guest', 'eye', 'watermelon'];

const texts = new Map<KitName, string>();
let loading: Promise<void> | null = null;

/** Fetches every kit SVG once (relative URL, so it also works from the itch.io build). */
export function loadKit(): Promise<void> {
    loading ??= Promise.all(NAMES.map(async (name) => {
        const res = await fetch(`art/direction-b/${name}.svg`);
        if (!res.ok) throw new Error(`art kit: ${name}.svg → ${res.status}`);
        texts.set(name, await res.text());
    })).then(() => undefined);
    return loading;
}

export const kitReady = (): boolean => texts.size === NAMES.length;

/** '#RRGGBB' times `f` (0–1), per channel. */
export function shade(hex: string, f: number): string {
    const n = parseInt(hex.slice(1), 16);
    const ch = (v: number) => Math.round(Math.min(255, v * f)).toString(16).padStart(2, '0');
    return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
}

/** Case-insensitive swap of one hex colour for another in an SVG text. */
const swap = (svg: string, from: string, to: string) => svg.replace(new RegExp(from, 'gi'), to);

/**
 * The SVG text of a kit drawing, recoloured to `colour` where the kit uses its placeholder:
 * coat and shoes (saffron + its darker shade), the Guest's knitted jumper (olive + stripe).
 * Never pass a colour for the Auntie: her dress uses saffron as a real colour.
 * `size` sets the drawn width/height in px, so an <img> or canvas rasterises it sharply.
 */
export function kitSvg(name: KitName, colour?: string, size?: { w: number; h: number }): string {
    let svg = texts.get(name);
    if (svg === undefined) throw new Error(`art kit not loaded: ${name}`);
    if (colour)
    {
        const dark = shade(colour, KIT_SHADE);
        if (name === 'guest')
        {
            svg = swap(svg, KIT_PLACEHOLDER.knitStripe, dark);
            svg = swap(svg, KIT_PLACEHOLDER.knit, colour);
        }
        // Coat and shoes.
        svg = swap(svg, KIT_PLACEHOLDER.ownerDark, dark);
        svg = swap(svg, KIT_PLACEHOLDER.owner, colour);
    }
    if (size) svg = svg.replace('<svg ', `<svg width="${size.w}" height="${size.h}" `);
    return svg;
}

export const svgUri = (svg: string): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** Rasterises an SVG text into a decoded image (for Phaser textures and canvas patterns). */
export async function svgImage(svg: string): Promise<HTMLImageElement> {
    const img = new Image();
    img.src = svgUri(svg);
    await img.decode();
    return img;
}
