// Unit tests (#7899): the device classes' registry (core/device-classes.js): every family, every microcontroller's
// architecture and every board in one class, no sub-class of two; the membership tests that read it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILDS, DEVICE_CLASSES, MCU_KINDS, PLACES, PROGRAMMERS, archLangs, archProgrammer, classOf, compiles, familyTool, mcuKind, runsPython } from '../core/device-classes.js';
import { firmwareRefusal } from '../core/avr-compile.js';
import { FIRMWARE_BUILDS } from '../server/bench-build-all.js';
import { FAMILIES, BOARDS, PARTS, resolveBoard } from '../core/devices.js';
import { deviceFamily } from '../packages/silinx-fpga/src/parts.js';
import { silinxImplements } from '../core/family-profile.js';
import { toolOf } from '../core/tool-descriptors.js';
import { NODE_LANGS } from '../core/bench-layout.js';
import { MCU_BOARDS, NODE_KINDS, boardKind, nodeArch } from '../core/bench-doc.js';
import { DEVICE_SOURCES, deviceKind } from '../core/source-types.js';
import { isMsp430, isStm32, isRp2040C, planLine, systemBuildPlan } from '../core/bench-plan.js';
import { isPic24 } from '../core/xc16-compile.js';
import { interfaceAdds } from '../core/bench-node.js';
import { systemPlan } from '../core/bench-build.js';
import { BOARD_TYPES, boardType } from '../core/processor-board.js';
import { partDef } from '../core/circuit-parts.js';
import '../core/mcu-chips.js';

test('#7899 the classes: each its name, its node kind and its sub-classes, none in two', () => {
  assert.deepEqual(Object.keys(DEVICE_CLASSES), ['fpga', 'mcu', 'codesign']);
  for (const [id, c] of Object.entries(DEVICE_CLASSES)) {
    assert.deepEqual(Object.keys(c), ['name', 'node', 'langs', ...(id === 'mcu' ? [] : ['sources', 'imports', 'views', 'text', 'builds', 'programmers']), 'subs'], id);
    assert.ok(c.name && NODE_KINDS.includes(c.node), id);
    for (const s of Object.keys(c.subs)) assert.equal(classOf(s), id, s);
  }
  const subs = Object.values(DEVICE_CLASSES).flatMap((c) => Object.keys(c.subs));
  assert.equal(new Set(subs).size, subs.length);
  for (const none of ['fpga', 'mcu', 'nope', 'toString', '__proto__', '', null, undefined]) assert.equal(classOf(none), null, String(none));
});

test('#7899 every family of Silinx\'s devices is an FPGA\'s or a co-design device\'s, every architecture of its boards a microcontroller\'s, and no row is left over', () => {
  const families = FAMILIES.map((f) => f.id), archs = [...new Set(MCU_BOARDS.map((b) => b.arch))];
  assert.deepEqual([...Object.keys(DEVICE_CLASSES.fpga.subs), ...Object.keys(DEVICE_CLASSES.codesign.subs)].sort(), families.sort());
  assert.deepEqual(Object.keys(DEVICE_CLASSES.mcu.subs).sort(), archs.sort());
});

test('#7899 every board in its class: the boards with a processing system are the co-design devices, no other', () => {
  const classOfBoard = (b) => { const r = resolveBoard(b.id); return classOf(deviceFamily(r.device)); };
  assert.deepEqual(BOARDS.filter((b) => classOfBoard(b) === 'codesign').map((b) => b.id), ['zybo-z7', 'arty-z7', 'pynq-z1', 'pynq-z2', 'cora-z7']);
  for (const b of BOARDS) assert.equal(classOfBoard(b), resolveBoard(b.id).board.ps ? 'codesign' : 'fpga', b.id);
  for (const b of MCU_BOARDS) assert.equal(classOf(b.arch), 'mcu', b.id);
});

