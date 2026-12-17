// Identify's microcontroller signs (#8232, phase 2: core/identify-mcu.js, server/board-identify-mcu.js), never a real
// board: the USB listing, arduino-cli's ports, the serial port's reset and OpenOCD all stand-ins (test/fixtures). Two
// Arduino Unos: their candidates (their ports), board 2 reset by its port's DTR (its sketch untouched), a port open in
// another program said; two Nucleos: board 2's LED blinked twice a round by OpenOCD over its ST-Link picked by its serial
// number, its program reset and run again (the script's every line), no ST-Link said; no OpenOCD: refused, said; the
// Blue Pill's script (PC13, active low); an MSP430 LaunchPad's and a Pico's refusals; the MCP's program_board identify.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig, waitJob, isolatedPath, ROOT, POSIX_ONLY } from './server-helpers.js';
import { mcuIdentifyHow, mcuIdentifyRefusal, mcuIdentifySign, stm32IdentifyScript } from '../core/identify-mcu.js';
import { processorProject } from '../core/processor-board.js';

const USB = path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices');
const CLI = path.join(ROOT, 'test/fixtures/arduino-cli-stub/arduino-cli');
const OPENOCD = path.join(ROOT, 'test/fixtures/openocd-stub/openocd');
const RESET = path.join(ROOT, 'test/fixtures/serial-reset-stub/serial-reset');
const CONFIG = { mode: 'silinx', paths: { openocd: OPENOCD, 'usb-devices': USB, 'arduino-cli': CLI, 'serial-reset': RESET } };
let tmp, oldPath, P, jobs, I, TOOLS;
const cfgFile = f => path.join(process.env.SILINX_CONFIG_DIR, f);
const boards = (devices, ports = []) => { fs.writeFileSync(cfgFile('usb-devices.json'), JSON.stringify(devices)); fs.writeFileSync(cfgFile('arduino-ports.json'), JSON.stringify(ports)); };
const unoPort = (serial, address) => ({ matching_boards: [{ name: 'Arduino Uno', fqbn: 'arduino:avr:uno' }], port: { address, protocol: 'serial', properties: { vid: '0x2341', pid: '0x0043', serialNumber: serial } } });
const U1 = { vendor: '2341', product: '0043', serial: 'U1', name: 'Arduino Uno' };
const U2 = { ...U1, serial: 'U2' };
const N1 = { vendor: '0483', product: '374b', serial: '066DFF551', name: 'STM32 STLink' };
const N2 = { ...N1, serial: '066DFF552' };
const resets = () => { try { return JSON.parse(fs.readFileSync(cfgFile('resets.json'), 'utf8')); } catch { return []; } };
const tclOf = board => JSON.parse(fs.readFileSync(cfgFile(`identify/openocd-${board}/args.json`), 'utf8')).tcl;

before(async () => {
  tmp = await scratchEnv('silinx-identify-mcu-');
  oldPath = process.env.PATH;
  process.env.PATH = isolatedPath(path.dirname(process.execPath));
  await writeConfig(CONFIG);
  P = await import('../server/projects.js');
  jobs = await import('../server/jobs.js');
  I = await import('../server/board-identify.js');
  ({ TOOLS } = await import('../server/mcp.js'));
});
afterEach(() => { delete process.env.STUB_OPENOCD_NO_BOARD; delete process.env.STUB_RESET_BUSY; });
after(() => { process.env.PATH = oldPath; fs.rmSync(tmp, { recursive: true, force: true }); });

// a processor board's single device project (its node's id: its board's kind, `nucleo`, `bluepill`…)
async function made(name, board) {
  await P.createProject({ name, kind: 'embedded', bench: false });
  const r = processorProject(await P.readProject(name), board);
  for (const w of r.writes) await P.writeFile(name, w.path, w.text);
  await P.updateProject(name, () => r.project);
}
const signal = async (name, node, number) => waitJob(jobs, (await I.startIdentify(name, { node, number })).id, { timeoutMs: 30000 });

