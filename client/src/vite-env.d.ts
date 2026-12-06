/// <reference types="vite/client" />

interface ImportMetaEnv {
    /** Game server URL; defaults to http://localhost:DEFAULT_SERVER_PORT. */
    readonly VITE_SERVER_URL?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
