import { pressSpace } from './input';
import { session } from './session';
import { playSfx } from '../audio/sfx';

// FR-30: what the on-screen controls hold right now. The Game scene merges it with the keyboard
// every frame and sends both through the same sendInput(), so the server sees one input message
// and can't tell a phone from a keyboard.

export const touchInput = {
    /** Joystick direction: 0,0 or a vector of length 1 (direction only, like the keys). */
    moveX: 0,
    moveY: 0,
    /** Held on-screen buttons as ACTION bits (one bit per button, so two fingers can hold two). */
    actions: 0,
};

/** Every on-screen control let go (finger lifted elsewhere, controls hidden, tab hidden). */
export function clearTouchInput(): void {
    touchInput.moveX = 0;
    touchInput.moveY = 0;
    touchInput.actions = 0;
}

/**
 * One Space press, from the key or a tap (Host: offer a plate; Guest: refuse one). Counted like a
 * key-down, plus the FR-28 tick and plate wiggle while a plate is held out to me.
 */
export function spacePress(): void {
    pressSpace();
    const me = session.me;
    const mine = me ? session.snapshots.latest()?.avatars.find((a) => a.id === me) : undefined;
    if (me && mine?.anim === 'offered') {
        playSfx('press');
        session.cues.push({ kind: 'press', id: me });
    }
}
