// JTAG through an FTDI FT2232H over WebUSB (#2298, core/ftdi-jtag.js), against a simulated board (test/fixtures/ftdi-jtag-sim.js:
// the MPSSE's commands, a TAP, an Artix-7 and a GW1NR-9C): the chain scanned; the Basys 3's and the Nexys A7's Artix-7
// configured with a .bit (the bytes it took the file's from the sync word, DONE); the Tang Nano 9K's GW1NR-9C's SRAM erased and
// loaded with a .fs (its bytes, DONE, the order of the instructions); the cable's pins; the errors (another device, a refused
// bitstream, no MPSSE, the board in use, an SRAM never erased); the log, with no warning. #7043: the Tang Primer 25K's GW5A-25A
// loaded as openFPGALoader 1.2.0 loads it (RELOAD, 0x3F after a failed boot, the erase twice, the checksum after the data).
import test from 'node:test';
import assert from 'node:assert/strict';
import { FtdiJtag, scanFtdi, programFtdiXilinx, programGowinSram, CABLES, GOWIN, GOWIN_STATUS } from '../core/ftdi-jtag.js';
import { gowinFsInfo, gowinFsChecksum } from '../core/open-bitstream.js';
import { ftdiJtagBoard, xc7Bitstream } from './fixtures/ftdi-jtag-sim.js';
import { gowinFs, gowinFsConf } from './fixtures/open-bitstreams.js';

let t = 0;
const opts = extra => ({ now: () => (t += 1), ...extra });
const logOf = () => { const lines = []; return { lines, log: l => lines.push(l) }; };
const noWarnings = lines => assert.deepEqual(lines.filter(l => /WARNING|ERROR/.test(l)), []);

test('the port: TAP moves, a read of bits, of bytes, clocks: what the TAP saw', async () => {
  const { usb, st } = ftdiJtagBoard({ device: 'xc7a35t' });
  const p = await new FtdiJtag(usb, 'digilent').open();
  await p.enable();
  assert.deepEqual([st.low, st.high], [CABLES.digilent.low, CABLES.digilent.high]);
  // Test-Logic-Reset, Run-Test/Idle, Shift-DR (pairs: TMS 1 1 1 1 1 0 1 0 0), then the IDCODE out (32 bits), as Chain.init
  await p.putTmsTdiBits(false, 9, new Uint8Array([0xaa, 0x22, 0x00]));
  assert.equal(st.state, 'SDR');
  const id = await p.getTdoBits(false, false, 32);
  assert.equal(((id[3] << 24) | (id[2] << 16) | (id[1] << 8) | id[0]) >>> 0, 0x0362d093);
  // a read of 5 bits, then of 13 (a byte and 5 bits): the IDCODE's bits 0..4, 5..17
  await p.putTmsTdiBits(false, 2, new Uint8Array([0x0a]));   // Exit1-DR, Update-DR
  await p.putTmsTdiBits(false, 3, new Uint8Array([0x02]));   // Select-DR, Capture-DR, Shift-DR
  assert.deepEqual([...await p.putTdiBits(true, false, 5, new Uint8Array([0]))], [0x13]);
  assert.deepEqual([...await p.putTdiBits(true, false, 13, new Uint8Array([0, 0]))], [0x84, 0x16]);
  // clocks with no data: 3 bytes' and 5 more
  const before = st.clocks;
  await p.clockTck(false, false, 29);
  assert.equal(st.clocks - before, 29);
  await assert.rejects(p.clockTck(true, false, 1), /^Error: FTDI USB: clocks with TMS high$/);
  assert.deepEqual(st.badCommands, [0xaa]);   // (only open()'s: the MPSSE's answer to a bad command checked)
  await p.close();
});