test('#8232 how each microcontroller board signals, what it shows, why one cannot', () => {
  assert.deepEqual(['arduino-uno', 'arduino-nano', 'nucleo-f401re', 'bluepill', 'msp-exp430g2et', 'pico'].map(mcuIdentifyHow), ['reset', 'reset', 'openocd', 'openocd', null, null]);
  assert.equal(mcuIdentifyRefusal('arduino-nano'), null);
  assert.equal(mcuIdentifyRefusal('msp-exp430fr2433'), 'mspdebug and MSP430Flasher cannot pick an eZ-FET by its serial number: connect one MSP-EXP430FR2433 at a time');
  assert.equal(mcuIdentifyRefusal('pico'), 'the Raspberry Pi Pico gives no Identify sign yet: tell its boards apart by their serial numbers or ports');
  assert.equal(mcuIdentifySign('arduino-uno', 2), 'L LED flashing (reset: its bootloader starts), then its sketch running again');
  assert.equal(mcuIdentifySign('nucleo-f401re', 1), 'LED LD2 blinking 1 time, 3 rounds, then its program running again');
  assert.equal(mcuIdentifySign('bluepill', 3), 'LED PC13 blinking 3 times, 3 rounds, then its program running again');
  assert.equal(mcuIdentifySign('pico', 1), null);
  assert.throws(() => stm32IdentifyScript({ board: 'pico', serial: 'X', n: 1 }), { message: 'no Identify sign for the board pico' });
  assert.throws(() => stm32IdentifyScript({ board: 'bluepill', serial: 'X', n: 0 }), { message: 'candidate 0: from 1 to 99' });
  // (a Blue Pill's: its clone parts' IDCODE not checked, PC13 an output, low lights it)
  assert.equal(stm32IdentifyScript({ board: 'bluepill', serial: '37FF"; exit', n: 3 }), [
    '# Silinx: Identify (#8232), a Blue Pill\'s LED PC13 blinking 3 time(s), its program then run again',
    'source [find interface/stlink.cfg]', 'transport select hla_swd', 'adapter serial 37FFexit', 'set CPUTAPID 0',
    'source [find target/stm32f1x.cfg]', 'init', 'reset halt',
    'mmw 0x40021018 0x00000010 0', 'mmw 0x40011004 0x00200000 0x00f00000',
    'for {set r 0} {$r < 3} {incr r} {',
    '  for {set i 0} {$i < 3} {incr i} { mww 0x40011010 0x20000000; sleep 300; mww 0x40011010 0x00002000; sleep 300 }',
    '  sleep 1200', '}', 'reset run', 'shutdown', ''].join('\n'));
});

test('#8232 two Arduino Unos: board 2 reset by its port\'s DTR, its sketch untouched; a port open elsewhere said', { skip: POSIX_ONLY }, async () => {
  await P.createProject({ name: 'unos', template: 'uart-avr' });
  boards([U1, U2], [unoPort('U1', '/dev/cu.usbmodem101'), unoPort('U2', '/dev/cu.usbmodem102')]);
  const c = await I.identifyCandidates('unos', 'uno');
  assert.deepEqual([c.board, c.how, c.refused], ['Arduino Uno', 'reset', null]);
  assert.deepEqual(c.candidates.map(x => [x.number, x.device.port, x.text, x.sign]), [
    [1, '/dev/cu.usbmodem101', 'USB 2341:0043, serial U1 (Arduino Uno, port /dev/cu.usbmodem101)', 'L LED flashing (reset: its bootloader starts), then its sketch running again'],
    [2, '/dev/cu.usbmodem102', 'USB 2341:0043, serial U2 (Arduino Uno, port /dev/cu.usbmodem102)', 'L LED flashing (reset: its bootloader starts), then its sketch running again']]);
  const j = await signal('unos', 'uno', 2);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.result, { node: 'uno', number: 2, serial: 'U2', sign: 'L LED flashing (reset: its bootloader starts), then its sketch running again' });
  assert.deepEqual(resets(), ['/dev/cu.usbmodem102']);
  assert.deepEqual(j.lines.filter(l => /^Identify|^(WARNING|ERROR)/.test(l)), [
    'Identify uno: candidate 2, USB 2341:0043, serial U2 (Arduino Uno, port /dev/cu.usbmodem102): L LED flashing (reset: its bootloader starts), then its sketch running again.',
    'Identify uno: /dev/cu.usbmodem102 reset (its DTR).',
    'Identify uno: candidate 2 (serial U2) shows L LED flashing (reset: its bootloader starts), then its sketch running again.']);
  assert.equal(fs.existsSync(path.join(P.projectDir('unos'), 'build/nodes/uno')), false, 'nothing uploaded, nothing built');
  // (its port open in another program: the job fails, said)
  process.env.STUB_RESET_BUSY = '1';
  const busy = await signal('unos', 'uno', 1);
  assert.equal(busy.status, 'error');
  assert.match(busy.error, /^\/dev\/cu\.usbmodem101: Resource busy/);
  // (a board with no port found: said)
  boards([U1]);
  const none = await signal('unos', 'uno', 1);
  assert.equal(none.error, 'the board USB 2341:0043, serial U1 (Arduino Uno) has no serial port found (the ports are arduino-cli\'s board list\'s: is arduino-cli installed?)');
});

