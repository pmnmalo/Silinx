// Program's and Connected Boards' own lines in Portuguese (#10298: web/js/i18n-tools.js), as core/bench-program.js,
// core/bench-usb.js and the server's programmers make them, no English word of Silinx's left; told from a programmer's
// output (ownProgramLines), which stays as it wrote it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { ownProgramLines, programSteps, stepLine, summaryLines } from '../core/bench-program.js';
import { programUnsetLine } from '../core/file-delete.js';
import { boardLines, matchBoards } from '../core/bench-usb.js';
import { PROGRAMMERS, USB_WAYS } from '../core/device-classes.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const UNO = { vendor: '2341', product: '0043', serial: 'A1', name: 'Arduino Uno', port: '/dev/cu.usbmodem1' }, JTAG = { vendor: '1443', product: '0007', serial: null, name: null };
const ENGLISH = /\b(?:the|its|not|of|is|to|by|over|or|and|with|on|found|serial \w|port|programmed|failed|given|board|drive|copy|first)\b/i;
const NAMES = /\S*[/_]\S*|\w+\.\w+|arduino-cli (?:upload|monitor)|Web Serial|soft reset/g;
const portuguese = (en) => {
  const pt = t(en.replace(/^(?:ERROR|WARNING): /, ''));
  assert.notEqual(pt, en, `no Portuguese: ${en}`);
  assert.doesNotMatch(pt.replace(NAMES, ''), ENGLISH, `${en}\n${pt}`);
};

test('#10298 Program\'s plan, its summary and its count in Portuguese, exactly', () => {
  for (const [en, pt] of [
    ['Program plan (the FPGA devices first, then the microcontrollers):', 'Plano de programação (primeiro as FPGAs, depois os microcontroladores):'],
    [`  ${stepLine({ id: 'uno', programmer: 'avrdude', image: 'uno/build/uno.hex', device: UNO })}`,
      '  uno: uno/build/uno.hex em USB 2341:0043, número de série A1 (Arduino Uno, porta /dev/cu.usbmodem1), pelo avrdude (arduino-cli upload)'],
    [`  ${stepLine({ id: 'fpga', programmer: 'jtag', image: 'x.bit', device: JTAG })}`, '  fpga: x.bit em USB 1443:0007, sem número de série, por JTAG'],
    ['uno: programming uno/build/uno.hex.', 'uno: a programar uno/build/uno.hex.'], ['uno: programmed.', 'uno: programado.'],
    ['uno: not programmed: not built yet (no uno/build/uno.hex yet): Build All first', 'uno: não programado: ainda não construído (ainda não há uno/build/uno.hex): primeiro, Construir Tudo'],
    // (its program set as its top gone from its folder, #11753: Program's, a run's or a Build's, the plan's; a Python board's)
    ["ua: not programmed: it cannot be programmed: its program 'other' is not in its folder ua/ (its firmware is ua/build/other.hex): put it back, or set another program as its top",
      "ua: não programado: não pode ser programado: o seu programa 'other' não está na sua pasta ua/ (o seu firmware é ua/build/other.hex): reponha-o, ou defina outro programa como o seu topo"],
    ["ua: its program 'other' is not in its folder ua/ (its firmware is ua/build/other.hex): put it back, or set another program as its top",
      "ua: o seu programa 'other' não está na sua pasta ua/ (o seu firmware é ua/build/other.hex): reponha-o, ou defina outro programa como o seu topo"],
    ["ua: not buildable (its program 'other' is not in its folder ua/ (its firmware is ua/build/other.hex): put it back, or set another program as its top)",
      "ua: não se pode construir (o seu programa 'other' não está na sua pasta ua/ (o seu firmware é ua/build/other.hex): reponha-o, ou defina outro programa como o seu topo)"],
    ["p: its program 'p/blink.py' is not in its folder p/: put it back, or set another program as its top", "p: o seu programa 'p/blink.py' não está na sua pasta p/: reponha-o, ou defina outro programa como o seu topo"],
    ['Program summary (each board in turn):', 'Resumo da programação (cada placa por sua vez):'],
    ['  uno: programmed, uno/build/uno.hex by arduino-cli upload on USB 2341:0043, serial A1 (port COM3)', '  uno: programado, uno/build/uno.hex por arduino-cli upload em USB 2341:0043, número de série A1 (porta COM3)'],
    ['  uno: failed, a.hex by Web Serial (its bootloader): avrdude: a tool\'s own words', '  uno: falhou, a.hex por Web Serial (o seu bootloader): avrdude: a tool\'s own words'],
    ['Program: 1 device(s) programmed (fpga), 1 failed (uno), 0 not programmed, 1 given as a .uf2 (pico).', 'Programar: 1 dispositivo(s) programado(s) (fpga), 1 falhado(s) (uno), 0 não programado(s), 1 dado(s) como .uf2 (pico).'],
    ['NOTE: g2et: mspdebug cannot pick a LaunchPad by its serial number: it programs the first one it finds.', 'NOTE: g2et: o mspdebug não consegue escolher uma placa pelo seu número de série: programa a primeira que encontrar.'],
  ]) assert.equal(t(en), pt);
});

