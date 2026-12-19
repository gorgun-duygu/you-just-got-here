// FR-29: phones and tablets get a "best on a computer" screen until touch controls exist (FR-30).
// Decided by pointer type, not window width: a touchscreen laptop with a mouse or trackpad still
// has a fine pointer, so it gets the game.
export function isTouchOnly(): boolean {
    if (typeof matchMedia !== 'function') return false;
    return !matchMedia('(any-pointer: fine)').matches && matchMedia('(any-pointer: coarse)').matches;
}