test('#9232 a microcontroller\'s kind: its architecture, whatever its chip, unless the chip has a row of its own; every kind\'s row whole', () => {
  const chips = Object.entries(DEVICE_CLASSES.mcu.subs).flatMap(([a, r]) => Object.keys(r.chips ?? {}).map((c) => [a, c]));
  assert.deepEqual(Object.keys(MCU_KINDS).sort(), [...Object.keys(DEVICE_CLASSES.mcu.subs), ...chips.map(([, c]) => c)].sort());
  for (const [k, row] of Object.entries(MCU_KINDS)) {
    assert.equal(classOf(k), 'mcu', k);
    assert.ok(!('chips' in row) && ['text', 'langs', 'builds', 'programmers', 'sources', 'imports'].every((f) => row[f]), k);
    for (const l of row.langs) assert.ok(DEVICE_CLASSES.mcu.langs.includes(l), `${k}: ${l}`);
    assert.equal(familyTool(k), null, k);
  }
  for (const b of MCU_BOARDS) {
    const own = chips.some(([a, c]) => a === b.arch && c === b.chip);
    assert.equal(boardKind(b), own ? b.chip : b.arch, b.id);
    assert.equal(deviceKind({ id: 'n', kind: 'mcu', board: b.id }), boardKind(b), b.id);
    assert.deepEqual(b.langs, archLangs(boardKind(b)), b.id);
  }
  // (a chip under another architecture, an unknown one, a name of Object's own)
  for (const chip of ['nope', 'toString', '__proto__', null, undefined]) assert.equal(mcuKind('esp32', chip), 'esp32', String(chip));
  assert.deepEqual([mcuKind('esp32', 'esp32c3'), mcuKind('esp32', 'esp32s3'), mcuKind('avr', 'esp32c3')], ['esp32c3', 'esp32', 'avr']);
  assert.deepEqual(MCU_BOARDS.filter((b) => boardKind(b) !== b.arch).map((b) => [b.arch, b.chip, boardKind(b)]), [['esp32', 'esp32c3', 'esp32c3'], ['esp32', 'esp32c3', 'esp32c3'], ['esp32', 'esp32c3', 'esp32c3']]);   // (the DevKitM-1, the XIAO ESP32C3 and the SuperMini, #10123)
  assert.deepEqual([mcuKind(undefined, 'esp32c3'), mcuKind('__proto__', 'x'), boardKind(null)], [undefined, '__proto__', null]);
});

test('#7899 a node\'s architecture and the tests that ask it; a node of no microcontroller\'s board has none', () => {
  const n = (board, more = {}) => ({ id: 'n', kind: 'mcu', board, ...more });
  assert.deepEqual(MCU_BOARDS.filter((b) => isStm32(n(b.id))).map((b) => b.id), ['nucleo-f401re', 'nucleo-f446re', 'bluepill', 'blackpill']);
  assert.deepEqual(MCU_BOARDS.filter((b) => isMsp430(n(b.id))).map((b) => b.id), ['msp-exp430g2et', 'msp-exp430fr2433']);
  assert.deepEqual(MCU_BOARDS.filter((b) => isPic24(n(b.id))).map((b) => b.id), ['explorer-1632']);
  assert.deepEqual(MCU_BOARDS.filter((b) => isRp2040C(n(b.id, { lang: 'c' }))).map((b) => b.id), ['pico', 'pico-w']);
  assert.deepEqual(MCU_BOARDS.filter((b) => isRp2040C(n(b.id, { lang: 'micropython' }))), []);
  for (const x of [n('basys2'), n('nope'), n(null), {}, null, undefined]) {
    assert.equal(nodeArch(x), null);
    for (const is of [isStm32, isMsp430, isPic24, isRp2040C]) assert.equal(is(x), false);
  }
});

test('#7899 the places are no classes: a node that is one takes its place\'s sources, whatever its kind', () => {
  assert.deepEqual(Object.keys(PLACES), ['bench', 'library']);
  for (const [p, row] of Object.entries(PLACES)) {
    assert.deepEqual(Object.keys(row).sort(), ['imports', 'sources', 'text', 'views'], p);
    assert.equal(classOf(p), null);
    assert.equal(deviceKind({ kind: 'circuit', [p]: true }), p);
    assert.ok(DEVICE_SOURCES[p].length);
  }
});

