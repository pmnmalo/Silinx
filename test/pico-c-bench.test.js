// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Raspberry Pi Pico's C program on the bench (#9231, phase 2): its language C chosen (its Properties, the devices'
// default languages), its node's firmware the .hex its Build makes, its plan, check, memory, starter (its run:
// test/system-sim-rp2040-c.test.js); its Program its .uf2 with its reason. Its build itself: test/rp2040-compile.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSystem, mcuBoard } from '../core/bench-doc.js';
import { processorProject, starterFiles, picoCStarter } from '../core/processor-board.js';
import { nodeRp2040, isRp2040C, systemBuildPlan, planLines } from '../core/bench-plan.js';
import { programRefusal, programSteps, stepLine, summaryLines, uf2Path, givenCount } from '../core/bench-program.js';
import { isPythonNode } from '../core/python-build.js';
import { memorySizes } from '../core/mcu-memory.js';
import { setNodeProps } from '../core/bench-node.js';
import { analyzeSystem } from '../core/bench-check.js';
import { checkCpuC, cpuC } from '../core/cpu-c.js';
import { nodeTry } from '../core/device-try.js';
import { programFirmware } from '../core/bench-top.js';
import { describeSystem } from '../core/bench-edit.js';
import { normalizeCircuit } from '../core/circuit.js';

const node = (board, id, extra = {}) => ({ id, kind: 'mcu', board, lang: 'c', firmware: `${id}/build/${id}.hex`, interfaces: [], ...extra });
const sysOf = (n) => normalizeSystem({ name: 's', nodes: [n], links: [] });

test('#9231 the Pico and the Pico W take C as well as MicroPython; their node in C is no Python node', () => {
  for (const id of ['pico', 'pico-w']) {
    const b = mcuBoard(id);
    assert.deepEqual([b.langs, b.firmwares, b.build], [['micropython', 'c'], ['py', 'hex'], 'rp2040']);
  }
  assert.equal(isRp2040C(node('pico', 'p')), true);
  assert.equal(isRp2040C(node('pico', 'p', { lang: 'micropython' })), false);
  assert.equal(isRp2040C(node('arduino-uno', 'u')), false);
  assert.equal(isPythonNode(node('pico', 'p')), false);
  assert.equal(isPythonNode(node('pico', 'p', { lang: 'micropython' })), true);
  assert.equal(isPythonNode({ id: 'p', kind: 'mcu', board: 'pico' }), true, 'a Pico with no language: MicroPython');
});

