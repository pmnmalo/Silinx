// A System's nodes matched to the connected boards by their USB id (#5489's part 2, core/bench-usb.js, core/usb-id.js):
// a USB id read and a node's usb checked; each node's ids (an FPGA board's the browser's programmer's, an Arduino's USB
// serial chips, the Explorer 16/32's Microchip debugger, the node's own); the match (a board each, a serial number's own
// board, a node with none, two boards one node could be, one board two nodes could be, a board with no known id) and
// its exact lines; the node's usb in the document, its edit and its check, their messages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchBoards, boardLines, nodeUsbIds, deviceText, MCU_USB, boardKey } from '../core/bench-usb.js';
import { readUsbId, usbIdText, usbError, normalUsb } from '../core/usb-id.js';
import { normalizeSystem, readBenchModel, writeSystem } from '../core/bench-doc.js';
import { changeNode } from '../core/bench-edit.js';
import { checkSystem } from '../core/bench-check.js';

const FPGA = { id: 'fpga', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', pins: {}, interfaces: [] };
const UNO = { id: 'uno', kind: 'mcu', board: 'arduino-uno', interfaces: [] };
const NANO = { id: 'nano', kind: 'mcu', board: 'arduino-nano', interfaces: [] };
const sys = (...nodes) => ({ nodes: [...nodes, { id: 'term', kind: 'terminal', interfaces: [] }] });
const ADEPT = { vendor: '1443', product: '0007', serial: 'D1', name: 'Digilent USB Device' };
const UNO_A = { vendor: '2341', product: '0043', serial: 'A1', port: '/dev/cu.usbmodem101' };
const UNO_B = { vendor: '2341', product: '0043', serial: 'B2', port: '/dev/cu.usbmodem102' };
const CH340 = { vendor: '1a86', product: '7523', port: '/dev/cu.usbserial-110' };

test('#5489 a USB id read and written; a node\'s usb checked, with its messages', () => {
  assert.deepEqual(readUsbId('2341:0043'), { vendor: '2341', product: '0043' });
  assert.deepEqual(readUsbId(' 0x1A86 : 0x7523 '), { vendor: '1a86', product: '7523' });
  assert.deepEqual(readUsbId('04D8'), { vendor: '04d8', product: null });
  for (const bad of ['', '234', '2341:43', 'zzzz', '2341:0043:1', null]) assert.equal(readUsbId(bad), null, String(bad));
  assert.equal(usbIdText({ vendor: '04d8', product: null }), '04d8');
  assert.equal(usbIdText({ vendor: '2341', product: '0043' }), '2341:0043');
  assert.equal(usbError(null), null);
  assert.equal(usbError({ vendor: '2341', product: '0043', serial: 'A1' }), null);
  assert.equal(usbError('A1'), 'its usb is { vendor, product, serial }');
  assert.equal(usbError({ port: 'x' }), 'its usb has no field \'port\' (vendor, product, serial)');
  assert.equal(usbError({ vendor: '23x1' }), 'its USB vendor id \'23x1\' is not 4 hexadecimal digits');
  assert.equal(usbError({ product: '0043' }), 'its USB product id needs its vendor id');
  assert.equal(usbError({ serial: ' ' }), 'its USB serial number is a text of 1 to 64 characters');
  assert.equal(usbError({ serial: 'x'.repeat(65) }), 'its USB serial number is a text of 1 to 64 characters');
  assert.deepEqual(normalUsb({ vendor: '1A86', serial: ' S9 ' }), { vendor: '1a86', serial: 'S9' });
  assert.equal(normalUsb({}), null);
});

test('#5489 each node\'s USB ids: its board\'s (the FPGA board\'s programmer, the Arduino\'s chips, the Explorer\'s debugger), or its own', () => {
  assert.deepEqual(nodeUsbIds(FPGA), [{ vendor: '1443', product: null }], 'the Basys2\'s Digilent Adept');
  assert.deepEqual(nodeUsbIds({ ...FPGA, board: 'basys3', variant: undefined }), [{ vendor: '0403', product: '6010' }], 'the Basys 3\'s FT2232H');
  assert.deepEqual(nodeUsbIds({ ...FPGA, board: 'ulx3s', variant: undefined }), [{ vendor: '0403', product: '6015' }], 'the ULX3S\'s FT231X');
  assert.deepEqual(nodeUsbIds(UNO), MCU_USB['arduino-uno']);
  assert.deepEqual(nodeUsbIds(NANO).map(usbIdText), ['0403:6001', '1a86:7523']);
  // (its PKOB4: any Microchip product but the MCP2221A's, its USB-UART, #8492)
  assert.deepEqual(nodeUsbIds({ ...UNO, board: 'explorer-1632' }), [{ vendor: '04d8', product: null, not: ['00dd'] }]);
  assert.deepEqual(nodeUsbIds({ ...NANO, usb: { vendor: '10c4', product: 'ea60' } }), [{ vendor: '10c4', product: 'ea60' }], 'its own');
  assert.deepEqual(nodeUsbIds({ ...FPGA, board: 'nope' }), []);
  // (#8485: a board whose USB the browser does not drive, its own programmer's ids, never the Adept's; an external cable's: none)
  const ids = board => nodeUsbIds({ ...FPGA, board, variant: undefined }).map(usbIdText);
  assert.deepEqual(ids('s3e-starter'), ['03fd'], 'its embedded Platform Cable');
  assert.deepEqual(ids('papilio-one'), ['0403:6010']);
  assert.deepEqual(ids('edge-spartan6'), ['0403:6010']);
  assert.deepEqual(ids('de10-lite'), ['09fb:6001'], 'its USB-Blaster');
  assert.deepEqual(ids('de1-soc'), ['09fb:6010', '09fb:6810'], 'its USB-Blaster II, after and before its firmware');
  assert.deepEqual([ids('mimas-v2'), ids('elbert-v2'), ids('s3-starter')], [[], [], []], 'an external JTAG cable');
  assert.deepEqual([ids('nexys3'), ids('cmod-s6')], [['1443'], ['1443']]);
  assert.deepEqual(nodeUsbIds({ id: 'term', kind: 'terminal' }), []);
});

test('#5489 every node matched to its board, the FPGAs first; the lines', () => {
  const devices = [UNO_A, ADEPT, CH340];
  // (the CH340 could be an Uno clone's or the Nano's: the Nano's, the Uno being the other board)
  const m = matchBoards(sys(UNO, FPGA, NANO), devices);
  assert.deepEqual(m.nodes, [{ id: 'fpga', device: ADEPT, message: null }, { id: 'uno', device: UNO_A, message: null }, { id: 'nano', device: CH340, message: null }]);
  assert.deepEqual(boardLines(m, devices), [
    'Connected USB devices (3):',
    '  USB 2341:0043, serial A1 (port /dev/cu.usbmodem101)',
    '  USB 1443:0007, serial D1 (Digilent USB Device)',
    '  USB 1a86:7523, no serial number (port /dev/cu.usbserial-110)',
    'The bench\'s devices:',
    '  fpga: USB 1443:0007, serial D1 (Digilent USB Device)',
    '  uno: USB 2341:0043, serial A1 (port /dev/cu.usbmodem101)',
    '  nano: USB 1a86:7523, no serial number (port /dev/cu.usbserial-110)',
  ]);
  assert.deepEqual(boardLines(matchBoards(sys(), []), []), ['No USB device connected.']);
});

test('#5489 a board missing, two boards one node could be, one board two nodes could be: their exact messages', () => {
  // (none connected)
  assert.deepEqual(boardLines(matchBoards(sys(FPGA, UNO), []), []), [
    'No USB device connected.', 'The bench\'s devices:',
    'WARNING: fpga: no board connected for it (Digilent Basys2, USB 1443)',
    'WARNING: uno: no board connected for it (Arduino Uno, USB 2341:0043 or 2341:0001 or 2341:0243 or 2a03:0043 or 1a86:7523)',
  ]);
  // (two Unos, one node)
  assert.deepEqual(matchBoards(sys(UNO), [UNO_A, UNO_B]).nodes, [{ id: 'uno', device: null, candidates: [UNO_A, UNO_B],
    message: 'uno: 2 connected boards could be it (USB 2341:0043, serial A1 (port /dev/cu.usbmodem101); USB 2341:0043, serial B2 (port /dev/cu.usbmodem102)): give it its board\'s serial number' }]);
  // (one CH340, an Uno clone's or a Nano's: either node; said once)
  const both = matchBoards(sys(UNO, NANO), [CH340]);
  assert.deepEqual(both.nodes.map(n => n.device), [null, null]);
  assert.deepEqual(boardLines(both, [CH340]).slice(-1), ['WARNING: uno, nano: one connected board could be any of them (USB 1a86:7523, no serial number (port /dev/cu.usbserial-110)): give each its board\'s serial number']);
  // (a board Silinx has no USB id of)
  assert.deepEqual(matchBoards(sys({ ...FPGA, board: 'nope' }), [ADEPT]).nodes[0].message, 'fpga: Silinx knows no USB id of its board nope: give it its board\'s (its usb vendor and product)');
});

test('#5489 a serial number takes its own board, the others what is left; its board missing, said', () => {
  const m = matchBoards(sys({ ...UNO, usb: { serial: 'B2' } }, { ...UNO, id: 'uno2' }), [UNO_A, UNO_B]);
  assert.deepEqual(m.nodes, [{ id: 'uno', device: UNO_B, message: null }, { id: 'uno2', device: UNO_A, message: null }]);
  assert.deepEqual(matchBoards(sys({ ...UNO, usb: { serial: 'C3' } }), []).nodes[0].message, 'uno: no board connected for it (Arduino Uno, USB 2341:0043 or 2341:0001 or 2341:0243 or 2a03:0043 or 1a86:7523, serial C3)');
  // (its own id: a Nano clone with another chip)
  const own = { ...NANO, usb: { vendor: '10c4', product: 'ea60' } };
  const cp = { vendor: '10c4', product: 'ea60', serial: '0001' };
  assert.deepEqual(matchBoards(sys(own), [CH340, cp]).nodes, [{ id: 'nano', device: cp, message: null }]);
  // (a serial number of another kind of board: not its)
  assert.equal(matchBoards(sys({ ...UNO, usb: { serial: 'D1' } }), [ADEPT]).nodes[0].device, null);
  assert.equal(deviceText({ vendor: '2341', product: '0043' }), 'USB 2341:0043, no serial number');
});

test('#5489 the node\'s usb in the document, its edit and its check', () => {
  const text = writeSystem(normalizeSystem({ name: 's', nodes: [{ ...UNO, usb: { vendor: '2341', product: '0043', serial: 'A1' } }, { id: 'term', kind: 'terminal', usb: { serial: 'x' }, interfaces: [] }], links: [] }));
  const back = readBenchModel(text).system;
  assert.deepEqual(back.nodes[0].usb, { vendor: '2341', product: '0043', serial: 'A1' });
  assert.equal(back.nodes[1].usb, undefined, 'a terminal has no board');
  let r = changeNode(back, 'uno', { usb: { serial: 'B2' } });
  assert.deepEqual(r.system.nodes[0].usb, { vendor: '2341', product: '0043', serial: 'B2' }, 'merged');
  r = changeNode(r.system, 'uno', { usb: { vendor: null, product: '' } });
  assert.deepEqual(r.system.nodes[0].usb, { serial: 'B2' }, 'its id removed, its serial kept');
  assert.equal(changeNode(r.system, 'uno', { usb: null }).system.nodes[0].usb, undefined);
  assert.deepEqual(changeNode(back, 'uno', { usb: { vendor: 'zz' } }), { error: 'uno: its USB vendor id \'zz\' is not 4 hexadecimal digits' });
  assert.deepEqual(changeNode(back, 'uno', { usb: 'A1' }), { error: 'uno: its usb is { vendor, product, serial }' });
  assert.deepEqual(changeNode(back, 'term', { usb: { serial: 'x' } }), { error: 'term: a Serial terminal node has no field \'usb\' (id, x, y)' });
  assert.deepEqual(changeNode({ nodes: [FPGA] }, 'fpga', { usb: { serial: 'D1' } }).system.nodes[0].usb, { serial: 'D1' });
  // the check: one serial number one board; an id that is not one
  const two = normalizeSystem({ nodes: [{ ...UNO, usb: { serial: 'A1' } }, { ...NANO, usb: { serial: 'A1' } }, { ...FPGA, usb: { vendor: '14x3' } }] });
  assert.deepEqual(checkSystem(two).filter(d => /USB/.test(d.message)).map(d => [d.severity, d.message]), [
    ['error', 'uno and nano have the same USB serial number A1: one board is one node'],
    ['error', 'fpga: its USB vendor id \'14x3\' is not 4 hexadecimal digits'],
  ]);
});

test('#8232 its board\'s serial number not connected, another of its kind is: never taken, said (use it, or identify it); the free boards its candidates', () => {
  // (one other Uno: named, not taken)
  const one = matchBoards(sys({ ...UNO, usb: { serial: 'C3' } }), [UNO_A]).nodes[0];
  assert.deepEqual(one, { id: 'uno', device: null, stale: 'C3', candidates: [UNO_A],
    message: 'uno: its board (serial C3) is not connected; another Arduino Uno is (USB 2341:0043, serial A1 (port /dev/cu.usbmodem101)): use it, or identify it' });
  assert.deepEqual(boardLines({ nodes: [one] }, [UNO_A]).slice(-1), [`WARNING: ${one.message}`]);
  // (two: identify the one to use)
  assert.equal(matchBoards(sys({ ...UNO, usb: { serial: 'C3' } }), [UNO_A, UNO_B]).nodes[0].message,
    'uno: its board (serial C3) is not connected; 2 other boards of its kind are (USB 2341:0043, serial A1 (port /dev/cu.usbmodem101); USB 2341:0043, serial B2 (port /dev/cu.usbmodem102)): identify the one to use');
  // (the other Uno another node's by its serial number: no candidate, the old message)
  const taken = matchBoards(sys({ ...UNO, usb: { serial: 'C3' } }, { ...UNO, id: 'uno2', usb: { serial: 'A1' } }), [UNO_A]).nodes;
  assert.deepEqual(taken.map(n => [n.device?.serial ?? null, n.candidates ?? null]), [[null, []], ['A1', null]]);
  assert.match(taken[0].message, /^uno: no board connected for it \(.*, serial C3\)$/);
  // (a board of another kind: not a candidate)
  assert.deepEqual(matchBoards(sys({ ...UNO, usb: { serial: 'C3' } }), [ADEPT]).nodes[0].candidates, []);
  // (matched: no candidates)
  assert.equal(matchBoards(sys(UNO), [UNO_A]).nodes[0].candidates, undefined);
});


test('#8485 every FPGA board: Digilent\'s Adept id only for an Adept board (djtgcfg or adepttool), its ids its programmer\'s', async () => {
  const { BOARDS } = await import('../core/boards.js');
  const { fpgaUsbIds } = await import('../core/bench-usb.js');
  const list = Array.isArray(BOARDS) ? BOARDS : Object.values(BOARDS);
  assert.ok(list.length > 50);
  for (const b of list) {
    const ids = fpgaUsbIds(b), tools = b.programmer?.tools || {};
    assert.equal(ids.some(i => i.vendor === '1443'), !!(tools.djtgcfg || tools.adepttool), `${b.id}: ${ids.map(usbIdText).join(' ')}`);
    for (const i of ids) assert.match(usbIdText(i), /^[0-9a-f]{4}(:[0-9a-f]{4})?$/, b.id);
  }
  // (a connected Basys2 is no candidate of a DE10-Lite, nor of a Mimas V2)
  const BASYS2 = { vendor: '1443', product: '0007', serial: 'D1' };
  for (const board of ['de10-lite', 'mimas-v2', 's3e-starter']) {
    const m = matchBoards({ nodes: [{ id: 'f', kind: 'fpga', board }] }, [BASYS2]);
    assert.equal(m.nodes[0].device, null, board);
    assert.deepEqual(m.nodes[0].candidates ?? [], [], board);
  }
});

// #8487: a board's key its serial number only when no other connected board of its USB id has it: a CH340 Nano's (none)
// and an older CP2102's or an ST-Link V2 clone's (one every board shares) its port, while it stays in its USB socket; a
// stored serial number several connected boards share takes none of them, said
const CH_A = { vendor: '1a86', product: '7523', port: '/dev/cu.usbserial-110' }, CH_B = { ...CH_A, port: '/dev/cu.usbserial-120' };
const ZERO_A = { vendor: '1a86', product: '7523', serial: '0001', port: '/dev/cu.usbserial-130' }, ZERO_B = { ...ZERO_A, port: '/dev/cu.usbserial-140' };
const ST_A = { vendor: '0483', product: '3748', serial: 'STV2' }, ST_B = { ...ST_A };
test('#8487 a board\'s key: its own serial number, else its port; CH340 boards told apart by their ports', () => {
  const all = [UNO_A, UNO_B, CH_A, CH_B, ZERO_A, ZERO_B, ST_A, ST_B];
  assert.deepEqual(all.map((d) => boardKey(d, all)), ['A1', 'B2', '/dev/cu.usbserial-110', '/dev/cu.usbserial-120', '/dev/cu.usbserial-130', '/dev/cu.usbserial-140', null, null]);
  // (a serial number of its own, another kind's the same: still its own)
  assert.equal(boardKey(ZERO_A, [ZERO_A, { vendor: '2341', product: '0043', serial: '0001' }]), '0001');
  // (two Nanos with no serial number, each stored by its port: each its own board)
  const two = matchBoards(sys({ ...NANO, usb: { serial: '/dev/cu.usbserial-120' } }, { ...NANO, id: 'nano2', usb: { serial: '/dev/cu.usbserial-110' } }), [CH_A, CH_B]).nodes;
  assert.deepEqual(two.map((n) => [n.id, n.device, n.message]), [['nano', CH_B, null], ['nano2', CH_A, null]]);
  // (with none stored: two boards it could be, its message as before)
  assert.equal(matchBoards(sys(NANO), [CH_A, CH_B]).nodes[0].message,
    'nano: 2 connected boards could be it (USB 1a86:7523, no serial number (port /dev/cu.usbserial-110); USB 1a86:7523, no serial number (port /dev/cu.usbserial-120)): give it its board\'s serial number');
});

test('#8487 a serial number two connected boards share: not a key, said; each by its port', () => {
  const r = matchBoards(sys({ ...NANO, usb: { serial: '0001' } }), [ZERO_A, ZERO_B]).nodes[0];
  assert.deepEqual([r.device, r.stale, r.candidates], [null, undefined, [ZERO_A, ZERO_B]]);
  assert.equal(r.message, 'nano: 2 connected boards share the serial number 0001 (USB 1a86:7523, serial 0001 (port /dev/cu.usbserial-130); USB 1a86:7523, serial 0001 (port /dev/cu.usbserial-140)): identify the one to use (by its port)');
  assert.deepEqual(boardLines({ nodes: [r] }, [ZERO_A, ZERO_B]).slice(-1), [`WARNING: ${r.message}`]);
  assert.equal(matchBoards(sys({ ...NANO, usb: { serial: '/dev/cu.usbserial-140' } }), [ZERO_A, ZERO_B]).nodes[0].device, ZERO_B);
  // (one of them alone connected: its serial number its own again)
  assert.equal(matchBoards(sys({ ...NANO, usb: { serial: '0001' } }), [ZERO_A]).nodes[0].device, ZERO_A);
  // (two Blue Pill dongles of one serial number, no port: neither taken)
  const BP = { id: 'bp', kind: 'mcu', board: 'bluepill', interfaces: [], usb: { serial: 'STV2' } };
  assert.match(matchBoards(sys(BP), [ST_A, ST_B]).nodes[0].message, /^bp: 2 connected boards share the serial number STV2 \(/);
});

// #8486: the ids that were missing, each as its maker's or its tool's own documents give it: the Micro:bit Educational
// Foundation's microbit-connection (0d28:0204), openFPGALoader's board.hpp and cable.hpp (the FPGA boards' cables)
test('#8486 the micro:bit v2, the Colorlight i5, the Tang Nano 4K and 1K, the GateMate board: their ids; each matched', async () => {
  const { fpgaUsbIds } = await import('../core/bench-usb.js');
  const { BOARDS } = await import('../core/boards.js');
  const want = { 'colorlight-i5': '0d28:0204', tangnano4k: '0403:6010', 'tangnano4k-vga': '0403:6010', tangnano1k: '0403:6010', 'tangnano1k-vga': '0403:6010', 'gatemate-evb': '0403:6010', 'gatemate-evb-vga': '0403:6010' };
  for (const [board, text] of Object.entries(want)) {
    assert.deepEqual(fpgaUsbIds(BOARDS.find((b) => b.id === board)).map(usbIdText), [text], board);
    const [vendor, product] = text.split(':'), d = { vendor, product, serial: 'S1' };
    const r = matchBoards(sys({ id: 'f', kind: 'fpga', board }), [d]).nodes[0];
    assert.deepEqual([r.device, r.message], [d, null], board);
  }
  const MB = { id: 'mb', kind: 'mcu', board: 'microbit-v2', interfaces: [] }, dap = { vendor: '0d28', product: '0204', serial: '9904' };
  assert.deepEqual(MCU_USB['microbit-v2'].map(usbIdText), ['0d28:0204']);
  assert.deepEqual(boardLines(matchBoards(sys(MB), [dap]), [dap]), ['Connected USB devices (1):', '  USB 0d28:0204, serial 9904', 'The bench\'s devices:', '  mb: USB 0d28:0204, serial 9904']);
  assert.equal(matchBoards(sys(MB), []).nodes[0].message, 'mb: no board connected for it (BBC micro:bit v2, USB 0d28:0204)');
  // (a micro:bit and a Colorlight i5, one DAPLink: said, not guessed)
  const both = matchBoards(sys({ id: 'f', kind: 'fpga', board: 'colorlight-i5' }, MB), [dap]).nodes;
  assert.deepEqual(both.map((r) => r.device), [null, null]);
  assert.equal(both[0].message, 'f, mb: one connected board could be any of them (USB 0d28:0204, serial 9904): give each its board\'s serial number');
});

test('#8486 a Raspberry Pi board waiting in BOOTSEL (Raspberry Pi\'s usb-pid list): no device\'s board, said in the message of a Pico with none', () => {
  const pico = (board) => ({ id: 'p', kind: 'mcu', board, interfaces: [] });
  const B1 = { vendor: '2e8a', product: '0003' }, B2 = { vendor: '2e8a', product: '000f', serial: 'AB' };
  const say = (d) => `; in BOOTSEL mode: ${deviceText(d)}: copy a .uf2 to its drive, or plug it in again without BOOTSEL held to run what it has`;
  for (const [board, mine, other] of [['pico', B1, B2], ['pico-w', B1, B2], ['pico2', B2, B1], ['pico2-w', B2, B1]]) {
    const r = matchBoards(sys(pico(board)), [mine, other]).nodes[0];
    assert.deepEqual([r.device, r.candidates], [null, []], board);
    assert.match(r.message, /^p: no board connected for it \(Raspberry Pi Pico.*, USB 2e8a:0005\); in BOOTSEL/, board);
    assert.ok(r.message.endsWith(say(mine)), r.message);
    assert.doesNotMatch(matchBoards(sys(pico(board)), [other]).nodes[0].message, /BOOTSEL/, board);
  }
  // (its stored board not connected: said too; a Pico running MicroPython connected: it, and no word of the other)
  assert.ok(matchBoards(sys({ ...pico('pico'), usb: { serial: 'E661' } }), [B1]).nodes[0].message.endsWith(`USB 2e8a:0005, serial E661)${say(B1)}`));
  const RUN = { vendor: '2e8a', product: '0005', serial: 'E661' };
  assert.deepEqual(matchBoards(sys(pico('pico')), [B1, RUN]).nodes[0], { id: 'p', device: RUN, message: null });
  // (another board's message has none of it)
  assert.doesNotMatch(matchBoards(sys(NANO), [B1]).nodes[0].message, /BOOTSEL/);
});
