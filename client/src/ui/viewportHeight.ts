// The height the player can actually see. On a phone, 100vh is the height with the browser's
// address and tool bars hidden, so a panel sized with it runs under the bars. CSS uses
// var(--app-h): 100dvh where supported (100vh otherwise, from style.css), and this keeps it at the
// visual viewport's height whenever the browser reports one (bars shown or hidden, rotation).

export function installViewportHeight(): void {
    const vv = window.visualViewport;
    if (!vv) return; // the CSS default stays
    const apply = () => {
        // Pinch zoom also shrinks the visual viewport; only follow it at normal zoom.
        if (Math.abs(vv.scale - 1) > 0.01) return;
        document.documentElement.style.setProperty('--app-h', `${Math.round(vv.height)}px`);
    };
    vv.addEventListener('resize', apply);
    window.addEventListener('orientationchange', apply);
    apply();
}
