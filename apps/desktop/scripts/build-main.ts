/**
 * Bundle the main process.
 *
 * The `@comical/*` packages are TypeScript source with no build step — the mobile app feeds them
 * straight to Metro, and the server runs them under Bun. Electron's main process is Node, so they
 * get bundled here instead: one pass resolves the `@comical/*` aliases out of `tsconfig.json` and
 * inlines everything (hono, cheerio, zod, @noble) into a single CJS file.
 *
 * `electron` stays external — the runtime injects it, it isn't installed into the bundle. Node
 * builtins (`node:vm`, which is what actually executes bridge bundles) are external by target.
 *
 * Uses the `Bun.build()` API rather than shelling out to `bun build`: this runs on a Windows CI
 * runner too, and the API sidesteps the shell quoting and line-continuation differences entirely.
 */
import { copyFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";

const DESKTOP = join(import.meta.dir, "..");
const OUT = join(DESKTOP, "build");
const NOTICES = join(DESKTOP, "..", "mobile", "scripts", "licenses", "cli.js");

// The preload runs sandboxed, where `require` reaches nothing but `electron` — so it is a bundle of
// its own rather than a chunk of main's.
for (const name of ["main", "preload"]) {
  const outfile = join(OUT, `${name}.cjs`);
  await rm(outfile, { force: true });

  const result = await Bun.build({
    entrypoints: [join(DESKTOP, `src/${name}.ts`)],
    target: "node",
    format: "cjs",
    external: ["electron"],
    // CI sets it from the workflow's `channel` input; it names the Release the build updates from.
    define: { "process.env.COMICAL_BUILD_CHANNEL": JSON.stringify(process.env.COMICAL_BUILD_CHANNEL ?? "") },
    outdir: OUT,
    naming: `${name}.cjs`,
    metafile: true,
  });

  if (!result.success) {
    for (const log of result.logs) console.error(log);
    throw new Error(`${name} bundle failed`);
  }

  // Every package inlined here has its licence text in the app's notices, or the build stops.
  const inputs = Object.keys(result.metafile?.inputs ?? {}).map((file) => resolve(file));
  const checked = Bun.spawnSync([process.execPath, NOTICES, "bundle", "desktop"], {
    stdin: Buffer.from(inputs.join("\n")),
    stdout: "inherit",
    stderr: "inherit",
  });
  if (checked.exitCode !== 0) throw new Error(`${name} bundle is not covered by the licence notices`);

  console.log(`${name} → ${outfile}`);
}

// The licence texts of what the renderer and these bundles are built on, as a file in the installed
// app beside Electron's own (electron-builder.yml, extraResources).
const rendered = Bun.spawnSync([process.execPath, NOTICES, "render", join(OUT, "third-party-licenses.txt"), "web", "desktop"], {
  stdout: "inherit",
  stderr: "inherit",
});
if (rendered.exitCode !== 0) throw new Error("the licence notices did not render");

// Read at runtime from beside the bundles (src/icon.ts).
for (const name of ["icon.ico", "icon.png"]) await copyFile(join(DESKTOP, "assets", name), join(OUT, name));
await rm(join(OUT, "tray.png"), { force: true });
