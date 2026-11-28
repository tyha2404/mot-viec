// The in-app update check: once at start, every 6 hours, and on demand from
// Settings. One instance lives in `App` and is shared through `useApp()`.
//
// The app's own updater (`check_update`, reading the signed `latest.json`)
// comes first. When it cannot run (offline, a release without signatures, no
// build for this platform), the GitHub release list still tells whether a
// newer version is out, and Settings shows the install command instead.
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errText, type UpdateProgress } from "./api";
import { call, inTauri, on } from "./bridge";

export const APP_VERSION = __APP_VERSION__;

/** The release repo ("owner/name"); release.yml sets it for forks. */
const REPO = import.meta.env.VITE_GITHUB_REPO || "tyha2404/mot-viec";

/** The one-line installer; running it again updates in place. */
export const INSTALL_COMMAND = `curl -fsSL https://raw.githubusercontent.com/${REPO}/HEAD/scripts/install.sh | bash`;

const RECHECK_MS = 6 * 60 * 60 * 1000;

export type UpdateState = {
  /** Newest released version, once known. */
  latest: string | null;
  /** True when `latest` is newer than this build. */
  available: boolean;
  /** This build can download and install `latest` itself. */
  canInstall: boolean;
  /** "What's new" in `latest`, when the release has notes. */
  notes: string | null;
  checking: boolean;
  /** When the last check finished (ms). */
  checkedAt: number | null;
  /** Why the last check could not run at all. */
  error: string | null;
  /** Download progress 0 to 1 while installing, else null. */
  installing: number | null;
  installError: string | null;
};

export type Update = UpdateState & {
  check: () => Promise<void>;
  /** Downloads, installs and restarts; on failure sets `installError`. */
  install: () => Promise<void>;
};

/** a > b for dotted numeric versions. */
export function isNewer(a: string, b: string): boolean {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d > 0;
  }
  return false;
}

/** The latest GitHub release's version, for when the updater cannot run. */
async function githubLatest(): Promise<string | null> {
  if (!inTauri) return call<string | null>("github_latest"); // npm run mock
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (r.status === 404) return null; // no release yet
  if (!r.ok) {
    throw new Error(r.status === 403 ? "GitHub tạm giới hạn lượt kiểm tra, thử lại sau." : "Không hỏi được GitHub.");
  }
  const body: { tag_name?: string } = await r.json();
  return (body.tag_name ?? "").replace(/^v/, "") || null;
}

type Found = Pick<UpdateState, "latest" | "canInstall" | "notes">;

async function look(): Promise<Found> {
  try {
    const u = await api.checkUpdate();
    return u
      ? { latest: u.version, canInstall: true, notes: u.notes }
      : { latest: APP_VERSION, canInstall: false, notes: null };
  } catch {
    // The updater cannot run here; ask GitHub below.
  }
  return { latest: await githubLatest(), canInstall: false, notes: null };
}

export function useUpdate(): Update {
  const [state, setState] = useState<UpdateState>({
    latest: null,
    available: false,
    canInstall: false,
    notes: null,
    checking: true,
    checkedAt: null,
    error: null,
    installing: null,
    installError: null,
  });
  const inFlight = useRef<Promise<void> | null>(null);

  const check = useCallback(() => {
    inFlight.current ??= (async () => {
      setState((s) => ({ ...s, checking: true, error: null }));
      try {
        const found = await look();
        setState((s) => ({
          ...s,
          ...found,
          available: !!found.latest && isNewer(found.latest, APP_VERSION),
          checking: false,
          checkedAt: Date.now(),
        }));
      } catch (e) {
        setState((s) => ({ ...s, checking: false, checkedAt: Date.now(), error: errText(e) }));
      } finally {
        inFlight.current = null;
      }
    })();
    return inFlight.current;
  }, []);

  const install = useCallback(async () => {
    setState((s) => ({ ...s, installing: 0, installError: null }));
    const off = on<UpdateProgress>("update-progress", (p) =>
      setState((s) => ({ ...s, installing: p.total ? p.downloaded / p.total : 0 })),
    );
    try {
      await api.installUpdate(); // the app restarts when this succeeds
    } catch (e) {
      setState((s) => ({ ...s, installing: null, installError: errText(e) }));
    } finally {
      off();
    }
  }, []);

  useEffect(() => {
    check();
    const timer = setInterval(check, RECHECK_MS);
    return () => clearInterval(timer);
  }, [check]);

  return { ...state, check, install };
}
