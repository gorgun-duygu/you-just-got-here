import { REFUSAL_LIMIT } from '@yjgh/shared';
import { t } from '../i18n/t';
import { useTouchMode } from './touchMode';
import { KitArt } from './KitArt';
import { StickGlyph, TOUCH_GLYPH } from './TouchControls';

// The role's keys as one compact legend (role card, How to play): keycaps left, action + hint right.

/** One row of the key legend: keycaps on the left, the action and a small hint on the right. */
interface KeyRow { keys: string[]; times?: number; action: string; hint: string; note?: string }

export const GUEST_KEYS: KeyRow[] = [
    { keys: ['W', 'A', 'S', 'D'], action: 'role.keyMove', hint: 'role.keyMoveHint' },
    { keys: ['E'], action: 'role.keyUse', hint: 'role.keyUseHint' },
    { keys: ['Space'], times: 3, action: 'role.keyRefuse', hint: 'role.keyRefuseHint', note: 'role.refusalLimit' },
    { keys: ['F'], action: 'role.keyCompliment', hint: 'role.keyComplimentHint' },
];
export const HOST_KEYS: KeyRow[] = [
    { keys: ['W', 'A', 'S', 'D'], action: 'role.keyMove', hint: 'role.keyMoveHint' },
    { keys: ['Space'], action: 'role.keyPlate', hint: 'role.keyPlateHint' },
    { keys: ['Q'], action: 'role.keyTea', hint: 'role.keyTeaHint' },
    { keys: ['R'], action: 'role.keyStare', hint: 'role.keyStareHint' },
    { keys: ['F'], action: 'role.keyWatermelon', hint: 'role.keyWatermelonHint' },
];

/** FR-30, touch mode: the on-screen control in place of the keycaps. */
interface TouchRow { control: 'stick' | 'refuse' | keyof typeof TOUCH_GLYPH; action: string; hint: string; note?: string }

const GUEST_TOUCH: TouchRow[] = [
    { control: 'stick', action: 'role.keyMove', hint: 'role.touchMoveHint' },
    { control: 'use', action: 'role.keyUse', hint: 'role.touchUseHint' },
    { control: 'refuse', action: 'role.keyRefuse', hint: 'role.touchRefuseHint', note: 'role.refusalLimit' },
    { control: 'compliment', action: 'role.keyCompliment', hint: 'role.touchComplimentHint' },
];
const HOST_TOUCH: TouchRow[] = [
    { control: 'stick', action: 'role.keyMove', hint: 'role.touchMoveHint' },
    { control: 'plate', action: 'role.keyPlate', hint: 'role.touchPlateHint' },
    { control: 'tea', action: 'role.keyTea', hint: 'role.keyTeaHint' },
    { control: 'stare', action: 'role.keyStare', hint: 'role.keyStareHint' },
    { control: 'watermelon', action: 'role.keyWatermelon', hint: 'role.keyWatermelonHint' },
];

function TouchControlChip({ control }: { control: TouchRow['control'] }) {
    if (control === 'stick') return <StickGlyph />;
    if (control === 'refuse') return <span className="chip-refuse">{t('touch.noThanks')}</span>;
    const g = TOUCH_GLYPH[control];
    return <span className="chip-btn" aria-hidden>{g.icon ? <KitArt name={g.icon} /> : g.glyph}</span>;
}

export function KeyLegend({ role }: { role: 'host' | 'guest' }) {
    const touch = useTouchMode();
    if (touch) {
        return (
            <dl className="key-legend touch">
                {(role === 'host' ? HOST_TOUCH : GUEST_TOUCH).map((row) => (
                    <div className="key-row" key={row.action}>
                        <dt className="keycaps"><TouchControlChip control={row.control} /></dt>
                        <dd>
                            <span className="key-action">{t(row.action)}</span>
                            <span className="key-hint">{t(row.hint)}</span>
                            {/* The refusal limit, its number from the constant. */}
                            {row.note && <span className="key-note">{t(row.note, { n: REFUSAL_LIMIT })}</span>}
                        </dd>
                    </div>
                ))}
            </dl>
        );
    }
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
                        {row.note && <span className="key-note">{t(row.note, { n: REFUSAL_LIMIT })}</span>}
                    </dd>
                </div>
            ))}
        </dl>
    );
}
