// Tests of a drawing's generated code by its node's base language (#5486, core/drawing-code.js): a drawing in a System's
// CPU node (base language C or C++) gets its C (a unit of its node's Arduino program, core/reactive-c.js generateUnit),
// next to it as <module>.c (.cpp in C++); in an FPGA node, an FPGA project or at a System's root its HDL, as before (core/view-hdl.js); a schematic, a circuit and
// a register map refused in a CPU node, with their messages; in a MicroPython node its MicroPython (core/reactive-py.js,
// #5487), <module>.py, on an Arduino board the ESP32's, said; the node's GPIO interfaces named as the drawing's ports
// give their pins.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CPU_LANGS, codeExt, codeName, hlsRefusal, inCpuNode, cpuDrawingRefusal, drawingC, drawingCode, drawingNode, drawnCodePath, isCodeFile, isCpuLang, nodeCodeOpts, nodePins } from '../core/drawing-code.js';
import { reactiveFromFile } from '../core/reactive-from.js';
import { generateUnit } from '../core/reactive-c.js';
import { generateMicroPython } from '../core/reactive-py.js';
import { viewHdl } from '../core/view-hdl.js';
import { port, portsProblems } from '../core/bench-ports.js';
import { ROOT } from './reactive-lib.mjs';
import { exampleFiles } from './example-system.mjs';
import { BENCH_PATH, MCU_BOARDS, mcuBoard } from '../core/bench-doc.js';
import { PY_BOARDS, pyBoardOf } from '../core/reactive-py-pins.js';
import { assignPins } from '../core/reactive-c-pins.js';
import { boardFunctions } from '../core/board-functions.js';

const TRAFFIC = fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8');
const BENCH = exampleFiles('uart-avr').texts[BENCH_PATH];   // (its System its bench's: a System document of before is its migration's alone, #7925)
const PJ = exampleFiles('uart-avr').pj;   // (read with its bench's devices, as the stores read it, #7925)
const files = [BENCH_PATH, 'uno/traffic.fsm.json', 'fpga/traffic.fsm.json', 'fpga/uart.vhd'];
const texts = { [BENCH_PATH]: BENCH };

test('a drawing\'s node: its folder\'s, its base language; none at the root, nor in an FPGA project', () => {
  const uno = drawingNode(PJ, 'uno/traffic.fsm.json', { files, texts });
  assert.deepEqual([uno.node.id, uno.lang], ['uno', 'c']);
  assert.deepEqual([drawingNode(PJ, 'UNO/a.fsm.json', { files, texts }).node.id], ['uno']);   // (an id as ids compare)
  assert.equal(drawingNode(PJ, 'fpga/traffic.fsm.json', { files, texts }).lang, 'vhdl');
  assert.equal(drawingNode(PJ, 'traffic.fsm.json', { files, texts }), null);
  assert.equal(drawingNode(PJ, 'src/traffic.fsm.json', { files, texts }), null);
  const fpga = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/silinx.json'), 'utf8'));
  assert.equal(drawingNode(fpga, 'src/traffic.fsm.json', { files: ['src/traffic.fsm.json'] }), null);
  assert.deepEqual(CPU_LANGS, ['c', 'cpp', 'micropython']);
  assert.deepEqual(['c', 'cpp', 'micropython', 'vhdl', 'verilog', null].map(isCpuLang), [true, true, true, false, false, false]);
});

test('a drawing in a C node: its unit of the node\'s program, the model\'s generateUnit\'s, next to it as <module>.c (.cpp in C++); its pins its node\'s GPIO interfaces named as its ports', () => {
  const node = { id: 'uno', kind: 'mcu', interfaces: [{ name: 'Serial', kind: 'uart' }, { name: 'phase', kind: 'gpio', pins: ['A0', 'A1', 'A2'], dir: 'out' }, { name: 'other', kind: 'gpio', pins: ['D9'], dir: 'in' }] };
  assert.deepEqual(nodePins(node), { phase: ['A0', 'A1', 'A2'], other: ['D9'] });
  const r = drawingCode('uno/traffic.fsm.json', TRAFFIC, { nodeLang: 'c', node });
  const want = generateUnit(reactiveFromFile('uno/traffic.fsm.json', TRAFFIC).model, { pins: { phase: ['A0', 'A1', 'A2'] } });
  assert.deepEqual(r, { path: 'uno/traffic.fsm.json', lang: 'c', text: want.code, module: 'traffic', target: 'uno/traffic.c', errors: [], warnings: [],
    pins: { phase: ['A0', 'A1', 'A2'], req: ['D2'], done: ['D3'], night: ['D4'] },
    ports: [port({ name: 'req', dir: 'in', volts: 5 }), port({ name: 'done', dir: 'in', volts: 5 }), port({ name: 'night', dir: 'in', volts: 5 }), port({ name: 'phase', dir: 'out', volts: 5, width: 3 })] });
  assert.deepEqual(portsProblems(r.ports), []);   // (the node contract's typed ports, #5485)
  const cpp = drawingCode('uno/traffic.fsm.json', TRAFFIC, { nodeLang: 'cpp', node });
  assert.deepEqual([cpp.lang, cpp.target, cpp.text], ['cpp', 'uno/traffic.cpp', want.code]);
  assert.deepEqual([drawnCodePath('uno/a.fsm.json', 'traffic'), drawnCodePath('a.fsm.json', 'x'), drawnCodePath('uno/a.fsm.json', 'y', 'cpp'), isCodeFile('uno/x.INO'), isCodeFile('uno/x.c'), isCodeFile('uno/x.cpp'), isCodeFile('src/x.vhd')],
    ['uno/traffic.c', 'src/x.c', 'uno/y.cpp', true, true, true, false]);
  // (in an FPGA node, or none: its HDL, viewHdl's)
  assert.deepEqual(drawingCode('fpga/traffic.fsm.json', TRAFFIC, { nodeLang: 'vhdl' }), viewHdl('fpga/traffic.fsm.json', TRAFFIC));
  assert.deepEqual(drawingCode('src/traffic.fsm.json', TRAFFIC), viewHdl('src/traffic.fsm.json', TRAFFIC));
});

