/**
 * Every production bundle is checked against the notices document as it is written, so no build
 * ships a package whose licence text is not in the app. The generator runs the same bundles with
 * `COMICAL_NOTICES_RECORD` naming a file, and reads from it what each one held.
 */
const fs = require('node:fs');

const { readDocument, staleMessage, uncovered } = require('./notices');
const { packageDirsOf } = require('./packages');

// Static rendering bundles the app a second time to run at build time; that copy is never shipped.
const SERVER = new Set(['node', 'react-server']);

function withNotices(config, { env = process.env, document = readDocument } = {}) {
  const serialize = config.serializer.customSerializer;
  if (!serialize) throw new Error('withNotices wraps the serializer Expo sets: apply it to the config Expo returns.');
  config.serializer.customSerializer = (entryPoint, preModules, graph, options) => {
    const { platform, customTransformOptions } = graph.transformOptions;
    if (platform && !SERVER.has(customTransformOptions?.environment)) {
      const dirs = packageDirsOf([...preModules.map((module) => module.path), ...graph.dependencies.keys()]);
      if (env.COMICAL_NOTICES_RECORD) {
        fs.appendFileSync(env.COMICAL_NOTICES_RECORD, `${JSON.stringify({ surface: platform, dirs })}\n`);
      } else if (!options.dev) {
        const missing = uncovered(dirs, platform, document());
        if (missing.length) throw new Error(staleMessage(platform, missing));
      }
    }
    return serialize(entryPoint, preModules, graph, options);
  };
  return config;
}

module.exports = { withNotices };
