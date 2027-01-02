/**
 * Build-time flag: is the on-device Hermes profiler present in THIS build?
 *
 * True in any dev build (`__DEV__`), OR in a special "profiling release" build where CI bakes in
 * `EXPO_PUBLIC_COMICAL_PROFILING=1`. That lets us capture a Hermes trace from a RELEASE binary —
 * where the dev-mode instrumentation that dominates (and distorts) a dev profile is gone — while
 * keeping the profiler and its native pod (see `react-native.config.js`) out of the real production
 * app.
 *
 * `process.env.EXPO_PUBLIC_*` is inlined by Expo at build time, so in a normal production build this
 * folds to `false` and Metro dead-code-strips the profiler `require` in `app/_layout.tsx`.
 */
export const PROFILING_ENABLED = __DEV__ || process.env.EXPO_PUBLIC_COMICAL_PROFILING === '1';

/**
 * Build-time flag: is this a build made to try a change, not to be lived in? True in a dev build
 * and in a pull request's own builds (the `ios-pr` and `android-pr` channels), which is where a
 * change is looked at on a device before it merges. It opens the Developer settings and makes
 * their "Use mock data" toggle real, since a change is often to something no installed source
 * serves yet. Compared against literals so that it folds to `false` in a nightly or a release.
 */
export const TRIAL_BUILD =
  __DEV__ ||
  process.env.EXPO_PUBLIC_COMICAL_BUILD_CHANNEL === 'ios-pr' ||
  process.env.EXPO_PUBLIC_COMICAL_BUILD_CHANNEL === 'android-pr';
