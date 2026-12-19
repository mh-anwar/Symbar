// Symbar's own errors in the panel and the quick popup, passed to the
// background as { type: 'symbar:error' } (lib/telemetry.js checks them again
// and sends them only if usage stats are on). The page's own errors are
// ignored: only errors whose file or stack is one of Symbar's files count.
// Plain script, loaded before the others; running it again is harmless.
(() => {
  if (globalThis.SymbarErrors) return;
  globalThis.SymbarErrors = true;

  const api = () => globalThis.browser ?? globalThis.chrome;
  const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

  function base() {
    try {
      return api()?.runtime?.getURL('') || '';
    } catch {
      return ''; // extension was updated or removed
    }
  }

  function forward(mechanism, error, filename, lineno, colno, fallback) {
    const own = base();
    if (!own) return;
    let stack = text(error?.stack, 20000);
    if (!stack.includes(own)) {
      // Not ours unless it was thrown from one of our files.
      if (!text(filename, 2000).startsWith(own)) return;
      stack = `Error\n    at ${filename}:${lineno | 0}:${colno | 0}`;
    }
    let message;
    if (error && typeof error.message === 'string') message = error.message;
    else if (typeof error === 'string') message = error;
    else if (typeof fallback === 'string') message = fallback;
    try {
      api()
        .runtime.sendMessage({
          type: 'symbar:error',
          mechanism,
          error: { name: text(error?.name, 60), message: typeof message === 'string' ? message.slice(0, 2000) : undefined, stack },
        })
        .catch?.(() => undefined);
    } catch {
      // background not reachable
    }
  }

  window.addEventListener('error', (e) => forward('onerror', e.error, e.filename, e.lineno, e.colno, e.message));
  window.addEventListener('unhandledrejection', (e) => forward('onunhandledrejection', e.reason));
})();
