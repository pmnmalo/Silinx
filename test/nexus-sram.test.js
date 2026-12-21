// A Nexus board's SRAM loaded from the browser (#9212, core/nexus-sram.js through core/usb-program.js and core/ftdi-jtag.js),
// against a simulated board (test/fixtures/ftdi-jtag-sim.js's FT2232H and Nexus): the instructions in openFPGALoader 1.2.0's
// order, the bytes it took, 1 MHz, DONE, the log with no warning; a damaged file and another device's refused before the USB is
// asked for; the FPGA's own refusals; no board, another FPGA, an engineering sample.
import test from 'node:test';
import assert from 'node:assert/strict';
import { programUsb, scanUsb, usbTarget, usbOf } from '../core/usb-program.js';
import { loadNexusSram } from '../core/nexus-sram.js';
import { FtdiJtag } from '../core/ftdi-jtag.js';
import { fpgaUsbIds } from '../core/bench-usb.js';
import { resolveBoard } from '../core/devices.js';
import { ftdiJtagBoard } from './fixtures/ftdi-jtag-sim.js';
import { nexusBit } from './fixtures/open-bitstreams.js';

const B = id => resolveBoard(id).board, D = id => resolveBoard(id).device;
const FILTERS = [{ vendorId: 0x0403, productId: 0x6010 }];
const BOARDS = [['crosslink-nx-evn', 'lifcl-40', 0x110f1043, 'a CrossLink-NX\'s'], ['certus-nx-versa', 'lfd2nx-40', 0x310f1043, 'a Certus-NX\'s']];
const job = (board, data, sim, o = {}) => {
  const lines = [], asked = [];
  return { lines, asked, run: programUsb({ board: B(board), device: D(board), file: 'build/top.bit', data, log: l => lines.push(l), getUsb: async (v, f) => { asked.push([v, f]); return sim.usb; }, ...o }) };
};
const direct = async (sim, bit, o = {}) => loadNexusSram(await new FtdiJtag(sim.usb, 'ft2232').open(), bit, { programmer: 'x', sleep: async () => {}, fail: m => { throw new Error(m); }, ours: f => f(), ...o });

test('both boards: driven through their FT2232H, their .bit into the SRAM in openFPGALoader\'s order at 1 MHz; no warning', async () => {
  for (const [board, fpga, idcode, what] of BOARDS) {
    assert.equal(usbOf(B(board)), 'ft2232', board);
    assert.deepEqual(fpgaUsbIds(B(board)), [{ vendor: '0403', product: '6010' }], board);
    assert.deepEqual(usbTarget({ board: B(board), device: D(board), file: 'build/top.bit' }), { vendor: 0x0403, filters: FILTERS });
    const bit = nexusBit({ idcode }), sim = ftdiJtagBoard({ device: fpga, deviceOptions: { idcode } }), j = job(board, bit, sim);
    assert.equal((await j.run).fpga, fpga);
    assert.deepEqual(j.asked, [[0x0403, FILTERS]]);
    assert.deepEqual([sim.st.dev.done, sim.st.dev.isc, sim.st.dev.errors, sim.st.divisor, sim.st.badCommands], [true, false, [], 29, [0xaa]], board);
    assert.deepEqual(sim.st.dev.ops, [0x1c, 0xc6, 0x79, 0x7d, 0x7d, 0x0e, 0x46, 0x7a, 0x26]);
    assert.deepEqual(Buffer.from(sim.st.dev.config), bit.subarray(6), 'the bytes from the preamble on');
    assert.deepEqual(j.lines.slice(0, 6), [`Bitstream build/top.bit (${bit.length} bytes, ${what} .bit, IDCODE 0x${idcode.toString(16)})`, 'Programming (SRAM, volatile)',
      'Programmer: the board\'s USB-JTAG (an FT2232H, or its BL702), from the browser (WebUSB)', `JTAG chain: ${fpga.toUpperCase()}`, 'Erasing the SRAM', `LSC_BITSTREAM_BURST: ${bit.length - 6} bytes`]);
    assert.match(j.lines.at(-1), /^DONE: the FPGA is configured in /);
    assert.deepEqual(j.lines.filter(l => /WARNING|ERROR/.test(l)), []);
    assert.deepEqual((await scanUsb({ board: B(board), getUsb: async () => ftdiJtagBoard({ device: fpga, deviceOptions: { idcode } }).usb })).devices.map(d => d.name), [fpga]);
  }
});

