import { C2S, INPUT_MIN_INTERVAL_MS } from '@yjgh/shared';
import { socket } from './socket';

// Sends the movement vector to the server only when it changes, and never more
// often than INPUT_MAX_HZ. Called every frame; a change that comes too soon is
// sent on a later frame, once the interval has passed.

let seq = 0; // increases for the whole session; the server drops anything not newer
let lastX = 0;
let lastY = 0;
let lastSentAt = -Infinity;

export function sendMove(moveX: number, moveY: number, now = performance.now()): void {
    if (moveX === lastX && moveY === lastY) return;
    if (now - lastSentAt < INPUT_MIN_INTERVAL_MS) return;
    lastX = moveX;
    lastY = moveY;
    lastSentAt = now;
    socket.emit(C2S.Input, { seq: ++seq, moveX, moveY, actions: 0 });
}

/** Forget the last sent vector (e.g. when a new round starts), so the next frame sends fresh input. */
export function resetMove(): void {
    lastX = 0;
    lastY = 0;
}
