import { t } from '../i18n/t';

// FR-28 / FR-31: every font, sound and drawing the game uses, with its licence.
const ROWS: { what: string; who: string; licence: string }[] = [
    { what: 'credits.gluten', who: 'The Gluten Project Authors (self-hosted via @fontsource)', licence: 'SIL Open Font License 1.1' },
    { what: 'credits.nunito', who: 'The Nunito Project Authors (self-hosted via @fontsource)', licence: 'SIL Open Font License 1.1' },
    { what: 'credits.sounds', who: 'Kenney (kenney.nl): Interface Sounds, Impact Sounds, RPG Audio', licence: 'CC0 1.0' },
    { what: 'credits.kettle', who: 'credits.made', licence: '—' },
    { what: 'credits.art', who: 'credits.made', licence: '—' },
    { what: 'credits.builtWith', who: 'Phaser, React, Vite, Socket.IO, Express', licence: 'MIT' },
    { what: 'credits.template', who: 'Phaser Studio: Phaser React TypeScript template', licence: 'MIT' },
];

export function Credits({ onClose }: { onClose: () => void }) {
    return (
        <div className="panel credits">
            <h1>{t('credits.title')}</h1>
            <dl>
                {ROWS.map((r) => (
                    <div key={r.what} className="credit-row">
                        <dt>{t(r.what)}</dt>
                        <dd>
                            {r.who.startsWith('credits.') ? t(r.who) : r.who}
                            {r.licence !== '—' && <span className="licence">{r.licence}</span>}
                        </dd>
                    </div>
                ))}
            </dl>
            <p className="hint">{t('credits.note')}</p>
            <button className="button" onClick={onClose}>{t('credits.back')}</button>
        </div>
    );
}
