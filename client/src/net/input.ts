import { C2S, INPUT_MIN_INTERVAL_MS, INPUT_RATE_WINDOW_MS } from '@yjgh/shared';
import { socket } from './socket';

// Sends the movement vector, the held action keys (ACTION bitmask) and the Space press
// counter to the server only when they change, and never more often than INPUT_MAX_HZ.
// Called every frame; a change that comes too soon is sent on a later frame, once the
// interval has passed. The press counter only grows, so several quick taps that land in
// one throttle interval still all arrive: the server counts the increase.

let seq = 0; // increases for the whole session; the server drops anything not newer
let lastX = 0;
let lastY = 0;
let lastActions = 0;
let spaceDowns = 0; // Space key-downs this session
let lastSpaceDowns = 0;
let lastSentAt = -Infinity;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

function emit(moveX: number, moveY: number, actions: number, now: number): void {
    lastX = moveX;
    lastY = moveY;
    lastActions = actions;
    lastSpaceDowns = spaceDowns;
    lastSentAt = now;
    socket.emit(C2S.Input, { seq: ++seq, moveX, moveY, actions, spaceDowns });
}

/** Count one Space key-down. Sent with the next input. */
export function pressSpace(): void {
    spaceDowns += 1;
}

export function sendInput(moveX: number, moveY: number, actions: number, now = performance.now()): void {
    if (moveX === lastX && moveY === lastY && actions === lastActions && spaceDowns === lastSpaceDowns) return;
    if (now - lastSentAt < INPUT_MIN_INTERVAL_MS) return;
    emit(moveX, moveY, actions, now);
}

/**
 * Stop right now and let go of every held key (window/tab lost focus). Frames stop in a
 * hidden tab, so the per-frame sendInput would never get to send the zero: send it
 * immediately, skipping the throttle. In the rare case the server dropped it for being over
 * the rate limit, repeat it once a full rate window later if nothing else was sent.
 * (The Space counter is not a held key, so it is kept.)
 */
export function stopMoving(): void {
    clearTimeout(retryTimer);
    if (lastX === 0 && lastY === 0 && lastActions === 0 && spaceDowns === lastSpaceDowns) return;
    emit(0, 0, 0, performance.now());
    const sentSeq = seq;
    retryTimer = setTimeout(() => {
        if (seq === sentSeq && socket.connected) emit(0, 0, 0, performance.now());
    }, INPUT_RATE_WINDOW_MS);
}

/** Forget the last sent input (e.g. when a new round starts), so the next frame sends fresh input. */
export function resetMove(): void {
    clearTimeout(retryTimer);
    lastX = 0;
    lastY = 0;
    lastActions = 0;
    lastSpaceDowns = spaceDowns; // old presses are history; the server only counts increases
}
