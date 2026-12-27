import { useState, useSyncExternalStore, type CSSProperties } from 'react';
import { useTouchMode } from './touchMode';
import { PLAYER_COLORS, VOICE_DEFAULT_VOLUME, VOICE_VOLUME_STEP, initialOf, type RoomState } from '@yjgh/shared';
import {
    allowMic,
    declineMic,
    setPlayerVolume,
    togglePlayerMute,
    toggleSelfMute,
    voiceStore,
    type VoiceView,
} from '../net/voice';
import { t } from '../i18n/t';
import { withNodes } from './withNodes';
import { openLegal } from './legalPages';
import { inviteUrl, publicGameUrl } from '../net/invite';
import { session } from '../net/session';

// FR-16 voice chat UI: the mic prompt, my mute button, and per-player mute/volume. Local only.

export const useVoice = (): VoiceView => useSyncExternalStore(voiceStore.subscribe, voiceStore.get);

/** First time in a room: ask for the mic, saying where the audio goes. Declining still lets you hear. */
export function MicPrompt() {
    const v = useVoice();
    if (v.mic !== 'unasked' && v.mic !== 'asking') return null;
    return (
        <div className="mic-prompt" role="dialog" aria-labelledby="mic-title">
            <h2 id="mic-title">{t('voice.promptTitle')}</h2>
            <p className="hint">{t('voice.promptText')}</p>
            <p className="mic-privacy">
                {t('voice.privacyLine')}{' '}
                <button className="link-btn" onClick={() => openLegal('privacy')}>{t('legal.privacy')}</button>
            </p>
            <div className="actions row">
                <button className="button primary" disabled={v.mic === 'asking'} onClick={() => void allowMic()}>
                    {t('voice.allow')}
                </button>
                <button className="button" disabled={v.mic === 'asking'} onClick={declineMic}>{t('voice.notNow')}</button>
            </div>
        </div>
    );
}

/** Speaker (or mic) icon, drawn in currentColor; crossed out when muted. */
function VoiceIcon({ kind, off }: { kind: 'speaker' | 'mic'; off: boolean }) {
    return (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            {kind === 'speaker' ? (
                <>
                    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
                    {!off && <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />}
                </>
            ) : (
                <>
                    <rect x="9" y="3.5" width="6" height="11" rx="3" fill="currentColor" />
                    <path d="M6 11.5a6 6 0 0 0 12 0M12 17.5v3" />
                </>
            )}
            {off && <path d="M16 9.5l5 5M21 9.5l-5 5" />}
        </svg>
    );
}

/** My own mic: state and the self-mute toggle (also M). */
export function SelfMic() {
    const v = useVoice();
    const touch = useTouchMode(); // no M key on a phone
    if (v.mic === 'on') {
        return (
            <span className="voice-ctl">
                <button
                    className={v.selfMuted ? 'speaker-btn muted' : 'speaker-btn'}
                    aria-pressed={v.selfMuted}
                    aria-label={t(v.selfMuted ? 'voice.unmuteSelf' : 'voice.muteSelf')}
                    title={t(v.selfMuted ? 'voice.unmuteSelf' : 'voice.muteSelf')}
                    onClick={toggleSelfMute}
                >
                    <VoiceIcon kind="mic" off={v.selfMuted} />
                </button>
                <span className={v.selfMuted ? 'voice-state muted' : 'voice-state'}>
                    {touch
                        ? t(v.selfMuted ? 'voice.muted' : 'voice.micOn')
                        : withNodes(t(v.selfMuted ? 'voice.mutedKey' : 'voice.micOnKey'), { key: <kbd className="keycap">M</kbd> })}
                </span>
            </span>
        );
    }
    if (v.mic === 'blocked') return <span className="voice-note">{t('voice.blocked')}</span>;
    if (v.mic === 'frame') return <FrameMicNote />;
    if (v.mic === 'declined') {
        // Phones under 700 px wide: just the mic icon (the word is kept for screen readers).
        return (
            <button className="button small turn-on" aria-label={t('voice.turnOn')} title={t('voice.turnOn')} onClick={() => void allowMic()}>
                <span className="turn-on-icon"><VoiceIcon kind="mic" off /></span>
                <span className="turn-on-word">{t('voice.turnOn')}</span>
            </button>
        );
    }
    return null;
}