test('#7899 the languages: a class\'s, an architecture\'s among them, its boards\' the same; an unknown one has none', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(DEVICE_CLASSES).map(([k, c]) => [k, c.langs])),
    { fpga: ['vhdl', 'verilog'], mcu: ['c', 'cpp', 'micropython'], codesign: ['vhdl', 'verilog'] });
  for (const c of Object.values(DEVICE_CLASSES)) assert.deepEqual(NODE_LANGS[c.node], c.langs, 'a class\'s languages are its node kind\'s');
  assert.deepEqual(Object.fromEntries(Object.keys(MCU_KINDS).map((a) => [a, archLangs(a)])),
    { avr: ['c', 'cpp'], pic24: ['c'], dspic33: ['c'], pic32: ['c'], pic16: ['c'], rp2040: ['micropython', 'c'], rp2350: ['micropython'], esp32: ['micropython'], esp32c3: ['micropython', 'c'], nrf52: ['micropython'], nrf52840: ['micropython'], ra4m1: ['c'], stm32: ['c'], msp430: ['c'] });
  for (const b of MCU_BOARDS) {
    assert.deepEqual(b.langs, archLangs(boardKind(b)), b.id);
    for (const l of b.langs) assert.ok(DEVICE_CLASSES.mcu.langs.includes(l), `${b.id}: ${l}`);
  }
  assert.deepEqual(Object.keys(MCU_KINDS).filter(runsPython), ['rp2040', 'esp32', 'esp32c3', 'rp2350', 'nrf52', 'nrf52840']);
  for (const none of ['zynq', 'artix7', 'nope', '__proto__', null, undefined]) { assert.equal(archLangs(none), undefined); assert.equal(runsPython(none), false); }
});

test('#7899 the sources: every architecture\'s row has its words, its sources and its files; the co-design device\'s are the FPGA\'s', () => {
  for (const [a, row] of Object.entries(MCU_KINDS)) {
    assert.ok(/^an? /.test(row.text) && row.sources.length && row.imports.length, a);
    assert.equal(row.views, undefined, `${a}: its drawings show its program, no hardware view`);
    assert.deepEqual(Object.keys(row).filter((k) => !['text', 'builds', 'programmers', 'langs', 'sources', 'imports', 'exts', 'type', 'buses', 'usbUart', 'firmware', 'outside'].includes(k)), [], a);
    // (its languages' sources among them: a C program's, a Python's)
    assert.equal(row.sources.includes('python'), runsPython(a), a);
    assert.equal(row.sources.includes('c_source'), row.langs?.includes('c') ?? true, a);
  }
  for (const k of ['sources', 'imports', 'views', 'langs']) assert.deepEqual(DEVICE_CLASSES.codesign[k], DEVICE_CLASSES.fpga[k], k);
});

test('#7899 the builds and the programmers: every class\'s and architecture\'s in the tables, none left over, its boards\' the same', () => {
  const rows = [['fpga', DEVICE_CLASSES.fpga], ['codesign', DEVICE_CLASSES.codesign], ...Object.entries(MCU_KINDS)];
  const of = (k) => Object.fromEntries(rows.map(([id, r]) => [id, r[k]]));
  assert.deepEqual(of('builds'), { fpga: ['silinx'], codesign: ['silinx'], avr: ['avr-gcc', 'arduino-cli', 'avr-asm'], rp2040: ['rp2040'], esp32: [], esp32c3: ['esp32c3'], rp2350: [],
    nrf52: ['microbit-hex'], nrf52840: [], ra4m1: ['ra4m1'], pic24: ['pic24-asm', 'xc16'], dspic33: ['xc16'], pic32: [], pic16: ['pic16'], stm32: ['stm32'], msp430: ['msp430'] });
  assert.deepEqual(of('programmers'), { fpga: ['jtag'], codesign: ['jtag'], avr: ['avrdude'], rp2040: ['repl', 'circuitpy', 'uf2'], esp32: ['repl'], esp32c3: ['repl'], rp2350: ['repl', 'circuitpy'],
    nrf52: ['microbit'], nrf52840: ['repl'], pic24: ['pickit'], dspic33: ['ipe'], pic32: ['ipe'], pic16: ['ipe'], ra4m1: [] /* (an Uno R4's: none yet, #10124) */, stm32: ['stlink'], msp430: ['mspdebug'] });
  assert.deepEqual([...new Set(rows.flatMap(([, r]) => r.builds))].sort(), Object.keys(BUILDS).sort());
  assert.deepEqual([...new Set(rows.flatMap(([, r]) => r.programmers))].sort(), Object.keys(PROGRAMMERS).sort());
  for (const [id, b] of Object.entries(BUILDS)) assert.ok(b.said, id);
  for (const [id, p] of Object.entries(PROGRAMMERS)) assert.ok(p.said && p.tool, id);
  assert.deepEqual(Object.keys(PROGRAMMERS).filter((p) => PROGRAMMERS[p].port), ['avrdude', 'repl']);
  assert.deepEqual(Object.keys(BUILDS).filter((b) => !BUILDS[b].firmware), ['silinx', 'microbit-hex']);
  // (whose C the debugger shows no line nor variable of, core/program-vars.js: a PIC16's, #10325)
  assert.deepEqual(Object.keys(BUILDS).filter((b) => BUILDS[b].noLines), ['pic16']);
  for (const b of MCU_BOARDS) {
    const row = MCU_KINDS[boardKind(b)];
    if (b.build) assert.ok(row.builds.includes(b.build), `${b.id}: ${b.build}`);
    if (b.programmer) assert.equal(archProgrammer(boardKind(b)), b.programmer, b.id);
  }
  for (const none of ['zynq', 'artix7', 'nope', '__proto__', null, undefined]) assert.equal(archProgrammer(none), null);
});

