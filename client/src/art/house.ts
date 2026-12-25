import {
    DOILY_M,
    DOOR_GLOW_ALPHA,
    FLOOR_PATTERN_M,
    HALL_DECOR_M,
    HOUSE_LINE_PX,
    HOUSE_MAP,
    KILIM_CELL_M,
    LACE_M,
    LOBBY_DECOR_M,
    PLATE_FOOD,
    PALETTE,
    PX_PER_M,
    RENDER_COLORS,
    RUGS_M,
    WALL_CORNER_RADIUS_M,
    type MapData,
    type Rect,
    type Wall,
} from '@yjgh/shared';

// FR-31: paints the whole house (floors, rugs, walls, furniture, door) once onto a canvas, which
// the Game scene shows as one image. Shapes come from the map; this only decides how they look.

type Ctx = CanvasRenderingContext2D;
type RoomName = keyof typeof RENDER_COLORS.floor;

export interface HouseArt {
    kilim: HTMLImageElement;
    doily: HTMLImageElement;
}

const px = (m: number) => m * PX_PER_M;

function roundRect(c: Ctx, x: number, y: number, w: number, h: number, r: number)
{
    c.beginPath();
    c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

/** Fill, then a walnut outline. */
function shape(c: Ctx, fill: string, x: number, y: number, w: number, h: number, r: number)
{
    roundRect(c, x, y, w, h, r);
    c.fillStyle = fill;
    c.fill();
    c.lineWidth = HOUSE_LINE_PX.outline;
    c.strokeStyle = RENDER_COLORS.outline;
    c.stroke();
}

function line(c: Ctx, x0: number, y0: number, x1: number, y1: number, width: number = HOUSE_LINE_PX.detail)
{
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    c.lineWidth = width;
    c.strokeStyle = RENDER_COLORS.outline;
    c.stroke();
}

function disc(c: Ctx, x: number, y: number, r: number, fill: string, outline = true)
{
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
    if (outline)
    {
        c.lineWidth = HOUSE_LINE_PX.detail;
        c.strokeStyle = RENDER_COLORS.outline;
        c.stroke();
    }
}

function image(c: Ctx, img: HTMLImageElement, cx: number, cy: number, size: number)
{
    c.drawImage(img, cx - size / 2, cy - size / 2, size, size);
}

/**
 * A çini-rimmed dish of lokum and cookies (tables, counter). Purely decoration: the tea glass is
 * kept for the Host's Q, so it never appears as furniture.
 */
function treats(c: Ctx, cx: number, cy: number, size: number, dish = true)
{
    const r = size / 2;
    if (dish)
    {
        disc(c, cx, cy, r, PALETTE.lace);
        c.beginPath();
        c.arc(cx, cy, r * 0.8, 0, Math.PI * 2);
        c.lineWidth = Math.max(1.5, r * 0.12);
        c.strokeStyle = RENDER_COLORS.dishRim;
        c.stroke();
    }
    // Two round cookies with a few walnut "chips", three lokum cubes dusted with sugar.
    for (const [dx, dy] of [[-0.3, -0.22], [0.28, 0.26]] as const)
    {
        disc(c, cx + dx * r, cy + dy * r, r * 0.3, RENDER_COLORS.cookie);
        disc(c, cx + dx * r - r * 0.07, cy + dy * r - r * 0.05, r * 0.04, PALETTE.walnut, false);
        disc(c, cx + dx * r + r * 0.08, cy + dy * r + r * 0.06, r * 0.04, PALETTE.walnut, false);
    }
    for (const [dx, dy] of [[0.22, -0.28], [-0.3, 0.25], [0.0, 0.02]] as const)
    {
        const s = r * 0.36;
        shape(c, RENDER_COLORS.lokum, cx + dx * r - s / 2, cy + dy * r - s / 2, s, s, s * 0.25);
        disc(c, cx + dx * r - s * 0.15, cy + dy * r - s * 0.15, s * 0.1, PALETTE.lace, false);
    }
}

/**
 * FR-36: the plate held out to a Guest, with the same cookies and lokum as the coffee table.
 * `plate` is the kit's plate icon; `size` is the canvas side (px).
 */
export function paintFoodPlate(plate: HTMLImageElement, size: number): HTMLCanvasElement
{
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const c = cv.getContext('2d')!;
    c.drawImage(plate, 0, 0, size, size);
    // Drawn at the coffee table's dish size (so the outlines keep their weight), then scaled down.
    const k = (size * PLATE_FOOD.food) / px(PLATE_FOOD.drawnAsM);
    c.translate(size / 2, size / 2);
    c.scale(k, k);
    treats(c, 0, 0, px(PLATE_FOOD.drawnAsM), false);
    return cv;
}

/** The warm light at the front door and the doormat inside it: the way out reads at a glance. */
function doorway(c: Ctx, d: Rect)
{
    const cx = px(d.x + d.w / 2), cy = px(d.y + d.h / 2);
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, px(HALL_DECOR_M.doorGlowR));
    g.addColorStop(0, RENDER_COLORS.doorGlow);
    g.addColorStop(1, RENDER_COLORS.doorGlow + '00');
    c.save();
    c.globalAlpha = DOOR_GLOW_ALPHA;
    c.fillStyle = g;
    c.beginPath();
    c.arc(cx, cy, px(HALL_DECOR_M.doorGlowR), Math.PI, Math.PI * 2);
    c.fill();
    c.restore();
    // The doormat lies just inside the door (in the house: HALL_DECOR_M.doormat).
    const m = HALL_DECOR_M.doormat;
    const x = px(d.x + m.dx), y = px(d.y + m.dy), w = px(d.w + m.dw), h = px(m.h);
    shape(c, RENDER_COLORS.doormat, x, y, w, h, 6);
    c.save();
    roundRect(c, x + 5, y + 5, w - 10, h - 10, 4);
    c.lineWidth = 2;
    c.strokeStyle = RENDER_COLORS.doormatStripe;
    c.setLineDash([5, 4]);
    c.stroke();
    c.setLineDash([]);
    c.globalAlpha = 0.25;
    for (let lx = x + 10; lx < x + w - 8; lx += 5) line(c, lx, y + 9, lx, y + h - 9, 1);
    c.restore();
}

