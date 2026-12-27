import { useState } from 'react';
import { createPortal } from 'react-dom';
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
import { setReady, startRound, kickPlayer } from '../net/socket';
import { inviteUrl } from '../net/invite';
import { t } from '../i18n/t';
import { useInvite, type Invite } from './useInvite';
import { PlayerVoice, SelfMic } from './Voice';
import { HowToPlay } from './HowToPlay';
import { LegalLinks } from './LegalPage';

/**
 * FR-37: where the panel sits. `list`: today's lobby on its own (while the room's art loads, and
 * on a phone held upright). `side`: next to the walkable room on a computer (narrower, the
 * volume slider under the name). `drawer`: in the phone's ☰ drawer over the room.
 */
export type LobbyVariant = 'list' | 'side' | 'drawer';

interface Props {
    room: RoomState;
    me: string;
    error: ErrorMsg | null;
    onLeave: () => void;
    variant?: LobbyVariant;
    /** Shared with the phone's code chip, so a blocked clipboard shows the link here. */
    invite?: Invite;
    /** Phone held upright: a hint to turn it to walk around. */
    turnHint?: boolean;
}

export function Lobby({ room, me, error, onLeave, variant = 'list', invite: shared, turnHint = false }: Props) {
    const own = useInvite(room.code);
    const { copied, linkCopied, linkShown, copyCode, shareLink } = shared ?? own;
    const [howTo, setHowTo] = useState(false);
    const [confirmKick, setConfirmKick] = useState<string | null>(null);
    const twoLine = variant !== 'list';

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

    return (
        <div className={`panel lobby ${variant}`}>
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
                        <li key={p.id} className={[p.id === me && 'me', twoLine && 'two-line', confirmKick === p.id && 'confirming'].filter(Boolean).join(' ') || undefined}>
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
                                {/* Kick: the room creator can remove anyone else, after a confirm step. */}
                                {isCreator && p.id !== me && (
                                    <button className="kick-btn" aria-label={t('kick.remove', { name: p.nickname })} title={t('kick.remove', { name: p.nickname })}
                                        aria-expanded={confirmKick === p.id} onClick={() => setConfirmKick((id) => (id === p.id ? null : p.id))}>✕</button>
                                )}
                            </span>
                            {/* The confirm step takes the voice control's place, so the row never grows or moves. */}
                            {confirmKick === p.id ? (
                                <div className="kick-confirm" role="alertdialog" aria-label={t('kick.confirm', { name: p.nickname })}>
                                    <span className="kick-q">{t('kick.confirm', { name: p.nickname })}</span>
                                    <button className="button small danger" onClick={() => { kickPlayer(p.id); setConfirmKick(null); }}>{t('kick.yes')}</button>
                                    <button className="button small" autoFocus onClick={() => setConfirmKick(null)}>{t('kick.no')}</button>
                                </div>
                            ) : p.id === me ? <SelfMic /> : <PlayerVoice id={p.id} name={p.nickname} withVolume />}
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
                <div className="lobby-more">
                    <button className="button" onClick={() => setHowTo(true)}>{t('how.open')}</button>
                    <button className="button link" onClick={onLeave}>{t('lobby.leave')}</button>
                </div>
                <LegalLinks />
            </div>

            {turnHint && <p className="hint turn-hint">{t('lobby.turnToWalk')}</p>}
            {error && <p className="error" role="alert">{t(`error.${error.code}`, { min: room.minPlayers, guests: Math.max(room.minPlayers - 1, 0) })}</p>}
            {/* On top of everything, also when the panel is in the closed phone drawer. */}
            {howTo && createPortal(<HowToPlay onClose={() => setHowTo(false)} />, document.body)}
        </div>
    );
}
