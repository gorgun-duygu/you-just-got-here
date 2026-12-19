import { useState, useSyncExternalStore } from 'react';
import { getSettings, setSetting, subscribeSettings } from '../settings';
import { t } from '../i18n/t';

// FR-28: a small ⚙ popover with the local sound and camera-shake switches (saved in this browser only).
/** `inline`: sits in the play screen's right column instead of fixed at the top-right of the page. */
export function SettingsButton({ inline = false }: { inline?: boolean }) {
    const [open, setOpen] = useState(false);
    const settings = useSyncExternalStore(subscribeSettings, getSettings);
    return (
        <div className={inline ? 'settings inline' : 'settings'}>
            <button
                className="settings-btn"
                aria-label={t('settings.title')}
                aria-expanded={open}
                title={t('settings.title')}
                onClick={() => setOpen((o) => !o)}
            >
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
                    <path fill="currentColor" d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)" />
                </svg>
            </button>
            {open && (
                <div className="panel settings-pop" role="dialog" aria-label={t('settings.title')}>
                    <h2>{t('settings.title')}</h2>
                    <label className="toggle">
                        <input type="checkbox" checked={settings.sound} onChange={(e) => setSetting('sound', e.target.checked)} />
                        <span>{t('settings.sound')}</span>
                    </label>
                    <label className="toggle">
                        <input type="checkbox" checked={settings.shake} onChange={(e) => setSetting('shake', e.target.checked)} />
                        <span>{t('settings.shake')}</span>
                    </label>
                    <p className="hint">{t('settings.local')}</p>
                </div>
            )}
        </div>
    );
}
