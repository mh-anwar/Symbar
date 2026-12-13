// The anonymous usage stats switch (lib/telemetry.js) on the welcome page and
// in Settings. The markup is static in each page: a role="switch" button,
// labelled by its row. Nothing is sent before the user has seen it: once it is
// on screen showing its value, it records that (markTelemetryDisclosed) and
// the background may send.

import {
  TELEMETRY_KEY,
  isTelemetryEnabled,
  markTelemetryDisclosed,
  setTelemetryEnabled,
} from './telemetry.js';

const api = () => globalThis.browser ?? globalThis.chrome;

export function wireUsageStatsSwitch(button) {
  if (!button || button.dataset.wired === 'true') return;
  button.dataset.wired = 'true';
  let loaded = false;

  const show = (on) => {
    button.setAttribute('aria-checked', String(on));
    button.disabled = false;
    if (!loaded) {
      loaded = true;
      watchDisclosure(button);
    }
  };
  const read = () => {
    isTelemetryEnabled()
      .then(show)
      .catch(() => undefined);
  };

  read();
  // The install handler may store the default a moment after the welcome page
  // opens, and another page may flip it.
  api().storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[TELEMETRY_KEY]) read();
  });

  button.addEventListener('click', () => {
    const next = button.getAttribute('aria-checked') !== 'true';
    button.setAttribute('aria-checked', String(next));
    // Called inside the click: Firefox only asks for permission then.
    setTelemetryEnabled(next)
      .then(show)
      .catch(() => show(!next));
  });
}

/** Disclosed once the switch, with its value, has actually been on screen. */
function watchDisclosure(el) {
  const mark = () => markTelemetryDisclosed().catch(() => undefined);
  if (typeof IntersectionObserver === 'undefined') {
    mark();
    return;
  }
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) {
      io.disconnect();
      mark();
    }
  });
  io.observe(el);
}
