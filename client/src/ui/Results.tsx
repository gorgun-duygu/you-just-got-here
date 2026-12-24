import { useEffect, useState } from 'react';
import { C2S, HUD_REFRESH_MS, PLAYER_COLORS, formatClock, type ErrorMsg, type RoomState, type RoundEndMsg, type RoundEndReason, type Winner } from '@yjgh/shared';
import { socket } from '../net/socket';
import { t } from '../i18n/t';
import { KitArt } from './KitArt';

// Results screen (FR-15): shown over the last frame of the round. Renders round:end; no rules here.

const HEADING: Record<Winner, string> = { guests: 'results.guestsWin', host: 'results.hostWins', none: 'results.void' };
const HEADING_CLASS: Record<Winner, string> = { guests: 'win-guests', host: 'win-host', none: 'win-none' };
// FR-17: a void round names why.
const REASON: Record<RoundEndReason, string> = {
    escapes: 'results.byEscapes',
    timeout: 'results.byTimeout',
    hostLeft: 'results.byHostLeft',
    tooFewGuests: 'results.byTooFewGuests',
};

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
    // The colour each Guest had when the round started, so one who left still has theirs.
    const color = (id: string) => {
        const g = result.guests.find((r) => r.id === id);
        const index = g?.colorIndex ?? player(id)?.colorIndex;
        return index === undefined ? undefined : PLAYER_COLORS[index];
    };
    const nameOf = (id: string) => player(id)?.nickname ?? result.guests.find((g) => g.id === id)?.nickname ?? '…';
    const isCreator = room.creatorId === me;
    const creator = player(room.creatorId);

    return (
        <div className="results-overlay">
            <div className="panel results">
                {/* FR-31: the Auntie and every Guest, front view; the losing side fades. */}
                <div className={`results-cast ${HEADING_CLASS[result.winner]}`} aria-hidden>
                    <KitArt name="auntie" className="cast-host" />
                    <span className="cast-guests">
                        {result.guests.map((g) => (
                            <KitArt key={g.id} name="guest" colour={color(g.id)} className="cast-guest" />
                        ))}
                    </span>
                </div>
                <h1 className={HEADING_CLASS[result.winner]}>{t(HEADING[result.winner])}</h1>
                <p className="hint">
                    {t(REASON[result.reason])}
                    {' · '}
                    <span className="dot host-dot" aria-hidden />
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
                {error && <p className="error" role="alert">{t(`error.${error.code}`, { min: room.minPlayers, guests: Math.max(room.minPlayers - 1, 0) })}</p>}
            </div>
        </div>
    );
}
