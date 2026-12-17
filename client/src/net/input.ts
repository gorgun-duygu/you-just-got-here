import { C2S, INPUT_MIN_INTERVAL_MS, INPUT_RATE_WINDOW_MS, MAX_PRESSES_PER_INPUT } from '@yjgh/shared';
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
/** Local times (ms) of presses not sent yet; the server only uses the gaps between them. */
let unsentPressTimes: number[] = [];
let lastSentAt = -Infinity;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

function emit(moveX: number, moveY: number, actions: number, now: number): void {
    lastX = moveX;
    lastY = moveY;
    lastActions = actions;
    lastSpaceDowns = spaceDowns;
    lastSentAt = now;
    const spaceTimes = unsentPressTimes.slice(-MAX_PRESSES_PER_INPUT);
    unsentPressTimes = [];
    socket.emit(C2S.Input, { seq: ++seq, moveX, moveY, actions, spaceDowns, spaceTimes });
}

/** Count one Space key-down at local time `at` (ms). Sent with the next input. */
export function pressSpace(at = performance.now()): void {
    spaceDowns += 1;
    unsentPressTimes.push(Math.round(at));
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

/**
 * FR-17: answer "Still there?" — send the current input again with a new seq, even if nothing
 * changed, so the server sees we are here.
 */
export function nudge(): void {
    if (socket.connected) emit(lastX, lastY, lastActions, performance.now());
}

/** Forget the last sent input (e.g. when a new round starts), so the next frame sends fresh input. */
export function resetMove(): void {
    clearTimeout(retryTimer);
    lastX = 0;
    lastY = 0;
    lastActions = 0;
    lastSpaceDowns = spaceDowns; // old presses are history; the server only counts increases
    unsentPressTimes = [];
}
