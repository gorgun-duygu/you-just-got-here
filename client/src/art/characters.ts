// FR-36: the 2D characters, drawn in code as original SVG in the direction-B kit's style (same
// walnut outlines, faces, skin tones, knit and dot patterns as guest.svg and auntie.svg).
// Rendering only: nothing here knows a rule.
//
// Every part (head, body, each leg with its foot) is drawn in the same 100 × 150 frame (feet on
// the ground line at y ≈ 146), so the parts can be rasterised separately and stacked, and still
// line up. The game bobs the body and lifts the feet in turn for the walk; the character sheet
// (?sheet=1, dev only) draws them all at once.
import { CHARACTER_RENDER, FULLNESS_RENDER_STEP, PALETTE } from '@yjgh/shared';
import { shade } from './kit';

export type View = 'front' | 'back' | 'side'; // side faces right; left is the side view mirrored
export type Role = 'guest' | 'host';
/** Which leg (with its foot): in the side view 'a' is the far one, 'b' the near one. */
export type Leg = 'a' | 'b';

export interface Look {
    role: Role;
    view: View;
    /** The Guest's player colour (jumper, coat trim, shoes). Ignored for the Auntie. */
    colour: string;
    /** 0–4 (Guests only): the body gets rounder. */
    fullness: number;
    shoes: boolean;
    coat: boolean;
    /** Hands hold a plate in front (offered / eating); `eating` also changes the mouth. */
    holding: boolean;
    eating: boolean;
    /** Frozen by the stare: the whole drawing turns a light icy blue. */
    frozen?: boolean;
    /** Sitting on a lobby seat (FR-37): body and head lower, legs bent (side) or short (front). */
    sitting?: boolean;
}

/** The frame every part is drawn in, and how big it is in the house (m). */
export const CHAR_FRAME = { w: 100, h: 150, widthM: CHARACTER_RENDER.widthM } as const;
/** Where the feet touch the ground in the frame (y), so the game can stand it on the avatar's position. */
export const CHAR_GROUND_Y = 146;
/** The top of the head (y): name tags and bubbles go above this. */
export const CHAR_TOP_Y = 20;
/** How far the body and head sink when sitting (frame units). */
export const SIT_DROP = 20;
/** The floor shadow under the feet (frame units); the facing pointer sits on its rim. */
export const CHAR_SHADOW = { cx: 50, cy: 143, rx: 30, ry: 10 } as const;

const INK = PALETTE.walnut;
const LACE = PALETTE.lace;
const SW = 2.2; // outline width (the kit's 2.5 at its 150 px width, scaled to ours)
const SKIN = { guest: '#D9A27A', host: '#EDBB91' } as const;
const CHEEK = '#E59A86';
const HAIR_LIGHT = '#7A5236';
const SOCK_STRIPE = PALETTE.kilim;
const SLIPPER = '#7E2430';
/** Short dark trousers between the jumper and the feet (a deep çini blue). */
const TROUSERS = '#33405C';
/** The coat is the player colour only a little darker, and smooth (no knit); its trim is the bright colour. */
const COAT_SHADE = 0.84;

// Guest body heights (frame y).
const NECK_Y = 72;
const JUMPER_HEM = 119;
const COAT_HEM = 133;
const BELLY_Y = 98;

const f1 = (n: number) => Math.round(n * 10) / 10;
const line = 'stroke-linecap="round" stroke-linejoin="round"';

/** An outlined capsule (an arm): a walnut stroke under a coloured one. */
function capsule(x1: number, y1: number, x2: number, y2: number, fill: string, width = 8.5): string {
    return `<path d="M${f1(x1)} ${f1(y1)} L${f1(x2)} ${f1(y2)}" stroke="${INK}" stroke-width="${width + SW * 2}" ${line}/>`
        + `<path d="M${f1(x1)} ${f1(y1)} L${f1(x2)} ${f1(y2)}" stroke="${fill}" stroke-width="${width}" ${line}/>`;
}

/** A coloured band across the end of an arm (the coat's bright cuff), `len` back from the hand. */
function cuff(x1: number, y1: number, x2: number, y2: number, fill: string, len = 5): string {
    const d = Math.hypot(x2 - x1, y2 - y1) || 1;
    const ux = (x2 - x1) / d, uy = (y2 - y1) / d;
    const ax = x2 - ux * (len + 2), ay = y2 - uy * (len + 2), bx = x2 - ux * 2, by = y2 - uy * 2;
    return `<path d="M${f1(ax)} ${f1(ay)} L${f1(bx)} ${f1(by)}" stroke="${fill}" stroke-width="8.5" stroke-linecap="butt"/>`
        + `<path d="M${f1(ax - uy * 4.6)} ${f1(ay + ux * 4.6)} L${f1(ax + uy * 4.6)} ${f1(ay - ux * 4.6)}" stroke="${INK}" stroke-width="1.6" ${line}/>`;
}

