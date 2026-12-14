/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** optional: send form submissions somewhere else than the live worker */
  readonly VITE_FORMS_ENDPOINT?: string;
  /** optional: point live counts and team profiles at another worker */
  readonly VITE_LIVE_ENDPOINT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
