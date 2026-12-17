import { useEffect, useState } from 'react';
import { C2S, HUD_REFRESH_MS, PLAYER_COLORS, formatClock, type ErrorMsg, type RoomState, type RoundEndMsg } from '@yjgh/shared';
import { socket } from '../net/socket';
import { t } from '../i18n/t';

// Results screen (FR-15): shown over the last frame of the round. Renders round:end; no rules here.

interface ResultsProps {
    room: RoomState;
    me: string;
    result: RoundEndMsg;
    /** When round:end arrived (local ms). */
    resultAt: number;
    error: ErrorMsg | null;
}

/** Whole seconds until the buttons work (the server also enforces it). */
function useSecondsLeft(until: number): number {
    const [now, setNow] = useState(() => performance.now());
    useEffect(() => {
        if (now >= until) return;
        const id = setInterval(() => setNow(performance.now()), HUD_REFRESH_MS);
        return () => clearInterval(id);
    }, [now, until]);
    return Math.max(0, Math.ceil((until - now) / 1000));
}

export function Results({ room, me, result, resultAt, error }: ResultsProps) {
    const wait = useSecondsLeft(resultAt + result.resultsMinMs);
    const player = (id: string) => room.players.find((p) => p.id === id);
    const color = (id: string) => {
        const p = player(id);
        return p ? PLAYER_COLORS[p.colorIndex] : 'transparent';
    };
    const nameOf = (id: string) => player(id)?.nickname ?? result.guests.find((g) => g.id === id)?.nickname ?? '…';
    const isCreator = room.creatorId === me;
    const creator = player(room.creatorId);

    return (
        <div className="results-overlay">
            <div className="panel results">
                <h1 className={result.winner === 'guests' ? 'win-guests' : 'win-host'}>
                    {t(result.winner === 'guests' ? 'results.guestsWin' : 'results.hostWins')}
                </h1>
                <p className="hint">
                    {t(result.reason === 'escapes' ? 'results.byEscapes' : 'results.byTimeout')}
                    {' · '}
                    <span className="dot" style={{ background: color(result.hostId) }} aria-hidden />
                    {' '}{t('results.host', { name: nameOf(result.hostId) })}
                </p>
                <table>
                    <thead>
                        <tr>
                            <th>{t('results.guest')}</th>
                            <th>{t('results.escaped')}</th>
                            <th>{t('results.plates')}</th>
                            <th>{t('results.refusals')}</th>
                            <th>{t('results.rescues')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {result.guests.map((g) => (
                            <tr key={g.id} className={g.id === me ? 'me' : undefined}>
                                <td><span className="dot" style={{ background: color(g.id) }} aria-hidden /> {nameOf(g.id)}</td>
                                <td>{g.escapedAtMs === null ? t('results.stayed') : formatClock(g.escapedAtMs)}</td>
                                <td>{g.platesAccepted}</td>
                                <td>{g.platesRefused}</td>
                                <td>{g.rescues}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {result.bestFriend && (
                    <p className="fun-stat">
                        {t(result.bestFriend.rescues === 1 ? 'results.bestFriendOne' : 'results.bestFriend',
                            { name: nameOf(result.bestFriend.id), n: result.bestFriend.rescues })}
                    </p>
                )}
                {result.mostPolite && (
                    <p className="fun-stat">
                        {t('results.mostPolite', { name: nameOf(result.mostPolite.id), n: result.mostPolite.noThankYous })}
                    </p>
                )}
                <div className="actions">
                    {isCreator ? (
                        <>
                            <button className="button primary" disabled={wait > 0} onClick={() => socket.emit(C2S.RoomAgain)}>
                                {wait > 0 ? t('results.waitSeconds', { s: wait }) : t('results.again')}
                            </button>
                            <button className="button" disabled={wait > 0} onClick={() => socket.emit(C2S.RoomToLobby)}>
                                {t('results.toLobby')}
                            </button>
                        </>
                    ) : (
                        <p className="hint">{t('results.waitingCreator', { name: creator?.nickname ?? '…' })}</p>
                    )}
                </div>
                {error && <p className="error" role="alert">{t(`error.${error.code}`)}</p>}
            </div>
        </div>
    );
}
