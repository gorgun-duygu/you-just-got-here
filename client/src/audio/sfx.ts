import { ICE_CHIME, KETTLE, PLATE_RING, SFX_LEVEL, SFX_VOLUME, SLICE_CRUNCH, STARE_WHOOP, WATERMELON_CHOP } from '@yjgh/shared';
import { getSettings, subscribeSettings } from '../settings';

// FR-28 sound cues: one small Web Audio module shared by React and Phaser. Browsers only allow
// audio after a user gesture, so the context starts on the first click or key press. The files
// are CC0 (client/public/audio/CREDITS.md); the kettle whistle, the plate's porcelain ring, the
// stare whoop and the icy chime are synthesized here. Every sound goes through one master gain,
// which the "Sound effects" setting turns to 0 (also cutting a sound that is still playing).

export type Sfx = keyof typeof SFX_LEVEL;

const FILES: Record<Sfx, string> = {
    click: 'click_002',
    press: 'tick_002',
    offer: 'impactPlate_light_000',
    refused: 'back_002',
    accepted: 'drop_002',
    compliment: 'confirmation_002',
    item: 'cloth1',
    latch: 'metalLatch',
    escape: 'doorOpen_1',
    roundEnd: 'bookClose',
};

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const buffers = new Map<Sfx, AudioBuffer>();

/**
 * Ogg where the browser says it plays it for sure; AAC (.m4a) otherwise (iPhone and iPad Safari).
 * Every sound ships in both formats.
 */
export function soundExt(): 'ogg' | 'm4a' {
    try {
        return new Audio().canPlayType('audio/ogg; codecs="vorbis"') === 'probably' ? 'ogg' : 'm4a';
    } catch {
        return 'm4a';
    }
}

async function decode(c: AudioContext, file: string, ext: string): Promise<AudioBuffer> {
    const res = await fetch(`audio/${file}.${ext}`);
    if (!res.ok) throw new Error(`${res.status}`);
    const data = await res.arrayBuffer();
    // Callback form too: older Safari's decodeAudioData doesn't return a promise.
    return new Promise((ok, fail) => {
        const p = c.decodeAudioData(data, ok, fail) as Promise<AudioBuffer> | undefined;
        p?.then(ok, fail);
    });
}

async function loadAll(c: AudioContext): Promise<void> {
    const first = soundExt();
    const other = first === 'ogg' ? 'm4a' : 'ogg';
    await Promise.all(Object.entries(FILES).map(async ([name, file]) => {
        try {
            buffers.set(name as Sfx, await decode(c, file, first));
        } catch {
            try {
                buffers.set(name as Sfx, await decode(c, file, other)); // the browser was wrong about the format
            } catch { /* a sound that can't load or decode stays silent */ }
        }
    }));
}

/** Extra things to wake on every tap or key (voice registers its audio here). */
const wakeHooks = new Set<() => void>();
export function onAudioWake(fn: () => void): void {
    wakeHooks.add(fn);
}

/**
 * iOS keeps a context "suspended" (or "interrupted", after a call or the lock screen) until a tap
 * resumes it, and older iOS only really starts after a sound is started inside that tap: play one
 * silent sample each time we resume.
 */
function wake(): void {
    if (ctx && ctx.state !== 'running') {
        void ctx.resume().catch(() => {});
        try {
            const src = ctx.createBufferSource();
            src.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
            src.connect(ctx.destination);
            src.start(0);
        } catch { /* nothing to do */ }
    }
    for (const fn of wakeHooks) fn();
}

/** Creates or resumes the audio context; call from a user gesture. */
export function unlockAudio(): void {
    if (!ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        ctx = new Ctor();
        master = ctx.createGain();
        master.gain.value = getSettings().sound ? SFX_VOLUME : 0;
        master.connect(ctx.destination);
        void loadAll(ctx);
    }
    wake();
}

/** Follows the "Sound effects" setting (in this tab, or changed in another tab). */
function applySoundSetting(): void {
    if (!ctx || !master) return;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(getSettings().sound ? SFX_VOLUME : 0, ctx.currentTime);
}

/** Starts the context on the first click or key press, and plays the click sound on every button. */
export function installAudio(): void {
    subscribeSettings(applySoundSetting);
    // Every tap or key, not just the first: iOS can suspend audio again after the lock screen or a call.
    window.addEventListener('pointerdown', unlockAudio, true);
    window.addEventListener('touchend', unlockAudio, true);
    window.addEventListener('keydown', unlockAudio, true);
    // Back from the background: try right away (works on most browsers; iOS may wait for the next tap).
    const back = () => {
        if (document.visibilityState === 'visible') wake();
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('pageshow', back);
    window.addEventListener('focus', back);
    document.addEventListener('click', (e) => {
        const el = e.target as HTMLElement | null;
        if (el?.closest('button, .button')) playSfx('click');
    }, true);
}

const ready = (): boolean => ctx !== null && master !== null && ctx.state === 'running' && getSettings().sound;

export function playSfx(name: Sfx): void {
    if (!ready()) return;
    const buf = buffers.get(name);
    if (!buf) return;
    const src = ctx!.createBufferSource();
    src.buffer = buf;
    const gain = ctx!.createGain();
    gain.gain.value = SFX_LEVEL[name];
    src.connect(gain).connect(master!);
    src.start();
}

/** Decaying sine partials (a bell-like ring), starting `delay` s from now. */
function ring(partialsHz: readonly number[], ms: number, level: number, delay = 0): void {
    const c = ctx!;
    const t0 = c.currentTime + delay;
    const dur = ms / 1000;
    partialsHz.forEach((hz, i) => {
        const osc = c.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = hz;
        const g = c.createGain();
        // Higher partials are quieter and die sooner, like porcelain or glass.
        const peak = level / (i + 1);
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur / (1 + i * 0.5));
        osc.connect(g).connect(master!);
        osc.start(t0);
        osc.stop(t0 + dur);
    });
}

