// @silinx/xc16's oracle (#7812): the oracle's programs (build/oracle/) built by XC16 v2.10's own tools (build/oracle.sh's
// out/, in XC16's image) written to build/oracle.json: each program's .hex SHA-256 at each level and the compiler's
// messages; then the same programs built by the package (dist/) and compared, the differences listed.
//   usage: node build/oracle.mjs <dist folder> <oracle.sh's out folder> [--write]
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createXc16, LEVELS } from '../src/index.js';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const [dist, out] = process.argv.slice(2).map((p) => path.resolve(p));
const write = process.argv.includes('--write');
const sha = (b) => createHash('sha256').update(b).digest('hex');
/** A program's folder: its files (name → text). */
const programFiles =(name) => Object.fromEntries(fs.readdirSync(path.join(HERE, 'oracle', name)).sort()
  .map((f) => [f, fs.readFileSync(path.join(HERE, 'oracle', name, f), 'utf8')]));

const xc16 = await createXc16({ read: (p) => fs.readFileSync(path.join(dist, p)) });
const programs = fs.readdirSync(path.join(HERE, 'oracle')).sort();
const oracle = {}, diffs = [];
for (const p of programs) {
  oracle[p] = {};
  for (const O of LEVELS) {
    const o = path.join(out, p, O.slice(1));
    const hex = fs.readFileSync(path.join(o, 'program.hex'));
    // (XC16's messages, the build's own lines: the files' paths relative to the program's folder; but the note xc16-gcc's
    // linker gives of the script it reads, "Info: Loading file: <script>", which the package's ld, given -T, does not)
    const log = fs.readFileSync(path.join(o, 'log.txt'), 'utf8').replaceAll(`oracle/${p}/`, '').split('\n')
      .filter((l) => l.trim() && !/^Info: Loading file: /.test(l)).join('\n');
    oracle[p][O] = { hex: sha(hex), log };
    const r = await xc16.build({ files: programFiles(p), optimize: O });
    const mine = r.log.split('\n').filter((l) => l && !l.startsWith('Program: ')).join('\n');
    if (!r.ok) diffs.push(`${p} ${O}: not built\n${r.log}`);
    else if (sha(r.hex) !== oracle[p][O].hex) diffs.push(`${p} ${O}: another .hex`);
    if (mine !== log) diffs.push(`${p} ${O}: other messages:\n  XC16: ${log}\n  here: ${mine}`);
  }
}
if (write) fs.writeFileSync(path.join(HERE, 'oracle.json'), `${JSON.stringify(oracle, null, 1)}\n`);
console.log(diffs.length ? diffs.join('\n') : `the same .hex and messages: ${programs.length} programs × ${LEVELS.length} levels`);

// (#7810) the helpers program: XC16's build (its libraries' helpers, without the bit counts they lack) and the package's,
// each run in the PIC24 emulator, their results against JavaScript's (oracle-libs/helpers.mjs); XC16's differences from
// them written to build/oracle-libs.json (its results, not its .hex: that holds Microchip's code)
const { Pic24Node } = await import('../../silinx-pic24/src/index.js');
const helpers = await import('./oracle-libs/helpers.mjs');
const libs = { helpers: {} }, libDiffs = [];
const source = { 'helpers.c': fs.readFileSync(path.join(HERE, 'oracle-libs/helpers/helpers.c'), 'utf8') };
for (const O of LEVELS) {
  const o = path.join(out, 'libs/helpers', O.slice(1));
  const words = helpers.results(fs.readFileSync(path.join(o, 'program.hex'), 'utf8'), Pic24Node);
  const log = fs.readFileSync(path.join(o, 'log.txt'), 'utf8').replaceAll('oracle-libs/helpers/', '').split('\n')
    .filter((l) => l.trim() && !/^Info: Loading file: /.test(l)).join('\n');
  if (!words) { libDiffs.push(`helpers ${O}: XC16's build never finished`); continue; }
  libs.helpers[O] = { words: words.length, log, differences: helpers.compare(words, helpers.expected({ bits: false })) };
  const r = await xc16.build({ files: source, optimize: O });
  const mine = r.ok && helpers.results(r.hex, Pic24Node);
  if (!mine) { libDiffs.push(`helpers ${O}: the package's build ${r.ok ? 'never finished' : `failed\n${r.log}`}`); continue; }
  const d = helpers.compare(mine, helpers.expected());
  if (Object.keys(d).length) libDiffs.push(`helpers ${O}: the package's results differ from JavaScript's at ${Object.keys(d).slice(0, 8).join(', ')}…`);
  libDiffs.push(`helpers ${O}: XC16's differ from JavaScript's at ${Object.keys(libs.helpers[O].differences).length} words`);
}
if (write) fs.writeFileSync(path.join(HERE, 'oracle-libs.json'), `${JSON.stringify(libs, null, 1)}\n`);
console.log(libDiffs.join('\n'));
process.exitCode = diffs.length ? 1 : 0;
