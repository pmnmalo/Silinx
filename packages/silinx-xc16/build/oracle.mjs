// @silinx/xc16's oracle (#7812): the oracle's programs (build/oracle/) built by XC16 v2.10's own tools (build/oracle.sh's
// out/, in XC16's image) written to build/oracle.json: each program's .hex SHA-256 at each level and the compiler's
// messages; then the same programs built by the package (dist/) and compared, the differences listed. (#7815) oracle-xc/'s
// programs, built by XC16 on its own headers, the same way: build/oracle-xc.json.
//   usage: node build/oracle.mjs <dist folder> <oracle.sh's out folder> [--write]
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createXc16, LEVELS } from '../src/index.js';
import { oracleXc16 } from './oracle-crt0.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const [dist, out] = process.argv.slice(2).map((p) => path.resolve(p));
const write = process.argv.includes('--write');
const sha = (b) => createHash('sha256').update(b).digest('hex');
/** A program's folder (in build/<dir>/): its files (name → text). */
const programFiles = (dir, name) => Object.fromEntries(fs.readdirSync(path.join(HERE, dir, name)).sort()
  .map((f) => [f, fs.readFileSync(path.join(HERE, dir, name, f), 'utf8')]));

const xc16 = await createXc16({ read: (p) => fs.readFileSync(path.join(dist, p)) });
const same = await oracleXc16(dist);   // (#11063: linked with the start-up code XC16's builds are)
const diffs = [];
/** build/<dir>/'s programs: XC16's builds (oracle.sh's <out>/<sub>/) recorded, the package's compared with them. */
async function record(dir, sub) {
  const oracle = {}, programs = fs.readdirSync(path.join(HERE, dir)).sort();
  for (const p of programs) {
    oracle[p] = {};
    for (const O of LEVELS) {
      const o = path.join(out, sub, p, O.slice(1));
      const hex = fs.readFileSync(path.join(o, 'program.hex'));
      // (XC16's messages, the build's own lines: the files' paths relative to the program's folder; but the note xc16-gcc's
      // linker gives of the script it reads, "Info: Loading file: <script>", which the package's ld, given -T, does not; its
      // linker's warnings by the package's name for it, xc16-ld, not its path)
      const log = fs.readFileSync(path.join(o, 'log.txt'), 'utf8').replaceAll(`${dir}/${p}/`, '').split('\n')
        .filter((l) => l.trim() && !/^Info: Loading file: /.test(l)).join('\n').replace(/^\S*\/elf-ld: /gm, 'xc16-ld: ');
      oracle[p][O] = { hex: sha(hex), log };
      const r = await same.build({ files: programFiles(dir, p), optimize: O });
      const mine = r.log.split('\n').filter((l) => l && !l.startsWith('Program: ')).join('\n');
      if (!r.ok) diffs.push(`${p} ${O}: not built\n${r.log}`);
      else if (sha(r.hex) !== oracle[p][O].hex) diffs.push(`${p} ${O}: another .hex`);
      if (mine !== log) diffs.push(`${p} ${O}: other messages:\n  XC16: ${log}\n  here: ${mine}`);
    }
  }
  if (write) fs.writeFileSync(path.join(HERE, `${dir}.json`), `${JSON.stringify(oracle, null, 1)}\n`);
  return programs.length;
}
const n = await record('oracle', '');
// (#7815) oracle-xc/'s programs: XC16's builds on its own headers (oracle.sh's out/xc/), the package's on Silinx's
const nx = await record('oracle-xc', 'xc');
// (#5938) oracle-config/'s programs: their configuration words by #pragma config, XC16's data and Silinx's table
const nc = await record('oracle-config', 'config');
// (#5938) oracle-reactive/'s programs: the drawings' C (core/reactive-c-pic24.js) with the node's main.c
const nr = await record('oracle-reactive', 'reactive');
console.log(diffs.length ? diffs.join('\n') : `the same .hex and messages: ${n} + ${nx} + ${nc} + ${nr} programs × ${LEVELS.length} levels`);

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

// (#7816) the C library's programs (oracle-libc/): XC16's build (its own headers and libraries) and the package's
// (picolibc), each run in the PIC24 emulator; XC16's text (its results, not its .hex: that holds Microchip's code) and
// the cases where the package's differ written to build/oracle-libc.json
const libcText = await import('./oracle-libc/text.mjs');
const libc = {};
for (const p of fs.readdirSync(path.join(HERE, 'oracle-libc')).filter((f) => fs.statSync(path.join(HERE, 'oracle-libc', f)).isDirectory()).sort()) {
  libc[p] = {};
  for (const O of LEVELS) {
    const o = path.join(out, 'libc', p, O.slice(1));
    const theirs = libcText.text(fs.readFileSync(path.join(o, 'program.hex'), 'utf8'), Pic24Node);
    const log = fs.readFileSync(path.join(o, 'log.txt'), 'utf8').replaceAll(`oracle-libc/${p}/`, '').split('\n')
      .filter((l) => l.trim() && !/^Info: Loading file: /.test(l)).join('\n');
    const r = await xc16.build({ files: programFiles('oracle-libc', p), optimize: O });
    const mine = r.ok && libcText.text(r.hex, Pic24Node);
    if (theirs === null || !mine) { diffs.push(`${p} ${O}: ${theirs === null ? 'XC16\'s' : 'the package\'s'} build never finished\n${r.log}`); continue; }
    libc[p][O] = { log, text: theirs, differences: libcText.compare(theirs, mine) };
    console.log(`${p} ${O}: the package's text differs from XC16's in ${Object.keys(libc[p][O].differences).length} cases`);
  }
}
if (write) fs.writeFileSync(path.join(HERE, 'oracle-libc.json'), `${JSON.stringify(libc, null, 1)}\n`);
process.exitCode = diffs.length ? 1 : 0;