/** FR-28 plate offer: the "tak" of a plate set down (sample), then a short porcelain ring. */
export function playPlateOffer(): void {
    if (!ready()) return;
    playSfx('offer');
    ring(PLATE_RING.partialsHz, PLATE_RING.ms, PLATE_RING.level, PLATE_RING.delayMs / 1000);
}

/** FR-28 stare: a quick rising cartoon "whoop", then an icy chime for each frozen Guest. */
export function playStare(frozenCount: number): void {
    if (!ready()) return;
    const c = ctx!;
    const t0 = c.currentTime;
    const dur = STARE_WHOOP.ms / 1000;
    const osc = c.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(STARE_WHOOP.fromHz, t0);
    osc.frequency.exponentialRampToValueAtTime(STARE_WHOOP.toHz, t0 + dur);
    const lfo = c.createOscillator();
    lfo.frequency.value = STARE_WHOOP.vibratoHz;
    const depth = c.createGain();
    depth.gain.value = STARE_WHOOP.vibratoDepthHz;
    lfo.connect(depth).connect(osc.frequency);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(STARE_WHOOP.level, t0 + 0.02);
    g.gain.setValueAtTime(STARE_WHOOP.level, t0 + dur * 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(master!);
    osc.start(t0);
    osc.stop(t0 + dur);
    lfo.start(t0);
    lfo.stop(t0 + dur);
    for (let i = 0; i < frozenCount; i++) {
        ring(ICE_CHIME.partialsHz, ICE_CHIME.ms, ICE_CHIME.level, (ICE_CHIME.delayMs + i * ICE_CHIME.staggerMs) / 1000);
    }
}

/** The tea's kettle whistle: two close sine voices gliding up, with vibrato and a soft envelope. */
export function playKettle(): void {
    if (!ready()) return;
    const c = ctx!;
    const t0 = c.currentTime;
    const dur = KETTLE.ms / 1000;
    const env = c.createGain();
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(KETTLE.level, t0 + KETTLE.attackMs / 1000);
    env.gain.setValueAtTime(KETTLE.level, t0 + dur - KETTLE.releaseMs / 1000);
    env.gain.linearRampToValueAtTime(0, t0 + dur);
    env.connect(master!);

    const lfo = c.createOscillator();
    lfo.frequency.value = KETTLE.vibratoHz;
    const depth = c.createGain();
    depth.gain.value = KETTLE.vibratoDepthHz;
    lfo.connect(depth);

    for (const offset of [0, KETTLE.detuneHz]) {
        const osc = c.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(KETTLE.fromHz + offset, t0);
        osc.frequency.exponentialRampToValueAtTime(KETTLE.toHz + offset, t0 + dur * 0.7);
        depth.connect(osc.frequency);
        osc.connect(env);
        osc.start(t0);
        osc.stop(t0 + dur);
    }
    lfo.start(t0);
    lfo.stop(t0 + dur);
}

/** A short burst of band-passed white noise (a chop, a crunch grain), `delay` s from now. */
function noiseBurst(ms: number, bandHz: number, q: number, level: number, delay: number): void {
    const c = ctx!;
    const t0 = c.currentTime + delay;
    const len = Math.max(1, Math.round((c.sampleRate * ms) / 1000));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const band = c.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = bandHz;
    band.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(level, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
    src.connect(band).connect(g).connect(master!);
    src.start(t0);
    src.stop(t0 + ms / 1000);
}

/** FR-38: the watermelon is cut: a few fresh knife chops, each with a soft thunk on the board. */
export function playWatermelonCut(): void {
    if (!ready()) return;
    const w = WATERMELON_CHOP;
    for (let i = 0; i < w.chops; i++) {
        const delay = (i * w.gapMs) / 1000;
        noiseBurst(w.ms, w.bandHz, w.q, w.level, delay);
        const c = ctx!;
        const t0 = c.currentTime + delay;
        const osc = c.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(w.thunkHz, t0);
        osc.frequency.exponentialRampToValueAtTime(w.thunkHz * 0.6, t0 + w.thunkMs / 1000);
        const g = c.createGain();
        g.gain.setValueAtTime(w.level * 0.8, t0);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + w.thunkMs / 1000);
        osc.connect(g).connect(master!);
        osc.start(t0);
        osc.stop(t0 + w.thunkMs / 1000);
    }
}

/** FR-38: a slice eaten: a small, quick crunch. */
export function playSliceCrunch(): void {
    if (!ready()) return;
    const s = SLICE_CRUNCH;
    for (let i = 0; i < s.grains; i++) noiseBurst(s.ms, s.bandHz * (1 - i * 0.08), s.q, s.level * (1 - i * 0.15), (i * s.gapMs) / 1000);
}
