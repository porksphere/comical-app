// Metro config for use in a workspace monorepo.
//
// watchFolders + nodeModulesPaths let Metro resolve modules from the monorepo root
// and any workspace package, not just apps/mobile/node_modules. This is what lets the
// `@comical/*` packages resolve from the `external/comical` submodule (mapped via
// extraNodeModules below) whose source and node_modules live outside this app dir.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');
const path = require('path');
const fs = require('fs');

const { withNotices } = require('./scripts/licenses/metro');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');
// The `comical` git submodule — source of the on-device runtime (@comical/*) the embedded transport
// bundles on native (see modules/comical-runtime/SETUP.md). Under monorepoRoot, so watchFolders
// already covers it; its own node_modules (hono/zod/cheerio) is added below.
const comicalRoot = path.resolve(monorepoRoot, 'external/comical');

// getSentryExpoConfig wraps expo/metro-config's getDefaultConfig and also
// injects a Debug ID into the bundle, which the uploaded sourcemap needs to
// correlate against at symbolication time.
const config = getSentryExpoConfig(projectRoot);

// Expo's cache store opens a file per module with nothing bounding how many at once, and with the
// cache warm Metro asks for the whole graph before the first read has finished. Node on Windows
// holds 8,189 files open and the web graph is past that, so every page was a 500 (EMFILE) on any
// start but a cold one.
const MAX_CACHE_READS = 512;
for (const store of config.cacheStores) {
  const get = store.get.bind(store);
  const waiting = [];
  let reading = 0;
  store.get = async (key) => {
    if (reading < MAX_CACHE_READS) reading++;
    else await new Promise((resolve) => waiting.push(resolve));
    try {
      return await get(key);
    } finally {
      // A waiter takes the slot over rather than it being freed and claimed again.
      const next = waiting.shift();
      if (next) next();
      else reading--;
    }
  };
}

config.watchFolders = [monorepoRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
  // The submodule's installed deps (hono, zod, …) that @comical/* import at runtime.
  path.resolve(comicalRoot, 'node_modules'),
];

// Honor the @comical/* packages' `exports` maps so the app can import their Node-free subpaths
// (@comical/host-server/router, @comical/registry/fetcher) without pulling the node:fs barrels.
config.resolver.unstable_enablePackageExports = true;

// Android's Compose menus draw Material Symbols from vector drawables
// (src/components/icons/material-symbols.ts), which Metro has to serve as assets.
config.resolver.assetExts = [...config.resolver.assetExts, 'xml'];

// Resolve the @comical/* specifiers to the submodule packages (they aren't installed as npm deps —
// only their transitive leaf deps live in the submodule's node_modules, above). The embedded
// transport imports only the Node-free entry points; web never imports them (startup.web.ts no-op).
config.resolver.extraNodeModules = {
  ...config.resolver.extraNodeModules,
  // The reusable RN embedding layer — the app's single runtime entry into the on-device runtime.
  '@comical/host-rn': path.resolve(comicalRoot, 'packages/host-rn'),
  '@comical/host-server': path.resolve(comicalRoot, 'packages/host-server'),
  '@comical/registry': path.resolve(comicalRoot, 'packages/registry'),
  '@comical/core': path.resolve(comicalRoot, 'packages/core'),
  '@comical/library': path.resolve(comicalRoot, 'packages/library'),
  // The offline-downloads manifest domain — bundled on native by host-rn's embedded downloads
  // wiring (Downloads over the on-device store); Node-free. Never imported on web.
  '@comical/downloads': path.resolve(comicalRoot, 'packages/downloads'),
  // Bundled on native by host-rn's embedded library wiring (Library + ComicalRuntime over the
  // on-device store); Node-free. Never imported on web (startup.web.ts is a no-op).
  '@comical/runtime': path.resolve(comicalRoot, 'packages/runtime'),
  '@comical/contract': path.resolve(comicalRoot, 'packages/contract'),
  // Library sync (change logs + version vectors) — platform-agnostic; the device engine runs it
  // over the on-device store and reaches the hub with the app's own `fetch`.
  '@comical/sync': path.resolve(comicalRoot, 'packages/sync'),
};

// DEV-ONLY: on-device Hermes profiler upload sink (see src/components/dev-profiler.tsx).
// The phone can't reach a separate port on a Public-network dev machine (Windows Firewall
// only allows Metro's own port), so the profiler POSTs its trace to Metro itself at
// `<metro-host>:<metro-port>/_devprofile` and this middleware writes it to a gitignored
// `.devprofile/received.hermesprofile`. This only runs on the `expo start` dev server —
// it's never in a production app bundle. Temporary tooling; safe to delete with the profiler.
const PROFILE_OUT = path.resolve(projectRoot, '.devprofile', 'received.hermesprofile');
const priorEnhance = config.server && config.server.enhanceMiddleware;
config.server = config.server || {};
config.server.enhanceMiddleware = (metroMiddleware, server) => {
  const base = priorEnhance ? priorEnhance(metroMiddleware, server) : metroMiddleware;
  return (req, res, next) => {
    if (req.method === 'POST' && (req.url || '').split('?')[0] === '/_devprofile') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        try {
          const buf = Buffer.concat(chunks);
          fs.mkdirSync(path.dirname(PROFILE_OUT), { recursive: true });
          fs.writeFileSync(PROFILE_OUT, buf);
          console.log(`[devprofile] received ${buf.length} bytes -> .devprofile/received.hermesprofile`);
          res.writeHead(200, { 'content-type': 'text/plain' });
          res.end('ok');
        } catch (e) {
          res.writeHead(500, { 'content-type': 'text/plain' });
          res.end('err: ' + (e && e.message ? e.message : String(e)));
        }
      });
      return;
    }
    return base(req, res, next);
  };
};

// react-native-screens 5.0 beta: its web stub for the TurboModule sits in fabric/legacy while the index
// still imports fabric/NativeScreensModule, which calls TurboModuleRegistry (absent on web) at load.
// Point web at the stub until a release ships with the two back together.
const priorResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = priorResolve ?? context.resolveRequest;
  if (
    platform === 'web' &&
    moduleName === './fabric/NativeScreensModule' &&
    /[\\/]react-native-screens[\\/]/.test(context.originModulePath)
  ) {
    return resolve(context, './fabric/legacy/NativeScreensModule', platform);
  }
  return resolve(context, moduleName, platform);
};

module.exports = withNotices(config);
