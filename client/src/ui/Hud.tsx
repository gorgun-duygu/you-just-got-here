import { useEffect, useState } from 'react';
import {
    FULLNESS_MAX,
    REFUSAL_LIMIT,
    HUD_REFRESH_MS,
    HUD_RING_PX,
    HUD_RING_STROKE_PX,
    HUD_TIMER_WARN_MS,
    PLATE_COOLDOWN_MS,
    STARE_COOLDOWN_MS,
    TEA_COOLDOWN_MS,
    COMPLIMENT_COOLDOWN_MS,
    COMPLIMENT_HOLD_MS,
    WATERMELON_EAT_MS,
    WATERMELON_LATE_MS,
    cooldownLeft,
    formatClock,
    majorityNeeded,
    type ItemKind,
    type Snapshot,
} from '@yjgh/shared';
import { session } from '../net/session';
import { t } from '../i18n/t';
import type { KitName } from '../art/kit';
import { KitArt } from './KitArt';
import { useTouchMode } from './touchMode';
import { TOUCH_GLYPH } from './TouchControls';

// In-round HUD (FR-14). Pure rendering of the newest snapshot: no game rules here.

/** The newest snapshot, re-read every HUD_REFRESH_MS (the HUD doesn't need 60 fps). */
export function useLatestSnapshot(): Snapshot | null {
    const [snap, setSnap] = useState<Snapshot | null>(() => session.snapshots.latest() ?? null);
    useEffect(() => {
        const id = setInterval(() => setSnap(session.snapshots.latest() ?? null), HUD_REFRESH_MS);
        return () => clearInterval(id);
    }, []);
    return snap;
}

interface HudProps {
    me: string;
    hostId: string;
    escapedMe: boolean;
}

export function Hud({ me, hostId, escapedMe }: HudProps) {
    const snap = useLatestSnapshot();
    // FR-30: in touch mode the on-screen buttons carry the ability rings instead.
    const touch = useTouchMode();
    if (!snap) return null;
    const left = snap.endsAt - snap.t;
    const isHost = me === hostId;
    const mine = snap.avatars.find((a) => a.id === me);
    const flattered = isHost && (mine?.flatteredUntil ?? 0) > snap.t;
    const has = (kind: ItemKind) => snap.items.some((i) => i.ownerId === me && i.kind === kind && i.carried);
    // FR-38: a slice still owed (and how far along eating it is); the banner just after the cut.
    const owes = !isHost && !escapedMe && mine?.owesSlice === true;
    const banner = owes && performance.now() < session.watermelonBannerUntil;

    return (
        <>
            {/* data-cam-avoid: on phones the follow camera keeps the house clear of this strip (FR-30). */}
            <div className="hud" data-cam-avoid="top">
                <div className={`hud-timer${left < HUD_TIMER_WARN_MS ? ' warn' : ''}`}>{formatClock(left)}</div>
                <div className="hud-row">
                    {t('hud.escapes', { n: snap.escapes.count, need: majorityNeeded(snap.escapes.guestsAtStart) })}
                </div>
                {!isHost && !escapedMe && (
                    <>
                        <ItemRow kind="coat" label={t('hud.coat')} ok={has('coat')} />
                        <ItemRow kind="shoes" label={t('hud.shoes')} ok={has('shoes')} />
                        {owes && (
                            // Eating fills the row's background (no extra width, so it never wraps or grows).
                            // Narrow phones: just the slice icon and ✗, like the coat and shoes.
                            <div className={`hud-row slice-owed${mine?.sliceHoldMs !== undefined ? ' eating' : ''}`}
                                style={mine?.sliceHoldMs !== undefined
                                    ? { ['--eat' as string]: `${Math.min(100, (mine.sliceHoldMs / WATERMELON_EAT_MS) * 100)}%` }
                                    : undefined}>
                                <KitArt name="watermelon" className="slice-icon" alt={t('hud.sliceOwed')} />
                                <span className="item-word slice-word">{t('hud.sliceOwed')}</span>
                                <span className="cross slice-cross" aria-hidden>✗</span>
                            </div>
                        )}
                        {/* Plates I may still refuse in a row (REFUSAL_LIMIT): one plate each, faded when used. */}
                        <div className={`hud-row refusals-left${(mine?.refusalsLeft ?? REFUSAL_LIMIT) === 0 ? ' none' : ''}`}
                            aria-label={t('hud.refusalsLeftAria', { n: mine?.refusalsLeft ?? REFUSAL_LIMIT })}>
                            <span className="item-word" aria-hidden>{t('hud.refusalsLeft')}</span>
                            <span className="refusal-pips" aria-hidden>
                                {Array.from({ length: REFUSAL_LIMIT }, (_, i) => (
                                    <KitArt key={i} name="plate" className={`refusal-pip${i < (mine?.refusalsLeft ?? REFUSAL_LIMIT) ? '' : ' used'}`} />
                                ))}
                            </span>
                        </div>
                        <div className="hud-row">
                            <span className="fullness-word">{t('hud.fullness')}</span>
                            <span className="pips">
                                {Array.from({ length: FULLNESS_MAX }, (_, i) => (
                                    <span key={i} className={`pip${i < (mine?.fullness ?? 0) ? ' full' : ''}`} />
                                ))}
                            </span>
                        </div>
                    </>
                )}
            </div>
            {flattered && <div className="hud-banner" role="status">{t('hud.flattered')}</div>}
            {/* FR-38: at the top, never over my avatar's refusal prompt or the "No, thank you!" button. */}
            {banner && <div className="hud-banner watermelon" role="status" data-cam-avoid="top">{t('hud.watermelonBanner')}</div>}
            {isHost && !touch && (
                <div className="hud-abilities">
                    <Ability keyName="Space" label={t('hud.plate')} blocked={flattered} icon="plate"
                        {...cooldownOf(mine?.plateReadyAt, snap.t, PLATE_COOLDOWN_MS)} />
                    <Ability keyName="Q" label={t('hud.tea')} blocked={flattered} icon="tea-glass"
                        {...cooldownOf(mine?.teaReadyAt, snap.t, TEA_COOLDOWN_MS)} />
                    <Ability keyName="R" label={t('hud.stare')} blocked={flattered} icon="eye"
                        {...cooldownOf(mine?.stareReadyAt, snap.t, STARE_COOLDOWN_MS)} />
                    <Ability keyName="F" label={t('hud.watermelon')} icon="watermelon" done={mine?.watermelonUsed === true}
                        blocked={flattered || left <= WATERMELON_LATE_MS} />
                </div>
            )}
            {!isHost && !escapedMe && !touch && (
                <div className="hud-abilities">
                    {mine?.complimentHoldMs !== undefined ? (
                        // Holding F: the ring fills up over the 1 s hold.
                        <Ability keyName="F" label={t('hud.compliment')} glyph={TOUCH_GLYPH.compliment.glyph}
                            fill={Math.min(1, mine.complimentHoldMs / COMPLIMENT_HOLD_MS)} />
                    ) : (
                        <Ability keyName="F" label={t('hud.compliment')} glyph={TOUCH_GLYPH.compliment.glyph}
                            {...cooldownOf(mine?.complimentReadyAt, snap.t, COMPLIMENT_COOLDOWN_MS)} />
                    )}
                </div>
            )}
        </>
    );
}