const hand = (x: number, y: number, skin: string) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="4.3" fill="${skin}" stroke="${INK}" stroke-width="${SW}"/>`;

// ---- patterns ------------------------------------------------------------------------------

function knit(id: string, colour: string): string {
    const dark = shade(colour, 0.8);
    return `<pattern id="${id}" width="11" height="8" patternUnits="userSpaceOnUse">`
        + `<rect width="11" height="8" fill="${colour}"/>`
        + `<path d="M0 1.6 L5.5 6.4 L11 1.6" fill="none" stroke="${dark}" stroke-width="1.7"/></pattern>`;
}

function dots(id: string): string {
    return `<pattern id="${id}" width="10" height="10" patternUnits="userSpaceOnUse">`
        + `<rect width="10" height="10" fill="${PALETTE.kilim}"/><circle cx="5" cy="5" r="1.7" fill="${PALETTE.saffron}"/></pattern>`;
}

// ---- body ----------------------------------------------------------------------------------

/** Body outline half-widths for a fullness level: the belly grows most, the shoulders a little. */
function widths(fullness: number) {
    const k = 1 + FULLNESS_RENDER_STEP * fullness;
    return { shoulder: 16 + 1.5 * fullness, belly: 24 * k, hem: 21 * (1 + 0.07 * fullness) };
}

/** The bell-shaped torso, front or back (symmetric), from the neck down to `hemY`. */
function torsoFront(S: number, B: number, H: number, bellyY: number, hemY: number): string {
    const c = 50;
    const low = bellyY + (hemY - bellyY) * 0.5;
    return `M${f1(c - S)} ${NECK_Y} C${f1(c - S - 6)} ${NECK_Y + 6} ${f1(c - B)} ${f1(bellyY - 15)} ${f1(c - B)} ${f1(bellyY)} `
        + `C${f1(c - B)} ${f1(low)} ${f1(c - H)} ${hemY - 2} ${f1(c - H + 4)} ${hemY} Q${c} ${hemY + 3} ${f1(c + H - 4)} ${hemY} `
        + `C${f1(c + H)} ${hemY - 2} ${f1(c + B)} ${f1(low)} ${f1(c + B)} ${f1(bellyY)} C${f1(c + B)} ${f1(bellyY - 15)} ${f1(c + S + 6)} ${NECK_Y + 6} ${f1(c + S)} ${NECK_Y} `
        + `Q${c} ${NECK_Y - 6} ${f1(c - S)} ${NECK_Y} Z`;
}

/**
 * Side view (facing right): how far the back, the chest, the belly and the jumper's hem reach from
 * x 50, and how much lower the belly's fullest point sits. At fullness 0 the front is flat; from
 * level 1 the same round belly grows, and the hem tucks in under it.
 */
function sideWidths(fullness: number) {
    return { back: 15 + 0.75 * fullness, chest: 15, front: 15 + 5.5 * fullness, hem: 15 + 3.8 * fullness, drop: 1.5 * fullness };
}

/**
 * The side torso (facing right). The front is a soft balloon belly: one smooth curve from the
 * shoulder out to the fullest point (straight up and down there, so there's no tip), then round
 * and back in to the hem. `drape`: a coat falls straight down from the belly instead of tucking in.
 */
function torsoSide(fullness: number, bellyY: number, hemY: number, grow = 0, drape = false): string {
    const w = sideWidths(fullness);
    const back = w.back + grow, chest = w.chest + grow, front = w.front + grow;
    const k = 0.56; // quarter-ellipse handle
    const E = { x: 50 + front, y: bellyY + w.drop + 2 };
    const hx = drape ? 50 + front - 1.5 : 50 + w.hem + grow;
    const B = { x: hx, y: hemY - 3 };
    return `M44 ${NECK_Y} C${f1(50 - back - 3)} ${NECK_Y + 8} ${f1(50 - back)} ${f1(bellyY - 12)} ${f1(50 - back)} ${f1(bellyY)} `
        + `C${f1(50 - back)} ${hemY - 8} ${f1(50 - back + 1)} ${hemY - 2} ${f1(50 - back + 4)} ${hemY} `
        + `L${f1(hx - 3)} ${hemY} Q${f1(hx)} ${hemY} ${f1(B.x)} ${f1(B.y)} `
        + `C${f1(B.x + (E.x - B.x) * k)} ${f1(B.y)} ${f1(E.x)} ${f1(E.y + (B.y - E.y) * k)} ${f1(E.x)} ${f1(E.y)} `
        + `C${f1(E.x)} ${f1(E.y - (E.y - NECK_Y) * k)} ${f1(50 + chest - 5 + (front - chest) * 0.3)} ${NECK_Y} 56 ${NECK_Y} `
        + `Q50 ${NECK_Y - 5} 44 ${NECK_Y} Z`;
}

/** Where the plate sits in the hands (frame units), for the view and fullness. */
export function plateAnchor(l: Pick<Look, 'role' | 'view' | 'fullness'>): { x: number; y: number } {
    const f = l.role === 'host' ? 0.6 : l.fullness;
    if (l.view === 'side') return { x: 50 + sideWidths(f).front + 9, y: 98 };
    return { x: 50, y: 100 };
}

/** Arm ends (shoulder → hand) for the view, fullness and pose. */
function arms(view: View, fullness: number, holding: boolean, handY: number): [number, number, number, number][] {
    const { shoulder: S, belly: B } = widths(fullness);
    if (view === 'side') {
        const { front } = sideWidths(fullness);
        return holding ? [[51, 78, 50 + front + 6, 97]] : [[47, 79, 45, handY]];
    }
    if (view === 'back' && holding) {
        // Seen from behind, the hands are in front holding the plate: only the elbows show.
        return [[50 - S - 1, 78, 50 - B - 3, 96], [50 + S + 1, 78, 50 + B + 3, 96]];
    }
    if (holding) return [[50 - S - 1, 78, 41, 100], [50 + S + 1, 78, 59, 100]];
    return [[50 - S - 2, 78, 50 - B - 2, handY], [50 + S + 2, 78, 50 + B + 2, handY]];
}

function guestBody(l: Look): string {
    const skin = SKIN.guest;
    const coat = shade(l.colour, COAT_SHADE);
    const W = widths(l.fullness);
    const torso = l.view === 'side'
        ? torsoSide(l.fullness, BELLY_Y, JUMPER_HEM)
        : torsoFront(W.shoulder, W.belly, W.hem, BELLY_Y, JUMPER_HEM);
    // The coat is a little wider than the jumper and flares to a hem just above the feet.
    const coatTorso = l.view === 'side'
        ? torsoSide(l.fullness, BELLY_Y, COAT_HEM, 1.5, true)
        : torsoFront(W.shoulder + 0.5, W.belly + 1.5, W.belly * 0.92, BELLY_Y, COAT_HEM);
    const sleeve = l.coat ? coat : 'url(#k)';
    const a = l.sitting && !l.holding ? sittingArms(l) : arms(l.view, l.fullness, l.holding, 107);
    const backElbows = l.view === 'back' && l.holding;
    // Sleeves are drawn over the body (full width, like the side view); only the elbows seen from
    // behind while holding a plate go behind it.
    const armBack = backElbows ? a : [];
    const armFront = backElbows ? [] : a;
    const drawArm = ([x1, y1, x2, y2]: [number, number, number, number]) =>
        capsule(x1, y1, x2, y2, sleeve) + (backElbows ? '' : (l.coat ? cuff(x1, y1, x2, y2, l.colour) : '') + hand(x2, y2 + 1, skin));
    let out = `<defs>${knit('k', l.colour)}</defs>`;
    for (const arm of armBack) out += drawArm(arm);
    out += `<path d="${torso}" fill="url(#k)" stroke="${INK}" stroke-width="${SW}"/>`;
    if (!l.coat) {
        // Ribbed hem and collar.
        const rib = shade(l.colour, 0.7);
        if (l.view === 'side') {
            const w = sideWidths(l.fullness);
            out += `<path d="M${f1(50 - w.back + 5)} ${JUMPER_HEM - 3.5} L${f1(50 + w.hem - 5)} ${JUMPER_HEM - 3.5}" stroke="${rib}" stroke-width="2.4" ${line}/>`;
        } else {
            out += `<path d="M${f1(50 - W.hem + 5)} ${JUMPER_HEM - 3.5} Q50 ${JUMPER_HEM - 0.5} ${f1(50 + W.hem - 5)} ${JUMPER_HEM - 3.5}" fill="none" stroke="${rib}" stroke-width="2.4" ${line}/>`;
            out += `<path d="M42 73 Q50 ${l.view === 'front' ? 79 : 70} 58 73" fill="none" stroke="${rib}" stroke-width="2.4" ${line}/>`;
        }
    }
    if (l.coat) out += coatOver(l, coatTorso, coat);
    if (l.sitting) out += lap(l);
    for (const arm of armFront) out += drawArm(arm);
    return out;
}

/**
 * Sitting (in the body's own frame, before it sinks by SIT_DROP): seen from above, the thighs
 * come towards us over the lower jumper. From the front, two thighs ending in knees; from the side,
 * one thigh going forward (the far one just behind it). From the back the seat hides them.
 */
function lap(l: Look): string {
    const edge = `stroke="${INK}" stroke-width="${SW}"`;
    if (l.view === 'front') {
        return `<rect x="32.5" y="103" width="17" height="19" rx="7.5" fill="${TROUSERS}" ${edge}/>`
            + `<rect x="50.5" y="103" width="17" height="19" rx="7.5" fill="${TROUSERS}" ${edge}/>`;
    }
    if (l.view === 'side') {
        return `<rect x="38" y="101" width="31" height="13" rx="6.5" fill="${shade(TROUSERS, 0.8)}" ${edge}/>`
            + `<rect x="42" y="104" width="31" height="13" rx="6.5" fill="${TROUSERS}" ${edge}/>`;
    }
    return '';
}

/** Sitting arms: the hands rest on the knees (front) or the thigh (side). */
function sittingArms(l: Look): [number, number, number, number][] {
    const { shoulder: S } = widths(l.fullness);
    if (l.view === 'side') return [[47, 79, 57, 104]];
    if (l.view === 'front') return [[50 - S - 2, 78, 40, 108], [50 + S + 2, 78, 60, 108]];
    return arms('back', l.fullness, false, 107);
}

/**
 * The coat over the jumper: smooth, a shade darker, longer, open at the front. Its trim is the
 * bright player colour (lapels and collar, cuffs, pocket flaps, a half-belt at the back), so
 * every player is recognisable from every side.
 */
function coatOver(l: Look, coatTorso: string, coat: string): string {
    const W = widths(l.fullness);
    const trim = l.colour;
    const edge = `stroke="${INK}" stroke-width="${SW}" stroke-linejoin="round"`;
    const button = (x: number, y: number) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="2.5" fill="${LACE}" stroke="${INK}" stroke-width="1.5"/>`;
    if (l.view === 'front') {
        // Two panels with the knit jumper showing between them (open front).
        const gapTop = 5, gapBottom = 7 + 1.4 * l.fullness;
        let s = `<defs><clipPath id="open"><path d="M0 0 H100 V150 H0 Z M${50 - gapTop} 70 L${f1(50 - gapBottom)} 140 L${f1(50 + gapBottom)} 140 L${50 + gapTop} 70 Z" clip-rule="evenodd"/></clipPath></defs>`;
        s += `<path d="${coatTorso}" fill="${coat}" stroke="${INK}" stroke-width="${SW}" clip-path="url(#open)"/>`;
        s += `<path d="M${50 - gapTop} 74 L${f1(50 - gapBottom)} ${COAT_HEM} M${50 + gapTop} 74 L${f1(50 + gapBottom)} ${COAT_HEM}" stroke="${INK}" stroke-width="${SW}" ${line}/>`;
        // Lapels (the collar folded over): bright, from the neck down to the chest.
        s += `<path d="M${50 - gapTop} 70 L${f1(50 - W.shoulder)} 73 L${f1(50 - W.shoulder + 3)} 80 L${50 - gapTop - 1} 95 Z" fill="${trim}" ${edge}/>`;
        s += `<path d="M${50 + gapTop} 70 L${f1(50 + W.shoulder)} 73 L${f1(50 + W.shoulder - 3)} 80 L${50 + gapTop + 1} 95 Z" fill="${trim}" ${edge}/>`;
        // Pocket flaps.
        const px = W.belly * 0.62;
        for (const sx of [-1, 1]) {
            const cx = 50 + sx * px;
            s += `<path d="M${f1(cx - 6)} 113 L${f1(cx + 6)} 113 L${f1(cx + 5)} 118 L${f1(cx - 5)} 118 Z" fill="${trim}" ${edge}/>`;
        }
        // Buttons on the left panel.
        for (const y of [101, 124]) {
            const x = 50 - gapTop - 4 - ((gapBottom - gapTop) * (y - 74)) / 62;
            s += button(x, y);
        }
        return s;
    }
    if (l.view === 'back') {
        let s = `<path d="${coatTorso}" fill="${coat}" stroke="${INK}" stroke-width="${SW}"/>`;
        // A wide bright collar, the centre seam with a vent, and a bright half-belt with two buttons.
        s += `<path d="M36 74 Q50 67 64 74 L62 82 Q50 77 38 82 Z" fill="${trim}" ${edge}/>`;
        s += `<path d="M50 82 L50 104 M50 113 L50 122 M50 122 L46 ${COAT_HEM} M50 122 L54 ${COAT_HEM}" fill="none" stroke="${INK}" stroke-width="1.8" ${line}/>`;
        s += `<rect x="${f1(50 - W.belly * 0.62)}" y="104" width="${f1(W.belly * 1.24)}" height="9" rx="3" fill="${trim}" ${edge}/>`;
        s += button(50 - W.belly * 0.45, 108.5) + button(50 + W.belly * 0.45, 108.5);
        return s;
    }
    // Side: a bright collar and lapel point, a pocket flap, the half-belt's end and a button.
    const w = sideWidths(l.fullness);
    let s = `<path d="${coatTorso}" fill="${coat}" stroke="${INK}" stroke-width="${SW}"/>`;
    s += `<path d="M42 74 Q48 68 56 71 L${f1(50 + w.chest)} 84 L58 96 L54 80 Q48 78 43 81 Z" fill="${trim}" ${edge}/>`;
    s += `<path d="M${f1(50 - w.back - 1.5)} 104 L50 104 L50 113 L${f1(50 - w.back - 1)} 113 Z" fill="${trim}" ${edge}/>`;
    s += button(46, 108.5);
    s += `<path d="M${f1(50 + w.front * 0.35)} 114 L${f1(50 + w.front * 0.35 + 10)} 114 L${f1(50 + w.front * 0.35 + 9)} 119 L${f1(50 + w.front * 0.35 + 1)} 119 Z" fill="${trim}" ${edge}/>`;
    s += button(50 + w.front - 3.5, 104);
    return s;
}

