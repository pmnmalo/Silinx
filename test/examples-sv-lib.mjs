// The examples in SystemVerilog (#8034, phase 5; the maintainer's D7: every example opens with SystemVerilog as its Preferred
// Language, and its tests run in it too): an example made in SystemVerilog as New Project makes it (exampleProjectIn, through
// core/example-language.js), built by the Silinx toolchain on a board, is the same design as the example made in Verilog:
// the same bitstream, byte for byte (but a .bit's date and time: bitBytes), and the same warnings, line for line. Its drawings' HDL is SystemVerilog's (a .sv each,
// core/sv-writer.js), its HDL written by hand the example's. The test files: examples-sv.test.js (every example on the
// Basys2-250, the drawings' examples' testbenches), examples-sv-s3e-s6, -lattice, -gowin, -xc7, -cyclone5 (the drawings'
// examples on every other board of the Silinx toolchain's lists).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compile, elaborate } from '../core/compile.js';
import '../core/c-hdl-ready.js';   // (viewHdl of a C source)
import { isCSource, viewHdl } from '../core/view-hdl.js';
import { synthesisSources } from '../core/translate-off.js';
import { exampleBoard, exampleProject, silinxFlow, targetName, targetsFor } from './examples-lib.mjs';

/** An example as a project folder for a target (exampleProject's), in the Preferred Language `language` ('verilog',
 *  'systemverilog'…) as New Project and the MCP's new_project_from_example make it (core/example-language.js'
 *  exampleInLanguage): its drawings' HDL made again in it, its HDL written by hand as the example has it. The folder,
 *  <name>-<target>-<language>, is a project of the workspace `into` (SILINX_WORKSPACE, set to it).
 *  { dir, project, lines: the console's }. */