/** Each room gets its own floor, so it reads without a label. */
function floor(c: Ctx, room: Rect & { name: string })
{
    const name = (room.name in RENDER_COLORS.floor ? room.name : 'living') as RoomName;
    const base = RENDER_COLORS.floor[name];
    const alt = RENDER_COLORS.floorAlt[name];
    const x0 = px(room.x), y0 = px(room.y), w = px(room.w), h = px(room.h);
    c.save();
    c.beginPath();
    c.rect(x0, y0, w, h);
    c.clip();
    c.fillStyle = base;
    c.fillRect(x0, y0, w, h);
    if (name === 'bathroom')
    {
        // Small çini tiles: blue grout lines.
        const s = px(FLOOR_PATTERN_M.bathroom);
        c.globalAlpha = 0.35;
        for (let x = x0; x <= x0 + w; x += s) line(c, x, y0, x, y0 + h, 1);
        for (let y = y0; y <= y0 + h; y += s) line(c, x0, y, x0 + w, y, 1);
        c.globalAlpha = 1;
        c.fillStyle = alt;
        c.globalAlpha = 0.25;
        for (let x = x0; x < x0 + w; x += s)
            for (let y = y0; y < y0 + h; y += s)
            {
                c.beginPath();
                c.moveTo(x + s / 2, y + s * 0.25);
                c.lineTo(x + s * 0.75, y + s / 2);
                c.lineTo(x + s / 2, y + s * 0.75);
                c.lineTo(x + s * 0.25, y + s / 2);
                c.fill();
            }
        c.globalAlpha = 1;
    }
    else if (name === 'kitchen' || name === 'living')
    {
        // Kitchen: cream and terracotta checkers. Living room: the kit's soft two-tone tile.
        const s = px(name === 'kitchen' ? FLOOR_PATTERN_M.kitchen : FLOOR_PATTERN_M.tile);
        c.fillStyle = alt;
        c.globalAlpha = name === 'kitchen' ? 0.45 : 1;
        for (let x = x0, i = 0; x < x0 + w; x += s, i++)
            for (let y = y0, j = 0; y < y0 + h; y += s, j++)
                if ((i + j) % 2 === 0) c.fillRect(x, y, s, s);
        c.globalAlpha = 1;
    }
    else if (name === 'hall')
    {
        // Wooden planks, staggered.
        const s = px(FLOOR_PATTERN_M.hallPlank);
        for (let y = y0, j = 0; y < y0 + h; y += s, j++)
        {
            c.globalAlpha = 0.5;
            line(c, x0, y, x0 + w, y, 1);
            const off = (j % 3) * s * 1.7;
            for (let x = x0 + off; x < x0 + w; x += s * 5) line(c, x, y, x, y + s, 1);
            c.globalAlpha = 1;
            if (j % 2 === 0)
            {
                c.fillStyle = alt;
                c.globalAlpha = 0.35;
                c.fillRect(x0, y + 1, w, s - 2);
                c.globalAlpha = 1;
            }
        }
    }
    else
    {
        // Bedroom: soft carpet, a quiet speckle.
        const s = px(FLOOR_PATTERN_M.carpet);
        c.fillStyle = alt;
        for (let x = x0, i = 0; x < x0 + w; x += s, i++)
            for (let y = y0, j = 0; y < y0 + h; y += s, j++)
                if ((i * 7 + j * 3) % 5 === 0) c.fillRect(x + s * 0.3, y + s * 0.3, s * 0.4, s * 0.4);
    }
    c.restore();
}

