import { t } from '../i18n/t';

// The role's keys as one compact legend (role card, How to play): keycaps left, action + hint right.

/** One row of the key legend: keycaps on the left, the action and a small hint on the right. */
interface KeyRow { keys: string[]; times?: number; action: string; hint: string }

export const GUEST_KEYS: KeyRow[] = [
    { keys: ['W', 'A', 'S', 'D'], action: 'role.keyMove', hint: 'role.keyMoveHint' },
    { keys: ['E'], action: 'role.keyUse', hint: 'role.keyUseHint' },
    { keys: ['Space'], times: 3, action: 'role.keyRefuse', hint: 'role.keyRefuseHint' },
    { keys: ['F'], action: 'role.keyCompliment', hint: 'role.keyComplimentHint' },
];
export const HOST_KEYS: KeyRow[] = [
    { keys: ['W', 'A', 'S', 'D'], action: 'role.keyMove', hint: 'role.keyMoveHint' },
    { keys: ['Space'], action: 'role.keyPlate', hint: 'role.keyPlateHint' },
    { keys: ['Q'], action: 'role.keyTea', hint: 'role.keyTeaHint' },
    { keys: ['R'], action: 'role.keyStare', hint: 'role.keyStareHint' },
];

export function KeyLegend({ role }: { role: 'host' | 'guest' }) {
    return (
        <dl className="key-legend">
            {(role === 'host' ? HOST_KEYS : GUEST_KEYS).map((row) => (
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
    );
}