function hostBody(l: Look): string {
    const skin = SKIN.host;
    const W = widths(0.6);
    const torso = l.view === 'side' ? torsoSide(0.6, 106, 133) : torsoFront(W.shoulder, W.belly, W.hem + 1.5, 106, 133);
    const a = arms(l.view, 0.6, l.holding, 111);
    const backElbows = l.view === 'back' && l.holding;
    const behind = backElbows; // otherwise the arms go over the dress, as on the Guests
    const drawArm = ([x1, y1, x2, y2]: [number, number, number, number]) => capsule(x1, y1, x2, y2, 'url(#d)') + (backElbows ? '' : hand(x2, y2 + 1, skin));
    let out = `<defs>${dots('d')}</defs>`;
    if (behind) for (const arm of a) out += drawArm(arm);
    out += `<path d="${torso}" fill="url(#d)" stroke="${INK}" stroke-width="${SW}"/>`;
    if (l.view === 'front') {
        // The kit's white apron with the blue ring.
        out += `<path d="M38 92 L62 92 L65 129 Q50 132 35 129 Z" fill="${LACE}" stroke="${INK}" stroke-width="${SW}" stroke-linejoin="round"/>`;
        out += `<circle cx="50" cy="109" r="6" fill="none" stroke="${PALETTE.cini}" stroke-width="2.4"/><circle cx="50" cy="109" r="2" fill="${PALETTE.cini}"/>`;
    } else if (l.view === 'back') {
        // Apron strings tied in a bow at the back.
        out += `<path d="M30 96 Q50 99 70 96" fill="none" stroke="${LACE}" stroke-width="3.2" ${line}/>`;
        out += `<path d="M50 97 L40 91 L41 103 Z M50 97 L60 91 L59 103 Z" fill="${LACE}" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>`;
        out += `<path d="M48 99 L45 112 M52 99 L55 112" stroke="${LACE}" stroke-width="3" ${line}/>`;
        out += `<circle cx="50" cy="97" r="2.6" fill="${LACE}" stroke="${INK}" stroke-width="1.6"/>`;
    } else {
        // Side: the apron's edge down the front.
        const front = sideWidths(0.6).front;
        out += `<path d="M58 92 L${f1(50 + front - 1)} 96 L${f1(50 + front + 0.5)} 129 L58 130 Z" fill="${LACE}" stroke="${INK}" stroke-width="${SW}" stroke-linejoin="round"/>`;
        out += `<path d="M58 95 Q48 96 40 95" fill="none" stroke="${LACE}" stroke-width="3" ${line}/>`;
    }
    if (!behind) for (const arm of a) out += drawArm(arm);
    return out;
}