/** The kilim motif as a repeating pattern, KILIM_CELL_M × `k` per motif. */
function kilimPattern(c: Ctx, kilim: HTMLImageElement, k = 1): CanvasPattern | null
{
    const tile = document.createElement('canvas');
    tile.width = tile.height = Math.max(1, Math.round(px(KILIM_CELL_M) * k));
    tile.getContext('2d')!.drawImage(kilim, 0, 0, tile.width, tile.height);
    return c.createPattern(tile, 'repeat');
}

function rug(c: Ctx, r: { x: number; y: number; w: number; h: number }, kilim: HTMLImageElement)
{
    const x = px(r.x), y = px(r.y), w = px(r.w), h = px(r.h);
    const cell = px(KILIM_CELL_M);
    const pattern = kilimPattern(c, kilim);
    c.save();
    c.translate(x, y);
    roundRect(c, 0, 0, w, h, 4);
    c.fillStyle = pattern ?? PALETTE.kilim;
    c.fill();
    c.restore();
    // A plain kilim-red border band, a walnut outline and a lace stitched rim (the mockup's rug).
    c.lineWidth = cell * 0.35;
    c.strokeStyle = PALETTE.kilim;
    roundRect(c, x + cell * 0.17, y + cell * 0.17, w - cell * 0.35, h - cell * 0.35, 3);
    c.stroke();
    roundRect(c, x, y, w, h, 4);
    c.lineWidth = HOUSE_LINE_PX.outline;
    c.strokeStyle = RENDER_COLORS.outline;
    c.stroke();
    c.setLineDash([2, 6]);
    c.lineWidth = 3;
    c.strokeStyle = PALETTE.lace;
    roundRect(c, x + 3, y + 3, w - 6, h - 6, 3);
    c.stroke();
    c.setLineDash([]);
}

/** Pairs of slippers lined up down a column (x = centre), from y over span px. */
function slippers(c: Ctx, x: number, y: number, span: number)
{
    const len = px(HALL_DECOR_M.slipperLen);
    const n = HALL_DECOR_M.slipperPairs;
    const step = Math.min(px(HALL_DECOR_M.slipperGap), span / Math.max(1, n - 1));
    for (let i = 0; i < n; i++)
    {
        const colour = RENDER_COLORS.slippers[i % RENDER_COLORS.slippers.length] ?? PALETTE.kilim;
        const cy = y + i * step;
        for (const dy of [-len * 0.22, len * 0.22])
        {
            // Toe to the left (pointing into the hall), a lace band over the toe.
            shape(c, colour, x - len / 2, cy + dy - len * 0.16, len, len * 0.32, len * 0.16);
            line(c, x - len * 0.18, cy + dy - len * 0.14, x - len * 0.18, cy + dy + len * 0.14, 2.5);
        }
    }
}

