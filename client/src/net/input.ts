import { C2S, INPUT_MIN_INTERVAL_MS, INPUT_RATE_WINDOW_MS } from '@yjgh/shared';
import { socket } from './socket';

// Sends the movement vector to the server only when it changes, and never more
// often than INPUT_MAX_HZ. Called every frame; a change that comes too soon is
// sent on a later frame, once the interval has passed.

let seq = 0; // increases for the whole session; the server drops anything not newer
let lastX = 0;
let lastY = 0;
let lastSentAt = -Infinity;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

function emit(moveX: number, moveY: number, now: number): void {
    lastX = moveX;
    lastY = moveY;
    lastSentAt = now;
    socket.emit(C2S.Input, { seq: ++seq, moveX, moveY, actions: 0 });
}

export function sendMove(moveX: number, moveY: number, now = performance.now()): void {
    if (moveX === lastX && moveY === lastY) return;
    if (now - lastSentAt < INPUT_MIN_INTERVAL_MS) return;
    emit(moveX, moveY, now);
}

/**
 * Stop right now (window/tab lost focus). Frames stop in a hidden tab, so the
 * per-frame sendMove would never get to send the zero: send it immediately,
 * skipping the throttle. In the rare case the server dropped it for being over
 * the rate limit, repeat it once a full rate window later if nothing else was sent.
 */
export function stopMoving(): void {
    clearTimeout(retryTimer);
    if (lastX === 0 && lastY === 0) return;
    emit(0, 0, performance.now());
    const sentSeq = seq;
    retryTimer = setTimeout(() => {
        if (seq === sentSeq && socket.connected) emit(0, 0, performance.now());
    }, INPUT_RATE_WINDOW_MS);
}

/** Forget the last sent vector (e.g. when a new round starts), so the next frame sends fresh input. */
export function resetMove(): void {
    clearTimeout(retryTimer);
    lastX = 0;
    lastY = 0;
}