const sunk = (l: Look, s: string) => (l.sitting ? `<g transform="translate(0 ${SIT_DROP})">${s}</g>` : s);

export function bodySvg(l: Look): string {
    return sunk(l, l.role === 'host' ? hostBody(l) : guestBody(l));
}

// ---- legs and feet ----------------------------------------------------------------------------

/** Socks: lace with a kilim-red cuff. Shoes: the player colour with a darker sole and lace laces. */
function foot(cx: number, cy: number, l: Look, side: boolean, far = false): string {
    const rx = side ? 10.5 : 8.6, ry = 6;
    const sx = side ? cx + 2 : cx;
    if (l.role === 'host') {
        return `<ellipse cx="${sx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${far ? shade(SLIPPER, 0.8) : SLIPPER}" stroke="${INK}" stroke-width="${SW}"/>`
            + (far ? '' : `<circle cx="${sx + (side ? 6 : 0)}" cy="${cy - 2.5}" r="2" fill="${PALETTE.saffron}"/>`);
    }
    if (l.shoes) {
        const c = far ? shade(l.colour, 0.82) : l.colour;
        let s = `<ellipse cx="${sx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${c}" stroke="${INK}" stroke-width="${SW}"/>`;
        s += `<path d="M${sx - rx + 2} ${cy + 3.4} Q${sx} ${cy + 6.6} ${sx + rx - 2} ${cy + 3.4}" fill="none" stroke="${shade(l.colour, 0.55)}" stroke-width="2.6" ${line}/>`;
        if (!far) s += `<path d="M${sx - 2.5 + (side ? 3 : 0)} ${cy - 3} h5 M${sx - 2 + (side ? 3 : 0)} ${cy - 0.5} h4" stroke="${LACE}" stroke-width="1.5" ${line}/>`;
        return s;
    }
    let s = `<ellipse cx="${sx}" cy="${cy}" rx="${rx - 0.6}" ry="${ry - 0.4}" fill="${far ? '#EDE5D6' : LACE}" stroke="${INK}" stroke-width="${SW}"/>`;
    s += `<path d="M${sx - rx + 3} ${cy - 3} Q${sx} ${cy - 6} ${sx + rx - 3} ${cy - 3}" fill="none" stroke="${SOCK_STRIPE}" stroke-width="2.6" ${line}/>`;
    return s;
}

