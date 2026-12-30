// A System's programming steps (#5489's part 3, #5447, core/bench-program.js): over the build plan and the boards
// matched by their USB id, in the plan's order; a board chosen by hand in place of the match; the refusals (not built, no
// board, two boards, a PIC24, a MicroPython node with no program, an Arduino with no serial port) and the warnings (out of date, a board
// chosen by hand), their exact lines; a programmer's option that picks the board by its serial number; a MicroPython
// node's board by its USB id, over its raw REPL (#8945).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardsOffered, programSteps, stepLine, toolBoard, firstFoundRefusal, deviceByKey, programRefusal, summaryLines } from '../core/bench-program.js';
import { matchBoards } from '../core/bench-usb.js';

const FPGA = { id: 'fpga', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', pins: { tx: 'A3' }, interfaces: [] };
const UNO = { id: 'uno', kind: 'mcu', board: 'arduino-uno', interfaces: [] };
const sys = { nodes: [UNO, FPGA] };
const entry = (id, kind, o = {}) => ({ id, kind, board: null, build: null, image: kind === 'fpga' ? 'build/nodes/fpga/build/uart.bit' : 'uno/hello.hex', programmer: kind === 'fpga' ? 'jtag' : 'avrdude', sources: [], state: 'up to date', reason: null, ...o });
const PLAN = { nodes: [entry('fpga', 'fpga'), entry('uno', 'mcu', { state: 'given' })] };
const ADEPT = { vendor: '1443', product: '0007', serial: 'D1', name: 'Digilent USB Device' };
const UNO_A = { vendor: '2341', product: '0043', serial: 'A1', port: '/dev/cu.usbmodem101' };
const UNO_B = { vendor: '2341', product: '0043', serial: 'B2', port: '/dev/cu.usbmodem102' };
const steps = (devices, o = {}, plan = PLAN, s = sys) => programSteps(plan, matchBoards(s, devices), devices, o);

test('#5489 every node on its matched board, the FPGAs first; its lines', () => {
  const st = steps([UNO_A, ADEPT]);
  assert.deepEqual(st, [
    { id: 'fpga', kind: 'fpga', programmer: 'jtag', image: 'build/nodes/fpga/build/uart.bit', device: ADEPT, warning: null, refused: null },
    { id: 'uno', kind: 'mcu', programmer: 'avrdude', image: 'uno/hello.hex', device: UNO_A, warning: null, refused: null }]);
  assert.deepEqual(st.map(stepLine), [
    'fpga: build/nodes/fpga/build/uart.bit on USB 1443:0007, serial D1 (Digilent USB Device), over JTAG',
    'uno: uno/hello.hex on USB 2341:0043, serial A1 (port /dev/cu.usbmodem101), by avrdude (arduino-cli upload)']);
  assert.deepEqual(steps([UNO_A, ADEPT], { node: 'uno' }).map(s => s.id), ['uno'], 'a node alone');
});

test('#5489 the refusals and warnings: no board, two boards, not built, out of date, a PIC24, MicroPython, no serial port', () => {
  const [f, u] = steps([UNO_A, UNO_B]);
  assert.equal(stepLine(f), 'fpga: not programmed: no board connected for it (Digilent Basys2, USB 1443)');
  assert.equal(f.choose, true, 'a board the user may pick');
  assert.equal(stepLine(u), 'uno: not programmed: 2 connected boards could be it (USB 2341:0043, serial A1 (port /dev/cu.usbmodem101); USB 2341:0043, serial B2 (port /dev/cu.usbmodem102)): give it its board\'s serial number');
  assert.equal(u.choose, true);
  const plan = { nodes: [entry('fpga', 'fpga', { state: 'not built', reason: 'no build/nodes/fpga/build/uart.bit yet' }), entry('uno', 'mcu', { state: 'out of date', reason: 'uno/hello.ino changed since its last build' })] };
  const [nb, od] = steps([UNO_A, ADEPT], {}, plan);
  assert.equal(stepLine(nb), 'fpga: not programmed: not built yet (no build/nodes/fpga/build/uart.bit yet): Build All first');
  assert.equal(nb.choose, undefined, 'not a board\'s problem');
  assert.deepEqual([od.refused, od.warning], [null, 'out of date (uno/hello.ino changed since its last build): its last build is programmed']);
  const pic = { nodes: [entry('pic', 'mcu', { programmer: 'pickit', image: 'pic/blink.hex', state: 'given' }), entry('py', 'mcu', { programmer: 'repl', image: null, state: 'nothing to build' }), entry('t', 'mcu', { programmer: 'avrdude', state: 'not buildable', reason: 'no sketch in its folder t/' })] };
  // (a PIC24's by MPLAB IPE since #8492: refused only as any node, here no board for it)
  assert.deepEqual(steps([], {}, pic).map(stepLine), [
    'pic: not programmed: no board for it',
    'py: not programmed: it has no program (a .py of its folder, its Program)',
    't: not programmed: it cannot be programmed: no sketch in its folder t/']);
  // (an Uno seen by the system with no serial port: arduino-cli's list did not give one)
  const [, np] = steps([ADEPT, { ...UNO_A, port: undefined }]);
  assert.equal(np.refused, 'its board (USB 2341:0043, serial A1) has no serial port: arduino-cli\'s board list does not see it');
});

test('#5581 programRefusal: why a plan\'s entry is not programmed (the Implement tree\'s tip of a disabled Program Device), or null', () => {
  // (a PIC24's programmed by MPLAB IPE's ipecmd, #8492: its refusal lifted)
  assert.equal(programRefusal({ programmer: 'pickit', image: 'pic/blink.hex', state: 'given' }), null);
  // (#8945: a MicroPython node programmed over its raw REPL, refused only with no program)
  assert.equal(programRefusal({ programmer: 'repl' }), 'it has no program (a .py of its folder, its Program)');
  assert.equal(programRefusal({ programmer: 'repl', image: 'pico/main.py', state: 'nothing to build' }), null);
  assert.equal(programRefusal({ programmer: null, state: 'nothing to build' }), 'it has nothing to program (nothing to build)');
  assert.equal(programRefusal({ programmer: 'jtag', state: 'up to date' }), null);
  assert.equal(programRefusal({ programmer: 'avrdude', state: 'out of date' }), null, 'programmed, warned');
});

test('#5489 a board chosen by hand: by its serial number or its port, in place of the match; one not connected, refused', () => {
  const [, u] = steps([UNO_A, UNO_B, ADEPT], { chosen: { uno: '/dev/cu.usbmodem102' } });
  assert.deepEqual([u.device, u.refused, u.warning], [UNO_B, null, 'its board chosen by hand: USB 2341:0043, serial B2 (port /dev/cu.usbmodem102)']);
  const [f] = steps([UNO_A, ADEPT], { chosen: { fpga: 'D1' } });
  assert.equal(f.device, ADEPT);
  const [, none] = steps([UNO_A, ADEPT], { chosen: { uno: 'Z9' } });
  assert.equal(none.refused, 'no connected board with the serial number or port Z9');
  assert.equal(deviceByKey([UNO_A, UNO_B], 'B2'), UNO_B);
  assert.equal(deviceByKey([UNO_A], '/dev/cu.usbmodem101'), UNO_A);
  assert.equal(deviceByKey([UNO_A], 'constructor'), null);
});

test('#11768 Choose the Board offers the boards of the device\'s kind first, in their order; none taken; one with no key left out', () => {
  const digilent = { vendor: '1443', product: '0007', serial: 'D1', name: 'Digilent USB Device', port: null };
  const uno = (serial, port) => ({ vendor: '2341', product: '0043', serial, name: null, port }), a = uno('A1', 'COM3'), b = uno('B2', 'COM4');
  const devices = [digilent, a, b, { vendor: '1443', product: '0007', serial: null, name: null, port: null }];
  const nodes = [{ id: 'ua', kind: 'mcu', board: 'arduino-uno' }, { id: 'f', kind: 'fpga', board: 'basys2' }];
  const m = matchBoards({ nodes }, devices), of = (id) => m.nodes.find((n) => n.id === id);
  assert.deepEqual(boardsOffered(structuredClone(of('ua')), devices), [a, b, digilent]);
  assert.deepEqual(boardsOffered(of('ua'), devices, new Set(['A1'])), [b, digilent]);
  // (none of its kind connected, or not known: the computer's order)
  assert.deepEqual(boardsOffered({ candidates: [] }, devices), [digilent, a, b]);
  assert.deepEqual(boardsOffered({}, devices), [digilent, a, b]);
  assert.deepEqual(boardsOffered({ candidates: [digilent] }, [a, digilent, b]), [digilent, a, b]);
});

test('#5489 the programmer\'s option that picks a board by its serial number', () => {
  assert.deepEqual(toolBoard('djtgcfg', ADEPT), { device: 'SN:D1' });
  assert.deepEqual(toolBoard('openFPGALoader', { vendor: '0403', product: '6010', serial: '210183A' }), { ftdiSerial: '210183A' });
  assert.equal(toolBoard('adepttool', ADEPT), null);
  // (#8485: openFPGALoader picks an FTDI cable only: not an OrangeCrab's DFU bootloader, not a USB-Blaster)
  assert.equal(toolBoard('openFPGALoader', { vendor: '1209', product: '5af0', serial: 'OC1' }), null);
  assert.equal(toolBoard('openFPGALoader', { vendor: '09fb', product: '6001', serial: 'B1' }), null);
  assert.deepEqual(toolBoard('openFPGALoader', { vendor: '0403', product: '6015', serial: 'K1' }), { ftdiSerial: 'K1' });
  assert.equal(toolBoard('djtgcfg', { vendor: '1443', product: '0007' }), null, 'no serial number: the tool\'s first board');
});

test('#9287 a programmer that cannot pick a board: refused with several of its kind connected, not with one', () => {
  const blaster = (serial) => ({ vendor: '09fb', product: '6001', serial });
  const ids = [{ vendor: '09fb', product: '6001' }];
  assert.equal(firstFoundRefusal('openFPGALoader', ids, [blaster('B1'), ADEPT]), null);
  assert.equal(firstFoundRefusal('openFPGALoader', [], [blaster('B1'), blaster('B2')]), null, 'no USB id known');
  assert.equal(firstFoundRefusal('openFPGALoader', ids, [blaster('B1'), ADEPT, blaster('B2')]),
    '2 boards of its kind are connected (USB 09fb:6001, serial B1; USB 09fb:6001, serial B2) and openFPGALoader cannot pick one by its serial number: connect only this device\'s board');
});

test('#6651 Program All\'s summary: a line a node, programmed, failed or not programmed, its image, programmer and board', () => {
  assert.deepEqual(summaryLines([
    { id: 'fpga', status: 'programmed', image: 'build/nodes/fpga/build/uart.bit', programmer: 'djtgcfg', board: 'USB 1443:0007, serial D1', error: null },
    { id: 'uno', status: 'failed', image: 'uno/hello.hex', programmer: 'arduino-cli upload', board: null, error: 'arduino-cli upload failed (exit code 1)' },
    { id: 'pic', status: 'refused', image: null, programmer: null, board: null, error: 'no board connected for it' },
  ]), [
    'Program summary (each board in turn):',
    '  fpga: programmed, build/nodes/fpga/build/uart.bit by djtgcfg on USB 1443:0007, serial D1',
    '  uno: failed, uno/hello.hex by arduino-cli upload: arduino-cli upload failed (exit code 1)',
    '  pic: not programmed: no board connected for it',
  ]);
  assert.deepEqual(summaryLines([]), []);
});

// #8487: a board chosen by its key (its port when its serial number is another's too); a programmer that picks its board by
// its serial number refused one another connected board shares
test('#8487 a shared serial number: a board picked by its port; a JTAG or ST-Link board of a shared serial number refused', () => {
  const Z1 = { vendor: '2341', product: '0043', serial: '0001', port: '/dev/cu.usbmodem201' }, Z2 = { ...Z1, port: '/dev/cu.usbmodem202' };
  assert.equal(deviceByKey([Z1, Z2], '/dev/cu.usbmodem202'), Z2);
  assert.equal(deviceByKey([Z1, Z2], '0001'), null, 'a shared serial number names no board');
  assert.equal(deviceByKey([Z1], '0001'), Z1);
  const [, u] = steps([Z1, Z2, ADEPT], { chosen: { uno: '/dev/cu.usbmodem202' } });
  assert.deepEqual([u.device, u.refused], [Z2, null]);
  // (two Adepts of one serial number: the FPGA's chosen one refused, its programmer picks by serial number)
  const D2 = { ...ADEPT };
  const [f] = steps([UNO_A, ADEPT, D2], { chosen: { fpga: 'D1' } });
  assert.equal(f.refused, 'no connected board with the serial number or port D1');
  const BP = { id: 'bp', kind: 'mcu', board: 'bluepill', interfaces: [], usb: { serial: 'STV2' } }, ST = { vendor: '0483', product: '3748', serial: 'STV2', port: '/dev/cu.usbmodem301' };
  const plan = { nodes: [entry('bp', 'mcu', { programmer: 'stlink', image: 'bp/main.elf' })] };
  const [b] = steps([ST, { ...ST, port: '/dev/cu.usbmodem302' }], { chosen: { bp: '/dev/cu.usbmodem301' } }, plan, { nodes: [BP] });
  assert.equal(b.refused, 'its board\'s serial number STV2 is another connected board\'s too: its programmer cannot pick it (USB 0483:3748, serial STV2 (port /dev/cu.usbmodem301))');
});

test('#8945 a MicroPython node: its board matched by MicroPython\'s USB id, its program and its folder\'s .py, over its raw REPL; an ESP32 by its USB-UART; no serial port refused', () => {
  const PICO = { id: 'pico', kind: 'mcu', board: 'pico', lang: 'micropython', interfaces: [] }, ESP = { id: 'esp', kind: 'mcu', board: 'esp32-devkitc', lang: 'micropython', interfaces: [] };
  const RP = { vendor: '2e8a', product: '0005', serial: 'E661', port: '/dev/cu.usbmodem2101' }, CP = { vendor: '10c4', product: 'ea60', serial: '0001', port: '/dev/cu.usbserial-0001' };
  const plan = { nodes: [entry('pico', 'mcu', { programmer: 'repl', image: 'pico/main.py', sources: ['pico/lib/lcd.py', 'pico/main.py'], state: 'nothing to build' }),
    entry('esp', 'mcu', { programmer: 'repl', image: 'esp/main.py', sources: ['esp/main.py'], state: 'nothing to build' })] };
  const [p, e] = steps([CP, RP], {}, plan, { nodes: [PICO, ESP] });
  assert.deepEqual([p.device, p.refused, p.sources], [RP, null, ['pico/lib/lcd.py', 'pico/main.py']]);
  assert.equal(stepLine(p), 'pico: pico/main.py as main.py on USB 2e8a:0005, serial E661 (port /dev/cu.usbmodem2101), over its raw REPL');
  assert.equal(stepLine(e), 'esp: esp/main.py as main.py on USB 10c4:ea60, serial 0001 (port /dev/cu.usbserial-0001), over its raw REPL');
  // (a port picks it: two boards of one serial number, as the Arduinos')
  const [q] = steps([RP, { ...RP, port: '/dev/cu.usbmodem2102' }], { chosen: { pico: '/dev/cu.usbmodem2102' } }, plan, { nodes: [PICO, ESP] });
  assert.deepEqual([q.refused, q.device.port], [null, '/dev/cu.usbmodem2102']);
  const [n] = steps([{ ...RP, port: undefined }], {}, plan, { nodes: [PICO, ESP] });
  assert.equal(n.refused, 'its board (USB 2e8a:0005, serial E661) has no serial port: arduino-cli\'s board list does not see it');
  const [none] = steps([], {}, plan, { nodes: [PICO, ESP] });
  assert.deepEqual([stepLine(none), none.choose], ['pico: not programmed: no board connected for it (Raspberry Pi Pico, USB 2e8a:0005)', true]);
});

test('#9287 #9288 the new refusals in Portuguese', async () => {
  const { lateDictionaries, LOCALES } = await import('../web/js/i18n.js');
  await lateDictionaries;
  const pt = s => { for (const [re, to] of LOCALES.pt.patterns) if (re.test(s)) return s.replace(re, to); return null; };
  assert.equal(pt("uno: not programmed: 2 boards of its kind are connected (USB 2047:0013, serial A; USB 2047:0013, serial B) and mspdebug cannot pick one by its serial number: connect only this device's board"),
    'uno: não programado: 2 placas do seu tipo estão ligadas (USB 2047:0013, serial A; USB 2047:0013, serial B) e o mspdebug não consegue escolher uma pelo seu número de série: ligue só a placa deste dispositivo');
  assert.equal(pt('no end-of-file record: the file is cut short'), 'sem registo de fim de ficheiro: o ficheiro está cortado');
  assert.equal(pt('line 3: not an Intel HEX record'), 'linha 3: não é um registo Intel HEX');
  assert.equal(pt('line 3: a record longer than its count'), 'linha 3: um registo mais longo do que o seu comprimento');
  assert.equal(pt('a UF2 file with 3 of its 1302 blocks missing (the first, block 17): the file is cut short or damaged'), 'um ficheiro UF2 com 3 dos seus 1302 blocos em falta (o primeiro, o bloco 17): o ficheiro está cortado ou danificado');
});
