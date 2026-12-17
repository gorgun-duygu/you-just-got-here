import { useEffect, useState } from 'react';
import { PLAYER_COLORS, initialOf, roleOf, type RoomState } from '@yjgh/shared';
import { t } from '../i18n/t';

interface Props {
    room: RoomState;
    me: string;
    hostId: string;
    countdownMs: number;
}

/**
 * FR-04 role card, shown during the countdown. Purely visual: the server decides
 * when the round starts (phase → playing), the local timer only shows 3-2-1.
 */
export function RoleCard({ room, me, hostId, countdownMs }: Props) {
    const [left, setLeft] = useState(Math.ceil(countdownMs / 1000));

    useEffect(() => {
        const end = performance.now() + countdownMs;
        const id = setInterval(() => {
            setLeft(Math.max(0, Math.ceil((end - performance.now()) / 1000)));
        }, 100);
        return () => clearInterval(id);
    }, [countdownMs]);

    const isHost = roleOf(me, hostId) === 'host';
    const host = room.players.find((p) => p.id === hostId);

    return (
        <div className={`panel role-card ${isHost ? 'host' : 'guest'}`}>
            <p className="you-are">{t('role.youAre')}</p>
            <h1>{isHost ? t('role.host') : t('role.guest')}</h1>
            <p className="goal">{isHost ? t('role.hostGoal') : t('role.guestGoal')}</p>

            {!isHost && host && (
                <p className="host-is">
                    <span className="dot" style={{ background: PLAYER_COLORS[host.colorIndex] }} aria-hidden>
                        {initialOf(host.nickname)}
                    </span>
                    {t('role.hostIs', { name: host.nickname })}
                </p>
            )}

            {/* Ability keys are added here as they are built (Day 2–3). */}
            <p className="controls">{t('role.controlsMove')}</p>
            <p className="controls">{isHost ? t('role.controlsPlate') : t('role.controlsUse')}</p>
            <p className="controls">{isHost ? t('role.controlsTea') : t('role.controlsRefuse')}</p>
            <p className="controls">{isHost ? t('role.controlsStare') : t('role.controlsStareGuest')}</p>
            {!isHost && <p className="controls">{t('role.controlsCompliment')}</p>}
            <p className="hint">{t('role.startsIn', { s: left })}</p>
        </div>
    );
}
