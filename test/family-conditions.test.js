// No family names in the interface's conditions (#2310): web/js asks the family's profile (core/family-profile.js)
// what it offers, instead of testing `family === 'spartan6'`. A new condition on a family's name fails here; ALLOWED
// lists the ones left (file: count), and an entry leaves it once its file has none (the list only shrinks).
// core/ and server/ the same way (#6050, the architecture audit #5902: a new family should not need a place of its
// own in them), their conditions of today listed in CORE_ALLOWED; and a regular expression naming families
// (`/^(artix7|zynq)/`) counted too, in all three, in REGEX_ALLOWED.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAMILY_INFO } from '../packages/silinx-fpga/src/family.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWED = new Map([]);
// core/'s and server/'s family conditions (#6050): each to go to the family's descriptor (the audit's roadmap, wave 3)
const CORE_ALLOWED = new Map([
  ['core/blockram.js', 7], ['core/clocking.js', 1], ['core/flow-ide.js', 1], ['core/flow-models-nextpnr.js', 3], ['core/ila-insert.js', 1],
  ['core/ila.js', 3], ['core/isesch-prims.js', 1], ['core/open-bitstream.js', 2], ['core/usb-program.js', 2],
  ['server/ise.js', 2], ['server/mcp-capture.js', 2], ['server/open-flow-run.js', 1], ['server/open-flow.js', 3], ['server/programmer.js', 5],
]);
// the regular expressions that name two families or more (an alternation of their ids), in web/js, core/ and server/
const REGEX_ALLOWED = new Map([['web/js/new-source.js', 1], ['web/js/xadc-wizard.js', 1], ['server/ise.js', 2], ['server/mcp-wizards.js', 1]]);

const ids = Object.keys(FAMILY_INFO).join('|');
const lit = `['"\`](?:${ids})['"\`]`;
// a comparison with a family's id on either side, a switch's case, or a list of ids tested with includes()
const CONDITION = new RegExp(`(?:[=!]==?\\s*${lit})|(?:${lit}\\s*[=!]==?)|(?:\\bcase\\s+${lit})|(?:\\[\\s*${lit}(?:\\s*,\\s*${lit})*\\s*\\]\\s*\\.includes\\()`);

// a regular expression's alternation of two family ids (`artix7|kintex7`)
const REGEX = new RegExp(`\\b(?:${ids})\\|(?:${ids})\\b`);

// the lines of a source that `re` matches: [line numbers]. Comments do not count.
function linesMatching(text, re) {
  const out = [];
  text.split('\n').forEach((line, i) => {
    const code = line.replace(/^\s*(\/\/|\*|\/\*).*$/, '').replace(/\s\/\/\s.*$/, '');
    if (re.test(code)) out.push(i + 1);
  });
  return out;
}
/** The family conditions of a source: [line numbers]. Comments do not count. */
export const familyConditions = text => linesMatching(text, CONDITION);
/** The regular expressions of a source that name families: [line numbers]. Comments do not count. */
export const familyRegexes = text => linesMatching(text, REGEX);

// the counts of `find` per file of `dirs` checked against `allowed`: none new, none fewer than listed
function ratchet(dirs, find, allowed, what) {
  const found = new Map();
  for (const f of dirs.flatMap(sources)) {
    const n = find(fs.readFileSync(path.join(ROOT, f), 'utf8')).length;
    if (n) found.set(f, n);
  }
  const fresh = [...found].filter(([f, n]) => n > (allowed.get(f) || 0)).map(([f, n]) => `${f}: ${n}`);
  assert.deepEqual(fresh, [], what);
  const gone = [...allowed].filter(([f, n]) => (found.get(f) || 0) < n).map(([f]) => f);
  assert.deepEqual(gone, [], 'fewer than listed: lower or remove the entry');
}

function sources(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(e => {
    const p = `${dir}/${e.name}`;
    return e.isDirectory() ? sources(p) : /\.m?js$/.test(e.name) ? [p] : [];
  });
}

test('the scan finds the conditions it is for, and not the profile\'s questions', () => {
  for (const line of ["if (family === 'spartan6') x();", "const s6 = plan.family !== \"spartan6\";", "x = 'ice40' === f;",
    "switch (f) { case 'spartan3e': }", "if (['spartan3e', 'spartan6'].includes(family)) {}", 'if (fam == `artix7`) {}']) {
    assert.deepEqual(familyConditions(line), [1], line);
  }
  for (const line of ["if (familyProfile(family).clock?.manager === 'pll') {}", "const DEFAULT = { family: 'spartan3e' };",
    "// family === 'spartan6' in a comment", " * family === 'spartan6'", "deviceFamily(d) || 'spartan3e'", "if (bitDb === 's6') {}"]) {
    assert.deepEqual(familyConditions(line), [], line);
  }
});

test('web/js tests no family by its name, but those still listed', () => {
  ratchet(['web/js'], familyConditions, ALLOWED, 'family conditions in web/js: ask the family\'s profile (core/family-profile.js) instead');
});

test('#6050 core/ and server/ test no family by its name, but those still listed', () => {
  ratchet(['core', 'server'], familyConditions, CORE_ALLOWED, 'family conditions in core/ or server/: ask the family\'s profile (core/family-profile.js) or its info (packages/silinx-fpga/src/family.js) instead');
});

test('#6050 no regular expression names families, but those still listed', () => {
  for (const line of ["get hidden() { return !/^(artix7|kintex7|spartan7|zynq)/.test(f); }", "const XC7 = /^(?:zynq|artix7)$/;"]) assert.deepEqual(familyRegexes(line), [1], line);
  for (const line of ["const OK = /^(ucf|xdc)$/;", "// /^(artix7|zynq)/ in a comment", "if (/spartan6/.test(f)) {}"]) assert.deepEqual(familyRegexes(line), [], line);
  ratchet(['web/js', 'core', 'server'], familyRegexes, REGEX_ALLOWED, 'a regular expression of family names: ask the family\'s profile instead');
});
