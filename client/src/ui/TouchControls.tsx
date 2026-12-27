import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import {
    ACTION,
    COMPLIMENT_COOLDOWN_MS,
    COMPLIMENT_HOLD_MS,
    holdRing,
    PLATE_COOLDOWN_MS,
    STARE_COOLDOWN_MS,
    TEA_COOLDOWN_MS,
    TOUCH,
    WATERMELON_LATE_MS,
} from '@yjgh/shared';
import { clearTouchInput, spacePress, touchInput } from '../net/touchInput';
import { t } from '../i18n/t';
import { Ability, cooldownOf, useLatestSnapshot, type AbilityProps } from './Hud';
import type { KitName } from '../art/kit';

// FR-30: on-screen controls for touch mode. A joystick for the left thumb and buttons for the
// right one; each control follows its own finger (pointer capture per pointerId), so walking and
// pressing work at the same time. They only fill touchInput / call spacePress(): the Game scene
// sends that through the same input message as the keyboard. No rules here.

/** What each on-screen button shows: an art-kit icon, or a short glyph. Shared with the touch legend. */
export const TOUCH_GLYPH: Record<'use' | 'compliment' | 'plate' | 'tea' | 'stare' | 'watermelon', { icon?: KitName; glyph?: string }> = {
    use: { icon: 'coat' },
    compliment: { glyph: '♥' },
    plate: { icon: 'plate' },
    tea: { icon: 'tea-glass' },
    stare: { icon: 'eye' },
    watermelon: { icon: 'watermelon' },
};

/** A drawn joystick (base + knob), for the touch legend. */
export function StickGlyph() {
    return <span className="stick-glyph" aria-hidden><span /></span>;
}

export function TouchControls({ me, hostId }: { me: string; hostId: string }) {
    // Let go of everything when the controls go away (round over, escaped, phone turned).
    useEffect(() => () => clearTouchInput(), []);
    return (
        <>
            <Joystick />
            <Buttons me={me} hostId={hostId} />
        </>
    );
}

// ---- Joystick ----------------------------------------------------------------------------------

/**
 * A floating stick: it starts wherever the thumb lands on the left side of the screen. Direction
 * only: inside the dead zone it sends nothing, outside it always a vector of length 1.
 */
export function Joystick() {
    const [stick, setStick] = useState<{ id: number; ox: number; oy: number; kx: number; ky: number } | null>(null);
    const area = useRef<HTMLDivElement>(null);

    const move = (ox: number, oy: number, x: number, y: number) => {
        const dx = x - ox, dy = y - oy;
        const len = Math.hypot(dx, dy);
        const k = len > TOUCH.stickRadiusPx ? TOUCH.stickRadiusPx / len : 1;
        if (len < TOUCH.stickRadiusPx * TOUCH.stickDeadZone) {
            touchInput.moveX = 0;
            touchInput.moveY = 0;
        } else {
            touchInput.moveX = dx / len;
            touchInput.moveY = dy / len;
        }
        return { kx: dx * k, ky: dy * k };
    };

    const down = (e: RPointerEvent<HTMLDivElement>) => {
        if (stick) return; // one thumb steers
        e.currentTarget.setPointerCapture(e.pointerId);
        const r = area.current!.getBoundingClientRect();
        const ox = e.clientX - r.left, oy = e.clientY - r.top;
        setStick({ id: e.pointerId, ox, oy, kx: 0, ky: 0 });
        touchInput.moveX = 0;
        touchInput.moveY = 0;
    };
    const drag = (e: RPointerEvent<HTMLDivElement>) => {
        if (!stick || e.pointerId !== stick.id) return;
        const r = area.current!.getBoundingClientRect();
        setStick({ ...stick, ...move(stick.ox, stick.oy, e.clientX - r.left, e.clientY - r.top) });
    };
    const up = (e: RPointerEvent<HTMLDivElement>) => {
        if (!stick || e.pointerId !== stick.id) return;
        setStick(null);
        touchInput.moveX = 0;
        touchInput.moveY = 0;
    };

    return (
        <>
            {/* Where the stick rests: the follow camera keeps the house clear of it. */}
            <div className="touch-stick-rest" data-cam-avoid="left">
                {!stick && <span className="stick-base"><span className="stick-knob" /></span>}
            </div>
            <div ref={area} className="touch-stick-area"
                onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
                {stick && (
                    <span className="stick-base active" style={{ left: stick.ox, top: stick.oy }}>
                        <span className="stick-knob" style={{ transform: `translate(${stick.kx}px, ${stick.ky}px)` }} />
                    </span>
                )}
            </div>
        </>
    );
}

// ---- Buttons -----------------------------------------------------------------------------------