/**
 * The mic was refused inside a frame (itch.io): the frame or the player may have blocked it. Offer the
 * public game in its own tab, with this room's invite link so it's one tap to rejoin.
 */
function FrameMicNote() {
    const code = session.room?.code;
    const href = code ? inviteUrl(code) : publicGameUrl();
    return (
        <span className="voice-note frame-mic">
            {t('voice.frameBlocked')}
            <a className="button small" href={href} target="_blank" rel="noopener noreferrer">{t('voice.openTab')}</a>
        </span>
    );
}

/** Another player: mute (for me only) and, when `withVolume`, a volume slider with its %. */
export function PlayerVoice({ id, name, withVolume }: { id: string; name: string; withVolume: boolean }) {
    const v = useVoice();
    const muted = v.muted.has(id);
    const volume = v.volume.get(id) ?? VOICE_DEFAULT_VOLUME;
    return (
        <span className="voice-ctl">
            <button
                className={muted ? 'speaker-btn muted' : v.connected.has(id) ? 'speaker-btn' : 'speaker-btn waiting'}
                aria-pressed={muted}
                aria-label={t(muted ? 'voice.unmutePlayer' : 'voice.mutePlayer', { name })}
                title={t(v.connected.has(id) ? 'voice.connected' : 'voice.notConnected')}
                onClick={() => togglePlayerMute(id)}
            >
                <VoiceIcon kind="speaker" off={muted} />
            </button>
            {muted && <span className="voice-state muted">{t('voice.muted')}</span>}
            {withVolume && !muted && (
                <>
                    <input
                        className="vol"
                        type="range"
                        min={0}
                        max={1}
                        step={VOICE_VOLUME_STEP}
                        value={volume}
                        style={{ '--fill': `${Math.round(volume * 100)}%` } as CSSProperties}
                        aria-label={t('voice.volume', { name })}
                        onChange={(e) => setPlayerVolume(id, Number(e.target.value))}
                    />
                    <span className="vol-pct">{Math.round(volume * 100)}%</span>
                </>
            )}
        </span>
    );
}

/** In-round voice panel (bottom right): my mic, then a mute button per player. */
export function VoiceHud({ room, me, withSelf = true }: { room: RoomState; me: string; withSelf?: boolean }) {
    const others = room.players.filter((p) => p.id !== me);
    return (
        <div className="voice-hud">
            {withSelf && <SelfMic />}
            {others.map((p) => (
                <span key={p.id} className="voice-hud-row">
                    <span className={p.id === room.hostId ? "dot host-dot" : "dot"} style={p.id === room.hostId ? undefined : { background: PLAYER_COLORS[p.colorIndex] }} aria-hidden>{initialOf(p.nickname)}</span>
                    <PlayerVoice id={p.id} name={p.nickname} withVolume={false} />
                </span>
            ))}
        </div>
    );
}

/** FR-30 phone round: just my mic button, and the other players' mute buttons behind a tap. */
export function PhoneVoice({ room, me }: { room: RoomState; me: string }) {
    const [open, setOpen] = useState(false);
    return (
        <div className="phone-voice">
            <div className="phone-voice-row" data-cam-avoid="top">
                <SelfMic />
                {room.players.length > 1 && (
                    <button className="settings-btn" aria-expanded={open} aria-label={t('touch.voiceList')}
                        title={t('touch.voiceList')} onClick={() => setOpen((o) => !o)}>
                        <VoiceIcon kind="speaker" off={false} />
                    </button>
                )}
            </div>
            {open && <VoiceHud room={room} me={me} withSelf={false} />}
        </div>
    );
}
