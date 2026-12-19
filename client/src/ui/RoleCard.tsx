import { useEffect, useState } from 'react';
import { PLAYER_COLORS, initialOf, roleOf, type RoomState } from '@yjgh/shared';
import { t } from '../i18n/t';
import { KitArt } from './KitArt';
import { withNodes } from './withNodes';
import { KeyLegend } from './KeyLegend';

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
    const self = room.players.find((p) => p.id === me);
    const colour = self ? PLAYER_COLORS[self.colorIndex] : undefined;

    return (
        <div className={`panel role-card ${isHost ? 'host' : 'guest'}`}>
            {/* FR-31: the front-view drawing of your role; a Guest wears their own colour. */}
            {isHost
                ? <KitArt name="auntie" className="role-art" />
                : <KitArt name="guest" colour={colour} className="role-art" />}
            <p className="you-are">{t('role.youAre')}</p>
            <h1>{isHost ? t('role.host') : t('role.guest')}</h1>
            <p className="goal">
                {isHost
                    ? t('role.hostGoal')
                    : withNodes(t('role.guestGoalIcons'), {
                        coat: <KitArt name="coat" colour={colour} className="goal-icon" alt={t('role.coat')} />,
                        shoes: <KitArt name="shoes" colour={colour} className="goal-icon" alt={t('role.shoes')} />,
                    })}
            </p>

            {!isHost && host && (
                <p className="host-is">
                    <span className="dot host-dot" aria-hidden>
                        {initialOf(host.nickname)}
                    </span>
                    {t('role.hostIs', { name: host.nickname })}
                </p>
            )}

            <KeyLegend role={isHost ? 'host' : 'guest'} />

            {!isHost && <p className="warn-strip">{t('role.warnEyes')}</p>}
            <p className="hint">{t('role.startsIn', { s: left })}</p>
        </div>
    );
}
