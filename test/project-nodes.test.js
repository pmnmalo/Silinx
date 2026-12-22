// A project's nodes (#5414, #5416's phase 2, core/project-device-info.js): one node for an FPGA project, as a System's (its device's
// folder, #7200's step 3), and for a design and simulation project (nothing written), a multi-device project's nodes from its System document, each with its files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { projectDeviceInfo } from '../core/project-device-info.js';
import { writeSystem, newSystem, systemFileText, BENCH_PATH } from '../core/bench-doc.js';
import { partDef } from '../core/circuit-parts.js';
import { EXAMPLE_ORDER, SYSTEM_ORDER } from '../core/examples.js';
import { withBenchDevices } from '../core/bench-shape.js';

const example = name => {
  const dir = new URL(`../examples/${name}/`, import.meta.url);
  const pj = JSON.parse(fs.readFileSync(new URL('silinx.json', dir), 'utf8'));
  const files = fs.readdirSync(dir, { recursive: true }).map(f => String(f).replaceAll('\\', '/')).filter(f => fs.statSync(new URL(f, dir)).isFile());
  // (its System its bench's, #6477: its circuits' texts too)
  const texts = Object.fromEntries(files.filter(f => /\.(sys|circ)\.json$/.test(f)).map(f => [f, fs.readFileSync(new URL(f, dir), 'utf8')]));
  // (read with its bench, as the project is opened, #7925: what its bench holds, no type of project read)
  const bench = texts[BENCH_PATH] ?? texts[`bench/${BENCH_PATH}`];
  return projectDeviceInfo(withBenchDevices(pj, bench), { files, texts });
};
const short = r => r.nodes.map(n => [n.id, n.kind, n.board, n.module, n.files]);

test('#5414 an FPGA project: one node as a System\'s, its board, top module and constraints, its device\'s folder; nothing else', () => {
  const pj = { name: 'p', board: 'nexys2', device: { part: 'xc3s500e' }, top: 'blink', constraints: 'nexys2_500/constraints/top.ucf' };
  const r = projectDeviceInfo(pj, { files: ['nexys2_500/src/blink.vhd', 'nexys2_500/constraints/top.ucf', 'notes.txt'] });
  assert.deepEqual(r, { system: null, error: null, owned: ['nexys2_500/constraints/top.ucf'],
    nodes: [{ id: 'nexys2_500', kind: 'fpga', board: 'nexys2', variant: '500', device: { part: 'xc3s500e' }, module: 'blink', lang: 'vhdl', files: ['nexys2_500/constraints/top.ucf'],
      folder: 'nexys2_500', inFolder: ['nexys2_500/src/blink.vhd', 'nexys2_500/constraints/top.ucf'] }] });
  // (a project of before, its files at its root: its node fpga, none in its folder)
  assert.deepEqual(projectDeviceInfo({ ...pj, constraints: 'c/top.ucf' }), { system: null, error: null, owned: ['c/top.ucf'],
    nodes: [{ id: 'fpga', kind: 'fpga', board: 'nexys2', variant: '500', device: { part: 'xc3s500e' }, module: 'blink', lang: 'vhdl', files: ['c/top.ucf'], folder: 'fpga', inFolder: [] }] });
  // (no board, no top, no constraints: still its one node)
  assert.deepEqual(short(projectDeviceInfo({ name: 'q' })), [['fpga', 'fpga', null, null, []]]);
  assert.deepEqual(short(projectDeviceInfo(null)), [['fpga', 'fpga', null, null, []]]);
});

