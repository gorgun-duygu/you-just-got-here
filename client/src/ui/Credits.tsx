import { t } from '../i18n/t';
import { releaseValue } from '../legal/content';

// FR-28 / FR-31: every font, sound, drawing and library the game uses, with its licence.
const LICENCE_URL: Record<string, string> = {
    'SIL Open Font License 1.1': 'https://openfontlicense.org/open-font-license-official-text/',
    'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
    MIT: 'https://opensource.org/license/mit',
};

const ROWS: { what: string; who: string; licence: string }[] = [
    { what: 'credits.gluten', who: 'The Gluten Project Authors', licence: 'SIL Open Font License 1.1' },
    { what: 'credits.nunito', who: 'The Nunito Project Authors', licence: 'SIL Open Font License 1.1' },
    { what: 'credits.fontPackages', who: 'Fontsource (@fontsource/gluten, @fontsource/nunito)', licence: 'MIT' },
    { what: 'credits.sounds', who: 'Kenney (kenney.nl): Interface Sounds, Impact Sounds, RPG Audio', licence: 'CC0 1.0' },
    { what: 'credits.kettle', who: 'credits.synthList', licence: '—' },
    { what: 'credits.art', who: 'credits.made', licence: '—' },
    { what: 'credits.builtWith', who: 'Phaser 4, React, Socket.IO client, Vite', licence: 'MIT' },
    { what: 'credits.server', who: 'Node.js, Express, Socket.IO, cors, tsx', licence: 'MIT' },
    { what: 'credits.template', who: 'Phaser Studio: Phaser React TypeScript template', licence: 'MIT' },
];

/** The Credits page's body (shown in LegalPage). */
export function CreditsBody() {
    return (
        <>
            <dl className="credits-list">
                {ROWS.map((r) => (
                    <div key={r.what} className="credit-row">
                        <dt>{t(r.what)}</dt>
                        <dd>
                            {r.who.startsWith('credits.') ? t(r.who) : r.who}
                            {r.licence !== '—' && (
                                <a className="licence" href={LICENCE_URL[r.licence]} target="_blank" rel="noopener noreferrer">{r.licence}</a>
                            )}
                        </dd>
                    </div>
                ))}
                <div className="credit-row">
                    <dt>{t('credits.ai')}</dt>
                    <dd>{t('credits.aiLine', { name: releaseValue('NAME') })}</dd>
                </div>
            </dl>
            <p className="hint">{t('credits.note')}</p>
            {/* Written by every production build (client/vite/licenses.mjs), next to index.html. */}
            <p className="credits-licences"><a href="./licenses.txt" target="_blank" rel="noopener noreferrer">{t('credits.licences')}</a></p>
        </>
    );
}