test('#9231 New Project: a Pico in C when C is the MicroPython boards\' default, its main.c the starter; MicroPython otherwise', () => {
  const p = processorProject({ name: 'blink', files: [] }, 'pico', { languages: { python: 'c' } });
  assert.deepEqual([p.node, p.firmware, p.writes.map((w) => w.path)], ['pico', 'pico/build/pico.hex', ['bench.circ.json', 'pico/main.c']]);
  assert.equal(p.writes[1].text, picoCStarter('pico'));
  assert.match(p.writes[1].text, /#define LED PICO_DEFAULT_LED_PIN\n/);
  assert.match(picoCStarter('pico-w'), /An LED on GP15 \(the board's own LED is its wireless chip's\)[\s\S]*#define LED 15\n/);
  const py = processorProject({ name: 'blink', files: [] }, 'pico');
  assert.deepEqual([py.firmware, py.writes.map((w) => w.path)], ['pico/main.py', ['bench.circ.json', 'pico/main.py']]);
  // (a Python firmware chosen wins over the default; a board that takes no C made in MicroPython)
  for (const runtime of ['micropython', 'circuitpython']) assert.equal(processorProject({ name: 'blink', files: [] }, 'pico', { runtime, languages: { python: 'c' } }).writes[1].path, runtime === 'micropython' ? 'pico/main.py' : 'pico/code.py');
  assert.match(processorProject({ name: 'blink', files: [] }, 'pico2', { languages: { python: 'c' } }).firmware, /main\.py$/);
  // (C on a board of Python alone: its Python's starter)
  assert.equal(starterFiles('esp32-devkitc', 'esp', null, 'c').firmware, starterFiles('esp32-devkitc', 'esp').firmware);
});

test('#9231 Check Syntax and the editor on its C: the starters and Silinx\'s headers with nothing said; a header of no one\'s warned of', () => {
  assert.equal(cpuC('rp2040').name, 'Raspberry Pi Pico C');
  for (const b of ['pico', 'pico-w']) assert.deepEqual(checkCpuC(picoCStarter(b), 'pico/main.c', 'rp2040', { files: ['pico/main.c'] }).diagnostics, []);
  assert.deepEqual(checkCpuC('#include "rp2040.h"\nint main(void) { return 0; }\n', 'pico/main.c', 'rp2040').diagnostics, []);
  const [d, ...more] = checkCpuC('#include "Arduino.h"\nint main(void) { return 0; }\n', 'pico/main.c', 'rp2040').diagnostics;
  assert.deepEqual([d.line, /Arduino\.h/.test(d.message), more], [1, true, []]);
});

test('#9231 its C program: its sources, its .hex, its LED; refused with no C, or on another board or language', () => {
  assert.deepEqual(nodeRp2040(node('pico', 'p'), ['p/main.c', 'p/led.h', 'p/fast.s', 'p/swap.S', 'p/notes.txt', 'p/build/x.c', 'q/a.c']),
    { part: 'rp2040', sources: ['p/fast.s', 'p/led.h', 'p/main.c', 'p/swap.S'], hex: 'p/build/p.hex', led: 25 });
  assert.deepEqual(nodeRp2040(node('pico-w', 'w', { firmware: 'w/mine.hex' }), ['w/main.c']), { part: 'rp2040', sources: ['w/main.c'], hex: 'w/mine.hex', led: null });
  assert.deepEqual(nodeRp2040(node('pico', 'p'), ['p/notes.txt']), { error: 'p: no C in its folder p/ (its main.c: write one)' });
  assert.deepEqual(nodeRp2040(node('pico', 'p', { lang: 'micropython' }), ['p/main.c']), { error: 'p: it is not a Raspberry Pi Pico\'s C program (its board pico, its language micropython)' });
});

test('#9231 the build plan: built by clang-arm to its .hex (not built, up to date, not buildable); its Program its .uf2', () => {
  const plan = (n, files, extra = {}) => systemBuildPlan(sysOf(n), { files, exists: files, ...extra });
  const lines = (...a) => planLines(plan(...a))[1];
  const e = plan(node('pico', 'p'), ['p/main.c']).entries?.[0] ?? plan(node('pico', 'p'), ['p/main.c']).nodes?.[0];
  assert.deepEqual([e.build, e.image, e.programmer ?? null, e.sources], ['rp2040', 'p/build/p.hex', 'uf2', ['p/main.c']]);
  assert.match(lines(node('pico', 'p'), ['p/main.c']), /^ {2}p: not built \(no p\/build\/p\.hex yet\); compiled by Silinx's clang to p\/build\/p\.hex, programmed by its \.uf2, copied by hand to its RPI-RP2 drive$/);
  assert.match(lines(node('pico', 'p'), ['p/notes.txt']), /^ {2}p: not buildable \(no C in its folder p\/ \(its main\.c: write one\)\)/);
  // (its Program: its .uf2, no board needed, out of date said; not built, refused)
  const step = (state, more = {}) => programSteps({ nodes: [{ ...e, state, reason: 'why', ...more }] }, { nodes: [] }, [])[0];
  const ok = step('up to date');
  assert.deepEqual([ok.uf2, ok.refused, ok.warning, ok.choose], ['p/build/p.uf2', null, null, undefined]);
  assert.equal(stepLine(ok), 'p: p/build/p.uf2 made from p/build/p.hex, for you to copy to its RPI-RP2 drive');
  assert.equal(step('out of date').warning, 'out of date (why): its .uf2 is its last build\'s');
  assert.equal(programRefusal({ ...e, state: 'not built', reason: 'no p/build/p.hex yet' }), 'not built yet (no p/build/p.hex yet): Build All first');
  assert.deepEqual([uf2Path('w', 'w/mine.HEX'), givenCount([]), givenCount(['p', 'q'])], ['w/build/mine.uf2', '', ', 2 given as a .uf2 (p, q)']);
  assert.deepEqual(summaryLines([{ id: 'p', status: 'given', image: 'p/build/p.uf2' }]).slice(1), ['  p: p/build/p.uf2 made, not written on its board: copy it to its RPI-RP2 drive']);
});

test('#9231 its memory the flash\'s 2 MB, no file system', () => {
  const m = memorySizes(node('pico', 'p'));
  assert.deepEqual([m.flash, m.fs], [{ size: 2 * 1024 * 1024, unit: 'bytes' }, null]);
  assert.deepEqual(m.ram, memorySizes({ id: 'p', kind: 'mcu', board: 'pico' }).ram);
  assert.notEqual(memorySizes({ id: 'p', kind: 'mcu', board: 'pico' }).fs, null, 'its MicroPython\'s file system');
});

test('#9231 Check Bench: a C Pico\'s firmware a .hex (a .py refused), its build\'s .hex not checked, a given one\'s missing an error', () => {
  const text = (n, files) => analyzeSystem(sysOf(n), { files }).diags.map((d) => `${d.severity}: ${d.message}`);
  // (its build's output, made when it is built: nothing to check, #7787)
  assert.deepEqual(text(node('pico', 'p'), ['p/main.c']), []);
  assert.deepEqual(text(node('pico', 'p', { firmware: 'p/mine.hex' }), ['p/main.c']), ['error: p: no firmware p/mine.hex in the project']);
  assert.deepEqual(text(node('pico', 'p', { firmware: 'p/main.py' }), ['p/main.py']), ['error: p: its program is in C, but its firmware p/main.py is a Python program: clear its Firmware (Implement\'s Build makes its .hex from its C), or set its Base language to MicroPython, in its Properties']);
  // (its MicroPython's firmware a .py, as before)
  assert.deepEqual(text(node('pico', 'p', { lang: 'micropython', firmware: 'p/main.py' }), ['p/main.py']), []);
  assert.deepEqual(text(node('pico', 'p', { lang: 'micropython', firmware: 'p/build/p.hex' }), []), ['error: p: its firmware p/build/p.hex is not a .py']);
});

test('#9231 its language changed in its Properties: a firmware of the other language taken off', () => {
  const bench = (part) => normalizeCircuit({ name: 'bench', parts: [{ id: 'A1', type: 'pico', label: 'pico', ...part }], wires: [] });
  let r = setNodeProps(bench({ firmware: 'pico/main.py' }), 'A1', { lang: 'c' });
  assert.deepEqual([r.model.parts[0].lang, 'firmware' in r.model.parts[0]], ['c', false]);
  r = setNodeProps(bench({ lang: 'c', firmware: 'pico/build/pico.hex' }), 'A1', { lang: 'micropython' });
  assert.equal('firmware' in r.model.parts[0], false);
  // (its default, MicroPython, chosen by '' as its Properties do; a CircuitPython one's Python firmware taken off with C)
  r = setNodeProps(bench({ lang: 'c', firmware: 'pico/build/pico.hex' }), 'A1', { lang: '' });
  assert.deepEqual([r.node.lang, 'lang' in r.model.parts[0], 'firmware' in r.model.parts[0]], ['micropython', false, false]);
  r = setNodeProps(bench({ runtime: 'circuitpython', firmware: 'pico/code.py' }), 'A1', { lang: 'c' });
  assert.deepEqual([r.model.parts[0].lang, 'runtime' in r.model.parts[0], 'firmware' in r.model.parts[0]], ['c', false, false]);
  assert.deepEqual(setNodeProps(bench({ lang: 'c' }), 'A1', { runtime: 'circuitpython' }), { error: 'pico: its program is in C: no Python firmware to choose (its Base language, in its Properties)' });
  // (a firmware of its own language kept, one given with it set)
  r = setNodeProps(bench({ lang: 'c', firmware: 'pico/build/pico.hex' }), 'A1', { lang: 'c' });
  assert.equal(r.model.parts[0].firmware, 'pico/build/pico.hex');
  r = setNodeProps(bench({ firmware: 'pico/main.py' }), 'A1', { lang: 'c', firmware: 'pico/mine.hex' });
  assert.equal(r.model.parts[0].firmware, 'pico/mine.hex');
});

test('#9231 a Pico by its language: the program its Open shows, the source its top may be, its line in the bench described', () => {
  const c = { id: 'pico', kind: 'mcu', board: 'pico', lang: 'c' }, py = { ...c, lang: 'micropython' };
  const files = ['pico/main.py', 'pico/util.c', 'pico/main.c', 'pico/build/x.c'];
  assert.deepEqual(nodeTry(c, files), { file: 'pico/main.c', how: 'program' });
  assert.deepEqual(nodeTry(py, files), { file: 'pico/main.py', how: 'program' });
  assert.deepEqual(nodeTry({ ...py, lang: undefined }, files), { file: 'pico/main.py', how: 'program' });
  assert.match(nodeTry(c, ['pico/main.py']).error, /^pico: no C /);
  assert.deepEqual(programFirmware(c, 'pico/main.c'), { firmware: 'pico/build/main.hex' });
  assert.deepEqual(programFirmware(c, 'pico/main.py'), { error: 'pico/main.py is no program of pico (an .ino, a C or C++ source, or an assembly program)' });
  assert.deepEqual(programFirmware(py, 'pico/main.py'), { firmware: 'pico/main.py' });
  assert.deepEqual(programFirmware(py, 'pico/main.c'), { error: 'pico/main.c is no program of pico (a MicroPython .py)' });
  const said = (n) => describeSystem(normalizeSystem({ format: 'silinx-system', name: 's', nodes: [n], links: [] }))[1];
  assert.equal(said({ ...c, firmware: 'pico/build/pico.hex' }), 'device pico: Raspberry Pi Pico, firmware pico/build/pico.hex, in C');
  assert.equal(said({ ...py, firmware: 'pico/main.py' }), 'device pico: Raspberry Pi Pico, program pico/main.py, in MicroPython');
});

test('#9231 a node that says no language: a Pico\'s MicroPython (its board\'s first, never C), its own when said, the other boards\' as before', () => {
  const lang = (fields) => normalizeSystem({ name: 's', nodes: [{ id: 'n', kind: 'mcu', interfaces: [], ...fields }], links: [] }).nodes[0].lang;
  assert.deepEqual(['pico', 'pico-w'].map((board) => [lang({ board }), lang({ board, runtime: 'circuitpython', firmware: 'n/code.py' }), lang({ board, lang: 'c' })]),
    [['micropython', 'micropython', 'c'], ['micropython', 'micropython', 'c']]);
  assert.deepEqual(['arduino-uno', 'nucleo-f401re'].map((board) => lang({ board })), ['c', 'c']);
});