test('a drawing\'s C refused: the hardware drawings in a CPU node, its errors, its pins\'; its warnings', () => {
  assert.equal(cpuDrawingRefusal('uno/c.sch.json', 'c'), 'uno/c.sch.json: A schematic is hardware: it cannot run on a CPU. Draw the module as a state diagram, an ASM chart, a Petri net or a truth table, or write its code.');
  assert.equal(cpuDrawingRefusal('uno/b.circ.json', 'cpp'), 'uno/b.circ.json: A circuit is hardware: it cannot run on a CPU.');
  assert.equal(cpuDrawingRefusal('uno/r.regs.json', 'micropython'), 'uno/r.regs.json: A register map is hardware: it cannot run on a CPU.');
  assert.equal(cpuDrawingRefusal('fpga/c.sch.json', 'vhdl'), null);
  assert.equal(cpuDrawingRefusal('uno/t.fsm.json', 'c'), null);
  const fail = (r) => { assert.deepEqual(r.ports, []); return [r.text, r.target, r.errors]; };
  assert.deepEqual(fail(drawingC('uno/c.sch.json', '{}')), ['', null, ['uno/c.sch.json: A schematic is hardware: it cannot run on a CPU. Draw the module as a state diagram, an ASM chart, a Petri net or a truth table, or write its code.']]);
  assert.deepEqual(fail(drawingC('uno/t.fsm.json', TRAFFIC, { pins: { req: 'D99' } })), ['', null, ["uno/t.fsm.json: 'D99' is not a digital pin of the board (D0 to D13, A0 to A5)"]]);
  assert.match(drawingC('uno/t.fsm.json', TRAFFIC.replace('"cond": "done"', '"cond": "done &&"')).errors[0], /^uno\/t\.fsm\.json: /);
  const delay = TRAFFIC.replace(/\bdone\b/g, 'delay');
  assert.deepEqual(drawingC('uno/t.fsm.json', delay).warnings, ["uno/t.fsm.json: 'delay' is a word of C or of the Arduino API, or a name of the sketch's: it is delay_v in the sketch"]);
  assert.deepEqual(drawingC('uno/t.fsm.json', TRAFFIC, { pins: { req: 'D0' } }).warnings, ["uno/t.fsm.json: D0 is the USB serial port's: 'req' on it disturbs the upload of the program"]);
});

