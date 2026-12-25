// Dev only (?sheet=1): the FR-36 character sheet for review, on the living-room floor. Not in
// production builds (main.tsx only loads it when import.meta.env.DEV). Not translated: a tool.
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { HOST_RENDER_SCALE, PALETTE, PLATE_RENDER_RADIUS_M, PLAYER_COLORS, RENDER_COLORS } from '@yjgh/shared';
import { kitSvg, loadKit, svgImage, svgUri } from '../art/kit';
import { paintFoodPlate, paintHouse } from '../art/house';
import { CHAR_FRAME, CHAR_SHADOW, FROST_FILTER, characterSvg, plateAnchor, shadowSvg, viewFor, type Look, type View } from '../art/characters';

/** The smallest phone view (700×313, 7 m across the short side) is about 45 CSS px per metre. */
const REAL_PX_PER_M = 45;
const ORANGE = PLAYER_COLORS[0];
/** The sheet draws each figure a little taller than the part frame, so a pointer below the feet isn't cut off. */
const FH = 168;

const base: Look = { role: 'guest', view: 'front', colour: ORANGE, fullness: 0, shoes: false, coat: false, holding: false, eating: false };

interface Fig {
    look: Look;
    mirror?: boolean;
    /** Facing angle for the floor pointer (radians); null hides it. */
    angle?: number | null;
    me?: boolean;
    frozen?: boolean;
    label?: string;
    /** Walk step (−1…1): one foot lifted, the body bobbed. */
    step?: number;
}

/** Rings at the feet, in the frame: own halo (lace with a walnut edge), frozen (icy). */
function feetRings(me: boolean, frozen: boolean): string {
    const { cx, cy, rx, ry } = CHAR_SHADOW;
    let s = '';
    if (me) s += `<ellipse cx="${cx}" cy="${cy}" rx="${rx + 3}" ry="${ry + 1.5}" fill="none" stroke="${PALETTE.walnut}" stroke-width="5.6"/>`
        + `<ellipse cx="${cx}" cy="${cy}" rx="${rx + 3}" ry="${ry + 1.5}" fill="none" stroke="${RENDER_COLORS.meHalo}" stroke-width="3"/>`;
    if (frozen) s += `<ellipse cx="${cx}" cy="${cy}" rx="${rx + (me ? 9 : 3)}" ry="${ry + (me ? 4 : 1.5)}" fill="none" stroke="${RENDER_COLORS.frozen}" stroke-width="3.4"/>`;
    return s;
}

/** Frozen: the drawing turns icy (FROST_FILTER, as in the game), plus two little ice sparkles. */
const SPARKLES = `<path d="M20 60 l3 -7 l3 7 l-3 7 Z M80 96 l2.4 -5.6 l2.4 5.6 l-2.4 5.6 Z" fill="${PALETTE.lace}" stroke="${RENDER_COLORS.frozen}" stroke-width="1.6"/>`;

function figSvg(f: Fig, w: number, h: number): string {
    const mirror = f.mirror ?? false;
    const char = characterSvg(f.look, f.step ?? 0);
    // Shadow and rings are never mirrored (the pointer already has the real angle).
    const under = shadowSvg(f.angle === undefined ? null : f.angle) + feetRings(f.me ?? false, f.frozen ?? false);
    const flipped = mirror ? `<g transform="translate(100 0) scale(-1 1)">${char}</g>` : char;
    const body = f.look.frozen ? `<defs>${FROST_FILTER}</defs><g filter="url(#frost)">${flipped}</g>${SPARKLES}` : flipped;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CHAR_FRAME.w} ${FH}" width="${w}" height="${h}">${under}${body}</svg>`;
}

