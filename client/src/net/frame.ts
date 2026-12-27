// The game inside another site's frame (itch.io): the frame decides whether the page may use the
// microphone, storage and full screen. These helpers tell "the frame blocked it" from "the player said no".

/** Is this page inside a frame (a cross-origin parent can't even be compared: also a frame)? */
export function inFrame(): boolean {
    try {
        return window.self !== window.top;
    } catch {
        return true;
    }
}

type PolicyDoc = Document & {
    permissionsPolicy?: { allowsFeature(feature: string): boolean };
    featurePolicy?: { allowsFeature(feature: string): boolean };
};

/** Does the page's permissions policy allow the mic? Null where the browser can't say (Safari, Firefox). */
export function policyAllowsMic(): boolean | null {
    const d = document as PolicyDoc;
    const policy = d.permissionsPolicy ?? d.featurePolicy;
    if (!policy || typeof policy.allowsFeature !== 'function') return null;
    try {
        return policy.allowsFeature('microphone');
    } catch {
        return null;
    }
}

/**
 * After getUserMedia failed: should we offer "Open in a new tab"? Yes when the frame's policy forbids
 * the mic, or, where the browser can't tell us the policy, when we are framed and the answer was a
 * plain refusal (NotAllowedError) — it may be the frame or the player, so the message covers both.
 */
export function micMaybeBlockedByFrame(err: unknown): boolean {
    if (!inFrame()) return false;
    const allowed = policyAllowsMic();
    if (allowed !== null) return !allowed;
    const name = (err as { name?: string } | null)?.name;
    return name === 'NotAllowedError' || name === 'SecurityError';
}

/** Keys that scroll a page: inside a frame they would scroll the site around the game. */
const SCROLL_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown']);

/**
 * In a frame: a click gives the keyboard to the game, and Space or an arrow key never scrolls the
 * parent page (the round already captures them; this covers Home and the lobby). Text fields,
 * sliders, buttons and links keep their own keys.
 */
export function installFrameKeys(): void {
    if (!inFrame()) return;
    window.addEventListener('pointerdown', () => window.focus(), { passive: true });
    window.addEventListener('keydown', (e) => {
        if (!SCROLL_KEYS.has(e.code)) return;
        const el = e.target as HTMLElement | null;
        // Fields and sliders use these keys; Space also presses a focused button or link;
        // arrows scroll an open Privacy / How to play page.
        if (el?.closest('input, textarea, select, [contenteditable], .legal-body, .how-to')) return;
        if (e.code === 'Space' && el?.closest('button, a')) return;
        e.preventDefault();
    });
}
