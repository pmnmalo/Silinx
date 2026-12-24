// The example projects (examples/gates-fpga … micro80) on the Basys 3 and the Nexys A7 (#3760), the Arty S7 and the Zybo Z7 (#3895: a
// Spartan-7, a Zynq-7000's PL) through AMD Vivado ML Standard 2025.2 (#1649), as
// test/ise/examples.test.js builds them with ISE (opt-in: it needs Vivado's Docker image, on the ISE machine):
//   - Vivado builds each example (synth_design, opt_design, place_design, route_design, the timing, write_bitstream)
//     with no error and the expected warnings (CRITICAL WARNING and WARNING alike: none, but traffic's and pong's
//     outputs driven by a constant, micro80's light8080 core's unread bits), through server/vivado.js as
//     the application runs it, the board's XDC as Silinx writes it (#3142);
//   - every net routed, the board clock's constraint met, DRC with no error and the expected findings (none, CFGBVS-1
//     neither: the XDC's CFGBVS and CONFIG_VOLTAGE; but stopwatch's DSP pipelining advice, and on the Zybo Z7 ZPS7-1, a Zynq's
//     PL with no processing system), and a .bit for the board's part.
// Vivado runs alone on that machine (8 GB): one example after another.
//
//   SILINX_VIVADO_TESTS=1 SILINX_ISE_HOST=user@host node --test test/vivado/examples.test.js
//   SILINX_ISE_HOST=local: the image on this machine; SILINX_VIVADO_IMAGE (default xilinx/vitis-hls:2025.2);
//   SILINX_VIVADO_BOARDS=arty-s7,zybo-z7: those boards only (default: all of them; RealDigital's Boolean and Urbana too, #6643)
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXAMPLES, VIVADO_TARGETS, exampleProject } from '../examples-lib.mjs';
import { DRAWN_EXAMPLES, exampleProjectIn } from '../examples-sv-lib.mjs';
import { vivadoExamplesConfig, vivadoWarnings, vivadoDrc, VIVADO_WARNINGS, VIVADO_TEST_BOARDS } from '../vivado-examples-config.mjs';

const IMAGE = process.env.SILINX_VIVADO_IMAGE || 'xilinx/vitis-hls:2025.2';
const enabled = process.env.SILINX_VIVADO_TESTS === '1';
// the host only from the environment (never written in a file)
const LOCAL = process.env.SILINX_ISE_HOST === 'local';
const HOST = LOCAL ? null : /^(?:([\w.-]+)@)?([\w.:-]+)$/.exec(process.env.SILINX_ISE_HOST || '');
const skip = !enabled ? 'set SILINX_VIVADO_TESTS=1 to run the Vivado tests' : !HOST && !LOCAL ? 'set SILINX_ISE_HOST=user@host (the machine with the Vivado Docker image), or local (the image here)' : false;
let tmp;
before(() => {
  if (skip) return;
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-vivado-'));
  // the user's remoteDir, read before the test's own configuration replaces theirs (#1916)
  const config = vivadoExamplesConfig({ host: LOCAL ? null : { user: HOST[1], host: HOST[2] }, image: IMAGE });
  process.env.SILINX_CONFIG_DIR = path.join(tmp, 'cfg');
  fs.mkdirSync(process.env.SILINX_CONFIG_DIR, { recursive: true });
  fs.writeFileSync(path.join(process.env.SILINX_CONFIG_DIR, 'config.json'), JSON.stringify(config));
});

const PARTS = { basys3: ['xc7a35t', '7a35tcpg236'], 'cmod-a7': ['xc7a35t', '7a35tcpg236'], 'nexys-a7': ['xc7a100t', '7a100tcsg324'], 'arty-s7': ['xc7s50', '7s50csga324'], 'zybo-z7': ['xc7z020', '7z020clg400'], 'arty-z7': ['xc7z020', '7z020clg400'],
  'pynq-z1': ['xc7z020', '7z020clg400'], 'pynq-z2': ['xc7z020', '7z020clg400'], 'cora-z7': ['xc7z010', '7z010clg400'],
  boolean: ['xc7s50', '7s50csga324'], urbana: ['xc7s50', '7s50csga324'] };