export async function exampleProjectIn(name, target, into, language) {
  process.env.SILINX_WORKSPACE = into;
  const { dir: made } = exampleProject(name, target, into);
  const project = `${path.basename(made)}-${language}`, dir = path.join(into, project);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(made, dir);
  const { exampleInLanguage } = await import('../core/example-language.js');
  const { lines } = await exampleInLanguage(await import('../server/projects.js'), project, language, { example: name });
  return { dir, project: JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')), lines };
}

/** A project folder's sources, as examples-lib's example() reads an example's (a C function's module its HDL made from the
 *  C): { sources: as the simulation reads them, design: as synthesis does }. */
export function projectSources(dir, project) {
  const sources = project.files.map(f => ({ ...f, text: fs.readFileSync(path.join(dir, f.path), 'utf8') }));
  const src = path.join(dir, 'src');
  for (const f of (fs.existsSync(src) ? fs.readdirSync(src) : []).filter(isCSource)) {
    const r = viewHdl(`src/${f}`, fs.readFileSync(path.join(src, f), 'utf8'), { lang: project.preferredLanguage });
    if (r.errors.length) throw new Error(r.errors.join('; '));
    sources.unshift({ path: `src/${f}.${r.lang === 'vhdl' ? 'vhd' : 'v'}`, lang: r.lang, role: 'design', text: r.text });
  }
  return { sources, design: synthesisSources(sources.filter(s => s.role === 'design')) };
}

/** A project's self-checking testbench (its simTop) run in Silinx's simulator for `until` ps, as examples-lib's
 *  runTestbench runs an example's: { passed, log, warnings }. */
export async function projectTestbench(sources, simTop, until) {
  const { Simulator } = await import('../core/simulator.js');
  const { primitiveSources } = await import('../core/unisim.js');
  const lib = compile([...primitiveSources(sources), ...sources]);
  const errs = lib.errors.filter(e => e.severity === 'error');
  if (errs.length) throw new Error(errs.map(e => `${e.file}:${e.line} ${e.message}`).join('; '));
  const des = elaborate(lib, simTop);
  const eerr = des.diags.filter(e => e.severity === 'error');
  if (eerr.length) throw new Error(eerr.map(e => `${e.file}:${e.line} ${e.message}`).join('; '));
  const sim = new Simulator(des, { files: new Map(sources.map(s => [s.path, s.text])) });
  for (const s of des.signals) s.wave = null;
  for (let t = until / 200; ; t += until / 200) {
    const st = sim.run(Math.min(t, until));
    if (st.finished || t >= until || sim.log.some(e => /Simulation finished OK|ERROR/.test(e.text))) break;
  }
  const log = sim.log.map(e => e.text);
  return { passed: log.some(l => /Simulation finished OK/.test(l)) && !log.some(l => /ERROR/.test(l)) && !sim.log.some(e => e.kind === 'error'), log,
    warnings: [...des.diags.filter(e => e.severity === 'warning').map(e => e.message), ...sim.log.filter(e => e.kind === 'warning').map(e => e.text)] };
}

/** The examples whose drawings make HDL (their HDL in SystemVerilog differs from their Verilog's); the others' HDL is all
 *  written by hand, the same in either language (examples-sv.test.js checks both lists). */
export const DRAWN_EXAMPLES = ['gates-fpga', 'traffic-fpga', 'blinky-fpga', 'lock-fpga'];

/** An example's HDL sources (its files' entries in .v or .sv) of a project made by exampleProjectIn. */
export const hdlFiles = project => project.files.map(f => f.path).filter(p => /\.s?v$/.test(p)).sort();

// a bitstream's bytes but the time it was made: a Xilinx .bit's header fields c and d, its date and time (the 7-series'
// bitgen writes the time of day, #8034), dropped; any other bitstream (.bin, .fs, .rbf) as it is
const XILINX_BIT = Buffer.from([0x00, 0x09, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0x00, 0x00, 0x01]);
export function bitBytes(buf) {
  if (!buf.subarray(0, 13).equals(XILINX_BIT)) return buf;
  const kept = [buf.subarray(0, 13)];
  let i = 13;
  while (i < buf.length && buf[i] !== 0x65) {   // (a, b, c, d: a key, a 2-byte length, the string; e: the data's length, the data)
    const end = i + 3 + buf.readUInt16BE(i + 1);
    if (buf[i] !== 0x63 && buf[i] !== 0x64) kept.push(buf.subarray(i, end));
    i = end;
  }
  return Buffer.concat([...kept, buf.subarray(i)]);
}
const bitstream = job => job.lines.map(l => /^Bitstream: build\/(\S+) \(/.exec(l)?.[1]).find(Boolean);
const warnings = job => job.lines.filter(l => /warning/i.test(l));

/** Builds `name` in Verilog and in SystemVerilog on the target `t` (the flow's `steps`), in `into`: the two jobs ok, the same
 *  bitstream and the same warnings; the SystemVerilog project's sources its drawings' .sv where the Verilog one has their .v. */
export async function sameAsVerilog(name, t, into, steps) {
  const built = {};
  for (const language of ['verilog', 'systemverilog']) {
    const { dir, project } = await exampleProjectIn(name, t, into, language);
    const job = await silinxFlow(dir, project, steps);
    assert.equal(job.status, 'ok', `${name} in ${language}: ${job.lines.slice(-30).join('\n')}`);
    const bit = bitstream(job);
    assert.ok(bit, `${name} in ${language}: no bitstream`);
    built[language] = { project, warnings: warnings(job), bytes: bitBytes(fs.readFileSync(path.join(dir, 'build', bit))), bit };
  }
  const v = built.verilog, sv = built.systemverilog;
  assert.equal(sv.project.verilogStandard, 'sv');
  // (the same files, a drawing's .sv for its .v; a .sv only in an example with drawings)
  assert.deepEqual(hdlFiles(sv.project).map(p => p.replace(/\.sv$/, '.v')).sort(), hdlFiles(v.project));
  assert.equal(hdlFiles(sv.project).some(p => p.endsWith('.sv')), DRAWN_EXAMPLES.includes(name), name);
  assert.equal(sv.bit, v.bit);
  assert.ok(sv.bytes.equals(v.bytes), `${name} on the ${targetName(t)}: the SystemVerilog build's ${sv.bit} is not the Verilog build's (but its time)`);
  assert.deepEqual(sv.warnings, v.warnings);
  return built;
}

/** The tests of `examples` (the drawings' examples by default) on `targets` (a family's list; a target's `examples` kept). */
export function svBoardTests(title, targets, into, { steps = ['synth', 'translate', 'par', 'bitgen'], examples = DRAWN_EXAMPLES } = {}) {
  describe(title, { concurrency: 2 }, () => {
    for (const name of examples) {
      for (const t of targetsFor(name, targets).map(x => exampleBoard(name, x))) {
        test(`example ${name} on the ${targetName(t)} in SystemVerilog: the Verilog build's bitstream and warnings`, { timeout: 600000 }, async () => {
          await sameAsVerilog(name, t, into, steps);
        });
      }
    }
  });
}