test('#5487 a drawing in a MicroPython node: its program, the model\'s generateMicroPython\'s, next to it as <module>.py; on the ESP32 or the Pico its pins its node\'s, at 3.3 V; on an Arduino the ESP32\'s, said', () => {
  const model = reactiveFromFile('esp/traffic.fsm.json', TRAFFIC).model;
  const esp = { id: 'esp', kind: 'mcu', board: 'esp32-devkit', lang: 'micropython', interfaces: [{ name: 'phase', kind: 'gpio', pins: ['GPIO25', 'GPIO26', 'GPIO27'], dir: 'out' }] };
  assert.deepEqual(nodeCodeOpts(esp), { pins: { phase: ['GPIO25', 'GPIO26', 'GPIO27'] }, board: 'esp32-devkit' });
  const r = drawingCode('esp/traffic.fsm.json', TRAFFIC, { nodeLang: 'micropython', node: esp });
  assert.deepEqual(r, { path: 'esp/traffic.fsm.json', lang: 'micropython', text: generateMicroPython(model, { pins: { phase: ['GPIO25', 'GPIO26', 'GPIO27'] } }).code, module: 'traffic', target: 'esp/traffic.py', errors: [], warnings: [],
    pins: { phase: [25, 26, 27], req: [4], done: [13], night: [14] },
    ports: [port({ name: 'req', dir: 'in', volts: 3.3 }), port({ name: 'done', dir: 'in', volts: 3.3 }), port({ name: 'night', dir: 'in', volts: 3.3 }), port({ name: 'phase', dir: 'out', volts: 3.3, width: 3 })] });
  assert.deepEqual(portsProblems(r.ports), []);
  const pico = drawingC('pico/traffic.fsm.json', TRAFFIC, { lang: 'micropython', board: 'rp2040-pico' });
  assert.deepEqual([pico.text, pico.target, pico.warnings], [generateMicroPython(model, { board: 'pico' }).code, 'pico/traffic.py', []]);
  // (no board: the ESP32's; an Arduino: the ESP32's, on its free pins, its node's D pins not used, said)
  assert.equal(drawingC('esp/traffic.fsm.json', TRAFFIC, { lang: 'micropython' }).text, generateMicroPython(model).code);
  const uno = drawingC('uno/traffic.fsm.json', TRAFFIC, { lang: 'micropython', board: 'arduino-uno', pins: { phase: ['A0', 'A1', 'A2'] } });
  assert.deepEqual([uno.text, uno.target, uno.errors, uno.warnings], [generateMicroPython(model).code, 'uno/traffic.py', [],
    ["uno/traffic.fsm.json: the node's board, the Arduino Uno, does not run MicroPython: its program is the ESP32 DevKit's, on its free pins"]]);
  // (its errors and its warnings, the generator's, each with its path)
  assert.deepEqual(drawingC('esp/t.fsm.json', TRAFFIC, { lang: 'micropython', board: 'esp32', pins: { req: 'GPIO7' } }).errors, ["esp/t.fsm.json: GPIO7 is the ESP32 DevKit's flash memory's: 'req' cannot use it"]);
  assert.deepEqual(drawingC('esp/t.fsm.json', TRAFFIC.replace(/\bdone\b/g, 'pass'), { lang: 'micropython' }).warnings, ["esp/t.fsm.json: 'pass' is a word of Python or of MicroPython, or a name of the program's: it is pass_v in the program"]);
  assert.deepEqual([codeExt('micropython'), codeExt('c'), codeExt('cpp'), codeName('micropython'), codeName('cpp'), codeName('c')], ['py', 'c', 'cpp', 'MicroPython', 'C++', 'C']);   // (C++ its own name, #7645)
  assert.deepEqual([drawnCodePath('esp/a.fsm.json', 'traffic', 'py'), isCodeFile('esp/x.py'), isCodeFile('esp/x.pyc')], ['esp/traffic.py', true, false]);
});

test('a path in a CPU node\'s folder: its board\'s program, not Silinx HLS\'s nor the FPGA\'s design (#5486); none in an FPGA project', () => {
  const cpu = inCpuNode(PJ, { files, texts });
  assert.deepEqual(['uno/f.c', 'UNO/t.fsm.json', 'fpga/f.c', 'src/f.c', 'f.c'].map(cpu), [true, true, false, false, false]);
  assert.equal(hlsRefusal('uno/f.c', cpu), "uno/f.c is a microcontroller node's C: it is built for its board, not by Silinx HLS");
  assert.equal(hlsRefusal('src/f.c', cpu), null);
  const fpga = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/silinx.json'), 'utf8'));
  assert.equal(inCpuNode(fpga, { files: ['uno/f.c'] })('uno/f.c'), false);
  assert.equal(inCpuNode(PJ, { files, texts: {} })('uno/f.c'), false);   // (its bench unread: no node)
});

