/**
 * The files a Bun bundle of the given entries reads, one a line. Run with Bun; nothing is written.
 *
 *   bun inputs.mjs <target> <entry>…
 */
import path from 'node:path';

const [target, ...entrypoints] = process.argv.slice(2);
const result = await Bun.build({ entrypoints, target, external: ['electron', 'node:vm'], metafile: true });
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
console.log(
  Object.keys(result.metafile.inputs)
    .map((file) => path.resolve(file))
    .join('\n'),
);