function Buttons({ me, hostId }: { me: string; hostId: string }) {
    const snap = useLatestSnapshot();
    const isHost = me === hostId;
    const mine = snap?.avatars.find((a) => a.id === me);
    const now = snap?.t ?? 0;
    const flattered = isHost && (mine?.flatteredUntil ?? 0) > now;
    const late = snap !== null && snap.endsAt - now <= WATERMELON_LATE_MS;
    const offered = !isHost && mine?.anim === 'offered';
    const useRing = holdRing(mine);

    // While a plate is held out to me I can't move or use anything else: one big button instead.
    let content: ReactNode;
    if (isHost) {
        content = (
            <>
                <TapButton className="b-main" label={t('touch.plate')} glyph="plate" blocked={flattered}
                    ring={cooldownOf(mine?.plateReadyAt, now, PLATE_COOLDOWN_MS)} />
                <HoldButton className="b-top" bit={ACTION.tea} label={t('touch.tea')} glyph="tea" blocked={flattered}
                    ring={cooldownOf(mine?.teaReadyAt, now, TEA_COOLDOWN_MS)} />
                <HoldButton className="b-left" bit={ACTION.stare} label={t('touch.stare')} glyph="stare" blocked={flattered}
                    ring={cooldownOf(mine?.stareReadyAt, now, STARE_COOLDOWN_MS)} />
                {/* FR-38: smaller, in the corner farthest from Plate, so a slip on Plate never wastes it. */}
                <HoldButton className="b-corner" bit={ACTION.watermelon} label={t('touch.watermelon')} glyph="watermelon"
                    blocked={flattered || late} done={mine?.watermelonUsed === true} ring={{}} />
            </>
        );
    } else if (offered && mine?.forced) {
        // A forced plate (REFUSAL_LIMIT used up): no refuse button, just what's going on.
        content = <div className="touch-refuse forced" role="status">{t('prompt.forced')}</div>;
    } else if (offered) {
        content = (
            <button className="touch-refuse" onPointerDown={(e) => { e.preventDefault(); spacePress(); }}>
                {t('touch.noThanks')}
            </button>
        );
    } else {
        content = (
            <>
                {/* FR-07 / FR-38: the ring fills while my goodbye or my slice runs (the same ring as over my head). */}
                <HoldButton className="b-main" bit={ACTION.use} label={t('touch.use')} glyph="use"
                    ring={useRing ? { fill: useRing.fill } : {}} />
                <HoldButton className="b-left" bit={ACTION.compliment} label={t('touch.compliment')} glyph="compliment"
                    ring={mine?.complimentHoldMs !== undefined
                        ? { fill: Math.min(1, mine.complimentHoldMs / COMPLIMENT_HOLD_MS) }
                        : cooldownOf(mine?.complimentReadyAt, now, COMPLIMENT_COOLDOWN_MS)} />
            </>
        );
    }
    // Fixed size whatever is inside, so the camera insets don't jump when the big button shows.
    return <div className={`touch-buttons${isHost ? ' host' : ' guest'}`} data-cam-avoid="right">{content}</div>;
}

interface ButtonProps {
    className: string;
    label: string;
    glyph: keyof typeof TOUCH_GLYPH;
    ring: Pick<AbilityProps, 'left' | 'secondsLeft' | 'fill'>;
    blocked?: boolean;
    done?: boolean;
}

function ButtonFace({ label, glyph, ring, blocked, done }: Omit<ButtonProps, 'className'>) {
    const g = TOUCH_GLYPH[glyph];
    return <Ability keyName={g.glyph ?? ''} label={label} icon={g.icon} blocked={blocked} done={done} {...ring} />;
}

/** A held button: its ACTION bit is on while this finger stays down. */
function HoldButton({ bit, className, ...face }: ButtonProps & { bit: number }) {
    const [held, setHeld] = useState(false);
    const press = (e: RPointerEvent<HTMLButtonElement>) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        touchInput.actions |= bit;
        setHeld(true);
    };
    const release = () => {
        touchInput.actions &= ~bit;
        setHeld(false);
    };
    useEffect(() => () => { touchInput.actions &= ~bit; }, [bit]);
    return (
        <button className={`touch-btn ${className}${held ? ' held' : ''}`} aria-label={face.label}
            onPointerDown={press} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
            <ButtonFace {...face} />
        </button>
    );
}

/** A tapped button: each touch is one Space press (the Host's plate). */
function TapButton({ className, ...face }: ButtonProps) {
    const [held, setHeld] = useState(false);
    return (
        <button className={`touch-btn ${className}${held ? ' held' : ''}`} aria-label={face.label}
            onPointerDown={(e) => { e.preventDefault(); setHeld(true); spacePress(); }}
            onPointerUp={() => setHeld(false)} onPointerCancel={() => setHeld(false)} onPointerLeave={() => setHeld(false)}>
            <ButtonFace {...face} />
        </button>
    );
}
