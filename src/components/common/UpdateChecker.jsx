import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

// Keeps phones on the newest version of MediTrust.
// An app kept in "recent apps" can hold an old copy for days. Each build writes /version.json; when the person comes
// back to the app we compare it with the copy that is running. If they were away for a while we reload quietly,
// otherwise we show a small "Update" bar (so nobody loses what they are typing).
const AWAY_MS = 10 * 60 * 1000;
const RELOAD_GUARD = 'meditrust_reload_guard';

function safeReload() {
  // Never reload in a loop: at most once every 30 seconds.
  try {
    const last = Number(sessionStorage.getItem(RELOAD_GUARD) || 0);
    if (Date.now() - last < 30000) return;
    sessionStorage.setItem(RELOAD_GUARD, String(Date.now()));
  } catch (_) { /* ignore */ }
  window.location.reload();
}

export default function UpdateChecker() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const running = typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : null;
    if (import.meta.env.DEV || !running) return undefined;

    let hiddenAt = 0;
    const check = async (resumed) => {
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const { build } = await res.json();
        if (!build || build === running) return;
        if (resumed && hiddenAt && Date.now() - hiddenAt > AWAY_MS) safeReload();
        else setReady(true);
      } catch (_) { /* offline: try again next time */ }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else check(true);
    };
    // A page from an older version asks for a screen file that no longer exists: load the new version.
    const onPreloadError = () => safeReload();

    check(false);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('vite:preloadError', onPreloadError);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('vite:preloadError', onPreloadError);
    };
  }, []);

  if (!ready) return null;
  return (
    <div role="status" className="fixed inset-x-0 bottom-20 z-50 mx-auto flex w-[calc(100%-2rem)] max-w-md items-center gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-white shadow-lg">
      <RefreshCw className="h-5 w-5 flex-shrink-0" />
      <p className="flex-1 text-sm">A new version of MediTrust is ready.</p>
      <button type="button" onClick={() => window.location.reload()} className="rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-slate-900">Update</button>
    </div>
  );
}