/** One drawing per piece of furniture, by its map name; anything unknown is a plain wooden block. */
function furniture(c: Ctx, f: Wall, art: HouseArt)
{
    const x = px(f.x), y = px(f.y), w = px(f.w), h = px(f.h);
    const r = px(WALL_CORNER_RADIUS_M) * 2;
    const doily = px(DOILY_M);
    switch (f.name)
    {
        case 'bed': {
            shape(c, RENDER_COLORS.wood, x, y, w, h, r);
            shape(c, RENDER_COLORS.bedSheet, x + 4, y + 4, w - 8, h - 8, r);
            // Pillow at the head (top), kilim blanket over the lower part.
            shape(c, PALETTE.lace, x + w * 0.18, y + h * 0.06, w * 0.64, h * 0.16, 8);
            shape(c, RENDER_COLORS.blanket, x + 4, y + h * 0.42, w - 8, h * 0.58 - 4, r);
            c.globalAlpha = 0.9;
            for (let i = 1; i < 4; i++) line(c, x + 6, y + h * (0.42 + i * 0.13), x + w - 6, y + h * (0.42 + i * 0.13), 2);
            c.globalAlpha = 1;
            break;
        }
        case 'wardrobe': {
            shape(c, RENDER_COLORS.wood, x, y, w, h, r);
            line(c, x + w / 2, y + 3, x + w / 2, y + h - 3);
            disc(c, x + w / 2 - 6, y + h / 2, 2.5, PALETTE.saffron);
            disc(c, x + w / 2 + 6, y + h / 2, 2.5, PALETTE.saffron);
            break;
        }
        case 'bathtub': {
            shape(c, RENDER_COLORS.porcelain, x, y, w, h, h / 2.5);
            shape(c, RENDER_COLORS.water, x + 7, y + 7, w - 14, h - 14, (h - 14) / 2.5);
            disc(c, x + w - 10, y + h / 2, 4, PALETTE.thread);
            break;
        }
        case 'sink': {
            shape(c, RENDER_COLORS.wood, x, y, w, h, r);
            c.beginPath();
            c.ellipse(x + w / 2, y + h / 2, w * 0.3, h * 0.3, 0, 0, Math.PI * 2);
            c.fillStyle = RENDER_COLORS.porcelain;
            c.fill();
            c.lineWidth = HOUSE_LINE_PX.detail;
            c.strokeStyle = RENDER_COLORS.outline;
            c.stroke();
            disc(c, x + w / 2, y + 6, 3, PALETTE.thread);
            break;
        }
        case 'kitchen_counter': {
            shape(c, RENDER_COLORS.wood, x, y, w, h, r);
            // Stove with four burners, and a small sink.
            const sw = h * 1.6;
            shape(c, RENDER_COLORS.stove, x + w * 0.2, y + 4, sw, h - 8, 4);
            for (const [dx, dy] of [[0.28, 0.3], [0.72, 0.3], [0.28, 0.7], [0.72, 0.7]] as const)
            {
                c.beginPath();
                c.arc(x + w * 0.2 + sw * dx, y + 4 + (h - 8) * dy, (h - 8) * 0.17, 0, Math.PI * 2);
                c.lineWidth = 2;
                c.strokeStyle = PALETTE.saffron;
                c.stroke();
            }
            shape(c, RENDER_COLORS.water, x + w * 0.65, y + 6, h * 1.2, h - 12, 6);
            // A dish of treats waiting on the counter.
            treats(c, x + w * 0.9, y + h / 2, h * 0.9);
            break;
        }
        case 'kitchen_table':
        case 'coffee_table': {
            shape(c, f.name === 'coffee_table' ? RENDER_COLORS.woodDark : RENDER_COLORS.wood, x, y, w, h, r * 1.5);
            image(c, art.doily, x + w / 2, y + h / 2, Math.max(doily * 1.3, h * 0.95));
            treats(c, x + w / 2, y + h / 2, h * 0.7);
            break;
        }
        case 'sofa':
        case 'armchair_1':
        case 'armchair_2': {
            // Drawn with its back down; turned so the back is on the map's side (`back`).
            const turn = { bottom: 0, top: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 }[f.back ?? 'bottom'];
            if (turn)
            {
                const across = f.back === 'left' || f.back === 'right';
                c.save();
                c.translate(x + w / 2, y + h / 2);
                c.rotate(turn);
                furniture(c, { ...f, back: 'bottom', x: -(across ? f.h : f.w) / 2, y: -(across ? f.w : f.h) / 2, w: across ? f.h : f.w, h: across ? f.w : f.h }, art);
                c.restore();
                break;
            }
            shape(c, RENDER_COLORS.sofa, x, y, w, h, r * 3);
            const arm = Math.min(w, h) * 0.22;
            const isSofa = f.name === 'sofa';
            // Backrest along the bottom edge (against the wall), arms at both ends, seat cushions.
            shape(c, RENDER_COLORS.sofaDark, x + 2, y + h - arm - 2, w - 4, arm, arm / 2);
            shape(c, RENDER_COLORS.sofaDark, x + 2, y + 2, arm, h - 4, arm / 2);
            shape(c, RENDER_COLORS.sofaDark, x + w - arm - 2, y + 2, arm, h - 4, arm / 2);
            if (isSofa) for (let i = 1; i < 3; i++) line(c, x + arm + ((w - 2 * arm) * i) / 3, y + 6, x + arm + ((w - 2 * arm) * i) / 3, y + h - arm - 4);
            // Lace antimacassars over the backrest, hanging a little onto the seat: one per
            // sofa cushion, one on an armchair, none on the arms. Sized by the width; if the
            // backrest is too shallow for that, the whole cloth shrinks (never squashed).
            const cushions = isSofa ? 3 : 1;
            const cw = (w - 2 * arm) / cushions;
            const front = y + h - arm - 2; // the backrest's front edge, where the seat starts
            const back = arm - 2; // the backrest's depth (to just short of the wall)
            const W = Math.min(cw * LACE_M.cover, back / (LACE_M.aspect * LACE_M.onBack));
            for (let i = 0; i < cushions; i++)
                antimacassar(c, x + arm + cw * (i + 0.5), front + W * LACE_M.aspect * LACE_M.onBack, W);
            break;
        }
        case 'bookshelf': {
            shape(c, RENDER_COLORS.wood, x, y, w, h, r);
            const books = RENDER_COLORS.books;
            const step = (h - 8) / 12;
            for (let i = 0; i < 12; i++)
            {
                c.fillStyle = books[i % books.length] ?? PALETTE.kilim;
                c.fillRect(x + 4, y + 4 + i * step, w - 8 - (i % 3) * 3, step - 2);
            }
            break;
        }
        case 'coat_rack': {
            disc(c, x + w / 2, y + h / 2, Math.max(w, h) * 0.6, RENDER_COLORS.woodDark); // its foot
            disc(c, x + w / 2, y + h / 2, w * 0.32, RENDER_COLORS.wood);
            for (let i = 0; i < 4; i++)
            {
                const a = (i * Math.PI) / 2 + Math.PI / 4;
                line(c, x + w / 2, y + h / 2, x + w / 2 + Math.cos(a) * w * 0.55, y + h / 2 + Math.sin(a) * h * 0.55, 3);
            }
            disc(c, x + w / 2, y + h / 2, 3, PALETTE.saffron);
            break;
        }
        case 'shoe_cabinet': {
            // Ayakkabılık against the wall: two doors with saffron knobs, a doily on top,
            // and slippers lined up on the floor beside it.
            shape(c, RENDER_COLORS.wood, x, y, w, h, r);
            line(c, x + 3, y + h / 2, x + w - 3, y + h / 2);
            disc(c, x + w * 0.3, y + h * 0.25, 2.5, PALETTE.saffron);
            disc(c, x + w * 0.3, y + h * 0.75, 2.5, PALETTE.saffron);
            antimacassar(c, x + w / 2, y + 3 + w * 0.8 * LACE_M.aspect, w * 0.8); // a lace runner on top
            slippers(c, x - px(HALL_DECOR_M.slipperLen) / 2 - 6, y + h * 0.2, h * 0.6);
            break;
        }
        case 'mirror': {
            // Full-length mirror: walnut frame, pale glass, two shine streaks.
            shape(c, RENDER_COLORS.woodDark, x, y, w, h, w / 2);
            shape(c, RENDER_COLORS.mirror, x + 3, y + 4, w - 6, h - 8, (w - 6) / 2);
            c.save();
            c.globalAlpha = 0.9;
            c.strokeStyle = PALETTE.lace;
            c.lineWidth = 1.5;
            c.beginPath();
            c.moveTo(x + 4, y + h * 0.3);
            c.lineTo(x + w - 4, y + h * 0.22);
            c.moveTo(x + 4, y + h * 0.4);
            c.lineTo(x + w - 4, y + h * 0.33);
            c.stroke();
            c.restore();
            break;
        }
        case 'pouf_1':
        case 'pouf_2': {
            // A round kilim pouf: red cushion, a saffron band, stitched segments and a button.
            // A square floor cushion (minder): kilim red, a saffron diamond, lace tassels.
            shape(c, PALETTE.kilim, x, y, w, h, r);
            c.beginPath();
            c.moveTo(x + w / 2, y + h * 0.16);
            c.lineTo(x + w * 0.84, y + h / 2);
            c.lineTo(x + w / 2, y + h * 0.84);
            c.lineTo(x + w * 0.16, y + h / 2);
            c.closePath();
            c.fillStyle = PALETTE.saffron;
            c.fill();
            c.lineWidth = HOUSE_LINE_PX.detail;
            c.strokeStyle = RENDER_COLORS.outline;
            c.stroke();
            disc(c, x + w / 2, y + h / 2, Math.min(w, h) * 0.08, PALETTE.kilim, false);
            for (const [tx, ty] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]] as const) disc(c, tx, ty, 3, PALETTE.lace);
            break;
        }
        default:
            shape(c, RENDER_COLORS.wood, x, y, w, h, r);
    }
}

