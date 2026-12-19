import { useState, type FormEvent } from 'react';
import {
    NICKNAME_MAX_LEN,
    ROOM_CODE_LENGTH,
    sanitizeNickname,
    type ErrorMsg,
    type JoinResult,
} from '@yjgh/shared';
import { createRoom, joinRoom } from '../net/socket';
import { t } from '../i18n/t';
import { Credits } from './Credits';
import { HowToPlay } from './HowToPlay';
import { KitArt } from './KitArt';
import { isTouchOnly } from './device';

interface Props {
    error: ErrorMsg | null;
    connected: boolean;
    onResult: (res: JoinResult) => void;
}

export function Home({ error, connected, onResult }: Props) {
    const [nickname, setNickname] = useState('');
    const [code, setCode] = useState('');
    const [busy, setBusy] = useState(false);
    const [credits, setCredits] = useState(false);
    const [howTo, setHowTo] = useState(false);

    // Same rule as the server, so the buttons only enable for a name it will accept.
    const validNick = sanitizeNickname(nickname) !== null;
    const canAct = connected && validNick && !busy;

    const run = async (action: () => Promise<JoinResult>) => {
        setBusy(true);
        onResult(await action());
        setBusy(false);
    };

    const onJoin = (e: FormEvent) => {
        e.preventDefault();
        if (canAct && code.length === ROOM_CODE_LENGTH) void run(() => joinRoom(code, nickname));
    };

    if (credits) return <Credits onClose={() => setCredits(false)} />;

    const links = (
        <>
            <div className="home-links">
                <button className="link-btn" onClick={() => setHowTo(true)}>{t('how.open')}</button>
                <button className="link-btn" onClick={() => setCredits(true)}>{t('home.credits')}</button>
            </div>
            {howTo && <HowToPlay onClose={() => setHowTo(false)} />}
        </>
    );

    // FR-29: no Create/Join on touch-only devices (no touch controls yet).
    if (isTouchOnly()) {
        return (
            <div className="panel home touch-only">
                <h1>{t('app.title')}</h1>
                <KitArt name="auntie" className="role-art" />
                <p className="goal">{t('home.touchOnly')}</p>
                {links}
            </div>
        );
    }

    return (
        <div className="panel home">
            <h1>{t('app.title')}</h1>
            <p className="tagline">{t('home.tagline')}</p>

            <label className="field">
                <span>{t('home.nickname')}</span>
                <input
                    value={nickname}
                    maxLength={NICKNAME_MAX_LEN}
                    placeholder={t('home.nicknamePlaceholder')}
                    autoFocus
                    onChange={(e) => setNickname(e.target.value)}
                />
            </label>

            <button className="button primary" disabled={!canAct} onClick={() => void run(() => createRoom(nickname))}>
                {t('home.create')}
            </button>

            <p className="or">{t('home.or')}</p>

            <form className="join-row" onSubmit={onJoin}>
                <input
                    className="code-input"
                    value={code}
                    maxLength={ROOM_CODE_LENGTH}
                    placeholder="ABCD"
                    aria-label={t('home.code')}
                    onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
                />
                <button className="button" type="submit" disabled={!canAct || code.length !== ROOM_CODE_LENGTH}>
                    {t('home.join')}
                </button>
            </form>

            {!connected && <p className="hint">{t('conn.offline')}</p>}
            {error && <p className="error" role="alert">{t(`error.${error.code}`)}</p>}
            {links}
        </div>
    );
}
