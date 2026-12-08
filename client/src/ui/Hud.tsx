import { useEffect, useState } from 'react';
import {
    FULLNESS_MAX,
    HUD_REFRESH_MS,
    HUD_RING_PX,
    HUD_RING_STROKE_PX,
    HUD_TIMER_WARN_MS,
    PLATE_COOLDOWN_MS,
    TEA_COOLDOWN_MS,
    cooldownLeft,
    formatClock,
    majorityNeeded,
    type ItemKind,
    type Snapshot,
} from '@yjgh/shared';
import { session } from '../net/session';
import { t } from '../i18n/t';

// In-round HUD (FR-14). Pure rendering of the newest snapshot: no game rules here.

/** The newest snapshot, re-read every HUD_REFRESH_MS (the HUD doesn't need 60 fps). */
function useLatestSnapshot(): Snapshot | null {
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
    if (!snap) return null;
    const left = snap.endsAt - snap.t;
    const isHost = me === hostId;
    const mine = snap.avatars.find((a) => a.id === me);
    const has = (kind: ItemKind) => snap.items.some((i) => i.ownerId === me && i.kind === kind && i.carried);

    return (
        <>
            <div className="hud">
                <div className={`hud-timer${left < HUD_TIMER_WARN_MS ? ' warn' : ''}`}>{formatClock(left)}</div>
                <div className="hud-row">
                    {t('hud.escapes', { n: snap.escapes.count, need: majorityNeeded(snap.escapes.guestsAtStart) })}
                </div>
                {!isHost && !escapedMe && (
                    <>
                        <ItemRow label={t('hud.coat')} ok={has('coat')} />
                        <ItemRow label={t('hud.shoes')} ok={has('shoes')} />
                        <div className="hud-row">
                            <span>{t('hud.fullness')}</span>
                            <span className="pips">
                                {Array.from({ length: FULLNESS_MAX }, (_, i) => (
                                    <span key={i} className={`pip${i < (mine?.fullness ?? 0) ? ' full' : ''}`} />
                                ))}
                            </span>
                        </div>
                    </>
                )}
            </div>
            {isHost && (
                <div className="hud-abilities">
                    <Ability keyName="Space" label={t('hud.plate')}
                        {...cooldownOf(mine?.plateReadyAt, snap.t, PLATE_COOLDOWN_MS)} />
                    <Ability keyName="Q" label={t('hud.tea')}
                        {...cooldownOf(mine?.teaReadyAt, snap.t, TEA_COOLDOWN_MS)} />
                    {/* Built in a later block: shown so the Host knows it's coming. */}
                    <Ability keyName="R" label={t('hud.stare')} soon />
                </div>
            )}
        </>
    );
}

/** Ring fraction and whole seconds left for an ability that is ready again at `readyAt` (server ms). */
function cooldownOf(readyAt: number | undefined, now: number, total: number) {
    const at = readyAt ?? 0;
    return { left: cooldownLeft(at, now, total), secondsLeft: Math.ceil(Math.max(0, at - now) / 1000) };
}

function ItemRow({ label, ok }: { label: string; ok: boolean }) {
    return (
        <div className="hud-row">
            <span>{label}</span>
            <span className={ok ? 'tick' : 'cross'}>{ok ? '✓' : '✗'}</span>
        </div>
    );
}

interface AbilityProps {
    keyName: string;
    label: string;
    /** Cooldown still to wait, 1 → 0. */
    left?: number;
    secondsLeft?: number;
    soon?: boolean;
}

function Ability({ keyName, label, left = 0, secondsLeft = 0, soon = false }: AbilityProps) {
    const r = (HUD_RING_PX - HUD_RING_STROKE_PX) / 2;
    const c = 2 * Math.PI * r;
    return (
        <div className={`ability${soon ? ' soon' : ''}${left > 0 ? ' cooling' : ''}`}>
            <svg className="ring" width={HUD_RING_PX} height={HUD_RING_PX} viewBox={`0 0 ${HUD_RING_PX} ${HUD_RING_PX}`}>
                <circle className="ring-bg" cx={HUD_RING_PX / 2} cy={HUD_RING_PX / 2} r={r} strokeWidth={HUD_RING_STROKE_PX} />
                {left > 0 && (
                    <circle className="ring-fg" cx={HUD_RING_PX / 2} cy={HUD_RING_PX / 2} r={r} strokeWidth={HUD_RING_STROKE_PX}
                        strokeDasharray={`${left * c} ${c}`}
                        transform={`rotate(-90 ${HUD_RING_PX / 2} ${HUD_RING_PX / 2})`} />
                )}
                <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle">
                    {soon ? '' : left > 0 ? secondsLeft : keyName === 'Space' ? '␣' : keyName}
                </text>
            </svg>
            <span className="ability-key">{keyName}</span>
            <span className="ability-label">{soon ? t('hud.soon') : label}</span>
        </div>
    );
}
