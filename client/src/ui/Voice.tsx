import { useSyncExternalStore } from 'react';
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
            <div className="actions row">
                <button className="button primary" disabled={v.mic === 'asking'} onClick={() => void allowMic()}>
                    {t('voice.allow')}
                </button>
                <button className="button" disabled={v.mic === 'asking'} onClick={declineMic}>{t('voice.notNow')}</button>
            </div>
        </div>
    );
}

/** My own mic: state and the self-mute toggle (also M). */
export function SelfMic() {
    const v = useVoice();
    if (v.mic === 'on') {
        return (
            <button className={v.selfMuted ? 'button small voice-btn off' : 'button small voice-btn'} onClick={toggleSelfMute}>
                {t(v.selfMuted ? 'voice.unmuteSelf' : 'voice.muteSelf')}
            </button>
        );
    }
    if (v.mic === 'blocked') return <span className="voice-note">{t('voice.blocked')}</span>;
    if (v.mic === 'declined') {
        return <button className="button small voice-btn" onClick={() => void allowMic()}>{t('voice.turnOn')}</button>;
    }
    return null;
}

/** Another player: mute (for me only) and, when `withVolume`, a volume slider. */
export function PlayerVoice({ id, name, withVolume }: { id: string; name: string; withVolume: boolean }) {
    const v = useVoice();
    const muted = v.muted.has(id);
    return (
        <span className="player-voice">
            <button
                className={muted ? 'button small voice-btn off' : 'button small voice-btn'}
                aria-pressed={muted}
                aria-label={t(muted ? 'voice.unmutePlayer' : 'voice.mutePlayer', { name })}
                title={t(v.connected.has(id) ? 'voice.connected' : 'voice.notConnected')}
                onClick={() => togglePlayerMute(id)}
            >
                {muted ? '🔇' : v.connected.has(id) ? '🔊' : '…'}
            </button>
            {withVolume && (
                <input
                    type="range"
                    min={0}
                    max={1}
                    step={VOICE_VOLUME_STEP}
                    value={v.volume.get(id) ?? VOICE_DEFAULT_VOLUME}
                    aria-label={t('voice.volume', { name })}
                    disabled={muted}
                    onChange={(e) => setPlayerVolume(id, Number(e.target.value))}
                />
            )}
        </span>
    );
}

/** In-round voice panel (bottom right): my mic, then a mute button per player. */
export function VoiceHud({ room, me }: { room: RoomState; me: string }) {
    const others = room.players.filter((p) => p.id !== me);
    return (
        <div className="voice-hud">
            <SelfMic />
            {others.map((p) => (
                <span key={p.id} className="voice-hud-row">
                    <span className="dot" style={{ background: PLAYER_COLORS[p.colorIndex] }} aria-hidden>{initialOf(p.nickname)}</span>
                    <PlayerVoice id={p.id} name={p.nickname} withVolume={false} />
                </span>
            ))}
        </div>
    );
}
