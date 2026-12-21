/**
 * Which package a bundled file belongs to, and what that package says its licence is.
 *
 * CommonJS, since metro.config.js loads it.
 */
const fs = require('node:fs');
const path = require('node:path');

const NODE_MODULES = `${path.sep}node_modules${path.sep}`;

/**
 * The root of the installed package a file is in, or null for the project's own code. Named by
 * the path, not by the nearest package.json: packages carry inner ones (`helpers/esm/package.json`
 * with only a `type`) that name nothing.
 */
function packageDirOf(file) {
  const at = file.lastIndexOf(NODE_MODULES);
  if (at < 0) return null;
  const start = at + NODE_MODULES.length;
  const parts = file.slice(start).split(path.sep);
  const depth = parts[0].startsWith('@') ? 2 : 1;
  if (parts.length <= depth) return null;
  return file.slice(0, start) + parts.slice(0, depth).join(path.sep);
}

/** The package roots behind a bundle's files, each once. */
function packageDirsOf(files) {
  const dirs = new Set();
  for (const file of files) {
    const dir = packageDirOf(file);
    if (dir) dirs.add(dir);
  }
  return [...dirs].sort();
}

/** A package.json's licence as one SPDX expression, or '' where it names none. */
function licenseOf(manifest) {
  const { license, licenses } = manifest;
  const one = (value) => (typeof value === 'string' ? value : typeof value?.type === 'string' ? value.type : '');
  const stated = Array.isArray(licenses) && !license ? licenses.map(one).filter(Boolean).join(' OR ') : one(license);
  const id = stated.trim().replace(/^\((.*)\)$/, (whole, inner) => (inner.includes('(') ? whole : inner));
  return /^see license in/i.test(id) ? '' : id;
}

/** Where a package's source is, as a link a person can open. */
function urlOf(manifest) {
  const repository = typeof manifest.repository === 'string' ? manifest.repository : manifest.repository?.url;
  const fromRepository = (repository ?? '')
    .replace(/^git\+/, '')
    .replace(/^git:\/\//, 'https://')
    .replace(/^ssh:\/\/git@/, 'https://')
    .replace(/^git@([^:]+):/, 'https://$1/')
    .replace(/^github:/, 'https://github.com/')
    .replace(/\.git$/, '');
  const short = /^[\w.-]+\/[\w.-]+$/.test(fromRepository) ? `https://github.com/${fromRepository}` : fromRepository;
  const url = typeof manifest.homepage === 'string' && manifest.homepage ? manifest.homepage : short;
  return /^https?:\/\//.test(url) ? url : undefined;
}

/** Who a package says wrote it, for a standard licence text that has to name someone. */
function authorOf(manifest) {
  const { author } = manifest;
  const name = typeof author === 'string' ? author : author?.name;
  return (name ?? '').replace(/\s*[<(].*$/, '').trim() || undefined;
}

const manifests = new Map();

/** A package root's manifest, read once. */
function readPackage(dir) {
  let found = manifests.get(dir);
  if (!found) {
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    found = { dir, name: manifest.name, license: licenseOf(manifest), url: urlOf(manifest), author: authorOf(manifest) };
    manifests.set(dir, found);
  }
  return found;
}

module.exports = { packageDirOf, packageDirsOf, licenseOf, urlOf, authorOf, readPackage };
