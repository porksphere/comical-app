const { describe, expect, test } = require('bun:test');
const fs = require('node:fs');
const path = require('node:path');

const { applyNotices } = require('./with-licence-notices.js');

describe('applyNotices', () => {
  const gradle = 'android {\n    namespace "x"\n}\n';

  test('applies the script after everything the build file sets up', () => {
    const out = applyNotices(gradle);
    expect(out.startsWith(gradle.trimEnd())).toBe(true);
    expect(out.trimEnd().endsWith('android.gradle")')).toBe(true);
  });

  test('a second prebuild adds nothing', () => {
    expect(applyNotices(applyNotices(gradle))).toBe(applyNotices(gradle));
  });

  test('names a script that exists, from the generated project', () => {
    const [, relative] = /new File\(rootDir, "([^"]+)"\)/.exec(applyNotices(gradle));
    expect(fs.existsSync(path.resolve(__dirname, '../android', relative))).toBe(true);
  });
});