/**
 * A lace antimacassar (FR-37): a wide, shallow cloth. Its straight top edge lies along the backrest
 * at topY; it hangs `width × LACE_M.aspect` px towards the seat (up, in the furniture's unturned
 * frame, so it turns with the sofa) and ends in a gently curved, scalloped hem with rounded
 * corners: no tip. The pattern stays simple so it reads at phone size: a row of lace holes
 * inside the scallops, a stitched line inside them, and a small rosette in the middle.
 */
function antimacassar(c: Ctx, cx: number, topY: number, width: number)
{
    const half = width / 2, depth = width * LACE_M.aspect;
    // The edge as one curve, from the top-right corner down the side, along the hem, up the left
    // side: t in [0, 1] → (u across in -1..1, v down in 0..1, the hem's centre at v = 1).
    const corner = 0.8; // how far down the sides go before the hem curves across (a gentle curve)
    const edge = (t: number): [number, number] =>
    {
        const side = corner / (2 * corner + 2); // the share of t spent on each side
        if (t < side) return [1 - 0.06 * (t / side), corner * (t / side)];
        if (t > 1 - side) { const k = (1 - t) / side; return [-(1 - 0.06 * k), corner * k]; }
        const u = 0.94 - 1.88 * ((t - side) / (1 - 2 * side));
        return [u, corner + (1 - corner) * (1 - (u / 0.94) ** 2)];
    };
    const at = ([u, v]: [number, number]): [number, number] => [cx + u * half, topY - v * depth];
    // Even scallops: sample the curve finely, then step along it by one scallop length.
    const fine: [number, number][] = [];
    for (let i = 0; i <= 200; i++) fine.push(at(edge(i / 200)));
    const lens = [0];
    for (let i = 1; i < fine.length; i++) lens.push(lens[i - 1]! + Math.hypot(fine[i]![0] - fine[i - 1]![0], fine[i]![1] - fine[i - 1]![1]));
    const total = lens[lens.length - 1]!;
    const n = Math.max(7, Math.round(total / px(LACE_M.scallopM)));
    const pts: [number, number][] = [];
    for (let k = 0, j = 0; k <= n; k++)
    {
        const want = (total * k) / n;
        while (j < lens.length - 2 && lens[j + 1]! < want) j++;
        const f = (want - lens[j]!) / ((lens[j + 1]! - lens[j]!) || 1);
        pts.push([fine[j]![0] + (fine[j + 1]![0] - fine[j]![0]) * f, fine[j]![1] + (fine[j + 1]![1] - fine[j]![1]) * f]);
    }
    const mid = [cx, topY - depth * 0.45] as const;
    const out = (x: number, y: number, nx: number, ny: number) => ((x - mid[0]) * nx + (y - mid[1]) * ny >= 0 ? 1 : -1);
    const scallop = total / n;

    c.beginPath();
    c.moveTo(cx - half, topY);
    c.lineTo(pts[0]![0], pts[0]![1]);
    const holes: [number, number][] = [];
    for (let k = 0; k < n; k++)
    {
        const [ax, ay] = pts[k]!, [bx, by] = pts[k + 1]!;
        const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
        let nx = -dy / len, ny = dx / len;
        const sgn = out((ax + bx) / 2, (ay + by) / 2, nx, ny);
        nx *= sgn; ny *= sgn;
        c.quadraticCurveTo((ax + bx) / 2 + nx * scallop * 0.7, (ay + by) / 2 + ny * scallop * 0.7, bx, by);
        holes.push([(ax + bx) / 2 - nx * scallop * 0.55, (ay + by) / 2 - ny * scallop * 0.55]);
    }
    c.closePath();
    c.fillStyle = PALETTE.lace;
    c.fill();
    c.save();
    c.lineWidth = HOUSE_LINE_PX.detail * 1.1;
    c.strokeStyle = PALETTE.walnut;
    c.globalAlpha = 0.5;
    c.stroke();
    c.restore();

    // The pattern: lace holes in the scallops (not on the folded-over top edge), a stitched line
    // inside them, a rosette in the middle.
    c.fillStyle = PALETTE.thread;
    const r = Math.max(1, scallop * 0.17);
    for (const [hx, hy] of holes)
    {
        c.beginPath();
        c.arc(hx, hy, r, 0, Math.PI * 2);
        c.fill();
    }
    c.save();
    c.strokeStyle = PALETTE.thread;
    c.lineWidth = Math.max(1, scallop * 0.12);
    c.setLineDash([scallop * 0.35, scallop * 0.3]);
    c.beginPath();
    for (const [i, [hx, hy]] of holes.entries())
    {
        const ix = mid[0] + (hx - mid[0]) * 0.8, iy = mid[1] + (hy - mid[1]) * 0.8;
        if (i === 0) c.moveTo(ix, iy); else c.lineTo(ix, iy);
    }
    c.stroke();
    c.restore();
    const rr = Math.min(depth * 0.2, width * 0.09);
    c.save();
    c.strokeStyle = PALETTE.thread;
    c.lineWidth = Math.max(1, rr * 0.28);
    c.beginPath();
    c.arc(mid[0], mid[1], rr, 0, Math.PI * 2);
    c.stroke();
    c.restore();
    for (let i = 0; i < 6; i++)
    {
        const a = (i / 6) * Math.PI * 2;
        disc(c, mid[0] + Math.cos(a) * rr * 1.75, mid[1] + Math.sin(a) * rr * 1.75, Math.max(0.8, rr * 0.3), PALETTE.thread, false);
    }
    disc(c, mid[0], mid[1], Math.max(0.9, rr * 0.38), PALETTE.thread, false);
}

