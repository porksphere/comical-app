/**
 * Applies scripts/licenses/android.gradle to the Android app: a release build lists what it links
 * and stops where the licence notices do not cover it, as every production bundle does.
 *
 * Local Expo config plugin; referenced from app.json.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const APPLY = 'apply from: new File(rootDir, "../scripts/licenses/android.gradle")';

function applyNotices(contents) {
  return contents.includes(APPLY) ? contents : `${contents.trimEnd()}\n\n${APPLY}\n`;
}

module.exports = function withLicenceNotices(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      throw new Error('with-licence-notices: expected a groovy app/build.gradle');
    }
    cfg.modResults.contents = applyNotices(cfg.modResults.contents);
    return cfg;
  });
};
module.exports.applyNotices = applyNotices;
