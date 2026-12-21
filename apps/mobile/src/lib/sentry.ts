// DSN is intentionally not secret (write-only, safe to expose client-side per
// Sentry's own docs) — same pattern as API_BASE in data/api.ts.
export const SENTRY_DSN =
  process.env.EXPO_PUBLIC_SENTRY_DSN ??
  'https://940637967e832057b44b527fb1122774@o4511662386446336.ingest.us.sentry.io/4511662559526912';

// Which CI build produced this binary — baked in by each workflow's job-level env (see
// build-ios-reusable.yml / build-android-reusable.yml / build-desktop-reusable.yml): ios-devclient,
// ios-nightly, ios-pr, ios-release, ios-e2e, android-nightly, android-pr, android-release,
// android-e2e, desktop-nightly, desktop-pr, desktop-release, web-pages, web-docker. Unset outside CI (a local `bun run dev`/`bun start` Metro session), so crashes from
// local iteration are still distinguishable from every shipped build.
//
// Defined HERE, and re-exported by lib/build-info.ts as `BUILD_CHANNEL` (the About screen shows the
// same value), rather than the other way round: this module must stay import-free so `bun test` can
// load sentry.test.ts without dragging in build-info's `react-native` import, whose Flow-typed
// index.js the runner can't parse.
export const SENTRY_BUILD_CHANNEL = process.env.EXPO_PUBLIC_COMICAL_BUILD_CHANNEL || 'local-dev';

// The `*-e2e` channels are Maestro's CI builds (e2e.yml), driven by an XCTest/UIAutomator
// synthetic tap/type harness on top of GitHub's macOS runners — capped at 3 vCPUs for the iOS
// Simulator, versus 6+ on a real device or a developer's own Mac. That contention routinely trips
// the native App Hang watchdog on an ordinary TextInput.focus() (COMICAL-APP-1M/1K/1D: every
// occurrence was build_type "simulator" + this exact channel, none ever seen on a real device or a
// manual dev-client run) — noise, not a reproducible app defect. `enableAppHangTracking` is
// disabled for exactly these channels; every other channel, including a developer's own simulator,
// keeps it, since a real hang there is still actionable.
export const isE2eBuildChannel = (channel: string): boolean => channel.endsWith('-e2e');

type Crumb = { category?: string; message?: string; data?: { [key: string]: unknown } };
type Report = { message?: string; exception?: { values?: { value?: string }[] } };

const ADDRESS = /\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>)\]]+/gi;

/** Text without the addresses in it. An address names the source, the series and what was searched. */
export const withoutAddresses = (text: string): string => text.replace(ADDRESS, '[url]');

const REQUESTS = new Set(['xhr', 'fetch', 'http']);
const TOUCHES = new Set(['touch', 'ui.multiClick']);

/**
 * A crash report says what broke, never what was being read; the site's Privacy page promises it.
 * Sentry's own breadcrumbs don't keep that: a request's carries its address, and a touch's is
 * labelled with the touched view's accessibility label or test id, a series' title on a card. So a
 * request keeps its method and status, a touch its component, and any other text loses its
 * addresses. Breadcrumbs reach the native SDK, and so a native crash's report, only through here.
 */
export function scrubBreadcrumb<T extends Crumb>(crumb: T): T {
  const kept: Crumb = crumb;
  const { category = '', data } = kept;
  if (REQUESTS.has(category)) {
    kept.message = undefined;
    kept.data = { method: data?.method, status_code: data?.status_code };
  } else if (TOUCHES.has(category)) {
    const path = Array.isArray(data?.path)
      ? data.path.map(({ name, element, file }: { name?: string; element?: string; file?: string }) => ({ name, element, file }))
      : [];
    kept.message = `Touch event within element: ${path[0]?.name ?? 'unknown'}`;
    kept.data = typeof data?.clickCount === 'number' ? { clickCount: data.clickCount, path } : { path };
  } else {
    if (kept.message !== undefined) kept.message = withoutAddresses(kept.message);
    if (data) {
      // A console breadcrumb's `arguments` are the logged values themselves, already joined into its message.
      delete data.arguments;
      if (typeof data.url === 'string') data.url = '[url]';
    }
  }
  return crumb;
}

/** The same for the error itself: a failed request's message can quote the address it asked for. */
export function scrubReport<T extends Report>(report: T): T {
  const kept: Report = report;
  if (kept.message !== undefined) kept.message = withoutAddresses(kept.message);
  for (const exception of kept.exception?.values ?? []) {
    if (exception.value !== undefined) exception.value = withoutAddresses(exception.value);
  }
  return report;
}
