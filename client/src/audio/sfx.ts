import { ICE_CHIME, KETTLE, PLATE_RING, SFX_LEVEL, SFX_VOLUME, STARE_WHOOP } from '@yjgh/shared';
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

async function loadAll(c: AudioContext): Promise<void> {
    await Promise.all(Object.entries(FILES).map(async ([name, file]) => {
        try {
            const res = await fetch(`audio/${file}.ogg`);
            buffers.set(name as Sfx, await c.decodeAudioData(await res.arrayBuffer()));
        } catch { /* a sound that can't load or decode stays silent */ }
    }));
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
    if (ctx.state === 'suspended') void ctx.resume();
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
    window.addEventListener('pointerdown', unlockAudio, true);
    window.addEventListener('keydown', unlockAudio, true);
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
