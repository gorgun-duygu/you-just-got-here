import {
    DOILY_M,
    DOOR_GLOW_ALPHA,
    FLOOR_PATTERN_M,
    HALL_DECOR_M,
    HOUSE_LINE_PX,
    HOUSE_MAP,
    KILIM_CELL_M,
    PLATE_FOOD,
    PALETTE,
    PX_PER_M,
    RENDER_COLORS,
    RUGS_M,
    WALL_CORNER_RADIUS_M,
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
    const m = HALL_DECOR_M.doormat;
    const x = px(m.x), y = px(m.y), w = px(m.w), h = px(m.h);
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

function rug(c: Ctx, r: { x: number; y: number; w: number; h: number }, kilim: HTMLImageElement)
{
    const x = px(r.x), y = px(r.y), w = px(r.w), h = px(r.h);
    const cell = px(KILIM_CELL_M);
    // The kilim motif as a repeating pattern, scaled to KILIM_CELL_M.
    const tile = document.createElement('canvas');
    tile.width = tile.height = Math.round(cell);
    tile.getContext('2d')!.drawImage(kilim, 0, 0, tile.width, tile.height);
    const pattern = c.createPattern(tile, 'repeat');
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
            shape(c, RENDER_COLORS.sofa, x, y, w, h, r * 3);
            const arm = Math.min(w, h) * 0.22;
            const isSofa = f.name === 'sofa';
            // Backrest along the bottom edge (against the wall), arms at both ends, seat cushions.
            shape(c, RENDER_COLORS.sofaDark, x + 2, y + h - arm - 2, w - 4, arm, arm / 2);
            shape(c, RENDER_COLORS.sofaDark, x + 2, y + 2, arm, h - 4, arm / 2);
            shape(c, RENDER_COLORS.sofaDark, x + w - arm - 2, y + 2, arm, h - 4, arm / 2);
            if (isSofa) for (let i = 1; i < 3; i++) line(c, x + arm + ((w - 2 * arm) * i) / 3, y + 6, x + arm + ((w - 2 * arm) * i) / 3, y + h - arm - 4);
            if (isSofa)
            {
                image(c, art.doily, x + arm / 2 + 2, y + h / 2, doily * 0.8);
                image(c, art.doily, x + w - arm / 2 - 2, y + h / 2, doily * 0.8);
            }
            else image(c, art.doily, x + w / 2, y + h - arm / 2 - 2, doily * 0.8);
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
            image(c, art.doily, x + w / 2, y + h / 2, Math.max(w, h) * 1.5);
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
            image(c, art.doily, x + w / 2, y + h * 0.12, w * 0.8);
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
        default:
            shape(c, RENDER_COLORS.wood, x, y, w, h, r);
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

/** The house at `scale` × PX_PER_M (scale 2 stays sharp when the canvas is scaled up later). */
export function paintHouse(art: HouseArt, scale: number): HTMLCanvasElement
{
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(px(HOUSE_MAP.width) * scale);
    canvas.height = Math.ceil(px(HOUSE_MAP.height) * scale);
    const c = canvas.getContext('2d')!;
    c.scale(scale, scale);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    for (const room of HOUSE_MAP.rooms) floor(c, room);
    for (const r of RUGS_M) rug(c, r, art.kilim);
    doorway(c, HOUSE_MAP.door);
    for (const w of HOUSE_MAP.walls)
    {
        if (w.kind === 'furniture') furniture(c, w, art);
        else
        {
            roundRect(c, px(w.x), px(w.y), px(w.w), px(w.h), px(WALL_CORNER_RADIUS_M));
            c.fillStyle = RENDER_COLORS.wall;
            c.fill();
        }
    }
    door(c, HOUSE_MAP.door);
    return canvas;
}
