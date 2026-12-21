#!/usr/bin/env node
// Silinx - the PIC24 oracle's programs built (#5483): test/fixtures/pic24-mplab/src/<name>.s assembled and linked by
// Silinx's XC16 (@silinx/xc16, the version core/xc16-pin.js pins, on its own runtime: no Microchip code) into
// hex/<name>.hex, and programs.json's steps and sha256 written: how many instructions MDB steps through
// (scripts/pic24-mplab-traces.mjs), silinx-pic24's steps to the program's _done loop and two more, and the .hex's SHA-256
// (a trace made of another build is refused by the comparison). Run after changing a program; the .hex files and
// programs.json are committed, and test/xc16-pic24-trace-programs.test.js checks they are this script's.
//
//   node scripts/pic24-trace-programs.mjs [--check]     (--check: build and compare, write nothing; exit 1 if stale)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pic24Node } from '../packages/silinx-pic24/src/index.js';
import { sha256 } from '../test/pic24-trace-lib.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DIR = path.join(ROOT, 'test/fixtures/pic24-mplab');
const MAX_STEPS = 5000;

/** A program's .hex built from its source by `xc16` (createXc16's): { hex, done (its _done's address) }; an error with
 *  the tools' messages if it did not build. */
export async function buildProgram(xc16, name) {
  const src = fs.readFileSync(path.join(DIR, 'src', `${name}.s`), 'utf8');
  const r = await xc16.build({ files: { [`${name}.s`]: src } });
  if (!r.ok) throw new Error(`${name}.s did not build:\n${r.log}`);
  const m = /^\s*0x([0-9a-f]+)\s+_done\s*$/mi.exec(r.map);
  if (!m) throw new Error(`${name}.s: no _done in its map (.global _done)`);
  return { hex: r.hex, done: parseInt(m[1], 16), log: r.log };
}

/** silinx-pic24's steps from the reset to the program's _done loop (`done`), and two more. */
export function stepsTo(hex, done, name = '') {
  const { cpu } = new Pic24Node({ hex });
  for (let n = 0; n < MAX_STEPS; n++) {
    if (cpu.pc === done) return n + 2;
    cpu.step();
  }
  throw new Error(`${name}: no _done (0x${done.toString(16)}) in ${MAX_STEPS} steps (at 0x${cpu.pc.toString(16)})`);
}

async function main() {
  const check = process.argv.includes('--check');
  const { serverXc16 } = await import('../server/xc16-open.js');
  const xc16 = await serverXc16({ log: (l) => console.log(l) });
  const list = JSON.parse(fs.readFileSync(path.join(DIR, 'programs.json'), 'utf8'));
  let stale = 0, failed = 0;
  fs.mkdirSync(path.join(DIR, 'hex'), { recursive: true });
  for (const p of list.programs) {
    const { hex, done } = await buildProgram(xc16, p.name);
    const file = path.join(DIR, 'hex', `${p.name}.hex`), sum = sha256(hex);
    let steps;
    try { steps = stepsTo(hex, done, p.name); } catch (e) {
      // (the .hex kept, to see why: a program that never reaches its end is wrong, in it or in the emulator)
      if (!check) fs.writeFileSync(file, hex);
      console.error(e.message); failed++; continue;
    }
    const same = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === hex && p.steps === steps && p.sha256 === sum;
    if (!same) stale++;
    console.log(`${p.name}: ${steps} steps${same ? '' : check ? ' (stale)' : ' (written)'}`);
    if (!check) { fs.writeFileSync(file, hex); Object.assign(p, { steps, sha256: sum }); }
  }
  if (!check) {
    const text = `{\n  "programs": [\n${list.programs.map((p) => `    { ${JSON.stringify(p).slice(1, -1).replace(/([:,])(?=["[\d])/g, '$1 ')} }`).join(',\n')}\n  ]\n}\n`;
    fs.writeFileSync(path.join(DIR, 'programs.json'), text);
  }
  if (failed) process.exit(1);
  if (check && stale) { console.error(`${stale} program(s) stale: node scripts/pic24-trace-programs.mjs`); process.exit(1); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
