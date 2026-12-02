// Sends commands and events to the Tauri backend, or to the in-browser mock
// when the page runs outside Tauri (`npm run mock`).

export const inTauri = "__TAURI_INTERNALS__" in window;

export async function call<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  if (inTauri) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<T>(cmd, args);
  }
  const { mockInvoke } = await import("./mock");
  return mockInvoke(cmd, args) as Promise<T>;
}

export function on<T>(event: string, handler: (payload: T) => void): () => void {
  let stop: (() => void) | null = null;
  let cancelled = false;
  (async () => {
    if (inTauri) {
      const { listen } = await import("@tauri-apps/api/event");
      const un = await listen<T>(event, (e) => handler(e.payload));
      if (cancelled) un();
      else stop = un;
    } else {
      const { mockListen } = await import("./mock");
      const un = mockListen(event, handler as (p: unknown) => void);
      if (cancelled) un();
      else stop = un;
    }
  })();
  return () => {
    cancelled = true;
    stop?.();
  };
}

/** This window's label (`main`, `capture`, `pill-0`...). */
export async function windowLabel(): Promise<string> {
  if (!inTauri) return "pill-0";
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  return getCurrentWindow().label;
}

export async function hideThisWindow() {
  if (!inTauri) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().hide();
}