/** A Guest's short trouser leg, from under the jumper down to the foot. */
function trouserLeg(x: number, far: boolean): string {
    return `<rect x="${f1(x - 6.2)}" y="108" width="12.4" height="29" rx="4" fill="${far ? shade(TROUSERS, 0.8) : TROUSERS}" stroke="${INK}" stroke-width="${SW}"/>`;
}

/**
 * Sitting legs (the thighs are part of the body, see lap): from the front only the feet show
 * under the knees; from the side the shin goes down to the foot; from the back the seat hides them.
 */
function sittingLeg(l: Look, id: Leg): string {
    if (l.view === 'back') return '';
    if (l.view === 'front') return foot(id === 'a' ? 41 : 59, 143, l, false);
    const far = id === 'a';
    const dx = far ? -4 : 0;
    return `<rect x="${62 + dx}" y="${far ? 126 : 128}" width="11" height="13" rx="4" fill="${far ? shade(TROUSERS, 0.8) : TROUSERS}" stroke="${INK}" stroke-width="${SW}"/>`
        + foot(66 + dx, far ? 140 : 142, l, true, far);
}

/** One leg with its foot (or both when `leg` is left out). */
export function feetSvg(l: Look, leg?: Leg): string {
    if (l.sitting && l.role === 'guest') return (['a', 'b'] as const).filter((id) => !leg || leg === id).map((id) => sittingLeg(l, id)).join('');
    const side = l.view === 'side';
    const legs: [Leg, number, number, number, boolean][] = side
        ? [['a', 44, 42, 140, true], ['b', 52, 53, 141, false]]
        : [['a', 41, 39.5, 140, false], ['b', 59, 60.5, 140, false]];
    let s = '';
    for (const [id, lx, fx, fy, far] of legs) {
        if (leg && leg !== id) continue;
        if (l.role === 'guest') s += trouserLeg(lx, far);
        s += foot(fx, fy, l, side, far);
    }
    return s;
}

