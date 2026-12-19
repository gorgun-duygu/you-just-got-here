// FR-29: phones and tablets get a "best on a computer" notice until touch controls exist (FR-30).
// No single signal is reliable (a phone with a stylus reports a fine pointer and hover), so
// several are combined. A Windows or ChromeOS laptop with a touchscreen always gets the game.

interface UAData { mobile?: boolean }

/** The shorter side of the screen, in CSS px. */
const shortSide = (): number => Math.min(screen.width, screen.height);

export function isPhoneOrTablet(): boolean {
    if (typeof navigator === 'undefined' || typeof matchMedia !== 'function') return false;
    const ua = navigator.userAgent;
    // 1. Client hints (Chromium): the browser says it is mobile.
    if ((navigator as Navigator & { userAgentData?: UAData }).userAgentData?.mobile === true) return true;
    // 2. A mobile user agent (Android, iPhone, older iPads, Kindle…).
    if (/Android|iPhone|iPad|iPod|Mobi|Silk|Kindle|BlackBerry|Opera Mini/i.test(ua)) return true;
    // 3. iPadOS asks for desktop sites by default: a "Macintosh" with multi-touch is an iPad.
    if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return true;
    // 4. Desktop systems are never blocked, touchscreen or not.
    if (/Windows|CrOS|Macintosh/.test(ua)) return false;
    // 5. Anything else: a touch-only, small screen.
    const coarse = matchMedia('(any-pointer: coarse)').matches;
    const fine = matchMedia('(any-pointer: fine)').matches;
    return coarse && !fine && navigator.maxTouchPoints > 0 && shortSide() < 900;
}

// "Continue anyway": remembered for this tab only, so the notice comes back in a new tab.
const CONTINUE_KEY = 'yjgh.phoneContinue';

export function phoneNoticeDismissed(): boolean {
    try { return sessionStorage.getItem(CONTINUE_KEY) === '1'; } catch { return false; }
}

export function dismissPhoneNotice(): void {
    try { sessionStorage.setItem(CONTINUE_KEY, '1'); } catch { /* private mode: this page view only */ }
}
