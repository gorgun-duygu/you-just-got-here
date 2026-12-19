import { useState } from 'react';
import {
    MAX_PLAYERS,
    PLAYER_COLORS,
    canStart,
    initialOf,
    type ErrorMsg,
    type RoomState,
} from '@yjgh/shared';
import { setReady, startRound } from '../net/socket';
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

    return (
        <div className="panel lobby">
            <div className="room-code">
                <span className="label">{t('lobby.roomCode')}</span>
                <span className="code" aria-label={t('lobby.roomCode')}>{room.code}</span>
                <button className="button small" onClick={copyCode}>
                    {copied ? t('lobby.copied') : t('lobby.copy')}
                </button>
            </div>

            <h2>{t('lobby.players', { count: room.players.length, max: MAX_PLAYERS })}</h2>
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

            {error && <p className="error" role="alert">{t(`error.${error.code}`)}</p>}
            {howTo && <HowToPlay onClose={() => setHowTo(false)} />}
        </div>
    );
}