// ---- head ----------------------------------------------------------------------------------

/** The kit's faces, scaled into our frame: head centre (50, 46), radius 25. */
function guestHeadFront(eating: boolean): string {
    // guest.svg's head is r 31 at (76, 72).
    const k = 25 / 31;
    const mouth = eating
        ? `<ellipse cx="76" cy="93" rx="6" ry="4.6" fill="${INK}"/><circle cx="55" cy="86" r="6.6" fill="${CHEEK}"/><circle cx="97" cy="86" r="6.6" fill="${CHEEK}"/>`
        : `<circle cx="57" cy="86" r="5" fill="${CHEEK}"/><circle cx="95" cy="86" r="5" fill="${CHEEK}"/><path d="M67 90 Q76 98 85 90" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
    return `<g transform="translate(50 46) scale(${k}) translate(-76 -72)">`
        + `<circle cx="76" cy="72" r="31" fill="${SKIN.guest}" stroke="${INK}" stroke-width="2.7"/>`
        + `<path d="M45 70 Q44 38 76 38 Q108 38 107 70 Q104 58 96 54 Q86 62 70 56 Q56 60 45 70 Z" fill="${INK}"/>`
        + `<circle cx="65" cy="75" r="5.5" fill="${LACE}" stroke="${INK}" stroke-width="2"/><circle cx="65" cy="76" r="2.6" fill="${INK}"/>`
        + `<circle cx="87" cy="75" r="5.5" fill="${LACE}" stroke="${INK}" stroke-width="2"/><circle cx="87" cy="76" r="2.6" fill="${INK}"/>`
        + `<path d="M58 64 Q64 59 70 62" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`
        + `<path d="M82 62 Q88 59 94 64" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`
        + mouth
        + `</g>`;
}

function hostHeadFront(eating: boolean): string {
    // auntie.svg's head is r 33 at (75, 70).
    const k = 25 / 33;
    const mouth = eating
        ? `<ellipse cx="75" cy="91" rx="6" ry="4.6" fill="${INK}"/>`
        : `<path d="M65 88 Q75 97 85 88" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
    return `<g transform="translate(50 46) scale(${k}) translate(-75 -70)">`
        + `<circle cx="75" cy="70" r="33" fill="${SKIN.host}" stroke="${INK}" stroke-width="2.9"/>`
        + `<path d="M40 74 Q38 30 75 30 Q112 30 110 74 Q96 48 75 48 Q54 48 40 74 Z" fill="${LACE}" stroke="${INK}" stroke-width="2.9"/>`
        + `<path d="M42 72 Q44 52 60 42" fill="none" stroke="${PALETTE.cini}" stroke-width="2.4" stroke-dasharray="3 4"/>`
        + `<path d="M108 72 Q106 52 90 42" fill="none" stroke="${PALETTE.cini}" stroke-width="2.4" stroke-dasharray="3 4"/>`
        + `<path d="M58 72 Q62 68 66 72" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`
        + `<path d="M84 72 Q88 68 92 72" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`
        + `<circle cx="56" cy="84" r="6" fill="${CHEEK}"/><circle cx="94" cy="84" r="6" fill="${CHEEK}"/>`
        + mouth
        // The scarf's knot peeking under the chin on both sides.
        + `<path d="M43 82 Q38 96 46 104 Q50 94 49 86 Z" fill="${LACE}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>`
        + `<path d="M107 82 Q112 96 104 104 Q100 94 101 86 Z" fill="${LACE}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>`
        + `</g>`;
}