function Figure({ f, pxPerM, plate }: { f: Fig; pxPerM: number; plate: string }) {
    const k = f.look.role === 'host' ? HOST_RENDER_SCALE : 1;
    const w = CHAR_FRAME.widthM * pxPerM * k;
    const h = (w * FH) / CHAR_FRAME.w;
    // The plate in the hands (offered / eating): front at the belly, side in front of the belly.
    const pd = PLATE_RENDER_RADIUS_M * 2 * pxPerM;
    const anchor = plateAnchor(f.look);
    const plateX = f.mirror ? 100 - anchor.x : anchor.x;
    const showPlate = f.look.holding && f.look.view !== 'back';
    return (
        <figure className="sheet-fig" style={{ width: Math.max(w, pxPerM * 1.05) }}>
            <div style={{ position: 'relative', width: w, height: h, margin: '0 auto' }}>
                <img src={svgUri(figSvg(f, Math.round(w), Math.round(h)))} width={w} height={h} alt="" />
                {showPlate && (
                    <img src={plate} alt="" style={{ position: 'absolute', width: pd, height: pd, left: (plateX / 100) * w - pd / 2, top: (anchor.y / FH) * h - pd / 2 }} />
                )}
            </div>
            {f.label && <figcaption>{f.label}</figcaption>}
        </figure>
    );
}

const VIEWS: { name: string; view: View; mirror: boolean; angle: number }[] = [
    { name: 'front', view: 'front', mirror: false, angle: Math.PI / 2 },
    { name: 'back', view: 'back', mirror: false, angle: -Math.PI / 2 },
    { name: 'right', view: 'side', mirror: false, angle: 0 },
    { name: 'left', view: 'side', mirror: true, angle: Math.PI },
];
const WEAR: { name: string; shoes: boolean; coat: boolean }[] = [
    { name: 'socks', shoes: false, coat: false },
    { name: 'shoes', shoes: true, coat: false },
    { name: 'coat', shoes: false, coat: true },
    { name: 'coat + shoes', shoes: true, coat: true },
];

function Row({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="sheet-row">
            <h3>{title}</h3>
            <div className="sheet-figs">{children}</div>
        </section>
    );
}