test('a file cut short or damaged, or another device\'s: refused with no USB asked for, the damaged one forced too', async () => {
  const bit = nexusBit(), bad = Buffer.from(bit), sim = ftdiJtagBoard({ device: 'lifcl-40' });
  bad[200] ^= 1;
  for (const [data, force, why] of [[bit.subarray(0, 300), false, /^build\/top\.bit: the bitstream is cut short \(300 bytes\): generate it again$/],
    [bad, false, /^build\/top\.bit: the bitstream is damaged \(the CRC of frame 1 at byte \d+\): generate it again$/], [bad, true, /is damaged/],
    [nexusBit({ idcode: 0x310f1043 }), false, /^bitstream is for the IDCODE 0x310f1043 but the target device 'LIFCL-40' is 0x110f1043: not programmed$/]]) {
    const j = job('crosslink-nx-evn', data, sim, { force });
    await assert.rejects(j.run, e => why.test(e.message));
    assert.deepEqual([j.asked, sim.st.controls], [[], []]);
  }
});

test('the board: none, another FPGA, an engineering sample: nothing written; forced, the FPGA refuses another device\'s', async () => {
  const none = job('crosslink-nx-evn', nexusBit(), null, { getUsb: async () => { throw new Error('No device selected.'); } });
  await assert.rejects(none.run, /^Error: No device selected\.$/);
  const other = ftdiJtagBoard({ device: 'xc7a35t' });
  await assert.rejects(job('crosslink-nx-evn', nexusBit(), other).run, /^Error: FTDI USB: no CrossLink-NX \/ Certus-NX FPGA on the JTAG chain \(found xc7a35t\)$/);
  const es = ftdiJtagBoard({ device: 'lifcl-40es', deviceOptions: { idcode: 0x010f1043 } });
  await assert.rejects(job('crosslink-nx-evn', nexusBit(), es).run, /^Error: FTDI USB: the board's FPGA is a LIFCL-40ES \(IDCODE 0x010f1043\), the bitstream is for 0x110f1043$/);
  assert.deepEqual(es.st.dev.ops, []);
  const sim = ftdiJtagBoard({ device: 'lifcl-40' }), f = job('crosslink-nx-evn', nexusBit({ idcode: 0x310f1043 }), sim, { force: true });
  await assert.rejects(f.run, /^Error: FTDI USB: the FPGA refused the bitstream: its IDCODE is another device's \(status 0x[0-9a-f]{16}\)$/);
  assert.deepEqual(f.lines.filter(l => /WARNING/.test(l)), ["WARNING: bitstream is for the IDCODE 0x310f1043 but the target device 'LIFCL-40' is 0x110f1043"]);
});

test('the FPGA\'s own refusals: its engine\'s error, never idle, not erased; the USB closed', async () => {
  for (const [o, why, more] of [[{ code: 3 }, /^the FPGA refused the bitstream: its CRC is wrong \(status 0x[0-9a-f]{16}\)$/], [{ stuck: true }, /^the FPGA stayed busy \(ISC_ENABLE, status 0x[0-9a-f]{16}\)$/, { maxPolls: 3 }],
    [{ keepsDone: true }, /^the SRAM was not erased \(status 0x[0-9a-f]{16}\)$/]]) {
    const sim = ftdiJtagBoard({ device: 'lifcl-40', deviceOptions: o });
    let closed = 0;
    sim.usb.close = async () => { closed++; };
    await assert.rejects(direct(sim, nexusBit(), more), e => why.test(e.message), String(why));
    assert.equal(closed, 1);
  }
});