/**
 * The lobby's back wall seen from the front (FR-37): a walnut top, cream wallpaper with faint
 * stripes, a çini tile band along the skirting, a window with lace curtains, a framed picture
 * over the sofa between two hanging çini plates, and a wall clock.
 */
function backWall(c: Ctx, wl: Wall)
{
    const d = LOBBY_DECOR_M;
    const x0 = px(wl.x), y0 = px(wl.y), w = px(wl.w), h = px(wl.h);
    const top = px(d.wallTop), band = px(d.tileBand);
    c.fillStyle = RENDER_COLORS.wallpaper;
    c.fillRect(x0, y0, w, h);
    c.fillStyle = RENDER_COLORS.wallpaperStripe;
    for (let x = x0 + px(d.stripe) / 2; x < x0 + w; x += px(d.stripe)) c.fillRect(x, y0 + top, 3, h - top - band);
    // Çini band: blue tiles with a lace diamond, between two walnut lines.
    const by = y0 + h - band;
    c.fillStyle = PALETTE.cini;
    c.fillRect(x0, by, w, band);
    c.fillStyle = PALETTE.lace;
    for (let x = x0; x < x0 + w; x += band)
    {
        c.beginPath();
        c.moveTo(x + band / 2, by + band * 0.2);
        c.lineTo(x + band * 0.8, by + band / 2);
        c.lineTo(x + band / 2, by + band * 0.8);
        c.lineTo(x + band * 0.2, by + band / 2);
        c.fill();
    }
    line(c, x0, by, x0 + w, by, HOUSE_LINE_PX.outline);
    line(c, x0, y0 + h, x0 + w, y0 + h, HOUSE_LINE_PX.outline);
    // The wall's top edge, as thick as the other walls.
    roundRect(c, x0, y0, w, top, px(WALL_CORNER_RADIUS_M));
    c.fillStyle = RENDER_COLORS.wall;
    c.fill();
    const faceY = y0 + top, faceH = h - top - band;
    // Window with lace curtains.
    {
        const wx = px(d.window.x), ww = px(d.window.w), wy = faceY + faceH * 0.12, wh = faceH * 0.78;
        shape(c, RENDER_COLORS.woodDark, wx, wy, ww, wh, 4);
        shape(c, RENDER_COLORS.water, wx + 4, wy + 4, ww - 8, wh - 8, 2);
        line(c, wx + ww / 2, wy + 4, wx + ww / 2, wy + wh - 4, 2);
        for (const side of [0, 1])
        {
            const cx = side ? wx + ww - 2 : wx + 2, dir = side ? -1 : 1;
            c.beginPath();
            c.moveTo(cx, wy - 2);
            c.lineTo(cx + dir * ww * 0.3, wy - 2);
            c.quadraticCurveTo(cx + dir * ww * 0.12, wy + wh * 0.5, cx + dir * ww * 0.2, wy + wh + 2);
            c.lineTo(cx, wy + wh + 2);
            c.closePath();
            c.fillStyle = PALETTE.lace;
            c.fill();
            c.lineWidth = HOUSE_LINE_PX.detail;
            c.strokeStyle = RENDER_COLORS.outline;
            c.stroke();
        }
    }
    // Framed picture: hills and a sun.
    {
        const pw = px(d.picture.w), ph = faceH * 0.66, pxx = px(d.picture.cx) - pw / 2, py = faceY + faceH * 0.16;
        shape(c, RENDER_COLORS.wood, pxx, py, pw, ph, 3);
        c.save();
        roundRect(c, pxx + 5, py + 5, pw - 10, ph - 10, 2);
        c.clip();
        c.fillStyle = '#F7E3B5';
        c.fillRect(pxx, py, pw, ph);
        disc(c, pxx + pw * 0.72, py + ph * 0.38, ph * 0.13, PALETTE.saffron, false);
        c.fillStyle = PALETTE.olive;
        c.beginPath();
        c.moveTo(pxx, py + ph);
        c.quadraticCurveTo(pxx + pw * 0.3, py + ph * 0.35, pxx + pw * 0.6, py + ph * 0.8);
        c.quadraticCurveTo(pxx + pw * 0.8, py + ph * 0.5, pxx + pw, py + ph * 0.7);
        c.lineTo(pxx + pw, py + ph);
        c.fill();
        c.restore();
        roundRect(c, pxx + 5, py + 5, pw - 10, ph - 10, 2);
        c.lineWidth = HOUSE_LINE_PX.detail;
        c.strokeStyle = RENDER_COLORS.outline;
        c.stroke();
    }
    // Two çini plates on the wall: lace with a blue six-petal flower.
    for (const pcx of d.plates)
    {
        const cx = px(pcx), cy = faceY + faceH * 0.48, rr = faceH * 0.26;
        disc(c, cx, cy, rr, PALETTE.lace);
        c.fillStyle = PALETTE.cini;
        for (let i = 0; i < 6; i++)
        {
            const a = (i * Math.PI) / 3;
            c.beginPath();
            c.ellipse(cx + Math.cos(a) * rr * 0.42, cy + Math.sin(a) * rr * 0.42, rr * 0.3, rr * 0.16, a, 0, Math.PI * 2);
            c.fill();
        }
        disc(c, cx, cy, rr * 0.16, PALETTE.saffron, false);
    }
    // Wall clock.
    {
        const cx = px(d.clock), cy = faceY + faceH * 0.45, rr = faceH * 0.3;
        disc(c, cx, cy, rr, RENDER_COLORS.wood);
        disc(c, cx, cy, rr * 0.78, PALETTE.lace);
        line(c, cx, cy, cx, cy - rr * 0.55, 2);
        line(c, cx, cy, cx + rr * 0.4, cy + rr * 0.1, 2);
        disc(c, cx, cy, 2, RENDER_COLORS.outline, false);
    }
}

