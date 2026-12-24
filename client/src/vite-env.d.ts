/// <reference types="vite/client" />

interface ImportMetaEnv {
    /** Game server URL. Default: http://localhost:DEFAULT_SERVER_PORT in dev, the page's own origin in a build. */
    readonly VITE_SERVER_URL?: string;
    /** The game's public address, for the invite link (e.g. when the page runs inside an itch.io frame). Default: the page's origin. */
    readonly VITE_PUBLIC_URL?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
