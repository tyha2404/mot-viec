import { useCallback, useEffect, useRef, useState, type DependencyList } from "react";
import { errText } from "./api";

/** Fetches on mount and whenever `deps` change. `data` stays null until the
 *  first success, so a page can tell "still loading" from "really empty". */
export function useLoad<T>(fetch: () => Promise<T>, deps: DependencyList) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch().then(
      (d) => {
        if (!live) return;
        setData(d);
        setError(null);
      },
      (e) => {
        if (live) setError(errText(e));
      },
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error };
}

/** Runs one async action at a time: a second click or Enter while the first
 *  is still running is ignored, so nothing gets created twice. */
export function useOnce() {
  const running = useRef(false);
  return useCallback(async (f: () => Promise<unknown>) => {
    if (running.current) return;
    running.current = true;
    try {
      await f();
    } finally {
      running.current = false;
    }
  }, []);
}
