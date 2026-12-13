/**
 * Where anonymous usage stats and bug reports go (lib/telemetry.js,
 * lib/bug-report.js): the one PostHog project shared by all of the owner's
 * extensions (InstaBlocker and StayFocused use it too). The project key is
 * public by design (it can only send events, not read them). Empty key =
 * nothing is ever sent.
 */
export const POSTHOG_HOST = 'https://us.i.posthog.com';
export const POSTHOG_KEY = 'phc_vrBoCj3SB4Z6yKW6Q6hzKrNmSL4y3qhAGQ7iuctj4mFn';
