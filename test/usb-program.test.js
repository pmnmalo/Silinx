// The browser edition's board programming (#2298, core/usb-program.js): the driver by the board's webusb and the file, each
// against its simulated board: the Basys 3's and the Nexys A7's Digilent FT2232H (a .bit, JTAG), the Tang Nano 9K's BL702 (a
// .fs, its IDCODE checked, refused or forced and warned), the ULX3S's FT231X (an ECP5 .bit, the same), the iCEBreaker's FT2232H
// (a .bin, its flash), the Basys2's Adept; the WebUSB device asked by its vendor and product; the scans.
import test from 'node:test';
import assert from 'node:assert/strict';
import { adeptBoard, grantedBoard, knownSerial, notDrivenText, programUsb, scanUsb, usbOf, usbSerial, usbTarget } from '../core/usb-program.js';
import { BOARDS } from '../core/boards.js';
import { fpgaUsbIds } from '../core/bench-usb.js';
import { findBoard, resolveBoard } from '../core/devices.js';
import { ftdiJtagBoard, xc7Bitstream } from './fixtures/ftdi-jtag-sim.js';
import { ftdiBoard, ice40Image } from './fixtures/ftdi-sim.js';
import { SimAdeptBoard } from './fixtures/adept-sim.js';
import { ft231xBoard } from './fixtures/ft231x-sim.js';
import { dfuBoard } from './fixtures/dfu-sim.js';
import { gowinFs, gowinFsConf, ecp5Bit } from './fixtures/open-bitstreams.js';

const enc = s => new TextEncoder().encode(s);
// the browser's chooser: the board's device, the filters it was asked with kept
const chooser = usb => { const asked = []; return { asked, getUsb: async (vendor, filters) => { asked.push([vendor, filters]); return usb; } }; };
const logOf = () => { const lines = []; return { lines, log: l => lines.push(l) }; };
const B = id => findBoard(id);

test('#8232 the board a browser\'s program takes without asking: the stored one, or the only one; never another silently', () => {
  const b = (serialNumber, vendorId = 0x1443) => ({ vendorId, serialNumber });
  const D1 = b('D1'), D2 = b('D2'), other = b('X', 0x0403);
  const fits = d => d.vendorId === 0x1443;
  // (its stored board among them: taken, whichever else is there)
  assert.equal(grantedBoard([D1, D2, other], fits, 'D2'), D2);
  // (its stored board not among them, another of its kind is: the chooser, not that one)
  assert.equal(grantedBoard([D1, other], fits, 'D2'), null);
  assert.equal(grantedBoard([other], d => d.vendorId === 0x0403, 'D2'), null);
  // (none stored: the only one taken; several: the chooser)
  assert.equal(grantedBoard([D1, other], fits), D1);
  assert.equal(grantedBoard([D1, D2], fits), null);
  assert.equal(grantedBoard([other], fits), null);
  assert.equal(grantedBoard(null, fits), null);
});

test('#8482 a Basys2\'s serial number: its Adept\'s own (no USB descriptor\'s), read once; the board stored by it taken without asking', async () => {
  const A1 = new SimAdeptBoard({ serial: '10146A2B3C4D' }), A2 = new SimAdeptBoard({ serial: '10146A2B3C4E' });
  const fits = d => d.vendorId === 0x1443;
  // (not read yet: not known at a click; its stored board not taken, nor another)
  assert.equal(knownSerial(A1), null);
  assert.equal(grantedBoard([A1, A2], fits, '10146A2B3C4E'), null);
  assert.deepEqual(await Promise.all([A1, A2].map(usbSerial)), ['10146A2B3C4D', '10146A2B3C4E']);
  assert.equal(knownSerial(A2), '10146A2B3C4E');
  assert.equal(grantedBoard([A1, A2], fits, '10146A2B3C4E'), A2);
  assert.equal(grantedBoard([A1, A2], fits, 'D9'), null);
  // (read once a device: the same promise; a USB descriptor's serial number first; another vendor's with none: null)
  let reads = 0;
  const A3 = new SimAdeptBoard({ serial: 'S3' }), real = A3.controlTransferIn.bind(A3);
  A3.controlTransferIn = (...a) => { reads++; return real(...a); };
  await Promise.all([usbSerial(A3), usbSerial(A3)]);
  await usbSerial(A3);
  assert.equal(reads, 1);
  assert.equal(await usbSerial(Object.assign(new SimAdeptBoard({ serial: 'EE' }), { serialNumber: 'USB1' })), 'USB1');
  assert.equal(await usbSerial({ vendorId: 0x0403, serialNumber: '' }), null);
  // (one that cannot be read: null, read again next time)
  const busy = new SimAdeptBoard({ serial: 'B1' });
  busy.open = async () => { throw new Error('Access denied.'); };
  assert.equal(await usbSerial(busy), null);
  delete busy.open;
  assert.equal(await usbSerial(busy), 'B1');
});

