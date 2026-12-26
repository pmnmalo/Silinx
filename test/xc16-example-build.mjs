// Test helper (not a test file): a PIC24 example's program (#7898: its C, examples/<name>/pic/*.c and .h) built by
// Silinx's XC16 in this process, as the local server's Build builds it (core/xc16-open-build.js: each .c compiled at -O1
// with -g and -Wall, linked with the package's runtime), the package kept in the tests' shared folder (SILINX_XC16_DIR,
// else the system's temporary folder's silinx-xc16-tests/<version>; downloaded by the first run, as avr-gcc's tests do).
//
//   exampleBuild(dir)   { hex, log (XC16's lines: none, no warning), code } of the folder `dir` (an example's pic/)
//   withoutProgram(P, name, ex)     a project made from the example `ex` without its pic node's program (its C deleted)
//   asAssembly(P, name, ex, prog)   a project made from the example `ex` given its program in assembly, as the examples
//                                   were before #7898 (test/fixtures/pic24-asm/<prog>.asm): its C deleted, the .asm in
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { XC16_OPEN } from '../core/xc16-pin.js';
import { XC16_DEVICES } from '../core/xc16-compile.js';
import { openXc16Steps, runOpenXc16Steps } from '../core/xc16-open-build.js';

const ROOT = path.join(import.meta.dirname, '..');

process.env.SILINX_XC16_DIR ??= path.join(os.tmpdir(), 'silinx-xc16-tests', XC16_OPEN.version);
const built = new Map();

/** Why the dsPIC33's C is not built in this run, or false (#11044): the package pinned is the last with no dsPIC33 support. A newer
 *  one's pin runs its tests, with nothing to change here. */
export const NO_DSPIC33 = XC16_OPEN.version === '0.1.2' && 'the pinned @silinx/xc16 0.1.2 builds no dsPIC33: run once a newer version is published and pinned';
// (the example's folder, its node's: its device)
const DEVICE = { pic: XC16_DEVICES['explorer-1632'], dspic: XC16_DEVICES['explorer-1632-dspic33'] };

/** The program of the folder `dir` (its .c and .h; its name says its device, DEVICE): { code, hex, log }, built once a process. */
export function exampleBuild(dir) {
  if (!built.has(dir)) built.set(dir, (async () => {
    const { serverXc16 } = await import('../server/xc16-open.js');
    const xc16 = await serverXc16();
    const files = {};
    for (const f of fs.readdirSync(dir).filter((f) => /\.[ch]$/.test(f))) files[`src/${f}`] = fs.readFileSync(path.join(dir, f));
    const units = Object.keys(files).filter((f) => /\.c$/.test(f)).sort();
    const lines = [];
    const r = await runOpenXc16Steps(xc16, openXc16Steps({ id: 'pic', mcpu: DEVICE[path.basename(dir)].mcpu, units }), files, { log: (l) => lines.push(l) });
    const hex = r.out['out/pic.hex'];
    return { code: r.code, log: lines.join('\n'), hex: hex == null ? null : typeof hex === 'string' ? hex : new TextDecoder().decode(hex) };
  })());
  return built.get(dir);
}

/** The project `name` (made from the example `ex`) without its pic node's program, its C and headers (P: server/projects.js). */
export async function withoutProgram(P, name, ex) {
  for (const f of fs.readdirSync(path.join(ROOT, 'examples', ex, 'pic')).filter((f) => /\.[ch]$/.test(f))) await P.deleteFile(name, `pic/${f}`);
}

/** The project `name` (made from the example `ex`) given its program `prog` in assembly in place of its C (P: server/projects.js). */
export async function asAssembly(P, name, ex, prog) {
  await withoutProgram(P, name, ex);
  await P.writeFile(name, `pic/${prog}.asm`, fs.readFileSync(path.join(ROOT, 'test/fixtures/pic24-asm', `${prog}.asm`), 'utf8'));
}