test('#8232 two Nucleos: board 2\'s LD2 blinked twice a round by OpenOCD on its ST-Link\'s serial number, its program run again; no ST-Link, no OpenOCD said', { skip: POSIX_ONLY }, async () => {
  await made('nucleos', 'nucleo-f401re');
  boards([N1, N2]);
  const c = await I.identifyCandidates('nucleos', 'nucleo');
  assert.deepEqual([c.board, c.how, c.refused, c.candidates.map(x => x.sign)], ['Nucleo-F401RE', 'openocd', null,
    ['LED LD2 blinking 1 time, 3 rounds, then its program running again', 'LED LD2 blinking 2 times, 3 rounds, then its program running again']]);
  const j = await signal('nucleos', 'nucleo', 2);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.equal(tclOf('nucleo-f401re'), [
    '# Silinx: Identify (#8232), a Nucleo-F401RE\'s LED LD2 blinking 2 time(s), its program then run again',
    'source [find interface/stlink.cfg]', 'transport select hla_swd', 'adapter serial 066DFF552',
    'source [find target/stm32f4x.cfg]', 'init', 'reset halt',
    'mmw 0x40023830 0x00000001 0', 'mmw 0x40020000 0x00000400 0x00000c00',
    'for {set r 0} {$r < 3} {incr r} {',
    '  for {set i 0} {$i < 2} {incr i} { mww 0x40020018 0x00000020; sleep 300; mww 0x40020018 0x00200000; sleep 300 }',
    '  sleep 1200', '}', 'reset run', 'shutdown', ''].join('\n'));
  assert.deepEqual(j.lines.filter(l => /^(Identify|Info|WARNING|ERROR)/.test(l)), [
    'Identify nucleo: candidate 2, USB 0483:374b, serial 066DFF552 (STM32 STLink): LED LD2 blinking 2 times, 3 rounds, then its program running again.',
    'Info : STLINK V2J37M26 (API v2) VID:PID 0483:374B', 'Info : Target voltage: 3.250000',
    'Identify nucleo: candidate 2 (serial 066DFF552) shows LED LD2 blinking 2 times, 3 rounds, then its program running again.']);
  // (no ST-Link answering: said)
  process.env.STUB_OPENOCD_NO_BOARD = '1';
  const gone = await signal('nucleos', 'nucleo', 1);
  assert.equal(gone.status, 'error');
  assert.equal(gone.error, 'OpenOCD did not make it signal (exit code 1): open failed (no ST-Link found: is the board, or its ST-Link, connected and not used by another program?)');
  // (no OpenOCD: refused before anything)
  await writeConfig({ ...CONFIG, paths: { ...CONFIG.paths, openocd: path.join(tmp, 'no-openocd') } });
  try {
    const why = 'its sign needs OpenOCD on the local server: OpenOCD not found (install it: on the PATH or in config.json\'s paths.openocd; Silinx does not install it)';
    assert.equal((await I.identifyCandidates('nucleos', 'nucleo')).refused, why);
    await assert.rejects(I.startIdentify('nucleos', { node: 'nucleo', number: 1 }), { message: `nucleo: ${why}` });
  } finally { await writeConfig(CONFIG); }
});

