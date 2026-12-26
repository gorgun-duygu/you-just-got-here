import { useEffect, useRef, useState } from 'react';
import { ACTION, LOBBY, LOBBY_MAP, canStart, freeSeatNear, type ErrorMsg, type RoomState } from '@yjgh/shared';
import { PhaserGame } from '../PhaserGame';
import { session } from '../net/session';
import { setReady, startRound } from '../net/socket';
import { clearTouchInput, touchInput } from '../net/touchInput';
import { t } from '../i18n/t';
import { Lobby } from './Lobby';
import { SettingsButton } from './Settings';
import { Joystick } from './TouchControls';
import { usePortrait, useSmallTouch, useTouchMode } from './touchMode';
import { useInvite } from './useInvite';
import { withNodes } from './withNodes';

interface Props {
    room: RoomState;
    me: string;
    error: ErrorMsg | null;
    onLeave: () => void;
}

/**
 * FR-37: the lobby. A computer: the walkable living room on the left, the lobby panel on the
 * right. A phone held sideways: the room fills the screen, with the room code, the menu, the
 * joystick and Ready/Start floating in its corners; the rest of the panel in a ☰ drawer. A phone
 * held upright: today's list lobby, with a hint to turn it.
 * The layout is there from the first frame: while the room's art is still being drawn, a calm
 * placeholder stands where the room will be, and the panel (Ready, sharing, voice) already works.
 */
export function LobbyScreen({ room, me, error, onLeave }: Props) {
    const phone = useSmallTouch();
    const portrait = usePortrait();
    const touch = useTouchMode();
    const walkable = !(phone && portrait);
    const [roomShown, setRoomShown] = useState(false);
    const [drawer, setDrawer] = useState(false);
    const invite = useInvite(room.code);
    useEffect(() => { if (!walkable) setRoomShown(false); }, [walkable]);
    useEffect(() => () => clearTouchInput(), []);

    const walk = walkable;
    const phoneWalk = walk && phone;
    const variant = !walk ? 'list' : phone ? 'drawer' : 'side';
    const cls = ['lobby-screen', walk && 'walk', phoneWalk && 'phone-walk', drawer && phoneWalk && 'drawer-open'].filter(Boolean).join(' ');
    return (
        <div className={cls}>
            {walkable && (
                <div className="lobby-room">
                    <PhaserGame currentActiveScene={() => setRoomShown(true)} />
                    {!roomShown && (
                        <div className="room-placeholder" aria-live="polite">
                            <div className="room-placeholder-box"><span>{t('lobby.roomLoading')}</span></div>
                        </div>
                    )}
                    {walk && !touch && <WalkHint />}
                </div>
            )}
            <div className="lobby-side">
                {phoneWalk && (
                    <button className="settings-btn drawer-close" aria-label={t('lobby.closeMenu')} onClick={() => setDrawer(false)}>✕</button>
                )}
                <Lobby room={room} me={me} error={error} onLeave={onLeave} variant={variant} invite={invite}
                    turnHint={phone && portrait} />
            </div>
            {phoneWalk ? (
                <>
                    <div className="lobby-corner top-left">
                        <span className="code-chip">
                            <span className="code" aria-label={t('lobby.roomCode')}>{room.code}</span>
                            <button className="settings-btn" aria-label={t('lobby.shareLink')} title={t('lobby.shareLink')} onClick={() => void invite.shareLink()}>
                                <ShareIcon />
                            </button>
                        </span>
                        {invite.linkCopied && <span className="chip-note" aria-live="polite">{t('lobby.linkCopied')}</span>}
                    </div>
                    <div className="lobby-corner top-right">
                        <SettingsButton inline before={
                            <button className="settings-btn" aria-label={t('lobby.menu')} aria-expanded={drawer} title={t('lobby.menu')} onClick={() => setDrawer((o) => !o)}>
                                <MenuIcon />
                            </button>
                        } />
                    </div>
                    <Joystick />
                    <div className="lobby-corner bottom-right">
                        <SitButton me={me} />
                        <ReadyOrStart room={room} me={me} />
                    </div>
                </>
            ) : <SettingsButton />}
        </div>
    );
}

/** Ready (Guests to be) or Start (the room's creator), as in the panel. */
function ReadyOrStart({ room, me }: { room: RoomState; me: string }) {
    const self = room.players.find((p) => p.id === me);
    if (room.creatorId === me) {
        const ok = canStart(room.players, room.creatorId, room.minPlayers).ok;
        return <button className="button primary" disabled={!ok} onClick={startRound}>{t('lobby.start')}</button>;
    }
    return (
        <button className={self?.isReady ? 'button' : 'button primary'} onClick={() => setReady(!self?.isReady)}>
            {self?.isReady ? t('lobby.cancelReady') : t('lobby.imReady')}
        </button>
    );
}

/**
 * The phone's Sit button, shown while a free seat is in reach (from the newest snapshot; the
 * server decides). A tap holds the E bit for at least a few frames, so it always reaches it.
 */
function SitButton({ me }: { me: string }) {
    const [near, setNear] = useState(false);
    const downAt = useRef(0);
    useEffect(() => {
        const check = () => {
            const avatars = session.snapshots.latest()?.avatars ?? [];
            const mine = avatars.find((a) => a.id === me);
            const taken = new Set(avatars.flatMap((a) => (a.seat ? [a.seat] : [])));
            setNear(!!mine && mine.anim !== 'sitting' && freeSeatNear(LOBBY_MAP, mine, taken) !== null);
        };
        check();
        const id = setInterval(check, LOBBY.sitHintMs);
        return () => clearInterval(id);
    }, [me]);
    if (!near) return null;
    const press = () => {
        downAt.current = performance.now();
        touchInput.actions |= ACTION.use;
    };
    const release = () => {
        const left = LOBBY.sitHintMs - (performance.now() - downAt.current);
        setTimeout(() => { touchInput.actions &= ~ACTION.use; }, Math.max(0, left));
    };
    return (
        <button className="button sit-btn" onPointerDown={press} onPointerUp={release} onPointerCancel={release} onPointerLeave={release}>
            {t('lobby.sit')}
        </button>
    );
}

/** Under the room (computers): how to walk and sit. */
function WalkHint() {
    const k = (s: string) => <kbd className="keycap">{s}</kbd>;
    return <p className="hint walk-hint">{withNodes(t('lobby.walkKeys'), { keys: <>{k('W')}{k('A')}{k('S')}{k('D')}</>, e: k('E') })}</p>;
}

function ShareIcon() {
    return (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
        </svg>
    );
}

function MenuIcon() {
    return (
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
            <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
    );
}