test('scan: the Basys 3\'s chain, the Tang Nano 9K\'s', async () => {
  const a = logOf();
  assert.deepEqual(await scanFtdi(ftdiJtagBoard({ device: 'xc7a35t' }).usb, { cable: 'digilent', log: a.log }), { devices: [{ name: 'xc7a35t', idcode: 0x0362d093, kind: 'fpga' }] });
  assert.deepEqual(a.lines, ['Programmer: the board\'s Digilent USB-JTAG (FT2232H), from the browser (WebUSB)', 'Position 1: XC7A35T (IDCODE 0x0362d093)']);
  const g = logOf();
  assert.deepEqual((await scanFtdi(ftdiJtagBoard({ device: 'gw1nr-9c' }).usb, { log: g.log })).devices, [{ name: 'gw1nr-9c', idcode: 0x1100481b, kind: 'fpga' }]);
  assert.equal(g.lines[1], 'Position 1: GW1NR-9C (IDCODE 0x1100481b)');
});

test('an Artix-7 configured with a .bit: the bytes from its sync word taken, DONE; the Nexys A7\'s XC7A100T (another version) too', async () => {
  const { usb, st } = ftdiJtagBoard({ device: 'xc7a35t' });
  const bit = xc7Bitstream(), l = logOf();
  assert.deepEqual(await programFtdiXilinx(usb, bit, opts({ log: l.log, part: 'xc7a35t' })), { fpga: 'xc7a35t' });
  assert.equal(st.dev.done, true);
  assert.deepEqual(st.dev.config, bit.subarray(20));   // (from the sync word on)
  noWarnings(l.lines);
  assert.deepEqual(l.lines.slice(0, 5), ['Programmer: the board\'s Digilent USB-JTAG (FT2232H), from the browser (WebUSB)', 'JTAG chain: XC7A35T',
    'JPROGRAM: clearing the configuration', `CFG_IN: ${bit.length} bytes`, 'JSTART']);
  assert.match(l.lines.at(-1), /^DONE: the FPGA is configured in [\d.]+ s$/);
  assert.deepEqual([st.low, st.high], [CABLES.digilent.low, CABLES.digilent.high]);
  assert.equal(st.mode, 0, 'the bit mode reset on close');
  const n = ftdiJtagBoard({ device: 'xc7a100t' });
  await programFtdiXilinx(n.usb, xc7Bitstream(0x13631093), opts({ part: 'xc7a100t' }));
  assert.equal(n.st.dev.done, true);
});

