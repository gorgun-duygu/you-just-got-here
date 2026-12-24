import { useSyncExternalStore } from 'react';
import { TOUCH } from '@yjgh/shared';
import { isPhoneOrTablet } from './device';

// FR-30: touch mode decides whether the on-screen controls and touch hints are shown.
// - A phone or tablet starts in touch mode and never leaves it: the on-screen keyboard fires
//   keydown while a nickname is typed, so a keydown must not switch it off.
// - Any other device (a laptop, even with a touchscreen) starts with the keyboard layout, switches
//   to touch mode the first time its screen is touched, and back on the next physical key press.
// React reads it with useTouchMode(); the Phaser scene reads it with isTouchMode().

const startedTouch = isPhoneOrTablet();
let touch = startedTouch;
const listeners = new Set<() => void>();

function set(value: boolean): void {
    if (touch === value) return;
    touch = value;
    for (const l of listeners) l();
}

if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') set(true); }, { capture: true });
    window.addEventListener('keydown', () => { if (!startedTouch) set(false); }, { capture: true });
}

export function isTouchMode(): boolean { return touch; }

export function subscribeTouchMode(l: () => void): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
}

export function useTouchMode(): boolean {
    return useSyncExternalStore(subscribeTouchMode, isTouchMode);
}

/** The phone layout: touch mode on a screen whose shorter side is small (a phone, not a big tablet). */
export function isSmallTouch(): boolean {
    return touch && Math.min(window.innerWidth, window.innerHeight) < TOUCH.smallScreenPx;
}

/** Re-renders on touch-mode changes and on resizes (rotation, fullscreen). */
export function useSmallTouch(): boolean {
    return useSyncExternalStore(subscribeSmallTouch, isSmallTouch);
}
function subscribeSmallTouch(l: () => void): () => void {
    const off = subscribeTouchMode(l);
    window.addEventListener('resize', l);
    return () => { off(); window.removeEventListener('resize', l); };
}

/** Portrait: taller than wide (FR-30 asks a phone to turn during a round). */
export function usePortrait(): boolean {
    return useSyncExternalStore(subscribeResize, () => window.innerHeight > window.innerWidth);
}
function subscribeResize(l: () => void): () => void {
    window.addEventListener('resize', l);
    return () => window.removeEventListener('resize', l);
}