function Board({ pxPerM, plate, floor }: { pxPerM: number; plate: string; floor: string }) {
    const fig = (f: Fig, key: string) => <Figure key={key} f={f} pxPerM={pxPerM} plate={plate} />;
    const diag = [-3, -2, -1, 0, 1, 2, 3, 4].map((i) => (i * Math.PI) / 4);
    const style: CSSProperties = { backgroundImage: `url(${floor})`, backgroundSize: `${pxPerM * 2}px ${pxPerM * 2}px` };
    return (
        <div className="sheet-board" style={style}>
            {WEAR.map((wr) => (
                <Row key={wr.name} title={`Guest · ${wr.name}`}>
                    {VIEWS.map((v) => fig({ look: { ...base, view: v.view, shoes: wr.shoes, coat: wr.coat }, mirror: v.mirror, angle: v.angle, label: v.name }, v.name))}
                </Row>
            ))}
            <Row title="Auntie">
                {VIEWS.map((v) => fig({ look: { ...base, role: 'host', view: v.view }, mirror: v.mirror, angle: v.angle, label: v.name }, v.name))}
            </Row>
            <Row title="Fullness 0–4">
                {[0, 1, 2, 3, 4].map((n) => fig({ look: { ...base, fullness: n }, angle: Math.PI / 2, label: `${n} front` }, `f${n}`))}
                {[0, 1, 2, 3, 4].map((n) => fig({ look: { ...base, view: 'side', fullness: n }, angle: 0, label: `${n} side` }, `s${n}`))}
            </Row>
            <Row title="Coat + shoes · fullness 0–4 · front and side">
                {[0, 1, 2, 3, 4].map((n) => fig({ look: { ...base, coat: true, shoes: true, fullness: n, colour: PLAYER_COLORS[n] ?? ORANGE }, angle: Math.PI / 2, label: `${n} front` }, `cf${n}`))}
                {[0, 1, 2, 3, 4].map((n) => fig({ look: { ...base, coat: true, shoes: true, fullness: n, colour: PLAYER_COLORS[n] ?? ORANGE, view: 'side' }, angle: 0, label: `${n} side` }, `cs${n}`))}
            </Row>
            <Row title="Frozen · eating · own halo">
                {fig({ look: { ...base, frozen: true }, frozen: true, angle: Math.PI / 2, label: 'frozen' }, 'fr1')}
                {fig({ look: { ...base, view: 'side', coat: true, shoes: true, frozen: true }, frozen: true, angle: 0, label: 'frozen side' }, 'fr2')}
                {fig({ look: { ...base, frozen: true }, frozen: true, me: true, angle: Math.PI / 2, label: 'me + frozen' }, 'fr3')}
                {fig({ look: { ...base, holding: true, eating: true, fullness: 2 }, angle: Math.PI / 2, label: 'eating' }, 'e1')}
                {fig({ look: { ...base, view: 'side', holding: true, eating: true, fullness: 2 }, angle: 0, label: 'eating side' }, 'e2')}
                {fig({ look: { ...base, view: 'back', holding: true, fullness: 2 }, angle: -Math.PI / 2, label: 'eating back' }, 'e3')}
                {fig({ look: { ...base, holding: true }, angle: Math.PI / 2, label: 'offered' }, 'o1')}
            </Row>
            <Row title="Facing: 8 directions (pointer = exact angle) · own halo + pointer">
                {diag.map((a, i) => {
                    const v = viewFor(a);
                    const deg = Math.round((a * 180) / Math.PI);
                    return fig({ look: { ...base, view: v.view, shoes: true }, mirror: v.mirror, angle: a, me: i === 1, label: `${deg}°${i === 1 ? ' me' : ''}` }, `d${i}`);
                })}
            </Row>
            <Row title="Walk (one foot lifted each step) · front, side, back">
                {fig({ look: { ...base }, angle: Math.PI / 2, step: 1, label: 'step L' }, 'w1')}
                {fig({ look: { ...base }, angle: Math.PI / 2, step: -1, label: 'step R' }, 'w2')}
                {fig({ look: { ...base, view: 'side', shoes: true }, angle: 0, step: 1, label: 'side a' }, 'w3')}
                {fig({ look: { ...base, view: 'side', shoes: true }, angle: 0, step: -1, label: 'side b' }, 'w4')}
                {fig({ look: { ...base, view: 'back', coat: true }, angle: -Math.PI / 2, step: 1, label: 'back coat' }, 'w5')}
                {fig({ look: { ...base, role: 'host', view: 'side' }, angle: 0, step: 1, label: 'Auntie' }, 'w6')}
            </Row>
            <Row title="All 6 coats · front">
                {PLAYER_COLORS.map((c, i) => fig({ look: { ...base, colour: c, coat: true, shoes: true }, angle: Math.PI / 2, label: `${i + 1}` }, `cf${i}`))}
            </Row>
            <Row title="All 6 coats · side">
                {PLAYER_COLORS.map((c, i) => fig({ look: { ...base, colour: c, coat: true, shoes: true, view: 'side' }, angle: 0, label: `${i + 1}` }, `cs${i}`))}
            </Row>
            <Row title="All 6 coats · back">
                {PLAYER_COLORS.map((c, i) => fig({ look: { ...base, colour: c, coat: true, shoes: true, view: 'back' }, angle: -Math.PI / 2, label: `${i + 1}` }, `cb${i}`))}
            </Row>
            <Row title="Player colours · coat + shoes / jumper + socks">
                {PLAYER_COLORS.map((c, i) => fig({ look: { ...base, colour: c, coat: true, shoes: true }, angle: Math.PI / 2, label: `${i + 1}` }, `c${i}`))}
                {PLAYER_COLORS.map((c, i) => fig({ look: { ...base, colour: c, view: 'side' }, angle: 0, label: `${i + 1}` }, `j${i}`))}
            </Row>
        </div>
    );
}