// (#4683) a Zynq-7000's chain in cascade: TDI, the ARM DAP, the PL's TAP, TDO (UG585); the PL configured as an Artix-7, the
// DAP in BYPASS throughout (each of its IR updates 1111), one bypass bit after the PL's in every DR shift
test('#4683 a Zynq-7000 (the Zybo Z7\'s, the Arty Z7\'s): its chain scanned, the ARM DAP and the PL; the PL configured with the DAP in BYPASS', async () => {
  const s = logOf();
  assert.deepEqual(await scanFtdi(ftdiJtagBoard({ device: 'xc7z020', dap: true }).usb, { cable: 'digilent', log: s.log }),
    { devices: [{ name: 'arm_dap', idcode: 0x4ba00477, kind: 'dap' }, { name: 'xc7z020', idcode: 0x23727093, kind: 'fpga' }] });
  assert.deepEqual(s.lines.slice(1), ['Position 1: ARM_DAP (IDCODE 0x4ba00477)', 'Position 2: XC7Z020 (IDCODE 0x23727093)']);
  for (const [part, idcode] of [['xc7z020', 0x03727093], ['xc7z010', 0x03722093], ['xc7z007s', 0x03723093]]) {
    const { usb, st } = ftdiJtagBoard({ device: part, dap: true });
    const bit = xc7Bitstream(idcode), l = logOf();
    assert.deepEqual(await programFtdiXilinx(usb, bit, opts({ log: l.log, part })), { fpga: part });
    assert.equal(st.dev.done, true, part);
    assert.deepEqual(st.dev.config, bit.subarray(20), `${part}: the bytes from the sync word, none lost to the DAP's bypass bit`);
    noWarnings(l.lines);
    assert.deepEqual(l.lines.slice(1, 3), [`JTAG chain: ARM_DAP → ${part.toUpperCase()}`, 'JPROGRAM: clearing the configuration']);
    assert.ok(st.dapIrs.length > 0 && st.dapIrs.every(ir => ir === 0x0f), `the DAP's instructions: ${st.dapIrs}`);
  }
  // (a bitstream for the other part: refused before JPROGRAM)
  const z = ftdiJtagBoard({ device: 'xc7z020', dap: true }), l = logOf();
  await assert.rejects(programFtdiXilinx(z.usb, xc7Bitstream(0x03722093), opts({ log: l.log, part: 'xc7z010' })), /the board's FPGA is a XC7Z020, the bitstream is for a XC7Z010/);
  assert.equal(z.st.dev.done, false);
});

test('an Artix-7\'s errors: a bitstream for another part, one the FPGA refuses, INIT never back, no MPSSE, the board in use', async () => {
  await assert.rejects(programFtdiXilinx(ftdiJtagBoard({ device: 'xc7a35t' }).usb, xc7Bitstream(), opts({ part: 'xc7a100t' })),
    /^Error: FTDI USB: the board's FPGA is a XC7A35T, the bitstream is for a XC7A100T$/);
  const refused = ftdiJtagBoard({ device: 'xc7a35t' });
  await assert.rejects(programFtdiXilinx(refused.usb, xc7Bitstream(0x03631093), opts({ maxPolls: 20 })), /^Error: FTDI USB: DONE did not go high: the bitstream was not accepted \(wrong device or a corrupt file\?\)$/);
  await assert.rejects(programFtdiXilinx(ftdiJtagBoard({ device: 'xc7a35t', deviceOptions: { initDelay: 1e9 } }).usb, xc7Bitstream(), opts({ maxPolls: 5 })),
    /^Error: FTDI USB: the FPGA does not get ready \(INIT_B stays low\)$/);
  await assert.rejects(programFtdiXilinx(ftdiJtagBoard({ mpsse: false }).usb, xc7Bitstream(), opts()), /^Error: FTDI USB: no answer from the FT2232H \(0 of 2 bytes\)$/);
  await assert.rejects(programFtdiXilinx(ftdiJtagBoard({ claimError: 'busy' }).usb, xc7Bitstream(), opts()), /^Error: FTDI USB: the board is in use/);
  // a Gowin on the chain: no Xilinx FPGA's sequence for it
  await assert.rejects(programFtdiXilinx(ftdiJtagBoard({ device: 'gw1nr-9c' }).usb, xc7Bitstream(), opts({ part: 'xc7a35t' })), /^Error: FTDI USB: the board's FPGA is a GW1NR-9C, the bitstream is for a XC7A35T$/);
});

test('a GW1NR-9C\'s SRAM erased, then loaded with a .fs: its bytes, DONE; the instructions in their order', async () => {
  const { usb, st } = ftdiJtagBoard({ device: 'gw1nr-9c' });
  const fs = gowinFsInfo(gowinFs()), l = logOf();
  const r = await programGowinSram(usb, fs.bytes, opts({ idcode: fs.idcode, log: l.log }));
  assert.deepEqual([r.fpga, r.status & GOWIN_STATUS.DONE, r.status & GOWIN_STATUS.EDIT_MODE], ['gw1nr-9c', GOWIN_STATUS.DONE, 0]);
  assert.deepEqual(st.dev.config, fs.bytes);
  assert.deepEqual([st.dev.done, st.dev.errors], [true, []]);
  assert.deepEqual(st.dev.ops, [GOWIN.CONFIG_ENABLE, GOWIN.ERASE_SRAM, GOWIN.XFER_DONE, GOWIN.INIT_ADDR, GOWIN.XFER_WRITE, GOWIN.CONFIG_DISABLE]);
  assert.deepEqual([st.low, st.high], [CABLES.ft2232.low, CABLES.ft2232.high]);
  noWarnings(l.lines);
  assert.deepEqual(l.lines.slice(0, 4), ['Programmer: the board\'s USB-JTAG (an FT2232H, or its BL702), from the browser (WebUSB)', 'JTAG chain: GW1NR-9C', 'Erasing the SRAM', `XFER_WRITE: ${fs.bytes.length} bytes`]);
  assert.match(l.lines.at(-1), /^DONE: the FPGA is configured in [\d.]+ s$/);
});

test('a GW1NR-9C\'s errors: another device\'s .fs (by the file, by the FPGA), an SRAM never erased, an empty file, no Gowin', async () => {
  const other = gowinFsInfo(gowinFs({ idcode: 0x0900281b }));
  await assert.rejects(programGowinSram(ftdiJtagBoard({ device: 'gw1nr-9c' }).usb, other.bytes, opts({ idcode: other.idcode })),
    /^Error: FTDI USB: the board's FPGA has the IDCODE 0x1100481b, the bitstream is for 0x0900281b$/);
  const b = ftdiJtagBoard({ device: 'gw1nr-9c' });
  await assert.rejects(programGowinSram(b.usb, other.bytes, opts()), /^Error: FTDI USB: the FPGA refused the bitstream: its IDCODE is another device's$/);
  assert.equal(b.st.dev.done, false);
  await assert.rejects(programGowinSram(ftdiJtagBoard({ device: 'gw1nr-9c', deviceOptions: { eraseClocks: 1e9 } }).usb, other.bytes, opts({ maxPolls: 3 })),
    /^Error: FTDI USB: the SRAM was not erased \(status 0x00000080\)$/);
  await assert.rejects(programGowinSram(ftdiJtagBoard({ device: 'gw1nr-9c' }).usb, new Uint8Array(0), opts()), /^Error: FTDI USB: no \.fs to load$/);
  await assert.rejects(programGowinSram(ftdiJtagBoard({ device: 'xc7a35t' }).usb, other.bytes, opts()), /^Error: FTDI USB: no Gowin FPGA on the JTAG chain \(found xc7a35t\)$/);
});

test('64-byte packets (a full-speed BL702): the same reads', async () => {
  const { usb, st } = ftdiJtagBoard({ device: 'gw1nr-9c', packet: 64 });
  const fs = gowinFsInfo(gowinFs({ frames: 40 }));
  await programGowinSram(usb, fs.bytes, opts({ idcode: fs.idcode }));
  assert.deepEqual(st.dev.config, fs.bytes);
});

// #7043 the Tang Primer 25K's GW5A-25A, loaded as openFPGALoader 1.2.0 loads it (src/gowin.cpp): its instructions in their order
const GW5A_OPS = [GOWIN.RELOAD, ...Array(2).fill([GOWIN.CONFIG_ENABLE, GOWIN.ERASE_SRAM, GOWIN.XFER_DONE, GOWIN.CONFIG_DISABLE]).flat(),
  GOWIN.CONFIG_ENABLE, GOWIN.INIT_ADDR, GOWIN.XFER_WRITE, GOWIN.CHECKSUM, GOWIN.CHECKSUM_END, GOWIN.CONFIG_DISABLE];
test('a GW5A-25A\'s SRAM loaded as openFPGALoader does: RELOAD, erased twice (DONE low the second time), written, its checksum after the data; DONE', async () => {
  const { text } = gowinFsConf(), fs = gowinFsInfo(text), checksum = gowinFsChecksum(text);
  const { usb, st } = ftdiJtagBoard({ device: 'gw5a-25a', deviceOptions: { checksum } }), l = logOf();
  assert.equal(st.dev.done, true);   // (booted from its flash)
  const r = await programGowinSram(usb, fs.bytes, opts({ idcode: fs.idcode, checksum, log: l.log }));
  assert.deepEqual([r.fpga, r.status & GOWIN_STATUS.DONE], ['gw5a-25a', GOWIN_STATUS.DONE]);
  assert.deepEqual(st.dev.config, fs.bytes);
  assert.deepEqual([st.dev.done, st.dev.got, st.dev.errors], [true, checksum, []]);
  assert.deepEqual(st.dev.ops, GW5A_OPS);
  noWarnings(l.lines);
  assert.deepEqual(l.lines.slice(0, 4), ['Programmer: the board\'s USB-JTAG (an FT2232H, or its BL702), from the browser (WebUSB)', 'JTAG chain: GW5A-25A', 'Erasing the SRAM', `XFER_WRITE: ${fs.bytes.length} bytes`]);
  assert.match(l.lines[4], new RegExp(`^  bitstream: ${fs.bytes.length * 8} bits in [\\d.]+ s, its checksum 0x${checksum.toString(16).padStart(4, '0')}$`));
  assert.match(l.lines.at(-1), /^DONE: the FPGA is configured in [\d.]+ s$/);
});

test('a GW5A-25A whose boot failed: openFPGALoader\'s 0x3F in the configuration mode first; a wrong checksum, another device\'s .fs, no checksum refused', async () => {
  const { text } = gowinFsConf(), fs = gowinFsInfo(text), checksum = gowinFsChecksum(text);
  const b = ftdiJtagBoard({ device: 'gw5a-25a', deviceOptions: { checksum, booted: 'failed' } });
  assert.equal(b.st.dev.status() & 0x18, 0x18);
  await programGowinSram(b.usb, fs.bytes, opts({ idcode: fs.idcode, checksum }));
  assert.deepEqual(b.st.dev.ops, [GOWIN.RELOAD, GOWIN.CONFIG_ENABLE, GOWIN.RECOVER, GOWIN.CONFIG_DISABLE, GOWIN.IDCODE, ...GW5A_OPS.slice(1)]);
  assert.deepEqual([b.st.dev.done, b.st.dev.bootFailed, b.st.dev.errors], [true, false, []]);
  // (not booted at all: DONE low from the start, still erased twice)
  const n = ftdiJtagBoard({ device: 'gw5a-25a', deviceOptions: { checksum, booted: 'none' } });
  await programGowinSram(n.usb, fs.bytes, opts({ idcode: fs.idcode, checksum }));
  assert.deepEqual([n.st.dev.ops, n.st.dev.done], [GW5A_OPS, true]);
  const w = ftdiJtagBoard({ device: 'gw5a-25a', deviceOptions: { checksum: checksum ^ 1 } });
  await assert.rejects(programGowinSram(w.usb, fs.bytes, opts({ idcode: fs.idcode, checksum })), /^Error: FTDI USB: the FPGA found a CRC error in the bitstream \(a corrupt file\?\)$/);
  assert.equal(w.st.dev.done, false);
  const other = gowinFsInfo(gowinFs({ idcode: 0x0000081b }));
  await assert.rejects(programGowinSram(ftdiJtagBoard({ device: 'gw5a-25a' }).usb, other.bytes, opts({ idcode: other.idcode, checksum: 0 })),
    /^Error: FTDI USB: the board's FPGA has the IDCODE 0x0001281b, the bitstream is for 0x0000081b$/);
  await assert.rejects(programGowinSram(ftdiJtagBoard({ device: 'gw5a-25a' }).usb, other.bytes, opts({ checksum: 0 })), /^Error: FTDI USB: the FPGA refused the bitstream: its IDCODE is another device's$/);
  await assert.rejects(programGowinSram(ftdiJtagBoard({ device: 'gw5a-25a' }).usb, fs.bytes, opts({ idcode: fs.idcode })), /^Error: FTDI USB: no checksum of the \.fs to send the GW5A$/);
  // (an SRAM never erased; the configuration mode never left)
  await assert.rejects(programGowinSram(ftdiJtagBoard({ device: 'gw5a-25a', deviceOptions: { eraseClocks: 1e9 } }).usb, fs.bytes, opts({ checksum, maxPolls: 3 })),
    /^Error: FTDI USB: the SRAM was not erased \(status 0x0000[0-9a-f]{4}\)$/);
});
