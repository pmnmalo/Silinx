// Identify's microcontroller signs (#8232, phase 2: core/identify-mcu.js, server/board-identify-mcu.js), never a real
// board: the USB listing, arduino-cli's ports, the serial port's reset and OpenOCD all stand-ins (test/fixtures). Two
// Arduino Unos: their candidates (their ports), board 2 reset by its port's DTR (its sketch untouched), a port open in
// another program said; two Nucleos: board 2's LED blinked twice a round by OpenOCD over its ST-Link picked by its serial
// number, its program reset and run again (the script's every line), no ST-Link said; no OpenOCD: refused, said; the
// Blue Pill's script (PC13, active low); an MSP430 LaunchPad's and a Pico's refusals; the MCP's program_board identify. Two
// Explorer 16/32s (#8492): board 2's PIC24 held in reset by MPLAB IPE's ipecmd (a stand-in) over its PKOB4 picked by its
// serial number, then released, nothing written; the board's MCP2221A not a candidate; no ipecmd: refused, said; the MCP's.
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
const IPECMD = path.join(ROOT, 'test/fixtures/ipecmd-stub/ipecmd');
const CONFIG = { mode: 'silinx', paths: { openocd: OPENOCD, ipecmd: IPECMD, 'usb-devices': USB, 'arduino-cli': CLI, 'serial-reset': RESET } };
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
afterEach(() => { delete process.env.STUB_OPENOCD_NO_BOARD; delete process.env.STUB_RESET_BUSY; delete process.env.STUB_IPECMD_NO_TOOL; });
after(() => { process.env.PATH = oldPath; fs.rmSync(tmp, { recursive: true, force: true }); });

// a processor board's single device project (its node's id: its board's kind, `nucleo`, `bluepill`…)
async function made(name, board) {
  await P.createProject({ name, start: 'multi', bench: false });
  const r = processorProject(await P.readProject(name), board);
  for (const w of r.writes) await P.writeFile(name, w.path, w.text);
  await P.updateProject(name, () => r.project);
}
const signal = async (name, node, number) => waitJob(jobs, (await I.startIdentify(name, { node, number })).id, { timeoutMs: 30000 });

