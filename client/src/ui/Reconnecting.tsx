import { useEffect, useState } from 'react';
import { HUD_REFRESH_MS } from '@yjgh/shared';
import { t } from '../i18n/t';

// FR-17 overlays. Socket.io does the retrying; these only show what is going on.

/** Whole seconds left until `until` (local ms), refreshed while it counts down. */
function useSecondsLeft(until: number): number {
    const [now, setNow] = useState(() => performance.now());
    useEffect(() => {
        const id = setInterval(() => setNow(performance.now()), HUD_REFRESH_MS);
        return () => clearInterval(id);
    }, []);
    return Math.max(0, Math.ceil((until - now) / 1000));
}

interface ReconnectingProps {
    /** When the connection dropped (local ms). */
    since: number;
    /** How long the server keeps our place (ms). */
    keepMs: number;
    /** The server let us go for being idle: a key press brings us back. */
    idle: boolean;
}

export function Reconnecting({ since, keepMs, idle }: ReconnectingProps) {
    const s = useSecondsLeft(since + keepMs);
    return (
        <div className="overlay" role="alertdialog" aria-live="assertive">
            <div className="panel">
                <h1>{t(idle ? 'conn.idleTitle' : 'conn.reconnecting')}</h1>
                <p className="hint">{t(idle ? 'conn.idleHint' : 'conn.reconnectingHint', { s })}</p>
            </div>
        </div>
    );
}

interface StillThereProps {
    /** When the server drops us (local ms). */
    until: number;
}

export function StillThere({ until }: StillThereProps) {
    const s = useSecondsLeft(until);
    return (
        <div className="overlay" role="alertdialog" aria-live="assertive">
            <div className="panel">
                <h1>{t('afk.title')}</h1>
                <p className="hint">{t('afk.hint', { s })}</p>
            </div>
        </div>
    );
}

interface IdleRoomProps {
    onHere: () => void;
}

/** The room is about to close for being idle: anyone's press keeps it open for everyone. */
export function IdleRoom({ onHere }: IdleRoomProps) {
    return (
        <div className="overlay" role="alertdialog" aria-live="assertive">
            <div className="panel">
                <h1>{t('idle.title')}</h1>
                <button className="button primary" onClick={onHere} autoFocus>{t('idle.here')}</button>
            </div>
        </div>
    );
}
