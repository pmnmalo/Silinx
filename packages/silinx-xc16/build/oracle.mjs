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
process.exitCode = diffs.length ? 1 : 0;