/** Real size, on the actual living room: characters next to the sofa, the table and a doorway. */
function InRoom({ room, plate }: { room: { url: string; w: number; h: number; x0: number; y0: number; pxPerM: number }; plate: string }) {
    const k = REAL_PX_PER_M / room.pxPerM;
    const at = (xm: number, ym: number, f: Fig, key: string) => {
        const s = f.look.role === 'host' ? HOST_RENDER_SCALE : 1;
        const w = CHAR_FRAME.widthM * REAL_PX_PER_M * s, h = (w * FH) / CHAR_FRAME.w;
        // Stand the feet (frame y 143) on the point.
        const left = (xm - room.x0) * REAL_PX_PER_M - w / 2, top = (ym - room.y0) * REAL_PX_PER_M - (143 / FH) * h;
        return <div key={key} style={{ position: 'absolute', left, top }}><Figure f={f} pxPerM={REAL_PX_PER_M} plate={plate} /></div>;
    };
    const figs: [number, number, Fig][] = [];
    PLAYER_COLORS.slice(0, 5).forEach((c, i) => {
        const v = VIEWS[i % 4]!;
        figs.push([1.6 + i * 1.05, 11.3, { look: { ...base, colour: c, view: v.view, shoes: i % 2 === 0, coat: i > 2, fullness: i }, mirror: v.mirror, angle: v.angle }]);
    });
    figs.push([7.5, 9.6, { look: { ...base, role: 'host', view: 'front' }, angle: Math.PI / 2 }]);
    // In doorways: to the hall (right wall) and to the bedroom (top wall).
    figs.push([12.9, 10.7, { look: { ...base, colour: PLAYER_COLORS[5], view: 'side', fullness: 4, coat: true, shoes: true }, angle: 0 }]);
    figs.push([4.1, 6.55, { look: { ...base, colour: PLAYER_COLORS[1], view: 'back', fullness: 4 }, angle: -Math.PI / 2 }]);
    return (
        <div style={{ position: 'relative', width: room.w * k, height: room.h * k, backgroundImage: `url(${room.url})`, backgroundSize: '100% 100%' }}>
            {figs.map(([x, y, f], i) => at(x, y, f, `r${i}`))}
        </div>
    );
}

const SHEET_CSS = `
body { margin: 0; background: #e9dfcf; }
#root, #app { display: block !important; min-height: 0 !important; }
.sheet { padding: 12px; font: 13px/1.3 Nunito, sans-serif; color: #3B2616; }
.sheet h1 { font: 700 18px Nunito, sans-serif; margin: 14px 0 8px; }
.sheet-board { padding: 6px 10px; border: 2px solid #5A3A22; border-radius: 10px; margin-bottom: 14px; }
.sheet-row h3 { margin: 6px 0 2px; font-size: 12px; font-weight: 800; }
.sheet-figs { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 4px 10px; }
.sheet-fig { margin: 0; text-align: center; }
.sheet-fig figcaption { font-size: 11px; font-weight: 700; background: rgba(255,253,248,0.75); border-radius: 4px; padding: 0 3px; display: inline-block; }
`;

export function CharacterSheet() {
    const [art, setArt] = useState<{ plate: string; floor: string; room: { url: string; w: number; h: number; x0: number; y0: number; pxPerM: number } } | null>(null);
    useEffect(() => {
        void (async () => {
            await loadKit();
            await document.fonts.ready;
            const size = { w: 120, h: 120 };
            const plateImg = await svgImage(kitSvg('plate', undefined, { w: 240, h: 240 }));
            const [kilim, doily] = await Promise.all([svgImage(kitSvg('kilim-tile', undefined, size)), svgImage(kitSvg('doily', undefined, size))]);
            const scale = 2;
            const house = paintHouse({ kilim, doily }, scale);
            const pxPerM = 48 * scale;
            // The living room: x 0–13 m, y 6–14 m. A floor tile from an empty 2 × 2 m patch near its right wall.
            const crop = (x: number, y: number, w: number, h: number) => {
                const c = document.createElement('canvas');
                c.width = w * pxPerM;
                c.height = h * pxPerM;
                c.getContext('2d')!.drawImage(house, x * pxPerM, y * pxPerM, w * pxPerM, h * pxPerM, 0, 0, c.width, c.height);
                return c.toDataURL();
            };
            setArt({
                plate: paintFoodPlate(plateImg, 240).toDataURL(),
                floor: crop(6.9, 6.2, 2, 2),
                room: { url: crop(0, 6, 13, 8), w: 13 * pxPerM, h: 8 * pxPerM, x0: 0, y0: 6, pxPerM },
            });
        })();
    }, []);
    if (!art) return <p>Loading…</p>;
    return (
        <div className="sheet">
            <style>{SHEET_CSS}</style>
            <h1>FR-36 characters — 3× ({REAL_PX_PER_M * 3} px per m)</h1>
            <Board pxPerM={REAL_PX_PER_M * 3} plate={art.plate} floor={art.floor} />
            <h1>Real size ({REAL_PX_PER_M} px per m, the 700×313 phone view) — in the living room</h1>
            <InRoom room={art.room} plate={art.plate} />
            <Board pxPerM={REAL_PX_PER_M} plate={art.plate} floor={art.floor} />
        </div>
    );
}