/** Ring fraction and whole seconds left for an ability that is ready again at `readyAt` (server ms). */
export function cooldownOf(readyAt: number | undefined, now: number, total: number) {
    const at = readyAt ?? 0;
    return { left: cooldownLeft(at, now, total), secondsLeft: Math.ceil(Math.max(0, at - now) / 1000) };
}

/** On narrow phones the word gives way to a small coat or shoes icon, so the HUD fits on one line. */
function ItemRow({ kind, label, ok }: { kind: ItemKind; label: string; ok: boolean }) {
    return (
        <div className="hud-row">
            <span className="item-word">{label}</span>
            <KitArt name={kind} className="item-icon" alt={label} />
            <span className={ok ? 'tick' : 'cross'}>{ok ? '✓' : '✗'}</span>
        </div>
    );
}

export interface AbilityProps {
    keyName: string;
    label: string;
    /** Cooldown still to wait, 1 → 0. */
    left?: number;
    secondsLeft?: number;
    /** A hold in progress, 0 → 1 (drawn filling up instead of a cooldown). */
    fill?: number;
    /** FR-38: used up for this round (the watermelon): a ✓ instead of the icon, greyed out. */
    done?: boolean;
    /** Can't be used right now for another reason (the Host is Flattered). */
    blocked?: boolean;
    /** Art kit icon shown in the ring while the ability is ready (FR-31). */
    icon?: KitName;
    /** A text symbol in the ring while ready, when there is no kit icon (the compliment's ♥, as on touch). */
    glyph?: string;
}

export function Ability({ keyName, label, left = 0, secondsLeft = 0, fill, blocked = false, icon, glyph, done = false }: AbilityProps) {
    const r = (HUD_RING_PX - HUD_RING_STROKE_PX) / 2;
    const c = 2 * Math.PI * r;
    const showIcon = icon !== undefined && left <= 0 && fill === undefined && !done;
    return (
        <div className={`ability${left > 0 || blocked || done ? ' cooling' : ''}${fill !== undefined ? ' filling' : ''}${done ? ' used' : ''}`}>
            <span className="ring-wrap">
            <svg className="ring" width={HUD_RING_PX} height={HUD_RING_PX} viewBox={`0 0 ${HUD_RING_PX} ${HUD_RING_PX}`}>
                <circle className="ring-bg" cx={HUD_RING_PX / 2} cy={HUD_RING_PX / 2} r={r} strokeWidth={HUD_RING_STROKE_PX} />
                {(left > 0 || fill !== undefined) && (
                    <circle className="ring-fg" cx={HUD_RING_PX / 2} cy={HUD_RING_PX / 2} r={r} strokeWidth={HUD_RING_STROKE_PX}
                        strokeDasharray={`${(fill ?? left) * c} ${c}`}
                        transform={`rotate(-90 ${HUD_RING_PX / 2} ${HUD_RING_PX / 2})`} />
                )}
                <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className={glyph && left <= 0 ? 'glyph' : undefined}>
                    {/* The key itself is written once, under the ring. */}
                    {done ? '✓' : showIcon ? '' : left > 0 ? secondsLeft : glyph ?? (keyName === 'Space' ? '␣' : keyName)}
                </text>
            </svg>
            {showIcon && <KitArt name={icon} className="ring-icon" />}
            </span>
            <span className="ability-key">{keyName}</span>
            <span className="ability-label">{label}</span>
        </div>
    );
}