test('#10564 a drawing\'s MicroPython on its board\'s own GPIOs, whichever ESP board; a board of no pins of its own here refused, not given the ESP32\'s', () => {
  const py = (board, pins) => drawingC('n/traffic.fsm.json', TRAFFIC, { lang: 'micropython', board, pins });
  const boards = MCU_BOARDS.filter((b) => b.langs.includes('micropython')), made = {};
  for (const b of boards) {
    const r = py(b.id);
    if (r.errors.length) { assert.ok(r.notMade, r.errors[0]); made[b.id] = r.errors[0].replace(/^.*?: /, ''); continue; }
    assert.deepEqual(r.warnings, [], b.id);
    const pins = Object.values(r.pins).flat(), prefix = PY_BOARDS[pyBoardOf(b.id)].prefix;
    assert.equal(pins.length, 6);
    for (const n of pins) assert.ok(b.pins.includes(`${prefix}${n}`), `${b.id}: ${prefix}${n}`);
    made[b.id] = pins.join(' ');
  }
  const none = (name) => `a drawing's MicroPython for the ${name} is not made yet: only an ESP32's and a Pico's are`, pico = '2 3 4 5 6 7', s3 = '1 2 4 5 6 7', c3 = '3 4 5 6 7 10', esp8266 = '4 5 12 13 14 16';
  assert.deepEqual(made, { pico, 'pico-w': pico, pico2: pico, 'pico2-w': pico, 'esp32-devkitc': '4 13 14 16 17 18', 'esp32-devkit-v1': '4 13 14 16 17 18', 'esp32-c3-devkitm': '0 1 3 4 5 6', 'esp32-s3-devkitc': s3, 'xiao-esp32c3': c3, 'xiao-esp32s3': s3,
    'esp32c3-supermini': '0 1 3 4 5 6', 'nano-esp32': s3, 'd1-mini': esp8266, 'nodemcu-v1': esp8266, 'microbit-v2': none('BBC micro:bit v2'), 'nano-33-ble': none('Arduino Nano 33 BLE Rev2') });
  // (its strapping pins when they are given, its serial port's with the warning, another chip's refused)
  assert.deepEqual([py('esp32-c3-devkitm', { req: 'GPIO9' }).pins.req, py('esp32-c3-devkitm', { req: 'GPIO21' }).warnings, py('xiao-esp32c3', { req: 'GPIO21' }).warnings],
    [[9], ["n/traffic.fsm.json: GPIO21 is the USB serial port's: 'req' on it disturbs the REPL and the upload of the program"], []]);
  assert.deepEqual(py('esp32-c3-devkitm', { req: 'GPIO25' }).errors, ["n/traffic.fsm.json: 'GPIO25' is not a GPIO of the ESP32-C3-DevKitM-1 (GPIO0 to GPIO21)"]);
  assert.match(py('xiao-esp32s3').text, /^# MicroPython for the XIAO ESP32S3\./m);
});

test('#10564 a drawing\'s C on an Arduino: A0 by its own board\'s number, the Mega 2560\'s pins its own', () => {
  const c = (board, pins) => drawingC('n/traffic.fsm.json', TRAFFIC, { lang: 'c', board, pins });
  const a0 = (board) => /PIN_REQ = (\d+) \/\* A0 \*\//.exec(c(board, { req: 'A0' }).text)?.[1];
  // (the Arduino cores' variants' pins_arduino.h: standard, mega, leonardo)
  assert.deepEqual([null, 'arduino-uno', 'arduino-nano', 'arduino-mega', 'arduino-leonardo'].map(a0), ['14', '14', '14', '54', '18']);
  assert.deepEqual([c('arduino-mega', { req: 'D22' }).pins.req, c('arduino-mega', { req: 'A15' }).pins.req, c('arduino-mega', { req: 'D54' }).errors, c('arduino-leonardo', { req: 'D22' }).errors],
    [['D22'], ['A15'], ["n/traffic.fsm.json: 'D54' is not a digital pin of the board (D0 to D53, A0 to A15)"], ["n/traffic.fsm.json: 'D22' is not a digital pin of the board (D0 to D13, A0 to A5)"]]);
  // (D0 a Leonardo's Serial1's, its USB its chip's own: not warned)
  assert.deepEqual([c('arduino-mega', { req: 'D0' }).warnings.length, c('arduino-leonardo', { req: 'D0' }).warnings], [1, []]);
  // (each free pin one of its board's, the serial ports', Wire's and SPI's of a Mega not taken on their own)
  const wide = [{ name: 'w', width: 56 }], mega = assignPins(wide, {}, 'arduino-mega').pins.w;
  assert.deepEqual([mega.every((x) => mcuBoard('arduino-mega').pins.includes(x)), new Set(mega).size, mega.filter((x) => /^D(1[4-9]|2[01]|5\d)$/.test(x))], [true, 56, []]);
});

test('#10564 the GPIOs a drawing\'s MicroPython is given are those the board\'s table of pin functions says are outputs too', () => {
  const others = Object.keys(PY_BOARDS).filter((id) => id !== 'esp32' && id !== 'pico');
  assert.ok(others.length >= 8);
  for (const id of others) {
    const { pins } = boardFunctions(id), io = [...pins].filter(([, fs]) => fs.some((f) => f.kind === 'gpio' && f.role === 'io')).map(([p]) => p);
    assert.deepEqual(PY_BOARDS[id].gpios.map((n) => `GPIO${n}`), io.filter((p) => /^GPIO\d+$/.test(p)).sort((x, y) => x.slice(4) - y.slice(4)), id);
    assert.deepEqual(PY_BOARDS[id].free.filter((n) => !PY_BOARDS[id].gpios.includes(n)), [], id);
  }
});
