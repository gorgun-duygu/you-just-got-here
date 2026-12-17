/// <reference types="vite/client" />

interface ImportMetaEnv {
    /** Game server URL. Default: http://localhost:DEFAULT_SERVER_PORT in dev, the page's own origin in a build. */
    readonly VITE_SERVER_URL?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
