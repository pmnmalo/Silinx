// A project's kind (#3780, core/project-start.js): what New Project makes, an FPGA project, a design and simulation project
// (no board, no constraints, no HDL shown) or a multi-device one; the refusals and their messages. No change of kind (#7925
// A3: no profile, no mode, a project is what its bench holds): its helpers gone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CIRCUIT_ORDER } from '../core/examples.js';
import { DESIGN_ONLY_MESSAGES as M, ON_BENCH, noDevice, oneFpga } from '../core/project-devices.js';
import { DESIGN_KIND, asDesignProject, asSystemProject, startById } from '../core/project-start.js';
import { withBenchDevices } from '../core/bench-shape.js';
import { FOLDER_BENCH_PATH } from '../core/bench-doc.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const design = { name: 'd', kind: 'design', board: null, constraints: null, device: { part: 'xc3s250e' }, files: [], [ON_BENCH]: [] };

test('noDevice: no device on its bench; read without its bench, one FPGA\'s, whatever its kind (#7925)', () => {
  assert.equal(DESIGN_KIND, 'design');
  const { [ON_BENCH]: _, ...said } = design;
  assert.deepEqual([design, said, { kind: 'fpga' }, {}, null, undefined].map(noDevice), [true, false, false, false, false, false]);
  // (every example with a device on its bench, but the Circuit versions, Circuit projects', #5757: read with their bench,
  // an example with none one FPGA's)
  for (const ex of fs.readdirSync(path.join(ROOT, 'examples')).filter(e => fs.existsSync(path.join(ROOT, 'examples', e, 'silinx.json')))) {
    const bench = path.join(ROOT, 'examples', ex, FOLDER_BENCH_PATH);
    if (!fs.existsSync(bench)) continue;
    const pj = withBenchDevices(JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', ex, 'silinx.json'), 'utf8')), fs.readFileSync(bench, 'utf8'));
    assert.equal(noDevice(pj), CIRCUIT_ORDER.includes(ex), ex);
  }
});

test('#5133 #5754 the design project\'s start: a circuit, whose words say nothing of FPGA or HDL', () => {
  const c = startById('circuit');
  assert.deepEqual([c.kind, noDevice(design)], [DESIGN_KIND, true]);
  assert.equal(c.about, 'No device at start: a breadboard and its supply on its bench, where gates, flip-flops and chips are wired; schematics, truth tables and state machines, drawn and simulated.');
  assert.doesNotMatch(`${c.label} ${c.about}`, /FPGA|HDL/);
});

test('the HDL rule gone (#7892): no refusal of an HDL file nor its hidden message; the flow\'s kept', async () => {
  const K = { ...await import('../core/project-start.js'), ...await import('../core/project-devices.js') };
  for (const n of ['addRefusal', 'hdlFile']) assert.equal(n in K, false, n);
  for (const n of ['hdl', 'hidden', 'language', 'notation']) assert.equal(n in M, false, n);
  assert.equal(M.flow('d'), 'the project \'d\' has no device on its bench: place a board or a device on it to implement or program it');
});

test('#8149 the flow refusal: no "try" nor "emulate" (Try it runs a bench with no device), the interface\'s words, in Portuguese too', async () => {
  const { WIZARDS_PT_PATTERNS } = await import('../web/js/i18n-wizards.js');
  const msg = M.flow('d');
  assert.doesNotMatch(msg, /emulate|try/);
  const pt = WIZARDS_PT_PATTERNS.find(([re]) => re.test(msg));
  assert.ok(pt, 'translated');
  assert.equal(msg.replace(pt[0], pt[1]), 'o projeto \'d\' não tem nenhum dispositivo na bancada: coloque nela uma placa ou um dispositivo para o implementar ou programar');
});

test('#7925 A3 no change of kind: its helpers and its messages gone', async () => {
  const K = { ...await import('../core/project-start.js'), ...await import('../core/project-devices.js') };
  for (const n of ['asFpgaProject', 'toDesignProject', 'ownSources', 'hdlSideFile']) assert.equal(n in K, false, n);
  for (const n of ['toDesign', 'toDesignNote', 'toFpgaNote']) assert.equal(n in M, false, n);
  assert.deepEqual(Object.keys(M), ['ise', 'flow']);
});

test('asDesignProject / asSystemProject: no board, no constraints, no profile; a design project\'s bench to hold no device; the rest kept', () => {
  const fpga = { name: 'p', board: 'basys2', device: { part: 'xc3s250e' }, constraints: 'constraints/top.ucf', top: 't', files: [{ path: 'sim/tb.vhd', role: 'sim' }] };
  const d = asDesignProject(fpga);
  assert.deepEqual(d, { ...fpga, board: null, constraints: null, [ON_BENCH]: [] });
  assert.deepEqual([noDevice(d), oneFpga(d), 'profile' in d], [true, false, false]);
  assert.deepEqual([fpga.kind, ON_BENCH in fpga], [undefined, false], 'not changed in place');
  const s = asSystemProject(fpga);
  assert.deepEqual(s, { ...fpga, board: null, constraints: null, top: '' });
  assert.equal('profile' in s, false);
});