test('#10298 every programmer\'s step, every refusal of a step and every outcome has its Portuguese', () => {
  const step = (o) => stepLine({ id: 'n', image: 'n/n.hex', uf2: 'n/n.uf2', device: UNO, ...o });
  for (const programmer of Object.keys(PROGRAMMERS)) portuguese(step({ programmer }));
  for (const usb of Object.keys(USB_WAYS)) portuguese(step({ programmer: 'jtag', usb }));
  for (const programmer of [...Object.values(PROGRAMMERS).map((p) => p.tool), 'mspdebug (eZ-FET)', 'the board\'s USB (WebUSB)', 'ST-Link (WebUSB)', 'its serial bootloader (Web Serial)', 'its raw REPL (Web Serial)', 'Web Serial (its bootloader)'])
    for (const status of ['programmed', 'failed']) for (const l of summaryLines([{ id: 'n', status, image: 'n.hex', programmer, board: null, error: 'x' }])) portuguese(l);
  for (const l of summaryLines([{ id: 'n', status: 'given', image: 'n.uf2' }, { id: 'm', status: 'refused', error: 'skipped' }])) portuguese(l);
  // (the refusals and warnings of the steps' own code)
  const e = { id: 'n', kind: 'mcu', programmer: 'avrdude', image: 'n/n.hex', state: 'up to date', reason: null };
  const one = (entry, m, devices = [UNO], chosen = {}) => programSteps({ nodes: [{ ...e, ...entry }] }, { nodes: [{ id: 'n', ...m }] }, devices, { chosen })[0];
  const twin = { ...UNO, port: 'COM9' };
  const refused = [one({ programmer: 'repl', image: null }), one({ programmer: null, state: 'nothing to build' }), one({ state: 'not built', reason: 'no n/n.hex yet' }), one({ state: 'not buildable', reason: 'an FPGA with no board' }),
    one({}, { device: null }, [UNO], { n: 'X' }), one({ programmer: 'stlink' }, { device: UNO }, [UNO, twin]), one({}, { device: { ...UNO, port: null } })];
  for (const s of refused) { assert.ok(s.refused, JSON.stringify(s)); portuguese(`ERROR: n: not programmed: ${s.refused}`); }
  const late = one({ state: 'out of date', reason: 'its board changed since its last build' }, {}, [UNO], { n: 'A1' });
  portuguese(`WARNING: n: ${late.warning}`);
  for (const why of ['the browser edition reaches no eZ-FET: load its n.hex with UniFlash, or program it from the local server', 'the browser edition writes no drive: copy n.hex to the micro:bit\'s MICROBIT drive',
    'the browser edition writes no drive: copy n/m.py as code.py, with its folder\'s other .py files, to the Pico\'s CIRCUITPY drive']) portuguese(`ERROR: n: not programmed: ${why}`);
});

test('#10298 Connected Boards\' lines, each problem of a match in Portuguese', () => {
  const mcu = (id, usb) => ({ id, kind: 'mcu', board: 'arduino-uno', interfaces: [], ...(usb ? { usb: { serial: usb } } : {}) });
  const other = { ...UNO, serial: 'B2', port: 'COM4' };
  const cases = [[[], []], [[mcu('a')], [UNO]], [[mcu('a')], []], [[mcu('a')], [UNO, other]], [[mcu('a'), mcu('b')], [UNO]], [[mcu('a', 'Z')], []], [[mcu('a', 'Z')], [UNO]], [[mcu('a', 'Z')], [UNO, other]],
    [[mcu('a', 'A1')], [UNO, { ...UNO, port: 'COM9' }]], [[{ id: 'f', kind: 'fpga', board: null, interfaces: [] }], []],
    [[{ id: 'p', kind: 'mcu', board: 'pico', interfaces: [] }], [{ vendor: '2e8a', product: '0003', serial: 'E0', name: 'RP2 Boot', port: null }]]];
  const said = cases.flatMap(([nodes, devices]) => boardLines(matchBoards({ nodes }, devices), devices));
  for (const l of said) portuguese(l);
  for (const w of ['connected boards could be it', 'one connected board could be any', 'is not connected; another', 'other boards of its kind', 'share the serial number', 'knows no USB id', 'in BOOTSEL mode']) assert.ok(said.some((l) => l.includes(w)), w);
  assert.equal(t('  uno: USB 2341:0043, serial A1 (port COM3)'), '  uno: USB 2341:0043, número de série A1 (porta COM3)');
});

test('#10298 Program\'s own lines told from its programmers\' output', () => {
  const own = ownProgramLines(['uno']);
  const said = [['Memory of uno (ATmega328P, Arduino Uno):', 1], ['  Flash: 2 of 32256 bytes (0%)', 1], ['Program plan (the FPGA devices first, then the microcontrollers):', 1], ['  fpga: x.bit on USB 1443:0007, no serial number, over JTAG', 1],
    ['fpga: programming x.bit.', 1], ['Device: xc3s250e', 0], ['  fpga: a tool\'s own row', 0], ['ERROR (OpenOCD): no ST-Link', 0], ['Done, 160 bytes total', 0], ['NOTE: uno: x', 1], ['ERROR: uno: arduino-cli upload failed (exit code 1): no message', 1],
    ['Building fpga\'s bitstream first (not built)', 1], ['avrdude: programmed.', 0], ['Program summary (each board in turn):', 1], ['  fpga: programmed, x.bit by djtgcfg', 1], ['Program: 1 device(s) programmed (fpga), 1 failed (uno), 0 not programmed.', 1],
    ['ERROR: the device(s) uno not programmed', 1]];
  assert.deepEqual(said.map(([l]) => [l, own(l) ? 1 : 0]), said);
});

test('#11753 a program deleted, no longer its device\'s top: said in Portuguese, the bench not written too', () => {
  assert.equal(t(programUnsetLine({ id: 'uno', file: 'uno/blink.asm' })), 'uno: o seu programa uno/blink.asm foi apagado: agora nenhum programa está definido como o seu topo.');
  assert.equal(t("ERROR: bench.circ.json is not written, a program deleted is still set as its device's top: disk"), 'ERROR: bench.circ.json não foi escrito, um programa apagado continua definido como o topo do seu dispositivo: disk');
});