test('the boards\' USB as the browser drives it', () => {
  assert.deepEqual(['basys3', 'nexys-a7', 'tangnano9k', 'icebreaker', 'icebreaker-vga', 'icestick', 'icestick-vga', 'ulx3s', 'basys2', 'nexys2', 'machxo3-sk', 'step-mxo2', 'orangecrab', 'orangecrab-vga'].map(b => usbOf(B(b))),
    ['digilent', 'digilent', 'ft2232', 'spi', 'spi', 'spi', 'spi', 'ft231x', null, null, 'ft2232', 'ft232', 'dfu', 'dfu']);
  assert.equal(usbOf(null), null);
});

test('the Basys 3: a .bit through its Digilent FT2232H (JTAG), the FPGA configured; the FTDI device asked for', async () => {
  const { usb, st } = ftdiJtagBoard({ device: 'xc7a35t' }), c = chooser(usb), l = logOf();
  const r = await programUsb({ board: B('basys3'), device: B('basys3').device, file: 'build/top.bit', data: xc7Bitstream(), getUsb: c.getUsb, log: l.log });
  assert.deepEqual(r, { fpga: 'xc7a35t' });
  assert.equal(st.dev.done, true);
  assert.deepEqual(c.asked, [[0x0403, [{ vendorId: 0x0403, productId: 0x6010 }]]]);
  assert.deepEqual(l.lines.filter(x => /WARNING|ERROR/.test(x)), []);
  // the Nexys A7's XC7A100T; a .bit for the Basys 3 on it: refused by the chain's FPGA
  const n = ftdiJtagBoard({ device: 'xc7a100t' });
  await assert.rejects(programUsb({ board: B('nexys-a7'), device: { part: 'xc7a35t' }, file: 'build/top.bit', data: xc7Bitstream(), getUsb: chooser(n.usb).getUsb }),
    /^Error: FTDI USB: the board's FPGA is a XC7A100T, the bitstream is for a XC7A35T$/);
});

// (#4683) the Zybo Z7 and the Arty Z7: their Digilent FT2232H as the Basys 3's, the chain the ARM DAP and the PL; the PL configured, the Z7-10's too
test('#4683 the Zybo Z7 and the Arty Z7: a .bit through their Digilent FT2232H (JTAG), the PL configured past the ARM DAP; the FTDI device asked for', async () => {
  const Z = { 20: ['xc7z020', 0x03727093], 10: ['xc7z010', 0x03722093], '07s': ['xc7z007s', 0x03723093] };
  // (the Cora Z7 too, #4692: the Z7-10's and the Z7-07S's)
  for (const [id, variant] of [['zybo-z7', '20'], ['zybo-z7', '10'], ['arty-z7', '20'], ['arty-z7', '10'], ['cora-z7', '10'], ['cora-z7', '07s']]) {
    const [part, idcode] = Z[variant];
    const board = B(id), device = resolveBoard(id, { variant }).device;
    const { usb, st } = ftdiJtagBoard({ device: part, dap: true }), c = chooser(usb), l = logOf();
    assert.equal(usbOf(board), 'digilent');
    const r = await programUsb({ board, device, file: 'build/top.bit', data: xc7Bitstream(idcode), getUsb: c.getUsb, log: l.log });
    assert.deepEqual(r, { fpga: part });
    assert.equal(st.dev.done, true, part);
    assert.deepEqual(c.asked, [[0x0403, [{ vendorId: 0x0403, productId: 0x6010 }]]]);
    assert.deepEqual(l.lines.filter(x => /WARNING|ERROR/.test(x)), []);
    assert.ok(l.lines.includes(`JTAG chain: ARM_DAP → ${part.toUpperCase()}`), l.lines.join('\n'));
  }
});

// (#4692) the PYNQ-Z1: openFPGALoader's plain FT2232H cable, the chain the Arty Z7's
test('#4692 the PYNQ-Z1: a .bit through its FT2232H (JTAG), the PL configured past the ARM DAP', async () => {
  const board = B('pynq-z1'), { usb, st } = ftdiJtagBoard({ device: 'xc7z020', dap: true }), c = chooser(usb), l = logOf();
  assert.equal(usbOf(board), 'ft2232');
  assert.deepEqual(await programUsb({ board, device: board.device, file: 'build/top.bit', data: xc7Bitstream(0x03727093), getUsb: c.getUsb, log: l.log }), { fpga: 'xc7z020' });
  assert.equal(st.dev.done, true);
  assert.deepEqual(c.asked, [[0x0403, [{ vendorId: 0x0403, productId: 0x6010 }]]]);
  assert.deepEqual(l.lines.filter(x => /WARNING|ERROR/.test(x)), []);
  assert.ok(l.lines.includes('JTAG chain: ARM_DAP → XC7Z020'), l.lines.join('\n'));
});

// (#6635) the Arty A7: its Digilent FT2232H as the Basys 3's, its -35's XC7A35T and its -100's XC7A100T configured; a .bit
// for the other variant refused by the chain's FPGA
test('#6635 the Arty A7: a .bit through its Digilent FT2232H (JTAG), its -35 and its -100 configured; the FTDI device asked for', async () => {
  const board = B('arty-a7');
  assert.equal(usbOf(board), 'digilent');
  for (const [variant, part, idcode] of [['35', 'xc7a35t', 0x0362d093], ['100', 'xc7a100t', 0x03631093]]) {
    const device = resolveBoard('arty-a7', { variant }).device;
    const { usb, st } = ftdiJtagBoard({ device: part }), c = chooser(usb), l = logOf();
    const r = await programUsb({ board, device, file: 'build/top.bit', data: xc7Bitstream(idcode), getUsb: c.getUsb, log: l.log });
    assert.deepEqual(r, { fpga: part });
    assert.equal(st.dev.done, true, part);
    assert.deepEqual(c.asked, [[0x0403, [{ vendorId: 0x0403, productId: 0x6010 }]]]);
    assert.deepEqual(l.lines.filter(x => /WARNING|ERROR/.test(x)), []);
  }
  const n = ftdiJtagBoard({ device: 'xc7a100t' });
  await assert.rejects(programUsb({ board, device: resolveBoard('arty-a7', { variant: '35' }).device, file: 'build/top.bit', data: xc7Bitstream(), getUsb: chooser(n.usb).getUsb }),
    /^Error: FTDI USB: the board's FPGA is a XC7A100T, the bitstream is for a XC7A35T$/);
});

// (#6636) the Cmod A7: its Digilent FT2232H as the Basys 3's; its -35T's XC7A35T and its -15T's XC7A15T (a .bit of AMD
// Vivado's) configured; a -35T's .bit on a -15T refused
test('#6636 the Cmod A7: a .bit through its Digilent FT2232H (JTAG), its -35T and its -15T configured; the FTDI device asked for', async () => {
  const board = B('cmod-a7');
  assert.equal(usbOf(board), 'digilent');
  for (const [variant, part, idcode] of [['35', 'xc7a35t', 0x0362d093], ['15', 'xc7a15t', 0x0362e093]]) {
    const device = resolveBoard('cmod-a7', { variant }).device;
    const { usb, st } = ftdiJtagBoard({ device: part }), c = chooser(usb), l = logOf();
    const r = await programUsb({ board, device, file: 'build/top.bit', data: xc7Bitstream(idcode), getUsb: c.getUsb, log: l.log });
    assert.deepEqual(r, { fpga: part });
    assert.equal(st.dev.done, true, part);
    assert.deepEqual(c.asked, [[0x0403, [{ vendorId: 0x0403, productId: 0x6010 }]]]);
    assert.deepEqual(l.lines.filter(x => /WARNING|ERROR/.test(x)), []);
  }
  const n = ftdiJtagBoard({ device: 'xc7a15t' });
  await assert.rejects(programUsb({ board, device: { part: 'xc7a35t' }, file: 'build/top.bit', data: xc7Bitstream(), getUsb: chooser(n.usb).getUsb }),
    /^Error: FTDI USB: the board's FPGA is a XC7A15T, the bitstream is for a XC7A35T$/);
});

test('the Tang Primer 20K (#6642): a .fs into its GW2A-18C\'s SRAM through the Dock\'s BL702; the Tang Nano 9K\'s refused', async () => {
  assert.equal(usbOf(B('tangprimer20k')), 'ft2232');
  const opts = { device: 'gw2a-18c', deviceOptions: { idcode: 0x0000081b } };
  const { usb, st } = ftdiJtagBoard(opts), l = logOf(), text = gowinFs({ idcode: 0x0000081b });
  const dev = B('tangprimer20k').device;
  await programUsb({ board: B('tangprimer20k'), device: dev, file: 'build/top.fs', data: enc(text), getUsb: chooser(usb).getUsb, log: l.log });
  assert.equal(st.dev.done, true);
  assert.deepEqual(l.lines.slice(0, 2), [`Bitstream build/top.fs (${text.length} bytes, a Gowin's .fs, IDCODE 0x0000081b)`, 'Programming (SRAM, volatile)']);
  assert.ok(l.lines.includes('JTAG chain: GW2A-18C'), l.lines.join('\n'));
  assert.deepEqual(l.lines.filter(x => /WARNING|ERROR/.test(x)), []);
  await assert.rejects(programUsb({ board: B('tangprimer20k'), device: dev, file: 'build/top.fs', data: enc(gowinFs()), getUsb: chooser(ftdiJtagBoard(opts).usb).getUsb }),
    /^Error: bitstream is for the IDCODE 0x1100481b but the target device 'GW2A-18C' is 0x0000081b: not programmed$/);
});

test('#7134 the Tang Nano 20K: a .fs into its GW2AR-18C\'s SRAM through the on-board BL616, the GW2A-18C\'s path; the 9K\'s refused', async () => {
  assert.equal(usbOf(B('tangnano20k')), 'ft2232');
  const opts = { device: 'gw2a-18c', deviceOptions: { idcode: 0x0000081b } };
  const { usb, st } = ftdiJtagBoard(opts), c = chooser(usb), l = logOf(), text = gowinFs({ idcode: 0x0000081b });
  const dev = B('tangnano20k').device;
  await programUsb({ board: B('tangnano20k'), device: dev, file: 'build/top.fs', data: enc(text), getUsb: c.getUsb, log: l.log });
  assert.equal(st.dev.done, true);
  assert.deepEqual(c.asked.map(a => a[0]), [0x0403]);
  assert.deepEqual(l.lines.slice(0, 2), [`Bitstream build/top.fs (${text.length} bytes, a Gowin's .fs, IDCODE 0x0000081b)`, 'Programming (SRAM, volatile)']);
  assert.ok(l.lines.includes('JTAG chain: GW2A-18C'), l.lines.join('\n'));
  assert.deepEqual(l.lines.filter(x => /WARNING|ERROR/.test(x)), []);
  await assert.rejects(programUsb({ board: B('tangnano20k'), device: dev, file: 'build/top.fs', data: enc(gowinFs()), getUsb: chooser(ftdiJtagBoard(opts).usb).getUsb }),
    /^Error: bitstream is for the IDCODE 0x1100481b but the target device 'GW2AR-18C' is 0x0000081b: not programmed$/);
});

test('#7043 the Tang Primer 25K: a .fs into its GW5A-25A\'s SRAM through the Dock\'s BL616, as openFPGALoader loads it, its checksum sent; the 20K\'s refused', async () => {
  assert.equal(usbOf(B('tangprimer25k')), 'ft2232');
  const { text, data } = gowinFsConf(), sum = data.flat().reduce((s, b, i) => (s + (i % 2 ? b : b << 8)) & 0xffff, 0);
  const opts = { device: 'gw5a-25a', deviceOptions: { checksum: sum } };
  const { usb, st } = ftdiJtagBoard(opts), l = logOf(), dev = B('tangprimer25k').device;
  await programUsb({ board: B('tangprimer25k'), device: dev, file: 'build/top.fs', data: enc(text), getUsb: chooser(usb).getUsb, log: l.log });
  assert.deepEqual([st.dev.done, st.dev.got, st.dev.errors], [true, sum, []]);
  assert.deepEqual(l.lines.slice(0, 2), [`Bitstream build/top.fs (${text.length} bytes, a Gowin's .fs, IDCODE 0x0001281b)`, 'Programming (SRAM, volatile)']);
  assert.ok(l.lines.includes('JTAG chain: GW5A-25A'), l.lines.join('\n'));
  assert.deepEqual(l.lines.filter(x => /WARNING|ERROR/.test(x)), []);
  await assert.rejects(programUsb({ board: B('tangprimer25k'), device: dev, file: 'build/top.fs', data: enc(gowinFs({ idcode: 0x0000081b })), getUsb: chooser(ftdiJtagBoard(opts).usb).getUsb }),
    /^Error: bitstream is for the IDCODE 0x0000081b but the target device 'GW5A-25A' is 0x0001281b: not programmed$/);
  // (a .fs with no 0x3B line, forced on: no checksum to send, refused before the data)
  await assert.rejects(programUsb({ board: B('tangprimer25k'), device: dev, file: 'build/top.fs', data: enc(gowinFs({ idcode: 0x0001281b })), getUsb: chooser(ftdiJtagBoard(opts).usb).getUsb }),
    /^Error: FTDI USB: no checksum of the \.fs to send the GW5A$/);
});

test('the Tang Nano 9K: a .fs into its SRAM through the BL702; another device\'s refused, forced: the FPGA refuses it', async () => {
  const { usb, st } = ftdiJtagBoard({ device: 'gw1nr-9c' }), l = logOf(), text = gowinFs();
  const dev = B('tangnano9k').device;
  await programUsb({ board: B('tangnano9k'), device: dev, file: 'build/top.fs', data: enc(text), getUsb: chooser(usb).getUsb, log: l.log });
  assert.equal(st.dev.done, true);
  assert.deepEqual(l.lines.slice(0, 2), [`Bitstream build/top.fs (${text.length} bytes, a Gowin's .fs, IDCODE 0x1100481b)`, 'Programming (SRAM, volatile)']);
  assert.deepEqual(l.lines.filter(x => /WARNING|ERROR/.test(x)), []);
  const other = enc(gowinFs({ idcode: 0x0900281b }));
  await assert.rejects(programUsb({ board: B('tangnano9k'), device: dev, file: 'build/top.fs', data: other, getUsb: chooser(ftdiJtagBoard({ device: 'gw1nr-9c' }).usb).getUsb }),
    /^Error: bitstream is for the IDCODE 0x0900281b but the target device 'GW1NR-9C' is 0x1100481b: not programmed$/);
  const f = logOf();
  await assert.rejects(programUsb({ board: B('tangnano9k'), device: dev, file: 'build/top.fs', data: other, force: true, getUsb: chooser(ftdiJtagBoard({ device: 'gw1nr-9c' }).usb).getUsb, log: f.log }),
    /^Error: FTDI USB: the FPGA refused the bitstream: its IDCODE is another device's$/);
  assert.deepEqual(f.lines.filter(x => /WARNING/.test(x)), ["WARNING: bitstream is for the IDCODE 0x0900281b but the target device 'GW1NR-9C' is 0x1100481b"]);
  await assert.rejects(programUsb({ board: B('tangnano9k'), device: dev, file: 'build/top.fs', data: enc('nope\n'), getUsb: chooser(usb).getUsb }),
    /^Error: build\/top\.fs: not a Gowin \.fs \(line 1: not 8-bit groups of 0s and 1s\)$/);
  await assert.rejects(programUsb({ board: B('basys2'), device: dev, file: 'build/top.fs', data: enc(text), getUsb: chooser(usb).getUsb }), /^Error: Digilent Basys2 is not programmed from the browser with a \.fs$/);
});

// (#6637) the iCEstick: its HX1K's .bin into its 32 Mbit N25Q032A (a Micron flash: its JEDEC id 20 ba 16) through its FT2232H;
// no JTAG chain to scan
test('the iCEstick: a .bin into its flash through its FT2232H, the FPGA loads it; no chain to scan', async () => {
  const ice = ftdiBoard({ flashSize: 1 << 22, jedec: [0x20, 0xba, 0x16] }), c = chooser(ice.usb), bin = ice40Image(32220), l = logOf();
  const r = await programUsb({ board: B('icestick'), device: B('icestick').device, file: 'build/top.bin', data: bin, getUsb: c.getUsb, log: l.log });
  assert.deepEqual(r, { size: 32220, flashId: '20 ba 16', cdone: true });
  assert.deepEqual(ice.st.flash.subarray(0, bin.length), bin);
  assert.deepEqual(ice.st.erased, [0]);
  assert.deepEqual(c.asked, [[0x0403, [{ vendorId: 0x0403, productId: 0x6010 }]]]);
  assert.ok(l.lines.includes('Flash JEDEC id: 20 ba 16') && l.lines.includes('Programming finished.'), l.lines.join('\n'));
  await assert.rejects(scanUsb({ board: B('icestick'), getUsb: async () => null }), /^Error: Lattice iCEstick has no JTAG chain to scan: its FPGA loads its SPI flash$/);
});

test('the iCEBreaker (and the UPduino v3, #6638): a .bin into its flash; the Basys2: a .bit through its Adept; the ULX3S: not from the browser yet', async () => {
  const ice = ftdiBoard(), c = chooser(ice.usb), bin = ice40Image(3000);
  await programUsb({ board: B('icebreaker'), device: B('icebreaker').device, file: 'build/top.bin', data: bin, getUsb: c.getUsb });
  assert.deepEqual(ice.st.flash.subarray(0, bin.length), bin);
  assert.deepEqual(c.asked, [[0x0403, [{ vendorId: 0x0403, productId: 0x6010 }]]]);
  // (#6638) the UPduino v3: its FT232H asked for, the same flash's programming
  const up = ftdiBoard({ productId: 0x6014 }), u = chooser(up.usb);
  assert.equal(usbOf(B('upduino')), 'spi');
  assert.deepEqual(usbTarget({ board: B('upduino'), device: B('upduino').device, file: 'build/top.bin' }), { vendor: 0x0403, filters: [{ vendorId: 0x0403, productId: 0x6014 }] });
  await programUsb({ board: B('upduino'), device: B('upduino').device, file: 'build/top.bin', data: bin, getUsb: u.getUsb });
  assert.deepEqual(up.st.flash.subarray(0, bin.length), bin);
  assert.deepEqual(u.asked, [[0x0403, [{ vendorId: 0x0403, productId: 0x6014 }]]]);
  const adept = new SimAdeptBoard(), a = chooser(adept);
  const bit = new Uint8Array([0xff, 0xff, 0xff, 0xff, 0xaa, 0x99, 0x55, 0x66, 1, 2, 3, 4]);
  await programUsb({ board: B('basys2'), device: B('basys2').device, file: 'build/top.bit', data: bit, getUsb: a.getUsb });
  assert.equal(adept.done, true);
  assert.deepEqual(a.asked, [[0x1443, [{ vendorId: 0x1443 }]]]);
  // (an ECP5 project on a board whose USB the browser does not drive)
  await assert.rejects(programUsb({ board: B('basys2'), device: B('ulx3s').device, file: 'build/top.bit', data: bit, getUsb: a.getUsb }),
    /^Error: the ECP5's boards are not programmed from the browser yet: the local server programs them \(silinx serve\), with openFPGALoader$/);
});

test('the ULX3S: an ECP5 .bit into its SRAM through its FT231X (bit-bang JTAG); another part\'s refused, forced: the FPGA refuses it', async () => {
  const { usb, st } = ft231xBoard(), c = chooser(usb), l = logOf(), bit = ecp5Bit({ size: 3000 });
  const dev = B('ulx3s').device;
  await programUsb({ board: B('ulx3s'), device: dev, file: 'build/top.bit', data: bit, getUsb: c.getUsb, log: l.log });
  assert.equal(st.dev.done, true);
  assert.deepEqual(c.asked, [[0x0403, [{ vendorId: 0x0403, productId: 0x6015 }]]]);
  assert.deepEqual(l.lines.slice(0, 2), ['Bitstream build/top.bit (3000 bytes, an ECP5\'s .bit: part LFE5U-85F-6CABGA381, IDCODE 0x41113043)', 'Programming (SRAM, volatile)']);
  assert.deepEqual(l.lines.filter(x => /WARNING|ERROR/.test(x)), []);
  const other = ecp5Bit({ part: 'LFE5U-25F-6CABGA381', idcode: 0x41111043 });
  await assert.rejects(programUsb({ board: B('ulx3s'), device: dev, file: 'build/top.bit', data: other, getUsb: chooser(ft231xBoard().usb).getUsb }),
    /^Error: bitstream was built for 'LFE5U-25F-6CABGA381' but the target device is 'LFE5U-85F': not programmed$/);
  const f = logOf();
  await assert.rejects(programUsb({ board: B('ulx3s'), device: dev, file: 'build/top.bit', data: other, force: true, getUsb: chooser(ft231xBoard().usb).getUsb, log: f.log }),
    /^Error: FT231X USB: the FPGA refused the bitstream: its IDCODE is another device's$/);
  assert.deepEqual(f.lines.filter(x => /WARNING/.test(x)), ["WARNING: bitstream was built for 'LFE5U-25F-6CABGA381' but the target device is 'LFE5U-85F'"]);
  await assert.rejects(programUsb({ board: B('ulx3s'), device: dev, file: 'build/top.bit', data: new Uint8Array(64), getUsb: c.getUsb }),
    /^Error: build\/top\.bit: not an ECP5 bitstream \(no Lattice preamble FF FF BD B3\)$/);
  assert.deepEqual((await scanUsb({ board: B('ulx3s'), getUsb: chooser(ft231xBoard().usb).getUsb })).devices.map(d => d.name), ['lfe5u-85f']);
});

// #6639: the OrangeCrab's .bit through its DFU bootloader (core/dfu.js) into its SPI flash, its part checked first; no chain
test('#6639 the OrangeCrab: an ECP5 .bit into its flash through its DFU bootloader; another part\'s refused; no chain to scan', async () => {
  const { usb, st } = dfuBoard(), c = chooser(usb), l = logOf(), bit = ecp5Bit({ part: 'LFE5U-25F-8CSFBGA285', idcode: 0x41111043, size: 5000 });
  const dev = B('orangecrab').device;
  assert.deepEqual(await programUsb({ board: B('orangecrab'), device: dev, file: 'build/top.bit', data: bit, getUsb: c.getUsb, log: l.log }), { bytes: 5000, blocks: 2 });
  assert.deepEqual(Uint8Array.from(st.blocks.flatMap(b => [...b])), Uint8Array.from(bit));
  assert.equal(st.manifested, true);
  assert.deepEqual(c.asked, [[0x1209, [{ vendorId: 0x1209, productId: 0x5af0 }]]]);
  assert.deepEqual(l.lines, ['Bitstream build/top.bit (5000 bytes, an ECP5\'s .bit: part LFE5U-25F-8CSFBGA285, IDCODE 0x41111043)',
    'Programming (SPI flash, non-volatile) through the DFU bootloader', 'DFU download: 5000 bytes in 2 blocks of 4096', 'DFU download done: the board boots its new bitstream']);
  await assert.rejects(programUsb({ board: B('orangecrab'), device: dev, file: 'build/top.bit', data: ecp5Bit(), getUsb: chooser(dfuBoard().usb).getUsb }),
    /^Error: bitstream was built for 'LFE5U-85F-6CABGA381' but the target device is 'LFE5U-25F': not programmed$/);
  await assert.rejects(scanUsb({ board: B('orangecrab'), getUsb: c.getUsb }),
    /^Error: GsD OrangeCrab has no JTAG chain to scan over its USB: its DFU bootloader writes its SPI flash$/);
  assert.equal(usbTarget({ board: B('orangecrab'), op: 'scan' }), null);
  assert.deepEqual(usbTarget({ board: B('orangecrab'), device: dev, file: 'build/top.bit' }), { vendor: 0x1209, filters: [{ vendorId: 0x1209, productId: 0x5af0 }] });
});

// #6200: the MachXO3LF Starter Kit's on-board FT2232H and the STEP-MXO2's FT232H module, their MPSSE's JTAG; the MachXO's SRAM
// loaded as the ECP5's (Lattice's sysCONFIG), its part and IDCODE checked
const XO3 = { part: 'LCMXO3LF-6900C-5BG256C', idcode: 0x612bd043, size: 3000 }, XO2 = { part: 'LCMXO2-1200HC-4MG132C', idcode: 0x012ba043, size: 3000 };
test('#6200 the MachXO3LF Starter Kit and the STEP-MXO2: a .bit into the SRAM through an FT2232H\'s or an FT232H\'s MPSSE; another part\'s refused, forced: the FPGA refuses it', async () => {
  for (const [board, fpga, opts, productId, programmer] of [['machxo3-sk', 'lcmxo3lf-6900c', XO3, 0x6010, 'the board\'s USB-JTAG (an FT2232H, or its BL702)'],
    ['step-mxo2', 'lcmxo2-1200hc', XO2, 0x6014, 'the FT232H module on the board\'s JTAG header']]) {
    const { usb, st } = ftdiJtagBoard({ device: fpga, deviceOptions: { idcode: opts.idcode }, productId }), c = chooser(usb), l = logOf();
    const dev = resolveBoard(board).device, name = /^lcmxo3/.test(fpga) ? 'MachXO3' : 'MachXO2';
    assert.deepEqual(await programUsb({ board: B(board), device: dev, file: 'build/top.bit', data: ecp5Bit(opts), getUsb: c.getUsb, log: l.log }), { fpga: /^lcmxo2/.test(fpga) ? 'lcmxo2-1200hc' : fpga, status: st.dev.status() });
    assert.equal(st.dev.done, true, board);
    assert.deepEqual(st.dev.errors, [], board);
    assert.deepEqual(c.asked, [[0x0403, [{ vendorId: 0x0403, productId }]]], board);
    assert.deepEqual(l.lines.slice(0, 5), [`Bitstream build/top.bit (3000 bytes, a ${name}'s .bit: part ${opts.part}, IDCODE 0x${opts.idcode.toString(16).padStart(8, '0')})`,
      'Programming (SRAM, volatile)', `Programmer: ${programmer}, from the browser (WebUSB)`, `JTAG chain: ${(/^lcmxo2/.test(fpga) ? 'lcmxo2-1200hc' : fpga).toUpperCase()}`, 'Erasing the SRAM'], board);
    assert.deepEqual(l.lines.filter(x => /WARNING|ERROR/.test(x)), [], board);
    assert.equal(usbTarget({ board: B(board), device: dev, file: 'build/top.bit' }).filters[0].productId, productId);
    assert.deepEqual((await scanUsb({ board: B(board), getUsb: chooser(ftdiJtagBoard({ device: fpga, deviceOptions: { idcode: opts.idcode }, productId }).usb).getUsb })).devices.map(d => d.name),
      [/^lcmxo2/.test(fpga) ? 'lcmxo2-1200hc' : fpga]);
  }
  const dev = B('machxo3-sk').device, other = ecp5Bit({ part: 'LCMXO3L-6900C-5BG256C', idcode: 0x412bd043, size: 3000 });
  await assert.rejects(programUsb({ board: B('machxo3-sk'), device: dev, file: 'build/top.bit', data: other, getUsb: chooser(ftdiJtagBoard({ device: 'lcmxo3lf-6900c', deviceOptions: { idcode: XO3.idcode } }).usb).getUsb }),
    /^Error: bitstream was built for 'LCMXO3L-6900C-5BG256C' but the target device is 'LCMXO3LF-6900C': not programmed$/);
  const f = logOf();
  await assert.rejects(programUsb({ board: B('machxo3-sk'), device: dev, file: 'build/top.bit', data: other, force: true, log: f.log,
    getUsb: chooser(ftdiJtagBoard({ device: 'lcmxo3lf-6900c', deviceOptions: { idcode: XO3.idcode } }).usb).getUsb }), /^Error: FTDI USB: the FPGA refused the bitstream: its IDCODE is another device's$/);
  assert.deepEqual(f.lines.filter(x => /WARNING/.test(x)), ["WARNING: bitstream was built for 'LCMXO3L-6900C-5BG256C' but the target device is 'LCMXO3LF-6900C'"]);
  // (no MachXO on the chain)
  await assert.rejects(programUsb({ board: B('machxo3-sk'), device: dev, file: 'build/top.bit', data: ecp5Bit(XO3), getUsb: chooser(ftdiJtagBoard({ device: 'xc7a35t' }).usb).getUsb }),
    /^Error: FTDI USB: no MachXO2 \/ MachXO3 FPGA on the JTAG chain \(found xc7a35t\)$/);
});

test('scan: the Basys 3\'s chain, the Tang Nano 9K\'s, the Basys2\'s; the iCEBreaker has none', async () => {
  assert.deepEqual((await scanUsb({ board: B('basys3'), getUsb: chooser(ftdiJtagBoard({ device: 'xc7a35t' }).usb).getUsb })).devices.map(d => d.name), ['xc7a35t']);
  assert.deepEqual((await scanUsb({ board: B('tangnano9k'), getUsb: chooser(ftdiJtagBoard({ device: 'gw1nr-9c' }).usb).getUsb })).devices.map(d => d.name), ['gw1nr-9c']);
  assert.deepEqual((await scanUsb({ board: B('basys2'), getUsb: chooser(new SimAdeptBoard()).getUsb })).devices.map(d => d.name), ['xc3s250e', 'xcf02s']);
  await assert.rejects(scanUsb({ board: B('icebreaker'), getUsb: async () => null }), /^Error: 1BitSquared iCEBreaker has no JTAG chain to scan: its FPGA loads its SPI flash$/);
});

// (#4593) the device the page asks for at the click, before any await (web/js/api-local.js usbPick): the one programUsb and
// scanUsb then ask for, board by board and file by file; none where they ask for none
test('#4593 usbTarget: the click asks for the device the job then asks for', async () => {
  const asked = async run => { let got = null; await run(async (vendor, filters) => { got = { vendor, filters }; throw new Error('stop'); }).catch(() => {}); return got; };
  const ADEPT = { vendor: 0x1443, filters: [{ vendorId: 0x1443 }] }, JTAG = { vendor: 0x0403, filters: [{ vendorId: 0x0403, productId: 0x6010 }] };
  const cases = [['basys2', 'build/top.bit'], ['nexys2', 'build/top.bit'], ['basys3', 'build/top.bit'], ['nexys-a7', 'build/top.bit'], ['tangnano9k', 'build/top.fs'],
    ['icebreaker', 'build/top.bin'], ['ulx3s', 'build/top.bit'], ['icebreaker', 'build/top.bit'], ['basys2', 'build/top.fs']];
  for (const [b, file] of cases) {
    // (a file of its kind: programUsb reads a .fs's and an ECP5 .bit's header before it asks for the device)
    const board = B(b), device = board.device, want = usbTarget({ board, device, file });
    const data = /\.fs$/.test(file) ? enc(gowinFs()) : b === 'ulx3s' ? ecp5Bit({ size: 3000 }) : new Uint8Array(8);
    assert.deepEqual(want, await asked(getUsb => programUsb({ board, device, file, data, getUsb })), `${b} ${file}`);
  }
  assert.deepEqual(usbTarget({ board: B('basys2'), device: B('basys2').device, file: 'build/top.bit' }), ADEPT);
  assert.deepEqual(usbTarget({ board: B('basys3'), device: B('basys3').device, file: 'build/top.bit' }), JTAG);
  assert.deepEqual(usbTarget({ board: B('icebreaker'), device: B('icebreaker').device, file: 'build/top.bit' }), null);   // (no .bit of an iCE40 from the browser)
  for (const b of ['basys2', 'nexys2', 'basys3', 'tangnano9k', 'ulx3s', 'icebreaker']) {
    const board = B(b);
    assert.deepEqual(usbTarget({ board, op: 'scan' }), await asked(getUsb => scanUsb({ board, getUsb })), `${b} scan`);
  }
  assert.equal(usbTarget({ board: B('icebreaker'), op: 'scan' }), null);
  // the PROM and the logic analyzer: the Adept's (no board: the Basys2 / Nexys2's Adept, as programUsb's default)
  assert.deepEqual([usbTarget({ op: 'prom' }), usbTarget({ op: 'capture' }), usbTarget()], [ADEPT, ADEPT, ADEPT]);
});

// (#8494) the Adept's filters only for a Digilent Adept board: every FPGA board whose USB the browser drives by no cable of its
// own gets them (its programmer djtgcfg's or adepttool's) or none, for every operation; never a chooser of Digilent devices for
// the S3E Starter, the Mimas V2, the Intel DE boards…
test('#8494 usbTarget: the Adept\'s filters for the Digilent Adept boards only, none for the boards the browser does not drive', () => {
  const ADEPT = { vendor: 0x1443, filters: [{ vendorId: 0x1443 }] };
  // (the reference: the boards whose USB is a Digilent Adept, by hand)
  const ADEPTS = ['basys2', 'nexys2', 'nexys3', 'atlys', 'cmod-s6'];
  const NOT = ['s3-starter', 's3e-starter', 's3a-starter', 'papilio-one', 'elbert-v2', 'edge-spartan6', 'mimas-v2', 'de0-nano', 'de10-lite', 'de2-115', 'de0-cv', 'de1-soc', 'de10-nano'];
  const fpga = BOARDS.filter(b => b.device && !usbOf(b));
  for (const id of [...ADEPTS, ...NOT]) assert.ok(fpga.some(b => b.id === id), id);
  for (const b of fpga) {
    const want = ADEPTS.includes(b.id) ? ADEPT : null;
    assert.equal(adeptBoard(b), !!want, b.id);
    for (const op of ['program', 'scan', 'prom', 'capture']) assert.deepEqual(usbTarget({ board: b, device: b.device, file: 'build/top.bit', op }), want, `${b.id} ${op}`);
    // (as the bench's USB ids say it, core/bench-usb.js fpgaUsbIds)
    if (want) assert.deepEqual(fpgaUsbIds(b), [{ vendor: '1443', product: null }], b.id);
    assert.equal(notDrivenText(b), want ? null : `this browser does not drive the ${b.name}'s USB: program it from the local server`, b.id);
  }
  // (a board whose USB the browser drives: never refused as one it does not)
  for (const b of BOARDS.filter(x => x.device && usbOf(x))) assert.equal(notDrivenText(b), null, b.id);
  // (no board: the Adept's, as before)
  assert.deepEqual([usbTarget(), usbTarget({ op: 'prom' }), usbTarget({ op: 'capture' })], [ADEPT, ADEPT, ADEPT]);
  assert.equal(notDrivenText(null), null);
  assert.equal(notDrivenText(B('mimas-v2'), 'program its PROM'), "this browser does not drive the Numato Mimas V2's USB: program its PROM from the local server");
});

test('#8494 programUsb, scanUsb: a board the browser does not drive refused, said, no device asked for', async () => {
  const s3e = B('s3e-starter'), getUsb = async () => { throw new Error('a device asked for'); };
  const want = /^Error: this browser does not drive the Xilinx Spartan-3E Starter Kit \(Digilent, rev D\)'s USB: program it from the local server$/;
  await assert.rejects(programUsb({ board: s3e, device: s3e.device, file: 'build/top.bit', data: new Uint8Array(8), getUsb }), want);
  await assert.rejects(scanUsb({ board: s3e, getUsb }), want);
  // (an Adept board still asked for its Adept)
  const a = chooser(new SimAdeptBoard());
  assert.ok((await scanUsb({ board: B('nexys2'), getUsb: a.getUsb })).devices.length);
  assert.equal(a.asked[0][0], 0x1443);
});
