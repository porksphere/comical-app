/**
 * Which licences the app may ship under.
 *
 * The app is distributed as a binary with no source beside it, so every licence here asks for
 * nothing more than its notice kept with the copy, which the notices file is. Anything else — a
 * licence that asks for source (GPL, LGPL, MPL, EPL), limits use (FSL, BUSL, a non-commercial
 * Creative Commons), or that nobody has read — stops the generator until a person decides.
 */
const ALLOWED = new Set([
  '0BSD',
  'Apache-2.0',
  'BlueOak-1.0.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'CC0-1.0',
  'ISC',
  'MIT',
  'MIT-0',
  'OFL-1.1',
  'Python-2.0',
  'Unlicense',
  'Zlib',
]);

/**
 * Packages a person has read and decided on, each with the licence that was read and why it is
 * fine. An entry whose licence no longer matches the package's stops applying.
 */
const REVIEWED = {};

/** An SPDX expression as a tree: an id, or `and` / `or` over two sides. */
function parse(expression) {
  const tokens = expression.match(/\(|\)|[^\s()]+/g) ?? [];
  let at = 0;
  const either = () => {
    let left = both();
    while (/^or$/i.test(tokens[at] ?? '')) {
      at++;
      left = { or: [left, both()] };
    }
    return left;
  };
  const both = () => {
    let left = one();
    while (/^and$/i.test(tokens[at] ?? '')) {
      at++;
      left = { and: [left, one()] };
    }
    return left;
  };
  const one = () => {
    const token = tokens[at++];
    if (token === '(') {
      const inner = either();
      at++;
      return inner;
    }
    if (/^with$/i.test(tokens[at] ?? '')) {
      at += 2;
      return { id: `${token} WITH ${tokens[at - 1]}` };
    }
    return { id: token ?? '' };
  };
  const tree = either();
  return at < tokens.length ? { id: expression } : tree;
}

function permits(tree, allowed) {
  if (tree.or) return tree.or.some((side) => permits(side, allowed));
  if (tree.and) return tree.and.every((side) => permits(side, allowed));
  return allowed.has(tree.id);
}

/**
 * Why a package may not ship, or undefined where it may. A choice of licences (`OR`) passes if
 * any one does; a combination (`AND`) only if every one does.
 */
function objection({ name, license }, { allowed = ALLOWED, reviewed = REVIEWED } = {}) {
  if (reviewed[name]?.license === license) return undefined;
  if (!license) return `${name} names no licence`;
  if (permits(parse(license), allowed)) return undefined;
  return `${name} is under ${license}, which is not a licence the app ships under`;
}

module.exports = { ALLOWED, REVIEWED, parse, permits, objection };
