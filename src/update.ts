// The in-app update check: once at start, every 6 hours, and on demand from
// Settings. One instance lives in `App` and is shared through `useApp()`.
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errText, type UpdateProgress } from "./api";
import { on } from "./bridge";

export const APP_VERSION = __APP_VERSION__;

const RECHECK_MS = 6 * 60 * 60 * 1000;

export type UpdateState = {
  /** A newer release, once a check found one. */
  latest: string | null;
  notes: string | null;
  checking: boolean;
  /** When the last check finished (ms). */
  checkedAt: number | null;
  /** Why the last check could not run (offline, no release yet). */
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

export function useUpdate(): Update {
  const [state, setState] = useState<UpdateState>({
    latest: null,
    notes: null,
    checking: false,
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
        const u = await api.checkUpdate();
        setState((s) => ({
          ...s,
          latest: u?.version ?? null,
          notes: u?.notes ?? null,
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