const ONLY = process.env.SILINX_VIVADO_BOARDS ? process.env.SILINX_VIVADO_BOARDS.split(',') : null;
// (the Arty A7's, #6635: the Silinx toolchain's alone yet; Vivado's builds of it not measured, #6661: VIVADO_TEST_BOARDS)
for (const b of VIVADO_TEST_BOARDS.filter(b => !ONLY || ONLY.includes(b))) for (const name of EXAMPLES) {
  test(`Vivado builds example ${name} for the ${b} with no warnings, routed, timed, DRC clean`, { skip, timeout: 60 * 60000 }, async () => {
    const { dir, project } = exampleProject(name, { board: b }, tmp);
    await vivadoBuild(name, b, dir, project);
  });
}
// (#8034, phase 5) the examples with drawings in SystemVerilog (their drawings' HDL a .sv each, core/sv-writer.js) on
// Vivado's own boards: Vivado reads the .sv as SystemVerilog, the same warnings, DRC and timing as the example's
for (const b of VIVADO_TARGETS.map(t => t.board).filter(b => VIVADO_TEST_BOARDS.includes(b) && (!ONLY || ONLY.includes(b)))) for (const name of DRAWN_EXAMPLES) {
  test(`Vivado builds example ${name} in SystemVerilog for the ${b} with no warnings, routed, timed, DRC clean`, { skip, timeout: 60 * 60000 }, async () => {
    const { dir, project } = await exampleProjectIn(name, { board: b }, tmp, 'systemverilog');
    assert.ok(project.files.some(f => f.path.endsWith('.sv')));
    await vivadoBuild(name, b, dir, project);
  });
}

async function vivadoBuild(name, b, dir, project) {
  const { createJob } = await import('../../server/jobs.js');
  const { runVivado } = await import('../../server/vivado.js');
  const { resolveBoard } = await import('../../server/devices.js');
  assert.match(project.constraints, /\.xdc$/);
  const board = resolveBoard(project.board).board;
  const job = createJob('example', j => runVivado(j, { project, projectDir: dir, steps: ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'], board }));
  while (job.status === 'running') await new Promise(r => setTimeout(r, 1000));
  assert.equal(job.status, 'ok', job.lines.filter(l => /ERROR/.test(l)).join('\n'));
  assert.deepEqual(vivadoWarnings(job.lines), VIVADO_WARNINGS[b][name]);
  const r = JSON.parse(fs.readFileSync(path.join(dir, 'build', 'reports.json'), 'utf8'));
  assert.equal(r.source, 'vivado');
  assert.equal(r.par.routed, true, JSON.stringify(r.par));
  assert.deepEqual(r.drc.rules.map(x => [x.rule, x.severity, x.description, x.checks]), vivadoDrc(b, name));
  assert.equal(r.drc.errors + r.drc.criticalWarnings, 0);
  // the board clock's period met (gates has no clock: no constraint to time)
  if (name === 'gates-fpga') assert.equal(r.timing.noConstraints, true);
  else {
    assert.equal(r.timing.met, true, JSON.stringify(r.timing));
    assert.ok(r.timing.maxFreqMHz > 100, `${r.timing.maxFreqMHz} MHz`);
  }
  assert.deepEqual(r.messages, { errors: 0, criticalWarnings: 0, warnings: VIVADO_WARNINGS[b][name].length });
  // (compressed: the board's XDC sets BITSTREAM.GENERAL.COMPRESS)
  assert.ok(r.bit?.size > 1e5, `a .bit for the ${PARTS[b][0]}`);
  assert.equal(r.bit.header.part, PARTS[b][1]);
}
