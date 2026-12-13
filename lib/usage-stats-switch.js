// The anonymous usage stats switch (lib/telemetry.js) in Settings. The markup
// is static in the page: a role="switch" button, labelled by its row. It shows
// and changes the stored choice (or Firefox's own, on Firefox 140+).

import { TELEMETRY_KEY, isTelemetryEnabled, setTelemetryEnabled } from './telemetry.js';

const api = () => globalThis.browser ?? globalThis.chrome;

export function wireUsageStatsSwitch(button) {
  if (!button || button.dataset.wired === 'true') return;
  button.dataset.wired = 'true';

  const show = (on) => {
    button.setAttribute('aria-checked', String(on));
    button.disabled = false;
  };
  const read = () => {
    isTelemetryEnabled()
      .then(show)
      .catch(() => undefined);
  };

  read();
  // The install handler may store the default a moment after a page opens,
  // and another page may flip it.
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
