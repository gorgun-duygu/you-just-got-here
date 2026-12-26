import { useEffect, useState, type FormEvent } from 'react';
import {
    MAX_PLAYERS,
    NICKNAME_MAX_LEN,
    KICK_WAIT_TICK_MS,
    PEEK_REPEAT_MS,
    inviteCode,
    type RoomPeekRes,
    ROOM_CODE_LENGTH,
    sanitizeNickname,
    type ErrorMsg,
    type JoinResult,
} from '@yjgh/shared';
import { createRoom, joinRoom, peekRoom } from '../net/socket';
import { newestTokenForRoom } from '../net/resume';
import { t } from '../i18n/t';
import { Credits } from './Credits';
import { HowToPlay } from './HowToPlay';
import { useSamsungDarkTip } from './samsungDark';
import { LanguagePicker } from './LanguagePicker';
import { kickMinutesLeft, lastKickedRoom } from '../net/kicked';


interface Props {
    error: ErrorMsg | null;
    connected: boolean;
    onResult: (res: JoinResult) => void;
}

/** Invite link (`/?room=ABCD`): read once, when Home first shows; the address is cleaned after joining. */
function useInvite(connected: boolean) {
    const [invite] = useState(() => inviteCode(window.location.search));
    const [peek, setPeek] = useState<RoomPeekRes | null>(null);
    useEffect(() => {
        if (!invite || !connected) return;
        let alive = true;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const ask = async () => {
            const res = await peekRoom(invite);
            if (!alive) return;
            setPeek(res);
            // Full or mid-round: ask again now and then, so Join turns on when a place frees up.
            if (res.status === 'full' || res.status === 'playing') timer = setTimeout(() => void ask(), PEEK_REPEAT_MS);
        };
        void ask();
        return () => {
            alive = false;
            clearTimeout(timer);
        };
    }, [invite, connected]);
    return { invite, peek };
}

/**
 * Kick: minutes until this browser may join the room typed in (or, with an empty field, the one it
 * was just removed from), ticking down while Home is open.
 */
function useKickWait(code: string): { code: string; minutes: number } {
    const [, tick] = useState(0);
    const shown = code.length === ROOM_CODE_LENGTH ? code : lastKickedRoom() ?? code;
    const minutes = kickMinutesLeft(shown);
    useEffect(() => {
        if (minutes <= 0) return;
        const id = setInterval(() => tick((n) => n + 1), KICK_WAIT_TICK_MS);
        return () => clearInterval(id);
    }, [minutes > 0]);
    return { code: shown, minutes };
}

export function Home({ error, connected, onResult }: Props) {
    const { invite, peek } = useInvite(connected);
    const [nickname, setNickname] = useState('');
    const [code, setCode] = useState(invite ?? '');
    // The invite's state only counts while the code field still holds the invite's code.
    const status = invite && code === invite ? peek?.status : undefined;
    const returning = status === 'returning';
    // Kick: this browser was removed from the room in the code field (any tab, any nickname).
    const kickWait = useKickWait(code);
    const blocked = status === 'full' || status === 'playing' || status === 'gone' || status === 'kicked' || kickWait.minutes > 0;

    // Welcome back: fill in the nickname this place belongs to (unless the player already typed one).
    useEffect(() => {
        if (peek?.status === 'returning' && peek.nickname) setNickname((n) => n || peek.nickname!);
    }, [peek]);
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

    const canJoin = canAct && code.length === ROOM_CODE_LENGTH && !blocked;
    const join = () => {
        if (!canJoin) return;
        // Coming back through the link: the saved token takes the place back, even if the name was edited.
        const token = returning ? newestTokenForRoom(code) : undefined;
        void run(() => (token ? joinRoom(code, nickname, token) : joinRoom(code, nickname)));
    };
    const onJoin = (e: FormEvent) => {
        e.preventDefault();
        join();
    };

    const note = kickWait.minutes > 0
        ? t('kick.blocked', { code: kickWait.code, minutes: kickWait.minutes })
        : invite && code === invite && status && status !== 'limited'
        ? status === 'returning'
            ? t('invite.returning', { name: peek?.nickname ?? nickname })
            : t(`invite.${status}`, { code: invite, max: MAX_PLAYERS })
        : null;

    // With an invite, Join comes first (and is the main button); Create room moves below it.
    const invited = Boolean(invite && code === invite);
    const createBtn = (
        <button className={invited ? 'button' : 'button primary'} disabled={!canAct} onClick={() => void run(() => createRoom(nickname))}>
            {t('home.create')}
        </button>
    );

    if (credits) return <Credits onClose={() => setCredits(false)} />;

    const links = (
        <>
            <LanguagePicker className="home-lang" />
            <div className="home-links">
                <button className="link-btn" onClick={() => setHowTo(true)}>{t('how.open')}</button>
                <button className="link-btn" onClick={() => setCredits(true)}>{t('home.credits')}</button>
            </div>
            {howTo && <HowToPlay onClose={() => setHowTo(false)} />}
        </>
    );


    const darkTip = useSamsungDarkTip();
    return (
        <div className="panel home">
            <h1>{t('app.title')}</h1>
            <p className="tagline">{t('home.tagline')}</p>
            {darkTip.show && (
                <p className="dark-tip" role="note">
                    {t('home.samsungDark')}
                    <button className="link-btn" aria-label={t('home.dismiss')} onClick={darkTip.dismiss}>✕</button>
                </p>
            )}
            {note && (
                <p className={`invite-note ${blocked ? 'blocked' : 'ok'}`} role="status">{note}</p>
            )}

            <label className="field">
                <span>{t('home.nickname')}</span>
                <input
                    value={nickname}
                    maxLength={NICKNAME_MAX_LEN}
                    placeholder={t('home.nicknamePlaceholder')}
                    autoFocus
                    enterKeyHint={invite ? 'go' : undefined}
                    onKeyDown={(e) => {
                        // With an invite, the keyboard's Go/Enter joins: nickname + one tap.
                        if (invite && e.key === 'Enter') join();
                    }}
                    onChange={(e) => setNickname(e.target.value)}
                />
            </label>

            {!invited && createBtn}
            {!invited && <p className="or">{t('home.or')}</p>}

            <form className="join-row" onSubmit={onJoin}>
                <input
                    className="code-input"
                    value={code}
                    maxLength={ROOM_CODE_LENGTH}
                    placeholder="ABCD"
                    aria-label={t('home.code')}
                    onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
                />
                <button className={invited ? 'button primary' : 'button'} type="submit" disabled={!canJoin}>
                    {returning ? t('invite.rejoin') : t('home.join')}
                </button>
            </form>

            {invited && <p className="or">{t('invite.orCreate')}</p>}
            {invited && createBtn}

            {!connected && <p className="hint">{t('conn.offline')}</p>}
            {error && !(error.code === 'KICKED' && kickWait.minutes > 0) && (
                <p className="error" role="alert">{t(`error.${error.code}`, { code: kickWait.code, minutes: kickWait.minutes })}</p>
            )}
            {links}
        </div>
    );
}