function guestHeadBack(): string {
    return `<circle cx="27" cy="50" r="4" fill="${SKIN.guest}" stroke="${INK}" stroke-width="${SW}"/>`
        + `<circle cx="73" cy="50" r="4" fill="${SKIN.guest}" stroke="${INK}" stroke-width="${SW}"/>`
        + `<circle cx="50" cy="46" r="25" fill="${INK}" stroke="${INK}" stroke-width="${SW}"/>`
        + `<path d="M40 30 Q50 24 58 31 M44 38 Q52 34 56 40" fill="none" stroke="${HAIR_LIGHT}" stroke-width="2.4" ${line}/>`
        + `<path d="M32 62 Q50 72 68 62" fill="none" stroke="${HAIR_LIGHT}" stroke-width="2" ${line}/>`;
}

function hostHeadBack(): string {
    return `<circle cx="50" cy="46" r="25" fill="${LACE}" stroke="${INK}" stroke-width="${SW}"/>`
        + `<circle cx="50" cy="44" r="17" fill="none" stroke="${PALETTE.cini}" stroke-width="1.9" stroke-dasharray="2.4 3.2"/>`
        // The knot at the nape and its two tails.
        + `<path d="M46 66 L40 84 L49 79 Z M54 66 L60 84 L51 79 Z" fill="${LACE}" stroke="${INK}" stroke-width="${SW}" stroke-linejoin="round"/>`
        + `<circle cx="50" cy="67" r="4" fill="${LACE}" stroke="${INK}" stroke-width="${SW}"/>`;
}

/** Side head (facing right): a nose bump on the front edge makes the direction obvious; the mouth stays inside the face. */
function guestHeadSide(eating: boolean): string {
    const mouth = eating
        ? `<circle cx="58" cy="54" r="5" fill="${CHEEK}"/><ellipse cx="64.5" cy="59.5" rx="3.4" ry="2.9" fill="${INK}"/>`
        : `<circle cx="58" cy="54" r="3.8" fill="${CHEEK}"/><path d="M58.5 60 Q62.5 63 66.5 58.5" fill="none" stroke="${INK}" stroke-width="2.3" ${line}/>`;
    return `<path d="M73 43 Q80 47 74.5 52" fill="${SKIN.guest}" stroke="${INK}" stroke-width="${SW}" ${line}/>`
        + `<circle cx="50" cy="46" r="25" fill="${SKIN.guest}" stroke="${INK}" stroke-width="${SW}"/>`
        + `<path d="M25.5 49 Q22 22 50 21 Q72 21 74 36 Q66 31 58 34 Q52 30 46 38 Q44 52 37 63 Q27 60 25.5 49 Z" fill="${INK}"/>`
        + `<circle cx="42" cy="50" r="4" fill="${SKIN.guest}" stroke="${INK}" stroke-width="${SW}"/>`
        + `<circle cx="64" cy="46" r="4.2" fill="${LACE}" stroke="${INK}" stroke-width="1.7"/><circle cx="65.6" cy="46.6" r="2.1" fill="${INK}"/>`
        + `<path d="M60 38.5 Q64.5 35.5 69 38" fill="none" stroke="${INK}" stroke-width="2.1" ${line}/>`
        + mouth;
}

/** The Auntie from the side: the scarf (with its blue stitching) over the head, tied under the chin. */
function hostHeadSide(eating: boolean): string {
    const mouth = eating
        ? `<ellipse cx="64" cy="58.5" rx="3.3" ry="2.8" fill="${INK}"/>`
        : `<path d="M58 58.5 Q62 61.5 66 57.5" fill="none" stroke="${INK}" stroke-width="2.3" ${line}/>`;
    return `<path d="M73 43 Q80 47 74.5 52" fill="${SKIN.host}" stroke="${INK}" stroke-width="${SW}" ${line}/>`
        + `<circle cx="50" cy="46" r="25" fill="${SKIN.host}" stroke="${INK}" stroke-width="${SW}"/>`
        // The scarf covers the top and the back of the head, with a short pointed tail at the nape.
        + `<path d="M70 30 Q60 18 45 21 Q24 26 25 50 Q26 60 31 66 L29 77 L40 70 Q48 66 47 58 Q46 46 54 37 Q62 33 70 30 Z" fill="${LACE}" stroke="${INK}" stroke-width="${SW}" stroke-linejoin="round"/>`
        // Blue stitching along the face edge and across the scarf.
        + `<path d="M66 32 Q56 36 51 44 Q47 52 47 62" fill="none" stroke="${PALETTE.cini}" stroke-width="1.9" stroke-dasharray="2.4 3.2"/>`
        + `<path d="M60 25 Q44 24 35 33 Q28 42 30 54" fill="none" stroke="${PALETTE.cini}" stroke-width="1.9" stroke-dasharray="2.4 3.2"/>`
        + `<circle cx="38" cy="45" r="1.8" fill="${PALETTE.cini}"/>`
        + `<circle cx="60" cy="53" r="4.4" fill="${CHEEK}"/>`
        + `<path d="M58 46 Q62 42 66 46" fill="none" stroke="${INK}" stroke-width="2.5" ${line}/>`
        + mouth
        // The band under the chin and a small knot with two tails.
        + `<path d="M46 63 Q53 71 61 70" fill="none" stroke="${INK}" stroke-width="7" ${line}/><path d="M46 63 Q53 71 61 70" fill="none" stroke="${LACE}" stroke-width="3.6" ${line}/>`
        + `<path d="M60 71 L57 79 L62 76 Z M62 71 L66 78 L63.5 75 Z" fill="${LACE}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`
        + `<circle cx="61" cy="70.5" r="3.2" fill="${LACE}" stroke="${INK}" stroke-width="1.8"/>`;
}

