// Vite's built-in flags that this app reads. Vite replaces them at build
// time, so `if (import.meta.env.DEV)` code is dropped from release builds.
interface ImportMetaEnv {
  readonly DEV: boolean;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
