import { LANGUAGES } from '@yjgh/shared';
import { setLanguage, t, useLanguage } from '../i18n/t';

/**
 * FR-21: English | Türkçe. Each name is written in its own language; the choice applies at once
 * and is kept in this browser only. On Home and in ⚙ Settings.
 */
export function LanguagePicker({ className = '' }: { className?: string }) {
    const lang = useLanguage();
    return (
        <div className={`lang-picker ${className}`.trim()} role="group" aria-label={t('settings.language')}>
            {LANGUAGES.map((l) => (
                <button key={l} type="button" lang={l} className={l === lang ? 'lang-btn on' : 'lang-btn'}
                    aria-pressed={l === lang} onClick={() => setLanguage(l)}>
                    {t(`lang.${l}`)}
                </button>
            ))}
        </div>
    );
}