export function headSvg(l: Look): string {
    if (l.role === 'host') return sunk(l, l.view === 'front' ? hostHeadFront(l.eating) : l.view === 'back' ? hostHeadBack() : hostHeadSide(l.eating));
    return sunk(l, l.view === 'front' ? guestHeadFront(l.eating) : l.view === 'back' ? guestHeadBack() : guestHeadSide(l.eating));
}

// ---- whole character (for the sheet; the game stacks the parts) ------------------------------

/**
 * Frozen: every colour is mapped by its brightness onto a light ice ramp (slate blue → ice white),
 * so the figure turns a light icy blue and the face keeps its contrast (dark features on pale skin).
 */
export const FROST_FILTER = '<filter id="frost" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0.195 0.3575 0.0975 0 0.24  0.159 0.2915 0.0795 0 0.43  0.12 0.22 0.06 0 0.6  0 0 0 1 0"/></filter>';

/** One part or the whole character as an SVG document in the shared frame. */
export function frameSvg(inner: string, opts: { size?: { w: number; h: number }; mirror?: boolean; frozen?: boolean; frameH?: number } = {}): string {
    const dims = opts.size ? ` width="${opts.size.w}" height="${opts.size.h}"` : '';
    let body = opts.mirror ? `<g transform="translate(100 0) scale(-1 1)">${inner}</g>` : inner;
    if (opts.frozen) body = `<defs>${FROST_FILTER}</defs><g filter="url(#frost)">${body}</g>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CHAR_FRAME.w} ${opts.frameH ?? CHAR_FRAME.h}"${dims}>${body}</svg>`;
}

/** Ids inside one SVG must be unique: each part keeps its own pattern ids apart. */
function scoped(part: string, prefix: string): string {
    return part.replace(/id="(\w+)"/g, `id="${prefix}$1"`).replace(/url\(#(\w+)\)/g, `url(#${prefix}$1)`);
}

/** The whole figure; `step` (−1…1) lifts one foot and bobs the body, as in the game's walk. */
export function characterSvg(l: Look, step = 0): string {
    const lift = (s: number) => Math.max(0, s) * CHARACTER_RENDER.walk.footLift;
    const bob = Math.abs(step) * CHARACTER_RENDER.walk.bob;
    const up = (dy: number, s: string) => (dy ? `<g transform="translate(0 ${f1(-dy)})">${s}</g>` : s);
    return up(lift(step), scoped(feetSvg(l, 'a'), 'fa')) + up(lift(-step), scoped(feetSvg(l, 'b'), 'fb'))
        + up(bob, scoped(bodySvg(l), 'b') + scoped(headSvg(l), 'h'));
}

/**
 * The floor shadow with the facing pointer, in the frame. `angle` is the server's facing (radians,
 * 0 = right, y down). The pointer sits on the shadow's rim and points at the exact angle.
 */
export function shadowSvg(angle: number | null): string {
    const { cx, cy, rx, ry } = CHAR_SHADOW;
    let s = `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${INK}" fill-opacity="0.18"/>`;
    if (angle !== null) {
        const ux = Math.cos(angle), uy = Math.sin(angle);
        const px = cx + ux * (rx + 1), py = cy + uy * (ry + 1);
        const tip = { x: px + ux * 13, y: py + uy * 13 };
        const nx = -uy * 7, ny = ux * 7;
        s += `<path d="M${f1(px + nx)} ${f1(py + ny)} L${f1(tip.x)} ${f1(tip.y)} L${f1(px - nx)} ${f1(py - ny)} Z" fill="${INK}" stroke="${LACE}" stroke-width="1.6" stroke-linejoin="round"/>`;
    }
    return s;
}

/** The view for a facing angle: 90° sectors around the axes (the game adds hysteresis). */
export function viewFor(angle: number): { view: View; mirror: boolean } {
    const x = Math.cos(angle), y = Math.sin(angle);
    if (Math.abs(x) >= Math.abs(y)) return { view: 'side', mirror: x < 0 };
    return { view: y > 0 ? 'front' : 'back', mirror: false };
}

/** The angle at the middle of a view's sector. */
export function viewCentre(v: { view: View; mirror: boolean }): number {
    return v.view === 'front' ? Math.PI / 2 : v.view === 'back' ? -Math.PI / 2 : v.mirror ? Math.PI : 0;
}

/**
 * viewFor with hysteresis: keeps the current view until the angle is `margin` past its sector's
 * edge, so a diagonal walk doesn't flicker between two views.
 */
export function stickyView(angle: number, current: { view: View; mirror: boolean } | null, margin: number): { view: View; mirror: boolean } {
    if (current) {
        const d = Math.atan2(Math.sin(angle - viewCentre(current)), Math.cos(angle - viewCentre(current)));
        if (Math.abs(d) <= Math.PI / 4 + margin) return current;
    }
    return viewFor(angle);
}