/**
 * The front door, drawn over the outer wall as wide as its map rect (the goodbye area) and
 * reaching up into the hall: a walnut frame with a rounded top, a çini double door with
 * panels and saffron handles, and a blue nazar bead hanging in the middle.
 */
function door(c: Ctx, d: Rect)
{
    const f = px(HALL_DECOR_M.doorFrame);
    const x = px(d.x), w = px(d.w);
    const y = px(d.y) - px(HALL_DECOR_M.doorRise), h = px(d.y + d.h) - y;
    shape(c, RENDER_COLORS.woodDark, x, y, w, h, f * 2);
    const ix = x + f * 0.6, iy = y + f * 0.6, iw = w - f * 1.2, ih = h - f * 0.6;
    shape(c, RENDER_COLORS.door, ix, iy, iw, ih, f * 1.4);
    line(c, ix + iw / 2, iy + 2, ix + iw / 2, iy + ih);
    c.strokeStyle = PALETTE.lace;
    c.lineWidth = 1.5;
    c.strokeRect(ix + 5, iy + 5, iw / 2 - 10, ih - 9);
    c.strokeRect(ix + iw / 2 + 5, iy + 5, iw / 2 - 10, ih - 9);
    disc(c, ix + iw / 2 - 6, iy + ih * 0.55, 3, PALETTE.saffron);
    disc(c, ix + iw / 2 + 6, iy + ih * 0.55, 3, PALETTE.saffron);
    // Nazar: çini, lace, cini, ink rings.
    const nx = ix + iw / 2, ny = iy + ih * 0.28;
    disc(c, nx, ny, 6, RENDER_COLORS.door);
    disc(c, nx, ny, 4, PALETTE.lace, false);
    disc(c, nx, ny, 2.6, RENDER_COLORS.dishRim, false);
    disc(c, nx, ny, 1.2, PALETTE.ink, false);
}

