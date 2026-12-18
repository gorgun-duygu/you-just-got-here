import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { PLAYER_COLORS, initialOf, roleOf, type RoomState } from '@yjgh/shared';
import { t } from '../i18n/t';
import { KitArt } from './KitArt';

interface Props {
    room: RoomState;
    me: string;
    hostId: string;
    countdownMs: number;
}

/** One row of the key legend: keycaps on the left, the action and a small hint on the right. */
interface KeyRow { keys: string[]; times?: number; action: string; hint: string }

const GUEST_KEYS: KeyRow[] = [
    { keys: ['W', 'A', 'S', 'D'], action: 'role.keyMove', hint: 'role.keyMoveHint' },
    { keys: ['E'], action: 'role.keyUse', hint: 'role.keyUseHint' },
    { keys: ['Space'], times: 3, action: 'role.keyRefuse', hint: 'role.keyRefuseHint' },
    { keys: ['F'], action: 'role.keyCompliment', hint: 'role.keyComplimentHint' },
];
const HOST_KEYS: KeyRow[] = [
    { keys: ['W', 'A', 'S', 'D'], action: 'role.keyMove', hint: 'role.keyMoveHint' },
    { keys: ['Space'], action: 'role.keyPlate', hint: 'role.keyPlateHint' },
    { keys: ['Q'], action: 'role.keyTea', hint: 'role.keyTeaHint' },
    { keys: ['R'], action: 'role.keyStare', hint: 'role.keyStareHint' },
];

/** Fills `{name}` slots in a string with React nodes (the goal line's coat and shoes icons). */
function withNodes(template: string, nodes: Record<string, ReactNode>): ReactNode[] {
    return template.split(/(\{\w+\})/).map((part, i) => {
        const slot = /^\{(\w+)\}$/.exec(part)?.[1];
        return <Fragment key={i}>{slot !== undefined && slot in nodes ? nodes[slot] : part}</Fragment>;
    });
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

            <dl className="key-legend">
                {(isHost ? HOST_KEYS : GUEST_KEYS).map((row) => (
                    <div className="key-row" key={row.action}>
                        <dt className="keycaps">
                            {row.keys.map((k) => <kbd key={k} className={k.length > 1 ? 'wide' : undefined}>{k}</kbd>)}
                            {row.times && <span className="times">×{row.times}</span>}
                        </dt>
                        <dd>
                            <span className="key-action">{t(row.action)}</span>
                            <span className="key-hint">{t(row.hint)}</span>
                        </dd>
                    </div>
                ))}
            </dl>

            {!isHost && <p className="warn-strip">{t('role.warnEyes')}</p>}
            <p className="hint">{t('role.startsIn', { s: left })}</p>
        </div>
    );
}
