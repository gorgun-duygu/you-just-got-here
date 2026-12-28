import { useEffect, useRef } from 'react';
import { COUNTDOWN_MS, RECONNECT_GUEST_MS, RECONNECT_HOST_MS } from '@yjgh/shared';
import { IRefPhaserGame, PhaserGame } from './PhaserGame';
import { Home } from './ui/Home';
import { LobbyScreen } from './ui/LobbyScreen';
import { useLanguage } from './i18n/t';
import { RoleCard } from './ui/RoleCard';
import { Hud } from './ui/Hud';
import { Results } from './ui/Results';
import { useRoom } from './ui/useRoom';
import { IdleRoom, Reconnecting, StillThere } from './ui/Reconnecting';
import { MicPrompt, PhoneVoice, VoiceHud } from './ui/Voice';
import { SettingsButton } from './ui/Settings';
import { SpectateBar } from './ui/Spectate';
import { TouchControls } from './ui/TouchControls';
import { TurnPhone } from './ui/TurnPhone';
import { usePortrait, useSmallTouch, useTouchMode } from './ui/touchMode';
import { toggleSelfMute } from './net/voice';
import { socket, stillHere } from './net/socket';
import { nudge } from './net/input';
import { clearResume } from './net/resume';
import { t } from './i18n/t';
import { DebugOverlay } from './ui/DebugOverlay';
import { LegalPageHost } from './ui/LegalPage';

// Screen switch driven only by server state:
// no room → Home, lobby → Lobby, countdown → role card, playing → Phaser game.
function App()
{
    // FR-21: a language change re-renders everything from here (nothing remounts).
    useLanguage();
    const {
        me, room, round, error, connected, escapedMe, result, resultAt, applyJoin,
        reconnectingSince, idleDropped, afkUntil, dismissAfk, idleClosesAt,
    } = useRoom();

    // Invite link: once we're in a room, take ?room= out of the address, so a reload or a shared
    // screenshot doesn't carry it (a reload rejoins with the saved token instead).
    useEffect(() => {
        if (!room) return;
        const url = new URL(window.location.href);
        if (!url.searchParams.has('room')) return;
        url.searchParams.delete('room');
        window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    }, [room?.code]);

    // FR-17: any key answers "Still there?", or reconnects after being dropped for idling.
    useEffect(() => {
        if (afkUntil === null && !idleDropped) return;
        const onKey = () => {
            if (afkUntil !== null) {
                nudge();
                dismissAfk();
            }
            if (idleDropped && !socket.connected) socket.connect();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [afkUntil, idleDropped, dismissAfk]);

    // Exposes the Phaser game and the active scene to React (used from Block 8 on).
    const phaserRef = useRef<IRefPhaserGame | null>(null);

    // FR-16: M mutes/unmutes my mic anywhere, except while typing in a text field.
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const el = e.target as HTMLElement | null;
            if (e.code !== 'KeyM' || e.repeat || el?.closest('input, textarea, [contenteditable]')) return;
            toggleSelfMute();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    // Leaving = dropping the connection; the server removes us on disconnect (in the lobby).
    // The saved token goes first, so we don't rejoin on our own (FR-17).
    const leave = () => {
        clearResume();
        socket.disconnect(); // Home connects again only when needed
    };

    // FR-30: touch mode shows on-screen controls; a small touch screen gets the phone layout.
    const touch = useTouchMode();
    const phone = useSmallTouch();
    const portrait = usePortrait();
    const inRound = room?.phase === 'countdown' || room?.phase === 'playing' || room?.phase === 'results';
    const turnPhone = touch && portrait && inRound;

    // FR-30: no pinch zoom during a round on a touch screen (Home and the lobby stay zoomable).
    // FR-37: also in the walkable lobby on a phone held sideways (the joystick).
    const lockZoom = touch && (inRound || (room?.phase === 'lobby' && phone && !portrait));
    useEffect(() => {
        const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
        if (!meta || !lockZoom) return;
        const before = meta.content;
        meta.content = `${before}, maximum-scale=1, user-scalable=no`;
        return () => { meta.content = before; };
    }, [lockZoom]);

    let screen;
    if (!room || !me) {
        screen = <Home error={error} onResult={applyJoin} />;
    } else if (room.phase === 'lobby') {
        screen = <LobbyScreen room={room} me={me} error={error} onLeave={leave} />;
    } else if (room.phase === 'countdown') {
        const hostId = round?.hostId ?? room.hostId;
        screen = hostId
            ? <RoleCard room={room} me={me} hostId={hostId} countdownMs={round?.countdownMs ?? COUNTDOWN_MS} />
            : <div className="panel"><h1>{t('starting.title')}</h1></div>;
    } else {
        // FR-29: three columns, so no HUD panel ever covers the map: the round HUD on the left,
        // the map in the middle (Phaser FIT), settings and voice on the right.
        // Escaped Guests keep watching the round: same game view plus a banner.
        const playing = room.phase === 'playing';
        const roundHost = round?.hostId ?? room.hostId;
        // FR-30: on a phone the map fills the screen and the HUD sits over it (left strip, right
        // corner); no page zoom, scroll or long-press menu during a round.
        screen = (
            <div className={phone ? 'play phone' : 'play'} onContextMenu={touch ? (e) => e.preventDefault() : undefined}>
                <aside className="play-side play-left">
                    {playing && roundHost && <Hud me={me} hostId={roundHost} escapedMe={escapedMe} />}
                    {escapedMe && playing && <div className="banner">{t('game.youEscaped')}</div>}
                </aside>
                <div className="play-map">
                    <PhaserGame ref={phaserRef} />
                </div>
                <aside className="play-side play-right">
                    <SettingsButton inline />
                    {playing && (phone ? <PhoneVoice room={room} me={me} /> : <VoiceHud room={room} me={me} />)}
                </aside>
                {touch && playing && roundHost && !escapedMe && !turnPhone && <TouchControls me={me} hostId={roundHost} />}
                {phone && playing && roundHost && escapedMe && !turnPhone && <SpectateBar room={room} me={me} hostId={roundHost} />}
                {room.phase === 'results' && result && (
                    <Results room={room} me={me} result={result} resultAt={resultAt} error={error} />
                )}
            </div>
        );
    }

    const hostId = round?.hostId ?? room?.hostId;
    const keepMs = me !== null && me === hostId && room?.phase !== 'results' ? RECONNECT_HOST_MS : RECONNECT_GUEST_MS;
    return (
        <div id="app" className={[touch && 'touch', phone && 'phone'].filter(Boolean).join(' ') || undefined}>
            {screen}
            {turnPhone && <TurnPhone />}
            <DebugOverlay />
            {/* In a round, ⚙ sits in the right column instead (see above). */}
            {/* In the lobby, LobbyScreen places it (the phone's corner has the ☰ menu too, FR-37). */}
            {!(room && me && (room.phase === 'playing' || room.phase === 'results' || room.phase === 'lobby')) && <SettingsButton />}
            {room && me && <MicPrompt />}
            {reconnectingSince !== null && !connected && (
                <Reconnecting since={reconnectingSince} keepMs={keepMs} idle={idleDropped} />
            )}
            {afkUntil !== null && connected && <StillThere until={afkUntil} />}
            {idleClosesAt !== null && connected && <IdleRoom onHere={stillHere} />}
            <LegalPageHost />
        </div>
    );
}

export default App;
