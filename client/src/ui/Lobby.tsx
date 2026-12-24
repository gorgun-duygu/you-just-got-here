import { useState } from 'react';
import {
    MAX_PLAYERS,
    MIN_PLAYERS,
    RECOMMENDED_PLAYERS,
    PLAYER_COLORS,
    canStart,
    initialOf,
    type ErrorMsg,
    type RoomState,
} from '@yjgh/shared';
import { setReady, startRound } from '../net/socket';
import { inviteUrl } from '../net/invite';
import { isTouchMode } from './touchMode';
import { t } from '../i18n/t';
import { PlayerVoice, SelfMic } from './Voice';
import { HowToPlay } from './HowToPlay';

interface Props {
    room: RoomState;
    me: string;
    error: ErrorMsg | null;
    onLeave: () => void;
}

export function Lobby({ room, me, error, onLeave }: Props) {
    const [copied, setCopied] = useState(false);
    const [linkCopied, setLinkCopied] = useState(false);
    /** Shown only if the clipboard is blocked: the link in a field, selected, to copy by hand. */
    const [linkShown, setLinkShown] = useState(false);
    const [howTo, setHowTo] = useState(false);

    const self = room.players.find((p) => p.id === me);
    const isCreator = room.creatorId === me;
    const creator = room.players.find((p) => p.id === room.creatorId);

    // Mirrors the server rule only to show the hint; the server still decides.
    const check = canStart(room.players, room.creatorId, room.minPlayers);
    const hint = check.ok
        ? null
        : check.reason === 'notReady'
            ? t('lobby.waitingReady')
            : t('lobby.needPlayers', { min: room.minPlayers, guests: Math.max(room.minPlayers - 1, 0) });

    const copyCode = async () => {
        try {
            await navigator.clipboard.writeText(room.code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            // Clipboard can be blocked (e.g. insecure context); the code is still on screen.
        }
    };

    // Phones: the system share menu (WhatsApp, Messages…). Desktop: copy the full link.
    const shareLink = async () => {
        const url = inviteUrl(room.code);
        if (isTouchMode() && typeof navigator.share === 'function') {
            try {
                await navigator.share({ title: t('share.title'), text: t('share.text', { code: room.code }), url });
                return;
            } catch (e) {
                if ((e as Error)?.name === 'AbortError') return; // the player closed the menu
                // share failed for another reason: fall back to copying
            }
        }
        try {
            await navigator.clipboard.writeText(url);
            setLinkCopied(true);
            setTimeout(() => setLinkCopied(false), 2000);
        } catch {
            setLinkShown(true);
        }
    };

    return (
        <div className="panel lobby">
            <div className="room-code">
                <span className="label">{t('lobby.roomCode')}</span>
                <span className="code" aria-label={t('lobby.roomCode')}>{room.code}</span>
                <span className="code-actions">
                    <button className="button small" onClick={copyCode}>
                        {copied ? t('lobby.copied') : t('lobby.copy')}
                    </button>
                    <button className="button small share" onClick={() => void shareLink()} aria-live="polite">
                        {linkCopied ? t('lobby.linkCopied') : t('lobby.shareLink')}
                    </button>
                </span>
            </div>
            {linkShown && (
                <input
                    className="share-url"
                    readOnly
                    value={inviteUrl(room.code)}
                    aria-label={t('lobby.shareLink')}
                    autoFocus
                    onFocus={(e) => e.currentTarget.select()}
                />
            )}

            <h2>
                {t('lobby.players', { count: room.players.length, max: MAX_PLAYERS })}
                {/* A 3-player room can start; it's just more fun with more. On the heading's line: no extra height. */}
                {room.players.length >= MIN_PLAYERS && room.players.length < RECOMMENDED_PLAYERS && (
                    <span className="best-with">{t('lobby.bestWith', { n: RECOMMENDED_PLAYERS })}</span>
                )}
            </h2>
            <ul className="players">
                {room.players.map((p) => {
                    const isRoomCreator = p.id === room.creatorId;
                    return (
                        <li key={p.id} className={p.id === me ? 'me' : undefined}>
                            <span className="dot" style={{ background: PLAYER_COLORS[p.colorIndex] }} aria-hidden>
                                {initialOf(p.nickname)}
                            </span>
                            {/* Fixed columns: dot | name | ready or creator | voice. A long name ends in "…". */}
                            <span className="name" title={p.nickname}>
                                <span className="nick">{p.nickname}</span>
                                {p.id === me && <em>{t('lobby.you')}</em>}
                            </span>
                            <span className="row-status">
                                {isRoomCreator
                                    ? <span className="badge">{t('lobby.creator')}</span>
                                    : <span className={p.isReady ? 'status ready' : 'status'}>
                                        {p.isReady ? `✓ ${t('lobby.ready')}` : t('lobby.notReady')}
                                    </span>}
                            </span>
                            {p.id === me ? <SelfMic /> : <PlayerVoice id={p.id} name={p.nickname} withVolume />}
                        </li>
                    );
                })}
            </ul>

            <div className="actions">
                {isCreator ? (
                    <>
                        <button className="button primary" disabled={!check.ok} onClick={startRound}>
                            {t('lobby.start')}
                        </button>
                        {hint && <p className="hint">{hint}</p>}
                    </>
                ) : (
                    <>
                        <button
                            className={self?.isReady ? 'button' : 'button primary'}
                            onClick={() => setReady(!self?.isReady)}
                        >
                            {self?.isReady ? t('lobby.cancelReady') : t('lobby.imReady')}
                        </button>
                        <p className="hint">{t('lobby.waitingCreator', { name: creator?.nickname ?? '…' })}</p>
                    </>
                )}
                <button className="button" onClick={() => setHowTo(true)}>{t('how.open')}</button>
                <button className="button link" onClick={onLeave}>{t('lobby.leave')}</button>
            </div>

            {error && <p className="error" role="alert">{t(`error.${error.code}`, { min: room.minPlayers, guests: Math.max(room.minPlayers - 1, 0) })}</p>}
            {howTo && <HowToPlay onClose={() => setHowTo(false)} />}
        </div>
    );
}