test('#7899 a build plan gives each board only a build and a programmer of its architecture\'s row', () => {
  const seen = new Set(), programmed = {};
  for (const b of MCU_BOARDS) {
    const row = MCU_KINDS[boardKind(b)];
    for (const lang of archLangs(boardKind(b))) for (const runtime of lang === 'micropython' ? b.runtimes ?? [undefined] : [undefined]) for (const f of ['main.c', 'main.py', 'main.asm', 'main.s', 'n.ino']) {
      const e = systemBuildPlan({ nodes: [{ id: 'n', kind: 'mcu', board: b.id, lang, runtime }] }, { files: [`n/${f}`] }).nodes[0], what = `${b.id} ${lang} ${runtime ?? ''} ${f}`;
      if (e.build) { assert.ok(row.builds.includes(e.build), `${what}: ${e.build}`); seen.add(e.build); }
      if (e.programmer) { assert.ok(row.programmers.includes(e.programmer), `${what}: ${e.programmer}`); programmed[boardKind(b)] = (programmed[boardKind(b)] ?? new Set()).add(e.programmer); }
      assert.ok(!/undefined/.test(planLine(e)), planLine(e));
    }
  }
  // (and each programmer of a row is one a plan gives)
  for (const [a, row] of Object.entries(MCU_KINDS)) assert.deepEqual([...programmed[a] ?? []].sort(), [...row.programmers].sort(), a);
  assert.deepEqual([...seen].sort(), Object.keys(BUILDS).filter((x) => !['silinx', 'arduino-cli'].includes(x)).sort());
});

test('#7899 the toolchain: a family\'s back end in its row, for the families with a part the Silinx toolchain implements and no other', () => {
  const families = Object.keys({ ...DEVICE_CLASSES.fpga.subs, ...DEVICE_CLASSES.codesign.subs });
  assert.deepEqual(Object.fromEntries(families.map((f) => [f, familyTool(f)]).filter(([, t]) => t)), { spartan3e: 'silinx', spartan6: 'silinx', artix7: 'silinx-xc7',
    spartan7: 'silinx-xc7', ice40: 'silinx-ice40', ecp5: 'silinx-ecp5', gowin: 'silinx-gowin', gatemate: 'silinx-gatemate', machxo2: 'silinx-machxo2',
    machxo3: 'silinx-machxo2', crosslinknx: 'silinx-nexus', certusnx: 'silinx-nexus', cyclone5: 'silinx-mistral', zynq: 'silinx-xc7' });
  const devices = [...PARTS.map((p) => ({ part: p.part })), ...BOARDS.map((b) => resolveBoard(b.id).device)];
  const implemented = new Set(devices.filter(silinxImplements).map((d) => deviceFamily(d)));
  for (const f of families) assert.equal(!!familyTool(f), implemented.has(f), f);
  // (each part it implements is run with its family's back end, in both editions)
  for (const d of devices.filter(silinxImplements)) for (const standalone of [false, true]) assert.equal(toolOf(d, true, { standalone }).id, familyTool(deviceFamily(d)), d.part);
  for (const none of ['avr', 'fpga', 'nope', '__proto__', null, undefined]) assert.equal(familyTool(none), null);
});

test('#7899 a PS UART is given to the boards with a processing system, asked of the board, not of its name', () => {
  const adds = (type) => interfaceAdds({ id: 'U1', type, x: 0, y: 0 }, partDef(type));
  const drawn = BOARDS.filter((b) => partDef(`fpga-${b.id}`)?.kind === 'board');
  assert.ok(drawn.length > 30, `${drawn.length} boards on the bench`);
  for (const b of drawn) {
    assert.equal(adds(`fpga-${b.id}`).some((a) => a.ps), !!resolveBoard(b.id).board.ps, b.id);
  }
  assert.equal(adds('fpga-zybo-z7').some((a) => a.ps), true);
  assert.equal(adds('pico').some((a) => a.ps), false);
});