/** What paintHouse reads from a map: the house's or the lobby's (FR-37). */
export type PaintMap = Pick<MapData, 'width' | 'height' | 'rooms' | 'walls' | 'door'>;

/**
 * A map at `scale` × PX_PER_M (scale 2 stays sharp when the canvas is scaled up later): the
 * house by default, or the lobby with its own rugs.
 */
export function paintHouse(art: HouseArt, scale: number, map: PaintMap = HOUSE_MAP, rugs: readonly Rect[] = RUGS_M): HTMLCanvasElement
{
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(px(map.width) * scale);
    canvas.height = Math.ceil(px(map.height) * scale);
    const c = canvas.getContext('2d')!;
    c.scale(scale, scale);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    for (const room of map.rooms) floor(c, room);
    for (const r of rugs) rug(c, r, art.kilim);
    doorway(c, map.door);
    for (const w of map.walls)
    {
        if (w.kind === 'furniture') furniture(c, w, art);
        else if (w.name === 'back_wall') backWall(c, w);
        else
        {
            roundRect(c, px(w.x), px(w.y), px(w.w), px(w.h), px(WALL_CORNER_RADIUS_M));
            c.fillStyle = RENDER_COLORS.wall;
            c.fill();
        }
    }
    door(c, map.door);
    return canvas;
}
