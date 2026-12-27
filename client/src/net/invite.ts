// Invite link (`/?room=ABCD`). The link always points at the public game address: inside an itch.io
// frame, location.origin is itch's frame host, so a build can pin the address with VITE_PUBLIC_URL.

/** The public address of the game page: VITE_PUBLIC_URL if the build set one, else this page's origin. */
function publicBase(): URL {
    const set = import.meta.env.VITE_PUBLIC_URL?.trim();
    if (set) {
        try {
            return new URL(set);
        } catch {
            console.warn('[invite] VITE_PUBLIC_URL is not a valid URL; using this page\'s address');
        }
    }
    return new URL('/', window.location.origin);
}

/** The public game page (VITE_PUBLIC_URL or this page's origin), for "Open in a new tab". */
export const publicGameUrl = (): string => publicBase().toString();

/** The full invite link for a room. */
export function inviteUrl(code: string): string {
    const url = publicBase();
    url.search = '';
    url.hash = '';
    url.searchParams.set('room', code);
    return url.toString();
}
