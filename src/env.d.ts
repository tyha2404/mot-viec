/** The app version from src-tauri/tauri.conf.json, set by vite.config.ts. */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** "owner/name" of the release repo, set by release.yml for forks. */
  readonly VITE_GITHUB_REPO?: string;
}
