import { useRef } from 'react';
import { COUNTDOWN_MS } from '@yjgh/shared';
import { IRefPhaserGame, PhaserGame } from './PhaserGame';
import { Home } from './ui/Home';
import { Lobby } from './ui/Lobby';
import { RoleCard } from './ui/RoleCard';
import { Hud } from './ui/Hud';
import { Results } from './ui/Results';
import { useRoom } from './ui/useRoom';
import { socket } from './net/socket';
import { t } from './i18n/t';

// Screen switch driven only by server state:
// no room → Home, lobby → Lobby, countdown → role card, playing → Phaser game.
function App()
{
    const { me, room, round, error, connected, escapedMe, result, resultAt, applyJoin } = useRoom();

    // Exposes the Phaser game and the active scene to React (used from Block 8 on).
    const phaserRef = useRef<IRefPhaserGame | null>(null);

    // Leaving = dropping the connection; the server removes us on disconnect.
    // (PRD §12.5 has no leave event; FR-17 reconnect on Day 3 revisits this.)
    const leave = () => {
        socket.disconnect();
        socket.connect();
    };

    let screen;
    if (!room || !me) {
        screen = <Home error={error} connected={connected} onResult={applyJoin} />;
    } else if (room.phase === 'lobby') {
        screen = <Lobby room={room} me={me} error={error} onLeave={leave} />;
    } else if (room.phase === 'countdown') {
        const hostId = round?.hostId ?? room.hostId;
        screen = hostId
            ? <RoleCard room={room} me={me} hostId={hostId} countdownMs={round?.countdownMs ?? COUNTDOWN_MS} />
            : <div className="panel"><h1>{t('starting.title')}</h1></div>;
    } else {
        // Escaped Guests keep watching the round: same game view plus a banner.
        screen = (
            <>
                <PhaserGame ref={phaserRef} />
                {room.phase === 'playing' && (round?.hostId ?? room.hostId) && (
                    <Hud me={me} hostId={(round?.hostId ?? room.hostId)!} escapedMe={escapedMe} />
                )}
                {escapedMe && room.phase === 'playing' && <div className="banner">{t('game.youEscaped')}</div>}
                {room.phase === 'results' && result && (
                    <Results room={room} me={me} result={result} resultAt={resultAt} error={error} />
                )}
            </>
        );
    }

    return <div id="app">{screen}</div>;
}

export default App;
