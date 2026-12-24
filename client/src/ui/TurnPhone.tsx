import { t } from '../i18n/t';

// FR-30: rounds are played in landscape. In portrait this covers the screen; the round, the
// connection and my place in it carry on underneath (the controls are hidden, so I stand still).
export function TurnPhone() {
    return (
        <div className="turn-phone" role="alertdialog" aria-labelledby="turn-title">
            <svg className="turn-art" viewBox="0 0 120 120" aria-hidden>
                <g className="turn-phone-shape">
                    <rect x="38" y="14" width="44" height="80" rx="9" />
                    <circle cx="60" cy="84" r="3.5" />
                </g>
                <path className="turn-arrow" d="M100 70a40 40 0 0 1-36 36" />
                <path className="turn-arrow-head" d="M70 98l-7 8 9 5" />
            </svg>
            <h1 id="turn-title">{t('phone.turn')}</h1>
            <p>{t('phone.turnHint')}</p>
        </div>
    );
}