test('#5414 a design and simulation project: one node, no board, no device; no folder when its files are at its root', () => {
  const r = projectDeviceInfo({ name: 'd', onBench: [], top: 'adder' }, { files: ['src/adder.vhd'] });
  assert.deepEqual(r.nodes, [{ id: 'design', kind: 'design', board: null, module: 'adder', lang: 'vhdl', files: [] }]);
  assert.deepEqual(projectDeviceInfo({ name: 'd', onBench: [], top: 'adder' }, { files: ['design/adder.vhd'] }).nodes,
    [{ id: 'design', kind: 'design', board: null, module: 'adder', lang: 'vhdl', files: [], folder: 'design', inFolder: ['design/adder.vhd'] }]);
  // (its base language the project's preferred HDL, #5488)
  assert.equal(projectDeviceInfo({ name: 'd', onBench: [], preferredLanguage: 'verilog' }).nodes[0].lang, 'verilog');
  assert.equal(projectDeviceInfo({ name: 'f', preferredLanguage: 'verilog' }).nodes[0].lang, 'verilog');
});

test('#5414 a multi-device project: its bench\'s nodes, each with its files; a shared file owned once (#7925: a System document of before its migration\'s alone)', () => {
  const sys = { ...newSystem('lab'), nodes: [
    { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/a.hex' },
    { id: 'nano', kind: 'mcu', board: 'arduino-nano', firmware: 'fw/a.hex' },
    { id: 'f1', kind: 'fpga', module: 'top', board: 'basys2', variant: '250' },
    { id: 'term', kind: 'terminal' },
    { id: 'none', kind: 'mcu', board: 'arduino-uno' }] };
  const bench = systemFileText(BENCH_PATH, sys, '', { defOf: partDef });
  const lab = withBenchDevices({ name: 'lab' }, bench);
  const r = projectDeviceInfo(lab, { files: ['src/top.vhd', BENCH_PATH, 'fw/a.hex'], texts: { [BENCH_PATH]: bench } });
  assert.equal(r.system, BENCH_PATH);
  // (its boards first, its instruments, then the bench, its circuit node: its file its own)
  assert.deepEqual(short(r), [['uno', 'mcu', 'arduino-uno', null, ['fw/a.hex']], ['nano', 'mcu', 'arduino-nano', null, ['fw/a.hex']],
    ['f1', 'fpga', 'basys2', 'top', []], ['none', 'mcu', 'arduino-uno', null, []], ['term', 'terminal', null, null, []], ['bench', 'circuit', null, null, [BENCH_PATH]]]);
  assert.equal(r.nodes[2].variant, '250');
  assert.deepEqual(r.owned, ['fw/a.hex', BENCH_PATH]);
  // (a System document of before beside it: not read, #7925)
  assert.deepEqual(projectDeviceInfo(lab, { files: ['lab.sys.json', BENCH_PATH, 'fw/a.hex'], texts: { 'lab.sys.json': writeSystem(newSystem('lab')), [BENCH_PATH]: bench } }).nodes, r.nodes);
  // (the old kind id of #5411 no multi-device project's since #5440: an FPGA project's one node)
  assert.deepEqual(short(projectDeviceInfo({ name: 'lab', kind: 'codesign' }, { files: [BENCH_PATH], texts: { [BENCH_PATH]: bench } })), [['fpga', 'fpga', null, null, []]]);
});

test('#5414 a multi-device project with no bench, or one that cannot be read: no node, its error; its System document of before none', () => {
  // (several devices said on its bench, #7925: its bench's text missing or not read)
  const several = { name: 's', onBench: [{ id: 'U1', kind: 'mcu', board: 'arduino-uno' }, { id: 'F1', kind: 'fpga', board: 'basys2' }] };
  assert.deepEqual(projectDeviceInfo(several, { files: ['src/a.vhd'] }), { system: null, nodes: [], owned: [], error: null });
  // (a System document of before, its migration refused: no System, nothing read from it, #7925)
  assert.deepEqual(projectDeviceInfo(several, { files: ['s.sys.json', 'src/a.vhd'], texts: { 's.sys.json': '{' } }), { system: null, nodes: [], owned: [], error: null });
  assert.deepEqual(projectDeviceInfo(several, { files: [BENCH_PATH], texts: { [BENCH_PATH]: '{' } }).nodes, []);
  assert.match(projectDeviceInfo(several, { files: [BENCH_PATH], texts: { [BENCH_PATH]: '{"format":"x"}' } }).error, /^not a System document/);
  // (its text not read yet: no node, an error, never a throw)
  assert.match(projectDeviceInfo(several, { files: [BENCH_PATH] }).error, /^not a System document/);
});

test('#5414 the examples: every FPGA example one node on its board (no implicit one, #7200\'s step 3); the System examples their nodes', () => {
  for (const name of [...EXAMPLE_ORDER, ...SYSTEM_ORDER]) {
    const r = example(name);
    assert.equal(r.error, null, name);
    if (r.system) continue;
    // (adc-pmod's, adc-xadc's and gpio-zynq's FPGA alone on its bench, #7925, #9245: a single device, its board its bench's, given by its migration at open)
    assert.deepEqual(r.nodes.map(n => [n.kind, 'implicit' in n, n.board]), [['fpga', false, ['adc-pmod', 'adc-xadc', 'gpio-zynq'].includes(name) ? null : 'basys2']], name);
  }
  assert.deepEqual(short(example('uart-avr')), [['uno', 'mcu', 'arduino-uno', null, ['uno/build/hello.hex']], ['fpga', 'fpga', 'basys2', 'uart', ['fpga/uart.ucf']], ['bench', 'circuit', null, null, ['bench/bench.circ.json']]]);   // (its bench, #6328)
  assert.deepEqual(short(example('spi-avr')), [['uno', 'mcu', 'arduino-uno', null, ['uno/build/spi.hex']], ['fpga', 'fpga', 'basys2', 'spi_echo', ['fpga/spi_echo.ucf']], ['bench', 'circuit', null, null, ['bench/bench.circ.json']]]);   // (its bench, #6328)
  assert.deepEqual(short(example('i2c-avr')), [['uno', 'mcu', 'arduino-uno', null, ['uno/build/i2c.hex']], ['fpga', 'fpga', 'basys2', 'i2c_leds', ['fpga/i2c_leds.ucf']], ['bench', 'circuit', null, null, ['bench/bench.circ.json']]]);   // (its bench, #6328)
  assert.deepEqual(short(example('regs-avr')), [['uno', 'mcu', 'arduino-uno', null, ['uno/build/regs.hex']], ['fpga', 'fpga', 'basys2', 'pwm_top', ['fpga/pwm_top.ucf']], ['bench', 'circuit', null, null, ['bench/bench.circ.json']]]);   // (its bench, #6328)
  assert.deepEqual(short(example('blinky-fpga')), [['fpga', 'fpga', 'basys2', 'top', ['constraints/top.ucf']]]);
});

test('#7544 a multi-device project\'s nodes keep their language\'s details: an FPGA\'s VHDL standard, a Python board\'s runtime', () => {
  // (uart-fpga-pico: its fpga VHDL-2008 as the project, its pico CircuitPython; the Design pane's badges read them)
  const r = example('uart-fpga-pico');
  assert.deepEqual(r.nodes.filter(n => n.kind !== 'circuit').map(n => [n.id, n.lang, n.vhdlStandard, n.runtime]),
    [['pico', 'micropython', undefined, 'circuitpython'], ['fpga', 'vhdl', '2008', undefined]]);
  // (a node of VHDL-93: none, as before; beside a board of another device, #7925: several devices on its bench)
  const bench = { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'f', variant: '250', lang: 'vhdl' }, { id: 'U1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }], wires: [] };
  const n = projectDeviceInfo(withBenchDevices({ name: 'p' }, bench), { files: ['bench.circ.json'], texts: { 'bench.circ.json': JSON.stringify(bench) } }).nodes.find(x => x.id === 'f');
  assert.equal('vhdlStandard' in n, false);
});
