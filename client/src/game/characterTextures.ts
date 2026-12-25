import type { Textures } from 'phaser';
import { CHARACTER_RENDER, HOST_RENDER_SCALE, PX_PER_M } from '@yjgh/shared';
import { CHAR_FRAME, bodySvg, feetSvg, frameSvg, headSvg, type Leg, type Look, type View } from '../art/characters';
import { svgImage } from '../art/kit';

// FR-36: the character parts as Phaser textures, rasterised from art/characters.ts on demand and
// kept for the rest of the game (every key says exactly what it shows). Rendering only.

export type Part = 'head' | 'body' | Leg;
export const PARTS: readonly Part[] = ['a', 'b', 'body', 'head'];
export const VIEWS: readonly View[] = ['front', 'back', 'side'];

/** The texture key for one part of a look: only what changes that part is in it. */
export function partKey(part: Part, l: Look): string {
    const fz = (l.frozen ? '|ice' : '') + (l.sitting ? '|sit' : '');
    if (part === 'head') return `ch|head|${l.role}|${l.view}|${l.eating ? 'eat' : ''}${fz}`;
    if (part === 'body') {
        if (l.role === 'host') return `ch|body|host|${l.view}|${l.holding ? 'hold' : ''}${fz}`;
        return `ch|body|${l.colour}|${l.view}|${l.fullness}|${l.coat ? 'coat' : ''}|${l.holding ? 'hold' : ''}${fz}`;
    }
    if (l.role === 'host') return `ch|leg|host|${l.view}|${part}${fz}`;
    return `ch|leg|${l.shoes ? l.colour : 'socks'}|${l.view}|${part}${fz}`;
}

function partSvg(part: Part, l: Look): string {
    return part === 'head' ? headSvg(l) : part === 'body' ? bodySvg(l) : feetSvg(l, part);
}

/** Texture px per frame unit (the frame is 100 units wide). */
export function rasterPxPerUnit(role: Look['role']): number {
    return (CHAR_FRAME.widthM * PX_PER_M * CHARACTER_RENDER.rasterScale * (role === 'host' ? HOST_RENDER_SCALE : 1)) / CHAR_FRAME.w;
}

/** False once the game is destroyed (its texture manager drops the game): nothing to add to then. */
export const alive = (t: Textures.TextureManager): boolean => (t as unknown as { game: unknown }).game != null;

export class CharacterTextures {
    private pending = new Set<string>();

    constructor(private readonly textures: Textures.TextureManager) {}

    /** The key if the texture exists; otherwise starts drawing it and returns null. */
    get(part: Part, l: Look): string | null {
        const key = partKey(part, l);
        if (this.textures.exists(key)) return key;
        this.request(key, part, l);
        return null;
    }

    /** Draws every part of a look in all three views ahead of time (and the frozen versions for Guests). */
    warm(l: Look) {
        for (const view of VIEWS) {
            for (const frozen of l.role === 'guest' ? [false, true] : [false]) {
                const v = { ...l, view, frozen };
                for (const part of PARTS) {
                    const key = partKey(part, v);
                    if (!this.textures.exists(key)) this.request(key, part, v);
                }
            }
        }
    }

    private request(key: string, part: Part, l: Look) {
        if (this.pending.has(key)) return;
        this.pending.add(key);
        const k = rasterPxPerUnit(l.role);
        const size = { w: Math.round(CHAR_FRAME.w * k), h: Math.round(CHAR_FRAME.h * k) };
        void svgImage(frameSvg(partSvg(part, l), { size, frozen: l.frozen }))
            .then((img) => { if (alive(this.textures) && !this.textures.exists(key)) this.textures.addImage(key, img); })
            .catch(() => undefined) // a game torn down mid-draw: nothing to add it to
            .finally(() => this.pending.delete(key));
    }
}
