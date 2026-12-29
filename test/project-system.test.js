// Any project's System (#5416's phase 3, core/project-bench-model.js), read only, on the repository's whole corpus: every
// project with a silinx.json (the examples, the test designs, the exercises, the test fixtures), the ISE projects (.xise)
// imported, the old kind id. Each one's System derived: a multi-device project's its System document as it reads, any other's
// implicit (one node, a System's with no `implicit` of its own since #7200's step 3, its board, variant, device, top module and
// constraints as silinx.json says them, no link); its check
// the expected one; nothing written (every file's bytes the same before and after).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { projectBenchModel } from '../core/project-bench-model.js';
import { checkSystem } from '../core/bench-check.js';
import { resolveBoard } from '../core/devices.js';
import { importXise } from '../core/xise.js';
import { readBenchModel, BENCH_PATH as BENCH, FOLDER_BENCH_PATH } from '../core/bench-doc.js';
import { missingBench } from '../core/project-bench.js';
import { projectFromBench } from '../core/device-settings.js';
import { constraintsPaths } from '../core/bench-constraints.js';
import { normalizeCircuit } from '../core/circuit.js';
import { processorBoardOf } from '../core/processor-board.js';
import { exampleSystemText } from './example-system.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DESCRIPTIONS = execFileSync('git', ['ls-files', '*silinx.json'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n');
const XISE = execFileSync('git', ['ls-files', '*.xise'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n');

// a path as the stores give it, `/` between its folders: readdirSync's are the system's (`\\` on Windows, #5685)
const storePath = (f, sep = path.sep) => String(f).split(sep).join('/');
const filesOf = dir => fs.readdirSync(dir, { recursive: true }).map(f => storePath(f)).filter(f => fs.statSync(path.join(dir, f)).isFile()).sort();
// a project read as the stores give it to projectBenchModel: its silinx.json, its files, its System documents' and benches'
// texts (a bench-only project's System its bench's, #6477) and its constraints'; its silinx.json read with its bench's
// devices, its circuits' among them (#7925: one read without its bench is one FPGA's; #7716), one with none yet with the
// bench it gets when it opens
function project(rel) {
  const dir = path.join(ROOT, path.dirname(rel));
  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
  const files = filesOf(dir);
  const texts = Object.fromEntries(files.filter(f => /\.(sys\.json|circ\.json|ucf|xdc|pcf|lpf|cst)$/.test(f)).map(f => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
  const bench = texts[BENCH] ?? texts[FOLDER_BENCH_PATH] ?? missingBench(raw, files)?.text;
  const circuits = Object.fromEntries(Object.entries(texts).filter(([f]) => /\.circ\.json$/.test(f) && f !== BENCH && f !== FOLDER_BENCH_PATH));
  const pj = { ...raw, onBench: projectFromBench(raw, bench, circuits).onBench };
  return { dir, pj, files, texts };
}
// every file of the corpus's folders, its bytes' digest
const snapshot = dirs => Object.fromEntries(dirs.flatMap(d => filesOf(d).map(f => [path.join(d, f), crypto.createHash('sha256').update(fs.readFileSync(path.join(d, f))).digest('hex')])));
const said = d => `${d.severity}: ${d.message}`;

// what the check says of a single device project's FPGA node, from its silinx.json alone (an independent reading of its rules)
function expectedFpga(pj) {
  const out = [];
  if (!pj.top) out.push('error: fpga: an FPGA with no module');
  if (!pj.board) out.push('error: fpga: an FPGA with no board');
  else if (!resolveBoard(pj.board, { part: pj.device?.part })) out.push(`error: fpga: no FPGA board '${pj.board}'`);
  return out;   // (alone, it joins nothing, and that is no warning since #5756: a System of one node)
}

test('#5685 the corpus\'s files as the stores give them: a Windows path\'s folders joined by /, as the constraints\' paths are', () => {
  assert.equal(storePath('fpga\\uart.ucf', '\\'), 'fpga/uart.ucf');
  assert.equal(storePath('a\\b\\c.vhd', '\\'), 'a/b/c.vhd');
  assert.equal(storePath('fpga/uart.ucf', '/'), 'fpga/uart.ucf');
  // (a System's FPGA node's constraints file found among them on any system)
  const files = ['uart_avr.sys.json', 'fpga\\uart.ucf', 'uno\\hello.hex'].map(f => storePath(f, '\\'));
  const model = readBenchModel(exampleSystemText('uart-avr')).system;
  assert.deepEqual(constraintsPaths(model).filter(f => files.includes(f)), ['fpga/uart.ucf']);
});

test('#5416 phase 3: the corpus has its kinds of projects', () => {
  assert.ok(DESCRIPTIONS.length >= 80, String(DESCRIPTIONS.length));
  for (const top of ['examples/', 'test-designs/', 'test/fixtures/', 'exercises/']) assert.ok(DESCRIPTIONS.some(f => f.startsWith(top)), top);
  assert.equal(XISE.length, 3);
});

test('#5416 phase 3: every project of the corpus its System; one node as silinx.json says; its check; nothing written', () => {
  const dirs = [...new Set(DESCRIPTIONS.map(f => path.join(ROOT, path.dirname(f))))];
  const before = snapshot(dirs);
  let implicit = 0, systems = 0, designs = 0, processors = 0;
  for (const rel of DESCRIPTIONS) {
    const { pj, files, texts } = project(rel);
    const r = projectBenchModel(pj, { files, texts });
    assert.equal(r.error, null, rel);
    assert.equal(r.model.format, 'silinx-system', rel);
    if (r.implicit) {
      implicit++;
      assert.equal(r.system, null, rel);
      assert.deepEqual(r.model.links, [], rel);
      assert.equal(r.model.nodes.length, 1, rel);
      const [n] = r.model.nodes;
      // (every board of the corpus is one of the board lists': its variant from the device, never in its id, #5439)
      if (pj.board) assert.ok(resolveBoard(pj.board, { part: pj.device?.part }), `${rel}: no FPGA board '${pj.board}'`);
      if (pj.kind === 'design') {
        // (a Circuit example's: its design node, no board, device nor constraints, alone with no warning, #5779)
        designs++;
        // (a circuit alone, #7044: no top module, its bench its top)
        assert.deepEqual([n.id, n.kind, 'implicit' in n, n.module, n.board, n.device, n.constraints], ['design', 'design', false, pj.top || null, null, null, null], rel);
        assert.deepEqual(checkSystem(r.model).map(said), [], rel);
        continue;
      }
      assert.deepEqual([n.id, n.kind, 'implicit' in n, n.module, n.board, n.device, n.constraints],
        ['fpga', 'fpga', false, pj.top || null, pj.board ?? null, pj.device ?? null, pj.constraints ?? null], rel);
      const variant = pj.board ? resolveBoard(pj.board, { part: pj.device?.part })?.variant?.id ?? null : null;
      assert.equal(n.variant ?? null, variant == null ? null : String(variant), rel);
      assert.deepEqual(checkSystem(r.model).map(said), expectedFpga(pj), rel);
    } else {
      systems++;
      // (a processor board's example, #5874: its System its microcontroller node, its board silinx.json's, and its bench's
      // or its shield's circuit node, #5898, #6477)
      if (processorBoardOf(pj)) {
        processors++;
        // (its bench the System's, #6477: a bench, or a shield's)
        assert.match(r.system, /^(bench\/bench|shield\/shield)\.circ\.json$/, rel);
        assert.deepEqual(r.model.nodes.map(n => [n.kind, n.board ?? n.circuit]), [['mcu', pj.board], ['circuit', r.system]], rel);
      }
      // (a multi-device project: its System document as it reads; its check clean)
      assert.deepEqual(r.model, readBenchModel(texts[r.system], { path: r.system, project: pj }).system, rel);
      // (its FPGA nodes' pins their constraints files', #5581)
      const constraints = Object.fromEntries(constraintsPaths(r.model).filter(f => files.includes(f)).map(f => [f, fs.readFileSync(path.join(ROOT, path.dirname(rel), f), 'utf8')]));
      assert.deepEqual(Object.keys(constraints).length, r.model.nodes.filter(n => n.kind === 'fpga').length, rel);
      // (its circuit nodes' circuits, adc-pmod's: the nodes their boards reach, #5384)
      const circuits = Object.fromEntries(r.model.nodes.filter(n => n.kind === 'circuit' && n.circuit).map(n => [n.circuit, normalizeCircuit(JSON.parse(fs.readFileSync(path.join(ROOT, path.dirname(rel), n.circuit), 'utf8')))]));
      const d = checkSystem(r.model, { constraints, circuits });
      assert.deepEqual(d.filter(x => x.severity === 'error'), [], rel);
      assert.deepEqual(d.map(x => x.message), [], rel);   // (an example checks clean, #5498)
    }
  }
  assert.equal(systems, 168);   // (the System examples: uart-avr, spi-avr, i2c-avr, regs-avr, uart-fpga-pic24, uart-fpga-pico, uart-fpga-esp32, uart-fpga-microbit, uart-zynq, regs-zynq, irq-zynq, crc-zynq, uart-two-fpga; the processor boards' hundred and fifty-five, #5874, #11044, #11103, #6645, #10123, #6646, #6647, #6648, #10325; gpio-zynq's bench one FPGA's, #9683; adc-pmod's too, its Pmod and its potentiometer parts of its circuit, #7925)
  assert.equal(processors, 155);   // (blinky-, traffic-, stopwatch-, clock-, lock-, uart-arduino; the same but uart -pic24, -dspic33, -pic32; the same -pico, -esp32, -esp32s3, -esp32c3, -devkitv1, -xiaoc3, -xiaos3, -supermini, -nanoesp32, -d1mini, -nodemcu, -nano33ble, -unor4, -unor4wifi, -microbit, -nucleo, -nucleof446, -bluepill, -blackpill, -g2et, -fr2433; the same -picdem2plus; blinky-, traffic-, lock-picdem4)
  assert.equal(implicit, DESCRIPTIONS.length - 168);
  assert.equal(designs, 14);   // (the Circuit examples: gates-, breadboard-, traffic-, blinky-, stopwatch-, lock-circuit, #5779, #7044; rc-, oscillator-, debounce-, pwm-, ladder-, nightlight-circuit, #10947; isqrt-sim, #9116; reaction-chip, #11130)
  assert.deepEqual(snapshot(dirs), before);
});

test('#5416 phase 3: an ISE project imported (.xise): its System implicit, its device, top and constraints', () => {
  const before = snapshot([path.join(ROOT, 'test/fixtures/ise-xise')]);
  for (const rel of XISE) {
    const x = importXise(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
    const pj = { name: path.basename(rel, '.xise'), ...x };
    const r = projectBenchModel(pj);
    assert.equal(r.implicit, true, rel);
    const [n] = r.model.nodes;
    assert.deepEqual([n.kind, n.module, n.board, n.device, n.constraints], ['fpga', x.top || null, null, x.device, x.constraints ?? null], rel);
    assert.deepEqual(checkSystem(r.model).map(said), expectedFpga(pj), rel);
  }
  assert.deepEqual(snapshot([path.join(ROOT, 'test/fixtures/ise-xise')]), before);
});

test('#5416 phase 3: a design and simulation project; the old kind id, a profile, a module as the top; a multi-device project with no or a damaged bench', () => {
  const d = projectBenchModel({ name: 'dl', kind: 'design', top: 'adder', board: 'basys2', onBench: [] });   // (no device on its bench, #7925: not its kind)
  assert.deepEqual(d.model.nodes, [{ id: 'design', kind: 'design', module: 'adder', board: null, device: null, constraints: null, lang: 'vhdl', pins: {}, interfaces: [], x: 0, y: 0 }]);
  assert.equal(d.implicit, true);   // (the System derived, the project no multi-device one; its node no `implicit` of its own, #7200's step 3)
  // (a design a node kind of a System document since #5440, the Digital Logic profile's: alone, no warning, #5756)
  assert.deepEqual(checkSystem(d.model).map(said), []);
  // the old kind id of #5411, a profile: neither read, its bench's devices say it (#7925)
  const { pj, files, texts } = project('examples/uart-avr/silinx.json');
  assert.equal(projectBenchModel(pj, { files, texts }).implicit, false);
  assert.deepEqual(projectBenchModel({ ...pj, kind: 'codesign' }, { files, texts }), projectBenchModel(pj, { files, texts }));
  assert.deepEqual(projectBenchModel({ ...pj, kind: undefined, profile: 'embedded' }, { files, texts }), projectBenchModel({ ...pj, kind: 'system' }, { files, texts }));
  assert.equal(projectBenchModel({ ...pj, onBench: undefined, kind: 'system' }, { files, texts }).implicit, true);   // (read without its bench: one FPGA's)
  // (a multi-device project with a module as its top: its System implicit, the System document no longer its top, #5440)
  assert.equal(projectBenchModel({ ...pj, top: 'uart' }, { files, texts }).implicit, true);
  // (a project read with two devices on its bench, #7925: its bench missing, or one that does not read)
  const sys = { name: 's', onBench: pj.onBench };
  assert.equal(sys.onBench.length, 2);
  assert.deepEqual(projectBenchModel(sys, { files: ['src/a.vhd'] }), { model: null, implicit: false, system: null, error: null });
  assert.match(projectBenchModel(sys, { files: [BENCH], texts: { [BENCH]: '{' } }).error, /^not a System document/);
  // (a System document of before alone: no System, never read but by its migration, #7925)
  assert.deepEqual(projectBenchModel(sys, { files: ['s.sys.json'], texts: { 's.sys.json': '{' } }), { model: null, implicit: false, system: null, error: null });
  // (a board's variant for the device, against the boards' own lists: the Basys2-250 and -100, the Nexys2-1200; none for the Nexys3)
  const v = (board, part) => projectBenchModel({ name: 'v', board, device: { part } }).model.nodes[0].variant ?? null;
  assert.deepEqual([v('basys2', 'xc3s250e'), v('basys2', 'xc3s100e'), v('nexys2', 'xc3s1200e'), v('nexys3', 'xc6slx16'), v('nope', 'xc3s250e')], ['250', '100', '1200', null, null]);
  // (no description at all: an FPGA project's, empty)
  assert.deepEqual(projectBenchModel(null).model.nodes.map(n => [n.kind, n.module, n.board]), [['fpga', null, null]]);
});

test('#7892 a project of one node: its kind its bench\'s, not its profile: no device on it a design, an FPGA on it its node; its bench\'s text first, then the devices it was read with', async () => {
  const { missingBench } = await import('../core/project-bench.js');
  const fpga = { name: 'f', profile: 'fpga', board: 'basys2', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, top: 'top' };
  const withBoard = missingBench(fpga, []).text, empty = missingBench({ name: 'c', profile: 'logic', top: 'top' }, []).text;
  const kind = (pj, texts) => projectBenchModel(pj, { files: Object.keys(texts ?? {}), texts }).model.nodes.map((n) => [n.kind, n.module]);
  // (an FPGA project whose board was taken off its bench: a design; a circuit given a board: its FPGA's)
  assert.deepEqual(kind(fpga, { [BENCH]: empty }), [['design', 'top']]);
  assert.deepEqual(kind({ ...fpga, profile: 'logic' }, { [BENCH]: withBoard }), [['fpga', 'top']]);
  // (no bench's text: the devices it was read with, onBench; neither: one FPGA's, whatever its profile, #7925)
  assert.deepEqual(kind({ ...fpga, onBench: [] }), [['design', 'top']]);
  assert.deepEqual(kind({ ...fpga, profile: 'logic', onBench: [{ id: 'F1', kind: 'fpga', board: 'basys2', type: 'fpga-basys2' }] }), [['fpga', 'top']]);
  assert.deepEqual([kind(fpga), kind({ ...fpga, profile: 'logic' }), kind({ ...fpga, profile: undefined, kind: 'design' })], [[['fpga', 'top']], [['fpga', 'top']], [['fpga', 'top']]]);
  // (a bench that does not read: the devices it was read with)
  assert.deepEqual(kind({ ...fpga, onBench: [] }, { [BENCH]: '{' }), [['design', 'top']]);
});

test('#7785 a single FPGA project\'s bench as a System (its bench\'s Try it): its board\'s node the project\'s device, its circuit\'s; none for the others', async () => {
  const { singleBenchSystem } = await import('../core/project-bench-model.js');
  const { missingBench } = await import('../core/project-bench.js');
  const ROOT_EX = path.join(ROOT, 'examples'), read = (ex) => JSON.parse(fs.readFileSync(path.join(ROOT_EX, ex, 'silinx.json'), 'utf8'));
  for (const ex of ['gates-fpga', 'blinky-fpga']) {
    const pj = read(ex), m = JSON.parse(missingBench(pj, []).text);
    const s = singleBenchSystem(pj, m, 'bench.circ.json');
    const own = projectBenchModel(pj).model.nodes[0];
    assert.deepEqual(s.nodes.map((n) => [n.kind, n.board ?? null, n.module ?? null, n.constraints ?? null, n.circuit ?? null]),
      [['fpga', pj.board, pj.top, pj.constraints, null], ['circuit', null, null, null, 'bench.circ.json']], ex);
    assert.equal(s.nodes[0].id, m.parts[0].label, ex);   // (its bench part's label: the board's node's)
    assert.deepEqual([s.nodes[0].variant, s.nodes[0].device], [own.variant, own.device], ex);
    // (its bench with no board: none)
    assert.equal(singleBenchSystem(pj, { ...m, parts: [] }, 'bench.circ.json'), null, ex);
  }
  // (a design and simulation project's, a multi-device project's: none)
  const multi = JSON.parse(fs.readFileSync(path.join(ROOT_EX, 'uart-fpga-pico', 'bench', 'bench.circ.json'), 'utf8'));
  assert.deepEqual([singleBenchSystem(read('gates-circuit'), multi, 'bench.circ.json'), singleBenchSystem(read('uart-fpga-pico'), multi, 'bench.circ.json')], [null, null]);
});

test('#8045 regression: a multi-device project of before holding its System document (its migration refused) is what its bench holds (#7925): its stored profile not read, the document never read but by its migration', async () => {
  const K = await import('../core/project-devices.js');
  const { withBenchDevices } = await import('../core/bench-shape.js');
  assert.equal('readAsSystem' in K, false);   // (#8045's reading as its profile said gone, #7925)
  const one = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0 }], wires: [] });
  const two = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0 }, { id: 'U1', type: 'arduino-uno', x: 60, y: 0 }], wires: [] });
  const OLD = JSON.stringify({ format: 'silinx-system', version: 1, name: 'old', nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', interfaces: [] }], links: [] });
  const files = ['bench.circ.json', 'basys2/src/uart.vhd', 'old.sys.json'];
  const read = (bench, said = { profile: 'system' }) => {
    const pj = withBenchDevices({ name: 'OldSys', board: null, top: null, ...said }, bench);
    const r = projectBenchModel(pj, { files, texts: { 'old.sys.json': OLD, 'bench.circ.json': bench } });
    return [K.systemOnBench(pj), r.implicit, r.system, r.error, r.model.nodes.map((n) => [n.id, n.kind])];
  };
  // (one FPGA on its bench, its profile System's: one FPGA's, its System implicit; the document's node not in it)
  assert.deepEqual(read(one), [false, true, null, null, [['fpga', 'fpga']]]);
  // (two devices on its bench: its bench's System, the document not read)
  assert.deepEqual(read(two), [true, false, 'bench.circ.json', null, [['F1', 'fpga'], ['U1', 'mcu'], ['bench', 'circuit']]]);
  // (whatever its description said: a processor board's of before, an FPGA's)
  for (const said of [{ profile: 'system', board: 'arduino-uno' }, { profile: 'fpga' }, {}]) {
    assert.deepEqual([read(one, said), read(two, said)], [read(one), read(two)], JSON.stringify(said));
  }
});
