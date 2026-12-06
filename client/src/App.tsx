import { Home } from './ui/Home';
import { Lobby } from './ui/Lobby';
import { useRoom } from './ui/useRoom';
import { socket } from './net/socket';
import { t } from './i18n/t';

// Screen switch driven only by server state: no room → Home, lobby phase → Lobby.
// The Phaser game (PhaserGame.tsx) is mounted again from Block 5, after the role card.
function App()
{
    const { me, room, error, connected, applyJoin } = useRoom();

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
    } else {
        screen = <div className="panel"><h1>{t('starting.title')}</h1></div>;
    }

    return <div id="app">{screen}</div>;
}

export default App;
