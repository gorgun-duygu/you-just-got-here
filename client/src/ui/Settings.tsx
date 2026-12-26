import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { getSettings, setSetting, subscribeSettings } from '../settings';
import { t } from '../i18n/t';
import { useTouchMode } from './touchMode';
import { LanguagePicker } from './LanguagePicker';

// FR-28: a small ⚙ popover with the local sound and camera-shake switches (saved in this browser only).
/** `inline`: sits in the play screen's right column instead of fixed at the top-right of the page. */
/** `before`: another round button at the start of the row (the phone lobby's ☰, FR-37). */
export function SettingsButton({ inline = false, before }: { inline?: boolean; before?: ReactNode }) {
    const [open, setOpen] = useState(false);
    const settings = useSyncExternalStore(subscribeSettings, getSettings);
    return (
        <div className={inline ? 'settings inline' : 'settings'}>
            <div className="settings-row" data-cam-avoid="top">
            {before}
            <FullscreenButton />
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
            </div>
            {open && (
                <div className="panel settings-pop" role="dialog" aria-label={t('settings.title')}>
                    <h2>{t('settings.title')}</h2>
                    <LanguagePicker />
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

/** The element in fullscreen, with the WebKit prefix iPad Safari still uses. */
type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitFullscreenEnabled?: boolean; webkitExitFullscreen?: () => void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };
const fsDoc = document as FsDoc;
const fsSupported = (): boolean => Boolean(document.fullscreenEnabled || fsDoc.webkitFullscreenEnabled);
const fsActive = (): boolean => Boolean(document.fullscreenElement ?? fsDoc.webkitFullscreenElement);
function subscribeFs(l: () => void): () => void {
    document.addEventListener('fullscreenchange', l);
    document.addEventListener('webkitfullscreenchange', l);
    return () => {
        document.removeEventListener('fullscreenchange', l);
        document.removeEventListener('webkitfullscreenchange', l);
    };
}

/**
 * FR-30: full screen on phones, where the browser allows it (iPhone Safari doesn't: no button
 * there). Leaving full screen is only a resize: the round and the connection carry on.
 */
function FullscreenButton() {
    const touch = useTouchMode();
    const active = useSyncExternalStore(subscribeFs, fsActive);
    if (!touch || !fsSupported()) return null;
    const toggle = () => {
        if (fsActive()) {
            if (document.exitFullscreen) void document.exitFullscreen().catch(() => {});
            else fsDoc.webkitExitFullscreen?.();
            return;
        }
        const el = document.documentElement as FsEl;
        if (el.requestFullscreen) void el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
        else el.webkitRequestFullscreen?.();
    };
    const label = t(active ? 'touch.exitFullscreen' : 'touch.fullscreen');
    return (
        <button className="settings-btn" aria-label={label} title={label} aria-pressed={active} onClick={toggle}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                {active
                    ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
                    : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
            </svg>
        </button>
    );
}