test('#8232 how each microcontroller board signals, what it shows, why one cannot', () => {
  assert.deepEqual(['arduino-uno', 'arduino-nano', 'nucleo-f401re', 'bluepill', 'msp-exp430g2et', 'pico', 'explorer-1632'].map(mcuIdentifyHow), ['reset', 'reset', 'openocd', 'openocd', null, null, 'ipecmd']);
  assert.equal(mcuIdentifyRefusal('explorer-1632'), null);
  assert.equal(mcuIdentifySign('explorer-1632', 2), 'its program started again (its PIC24 held in reset by its PKOB4, then released): its LEDs and LCD restart');
  assert.equal(mcuIdentifyRefusal('arduino-nano'), null);
  // (a Leonardo's serial port is its chip's own USB: opening it restarts nothing, so no sign was shown, #10566; a Mega's does)
  assert.deepEqual([mcuIdentifyHow('arduino-mega'), mcuIdentifyHow('arduino-leonardo'), mcuIdentifyRefusal('arduino-leonardo')], ['reset', null, 'the Arduino Leonardo gives no Identify sign yet: tell its boards apart by their serial numbers or ports']);
  // (a Pro Mini's adapter's DTR restarts it; a Pro Micro's USB is its chip's own, #10121)
  assert.deepEqual(['arduino-pro-mini', 'arduino-pro-mini-3v3', 'pro-micro', 'pro-micro-3v3'].map(mcuIdentifyHow), ['reset', 'reset', null, null]);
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
  assert.equal((await pb.run({ project: 'nucleos', device: 'nucleo', identify: true })).text, [
    'nucleo (Nucleo-F401RE): 2 connected board(s) of its kind. identify N makes board N signal; use <serial> stores the one picked.',
    '  1: USB 0483:374b, serial 066DFF551 (STM32 STLink): LED LD2 blinking 1 time, 3 rounds, then its program running again',
    '  2: USB 0483:374b, serial 066DFF552 (STM32 STLink): LED LD2 blinking 2 times, 3 rounds, then its program running again'].join('\n'));
  const sig = await pb.run({ project: 'nucleos', device: 'nucleo', identify: 1 });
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

// #8492: two Explorer 16/32s, each its PKOB4 (its product id here made up, any of Microchip's but the MCP2221A's 00dd) and
// its MCP2221A USB-UART: the PKOB4s the candidates; board 2's PIC24 held in reset and released by ipecmd on its PKOB4's
// serial number, nothing written (no -M, -E, -F); no PKOB4 answering, said; no ipecmd: refused, said; the MCP's identify
test('#8492 two Explorer 16/32s: board 2 reset by ipecmd over its PKOB4 picked by its serial number, its flash untouched; no ipecmd said', { skip: POSIX_ONLY }, async () => {
  const E1 = { vendor: '04d8', product: 'abcd', serial: 'BUR214500001', name: 'PKOB4' }, E2 = { ...E1, serial: 'BUR214500002' };
  const UART = { vendor: '04d8', product: '00dd', serial: '0001234567', name: 'MCP2221 USB-I2C/UART Combo', port: '/dev/cu.usbmodem1101' };
  await made('explorers', 'explorer-1632');
  boards([E1, UART, E2, { ...UART, serial: '0001234568', port: '/dev/cu.usbmodem1201' }]);
  const SIGN = 'its program started again (its PIC24 held in reset by its PKOB4, then released): its LEDs and LCD restart';
  const c = await I.identifyCandidates('explorers', 'pic');
  assert.deepEqual([c.board, c.how, c.refused, c.candidates.map(x => [x.number, x.key, x.signal, x.sign])], ['Explorer 16/32', 'ipecmd', null,
    [[1, 'BUR214500001', true, SIGN], [2, 'BUR214500002', true, SIGN]]]);
  const j = await signal('explorers', 'pic', 2);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines.filter(l => /^(Identify|Connecting|Target|Device|Release|Operation|WARNING|ERROR|NOTE)/.test(l)), [
    `Identify pic: candidate 2, USB 04d8:abcd, serial BUR214500002 (PKOB4): ${SIGN}.`,
    'Connecting to MPLAB PKOB 4...', 'Target voltage detected', 'Target device PIC24FJ1024GB610 found.', 'Device Revision Id  = 0x8', 'Release from reset', 'Operation Succeeded',
    'Identify pic: its PKOB4 (serial BUR214500002) held its PIC24 in reset, then released it.',
    `Identify pic: candidate 2 (serial BUR214500002) shows ${SIGN}.`]);
  assert.deepEqual(j.result, { node: 'pic', number: 2, serial: 'BUR214500002', sign: SIGN });
  // (nothing written: no program, erase or file among its arguments)
  assert.deepEqual(JSON.parse(fs.readFileSync(cfgFile('identify/ipecmd-explorer-1632/ipecmd-args.json'), 'utf8')), { args: ['-TPPKOB4', '-TSBUR214500002', '-P24FJ1024GB610', '-OL'], size: null });
  // (its PKOB4 not answering: said)
  process.env.STUB_IPECMD_NO_TOOL = '1';
  const f = await signal('explorers', 'pic', 1);
  assert.equal(f.status, 'error');
  const no = 'Tool with the serial number BUR214500001 not found. (no PKOB4 found: is the board connected, and not used by another program, MPLAB X or MPLAB IPE?)';
  assert.deepEqual(f.lines.filter(l => /^ERROR/.test(l)), [`ERROR (ipecmd): ${no}`, `ERROR: ipecmd did not make it signal (exit code 1): ${no}`]);
  delete process.env.STUB_IPECMD_NO_TOOL;
  // (the MCP's identify: listed, board 1 signalled)
  const pb = TOOLS.find(t => t.name === 'program_board');
  assert.equal((await pb.run({ project: 'explorers', device: 'pic', identify: true })).text, [
    'pic (Explorer 16/32): 2 connected board(s) of its kind. identify N makes board N signal; use <serial> stores the one picked.',
    `  1: USB 04d8:abcd, serial BUR214500001 (PKOB4): ${SIGN}`,
    `  2: USB 04d8:abcd, serial BUR214500002 (PKOB4): ${SIGN}`].join('\n'));
  const sig = await pb.run({ project: 'explorers', device: 'pic', identify: 1 });
  assert.equal(sig.isError, false, sig.text);
  assert.equal(sig.text.split('\n')[0], `pic: board 1 (serial BUR214500001) signals: ${SIGN}. use 'BUR214500001' stores it as pic's board.`);
  // (no ipecmd here: refused, said)
  await writeConfig({ ...CONFIG, paths: { ...CONFIG.paths, ipecmd: path.join(tmp, 'no-ipecmd') } });
  try {
    const why = `its sign needs MPLAB IPE on the local server: config.json's paths.ipecmd (${path.join(tmp, 'no-ipecmd')}) is not MPLAB IPE's ipecmd`;
    assert.equal((await I.identifyCandidates('explorers', 'pic')).refused, why);
    await assert.rejects(I.startIdentify('explorers', { node: 'pic', number: 1 }), { message: `pic: ${why}` });
  } finally { await writeConfig(CONFIG); }
});