test('#7899 the server makes every firmware of the table, no other; a program is compiled as its architecture\'s builds say', () => {
  assert.deepEqual(Object.keys(FIRMWARE_BUILDS).sort(), Object.keys(BUILDS).filter((b) => BUILDS[b].firmware).sort());
  const all = Object.keys(MCU_KINDS);
  assert.deepEqual(all.filter((a) => compiles(a, 'c')).sort(), ['avr', 'dspic33', 'esp32c3', 'msp430', 'pic16', 'pic24', 'ra4m1', 'rp2040', 'stm32']);
  assert.deepEqual(all.filter((a) => compiles(a, 'micropython')).sort(), ['avr', 'dspic33', 'msp430', 'pic16', 'pic24', 'ra4m1', 'stm32']);   // (its language is refused before)
  for (const none of ['zynq', 'artix7', 'nope', '__proto__', null, undefined]) assert.equal(compiles(none, 'c'), false, String(none));
  // (the refusal of each board: a compiled one's none, a MicroPython board's no compiler, nor a PIC32's C, #5506)
  for (const b of MCU_BOARDS) for (const lang of b.langs) {
    const no = firmwareRefusal({ id: 'm', kind: 'mcu', board: b.id, lang });
    assert.equal(no, lang === 'micropython' || b.arch === 'pic32' ? `m: no compiler for its board ${b.id}` : null, `${b.id} ${lang}`);
  }
  assert.equal(firmwareRefusal({ id: 'm', kind: 'mcu', board: 'nope', lang: 'c' }), 'm: no compiler for its board nope');
});

test('#7899 the rest by architecture: each row\'s buses, its USB port\'s UART, its Board Type, and what a node with no firmware lacks', () => {
  const rows = Object.entries(MCU_KINDS);
  for (const [a, r] of rows) {
    assert.ok(Array.isArray(r.buses) && r.buses.every((k) => ['spi', 'i2c'].includes(k)), `${a}: buses`);
    assert.match(r.firmware, /^(firmware|program): a \.(hex|py) /, `${a}: firmware`);
  }
  assert.deepEqual(rows.filter(([, r]) => !r.buses.length).map(([a]) => a), []);
  assert.deepEqual(MCU_KINDS.ra4m1.buses, ['spi', 'i2c']);   // (an Uno R4's, #10124)
  // (as its boards have, #10565: a bus an architecture's boards have pins for is one of its kinds, and the other way round)
  for (const [k, key] of [['spi', 'spis'], ['i2c', 'i2cs']]) assert.deepEqual(rows.filter(([a, r]) => MCU_BOARDS.some((b) => boardKind(b) === a && Object.keys(b[key]).length) !== r.buses.includes(k)).map(([a]) => a), [], k);
  assert.deepEqual(rows.filter(([, r]) => r.usbUart).map(([a, r]) => [a, r.usbUart]), [['avr', 'Serial'], ['pic24', 'UART'], ['dspic33', 'UART'], ['pic32', 'UART']]);
  assert.deepEqual(BOARD_TYPES, [{ id: 'fpga', label: 'FPGA' }, { id: 'avr', label: 'Arduino' }, { id: 'pic24', label: 'PIC24' }, { id: 'dspic33', label: 'dsPIC33' }, { id: 'pic32', label: 'PIC32' }, { id: 'pic16', label: 'PIC16' }, { id: 'rp2040', label: 'Raspberry Pi Pico' },
    { id: 'esp32', label: 'ESP32' }, { id: 'nrf52', label: 'micro:bit' }, { id: 'stm32', label: 'STM32' }, { id: 'msp430', label: 'MSP430 LaunchPad' }]);
  for (const b of MCU_BOARDS) {
    const r = MCU_KINDS[boardKind(b)];
    assert.ok(MCU_KINDS[boardType(b.id)]?.type, `${b.id}: its Board Type has a label`);
    // (a Leonardo's Serial is its chip's own USB, no UART behind it, #10121)
    if (r.usbUart && !b.usbCdc) assert.ok(b.uarts[b.usbUart ?? r.usbUart], `${b.id}: its USB port's UART is one of its board's`);
    // (what the bench says of the board with no firmware is its row's)
    assert.deepEqual(systemPlan({ nodes: [{ id: 'n', kind: 'mcu', board: b.id, interfaces: [] }], links: [] }).errors, [`n: no ${r.firmware}`]);
  }
});