test('#8232 an MSP430 LaunchPad\'s Identify refused, said; the MCP\'s program_board identify on a Nucleo', { skip: POSIX_ONLY }, async () => {
  await made('msp', 'msp-exp430g2et');
  boards([]);
  const { projectSystemOf } = await import('../server/bench-plan.js');
  const id = (await projectSystemOf('msp')).model.nodes[0].id;
  const c = await I.identifyCandidates('msp', id);
  assert.deepEqual([c.how, c.refused], [null, 'mspdebug and MSP430Flasher cannot pick an eZ-FET by its serial number: connect one MSP-EXP430G2ET at a time']);
  await assert.rejects(I.startIdentify('msp', { node: id, number: 1 }), { message: `${id}: mspdebug and MSP430Flasher cannot pick an eZ-FET by its serial number: connect one MSP-EXP430G2ET at a time` });
  boards([N1, N2]);
  const pb = TOOLS.find(t => t.name === 'program_board');
  assert.equal((await pb.run({ project: 'nucleos', node: 'nucleo', identify: true })).text, [
    'nucleo (Nucleo-F401RE): 2 connected board(s) of its kind. identify N makes board N signal; use <serial> stores the one picked.',
    '  1: USB 0483:374b, serial 066DFF551 (STM32 STLink): LED LD2 blinking 1 time, 3 rounds, then its program running again',
    '  2: USB 0483:374b, serial 066DFF552 (STM32 STLink): LED LD2 blinking 2 times, 3 rounds, then its program running again'].join('\n'));
  const sig = await pb.run({ project: 'nucleos', node: 'nucleo', identify: 1 });
  assert.equal(sig.isError, false);
  assert.equal(sig.text.split('\n')[0], 'nucleo: board 1 (serial 066DFF551) signals: LED LD2 blinking 1 time, 3 rounds, then its program running again. use \'066DFF551\' stores it as nucleo\'s board.');
  assert.match(tclOf('nucleo-f401re'), /^adapter serial 066DFF551$/m);
});

// #8487: two CH340 Unos (no serial number): each keyed by its port, Show Sign resets the one asked for, This One stores its
// port, which the match then takes; two boards of one serial number (an older CP2102's 0001) by their ports too; two
// Nucleos whose ST-Links share one serial number: OpenOCD picks by serial number, so neither signals, said
test('#8487 boards with no serial number or a shared one: keyed by their ports; a shared ST-Link serial number refused, said', { skip: POSIX_ONLY }, async () => {
  const CH = { vendor: '1a86', product: '7523', name: 'USB Serial' };
  await P.createProject({ name: 'ch340s', template: 'uart-avr' });
  boards([{ ...CH, port: '/dev/cu.usbserial-110' }, { ...CH, port: '/dev/cu.usbserial-120' }]);
  const c = await I.identifyCandidates('ch340s', 'uno');
  assert.deepEqual(c.candidates.map(x => [x.number, x.key, x.signal]), [[1, '/dev/cu.usbserial-110', true], [2, '/dev/cu.usbserial-120', true]]);
  const j = await signal('ch340s', 'uno', 2);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.equal(j.result.serial, '/dev/cu.usbserial-120');
  assert.deepEqual(resets().slice(-1), ['/dev/cu.usbserial-120']);
  assert.deepEqual(await I.rememberBoard('ch340s', { node: 'uno', serial: j.result.serial }), { node: 'uno', serial: '/dev/cu.usbserial-120' });
  const again = await I.identifyCandidates('ch340s', 'uno');
  assert.deepEqual([again.serial, again.candidates.map(x => x.of)], ['/dev/cu.usbserial-120', [null, 'uno']]);
  // (a serial number both share: their ports their keys)
  boards([{ ...CH, serial: '0001', port: '/dev/cu.usbserial-130' }, { ...CH, serial: '0001', port: '/dev/cu.usbserial-140' }]);
  assert.deepEqual((await I.identifyCandidates('ch340s', 'uno')).candidates.map(x => [x.key, x.signal]), [['/dev/cu.usbserial-130', true], ['/dev/cu.usbserial-140', true]]);
  // (two ST-Links of one serial number: OpenOCD cannot pick either)
  await made('stclones', 'nucleo-f401re');
  boards([N1, { ...N1 }]);
  const st = await I.identifyCandidates('stclones', 'nucleo');
  assert.deepEqual(st.candidates.map(x => [x.key, x.signal]), [[null, false], [null, false]]);
  await assert.rejects(I.startIdentify('stclones', { node: 'nucleo', number: 1 }),
    { message: 'nucleo: the board USB 0483:374b, serial 066DFF551 (STM32 STLink) has a serial number another connected board shares: its programmer cannot pick it among the others' });
});
