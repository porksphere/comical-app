/**
 * The licence text a package ships, or the licence's standard text where it ships none.
 */
const fs = require('node:fs');
const path = require('node:path');

const LICENSE_FILE = /^(licen[sc]e|copying|unlicense)([-._].*)?$/i;
const NOTICE_FILE = /^notice([-._].*)?$/i;
const CODE = /\.(c?js|mjs|ts|json|map|html?)$/i;

const STANDARD = path.join(__dirname, 'texts');

/** Between two texts held as one. */
const SEPARATOR = '\n\n----------\n\n';

/** A text as it is stored: Unix line ends, no trailing blanks, so equal texts compare equal. */
function tidy(text) {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .trim();
}

const paragraphs = (text) => new Set(text.split(/\n\s*\n/).map((part) => part.replace(/\s+/g, ' ').trim()).filter(Boolean));

/** Whether one text says everything another does, however each is wrapped, spaced and broken into paragraphs. */
function holds(outer, inner) {
  const said = outer.replace(/\s+/g, ' ');
  return [...paragraphs(inner)].every((part) => said.includes(part));
}

function filesMatching(dir, pattern) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && pattern.test(entry.name) && !CODE.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en'));
}

/** The licence's standard text naming a copyright holder, or undefined where there is no template for it. */
function standardText(license, holder) {
  const file = path.join(STANDARD, `${license}.txt`);
  if (!/^[\w.-]+$/.test(license) || !fs.existsSync(file)) return undefined;
  return tidy(fs.readFileSync(file, 'utf8').replace('{holder}', holder));
}

/** Who holds the copyright in a package that ships no licence file and names no author. */
const HOLDERS = JSON.parse(fs.readFileSync(path.join(__dirname, 'holders.json'), 'utf8'));

/**
 * Everything a package's licence asks to travel with it: its licence files, then its NOTICE files
 * (Apache-2.0 section 4(d)). Several files are each headed by their name. A package that ships
 * none gets its licence's standard text under its holder's name; where that can't be written,
 * `problem` says what a person has to supply. Nothing is guessed.
 */
function licenseText({ dir, name, license, author }, holders = HOLDERS) {
  const files = [...filesMatching(dir, LICENSE_FILE), ...filesMatching(dir, NOTICE_FILE)];
  const texts = files.map((file) => ({ file, text: tidy(fs.readFileSync(path.join(dir, file), 'utf8')) })).filter(({ text }) => text);
  if (texts.length === 1) return { text: texts[0].text };
  if (texts.length > 1) return { text: texts.map(({ file, text }) => `${file}\n\n${text}`).join(SEPARATOR) };
  const holder = holders[name] ?? author;
  if (!holder) return { problem: `${name} ships no licence file and names no author: add its copyright holder to scripts/licenses/holders.json` };
  const text = standardText(license, holder);
  if (!text) return { problem: `${name} ships no licence file, and ${license || 'the licence it names'} has no standard text: add scripts/licenses/texts/${license}.txt` };
  return { text };
}

module.exports = { SEPARATOR, tidy, paragraphs, holds, standardText, licenseText };
