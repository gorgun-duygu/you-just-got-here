// FR-30: is this a phone or tablet? Used to start in touch mode (see touchMode.ts).
// No single signal is reliable (a phone with a stylus, like the S Pen, reports a fine pointer and
// hover), so several are combined. A Windows, ChromeOS or Mac laptop with a touchscreen is never
// counted: it starts with the keyboard layout and switches only when its screen is touched.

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
    // 4. Desktop systems start with the keyboard, touchscreen or not.
    if (/Windows|CrOS|Macintosh/.test(ua)) return false;
    // 5. Anything else: a touch-only, small screen.
    const coarse = matchMedia('(any-pointer: coarse)').matches;
    const fine = matchMedia('(any-pointer: fine)').matches;
    return coarse && !fine && navigator.maxTouchPoints > 0 && shortSide() < 900;
}
