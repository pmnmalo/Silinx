// View C Model against the simulator (#9760): a random module on the event-driven simulator, and its C model
// (core/hdl-c.js) compiled by the host's C compiler with the undefined-behaviour sanitizer, the same input vectors, the
// outputs compared after each. A bit the simulator has as x or z is not compared (the model is two-state).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { hdlToC } from '../../core/hdl-c.js';
import { CC } from '../c-helpers.js';
import { differ } from './writers-lib.mjs';
import { verilogDesign } from './writers-verilog-gen.mjs';
import { vhdlDesign } from './writers-vhdl-gen.mjs';
import { elaborated, simulated, stimulus, shown } from './writers-sim.mjs';
import { KNOWN_C_MODEL } from './writers-known.mjs';

const WINDOWS = process.platform === 'win32';
// (-w: a random design compares a value with itself, or a bit with 5, and the compiler says so; the model's own warnings
// are test/hdl-c.test.js's)
const FLAGS = ['-std=c99', '-w', '-O0', ...(WINDOWS ? [] : ['-fsanitize=undefined', '-fno-sanitize-recover=all'])];

/** The C program of a model on the vectors: a line each, the outputs in hex. */
function program(m, text, vecs) {
  const set = (v) => m.inputs.filter((i) => i.name !== m.clock).map((i) => `s.${i.name} = 0x${v[i.name.toLowerCase()].toString(16)}ULL;`).join(' ');
  const show = `printf("${m.outputs.map(() => '%llx').join(' ')}\\n", ${m.outputs.map((o) => `(unsigned long long)s.${o.name}`).join(', ')});`;
  return `${text}\n#include <stdio.h>\nint main(void) {\n  ${m.top}_t s; ${m.top}_init(&s);\n${vecs.map((v) => `  ${set(v)} ${m.top}_${m.clock ? 'step' : 'eval'}(&s); ${show}`).join('\n')}\n  return 0;\n}\n`;
}

/** check(design, { alter }): alter(text) -> text changes the model (the tests: a fault put in on purpose). */
export function checkCModel(design, { alter = null } = {}) {
  let elab, reference;
  // (elaborated twice: the simulator's run changes the design's values)
  try { elab = elaborated(design.path, design.lang, design.text, design.top); reference = elaborated(design.path, design.lang, design.text, design.top); } catch (e) { return { status: 'invalid', kind: 'design', reason: e.message }; }
  let m;
  try { m = hdlToC(elab); } catch (e) {
    return e.constructor.name === 'CModelError' ? { status: 'refused', reason: e.message } : { status: 'fault', kind: 'exception', reason: `View C Model stopped: ${e.message}`, report: e.stack };
  }
  const vecs = stimulus(design, reference), want = simulated(reference, design.clock, vecs);
  const text = alter ? alter(m.text) : m.text;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-writers-'));
  let lines;
  try {
    const c = path.join(dir, 'm.c'), exe = path.join(dir, WINDOWS ? 'm.exe' : 'm');
    fs.writeFileSync(c, program(m, text, vecs));
    const said = (e) => String(e.stderr || e.message).split('\n').filter((l) => /error/.test(l)).slice(0, 3).map((l) => l.replace(/^.*?m\.c:/, 'm.c:')).join('\n') || e.message;
    try { execFileSync(CC, [...FLAGS, '-o', exe, c], { stdio: ['ignore', 'ignore', 'pipe'] }); } catch (e) { return { status: 'fault', kind: 'compile', reason: `the C does not compile: ${said(e)}`, report: text }; }
    try { lines = execFileSync(exe, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000 }).trim().split(/\r?\n/); } catch (e) { return { status: 'fault', kind: 'undefined', reason: `the C does not run: ${said(e)}`, report: text }; }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  const rows = lines.map((l) => l.split(' '));
  for (const [j, o] of m.outputs.entries()) {
    const w = want[o.name.toLowerCase()], got = rows.map((r) => BigInt(`0x${r[j]}`).toString(2).padStart(o.w, '0'));
    const k = w.findIndex((x, i) => differ(x, got[i]));
    if (k >= 0) return { status: 'fault', kind: 'value', reason: `vector ${k}, ${o.name}: ${w[k]} in the simulator, ${got[k]} in the C`, report: `${shown(vecs[k])}\n${text.slice(text.indexOf('typedef struct'))}` };
  }
  return { status: 'pass' };
}

export const cModel = {
  name: 'c-model', title: 'View C Model', known: KNOWN_C_MODEL, steps: 100,
  design: (seed) => (seed % 2 ? vhdlDesign(seed) : verilogDesign(seed / 2)),
  check: checkCModel,
};
