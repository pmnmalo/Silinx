// The open families' bitstreams read before programming (#2298, core/open-bitstream.js): the ECP5's .bit (its part and
// IDCODE), the Gowin's .fs (its bytes and IDCODE), checked against the project's device; the files that are not one refused.
// The flows' real files: test/ecp5.test.js, test/gowin.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ecp5BitInfo, gowinFsInfo, checkOpenBitstream, idHex, ECP5_IDCODES, GOWIN_IDCODES, MACHXO_IDCODES, OPEN_BITSTREAMS, latticeBitFamily, openBitInfo } from '../core/open-bitstream.js';
import { MACHXO2_PARTS, MACHXO3_PARTS } from '../packages/silinx-fpga/src/open-flow-steps.js';
import { ECP5_PARTS, GOWIN_PARTS } from '../packages/silinx-fpga/src/index.js';
import { ecp5Bit, gowinFs } from './fixtures/open-bitstreams.js';

test('an ECP5 .bit: its part from the comment, its IDCODE from VERIFY_ID, its size', () => {
  const r = ecp5BitInfo(ecp5Bit());
  assert.deepEqual([r.part, idHex(r.idcode), r.size], ['LFE5U-85F-6CABGA381', '0x41113043', 4096]);
  // (a Uint8Array as an ArrayBuffer; no comment: no part, the IDCODE still read)
  assert.equal(ecp5BitInfo(new Uint8Array(ecp5Bit()).buffer).part, 'LFE5U-85F-6CABGA381');
  const bare = ecp5Bit().subarray(ecp5Bit().indexOf(0xbd) - 2);
  assert.deepEqual([ecp5BitInfo(bare).part, idHex(ecp5BitInfo(bare).idcode)], [null, '0x41113043']);
});

test('not an ECP5 .bit: a Xilinx .bit, an empty file, zeros', () => {
  const xilinx = Buffer.from([0x00, 0x09, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0x00, 0x00, 0x01, 0x61]);
  for (const b of [xilinx, Buffer.alloc(0), Buffer.alloc(100)]) assert.throws(() => ecp5BitInfo(b), /^Error: not an ECP5 bitstream \(no Lattice preamble FF FF BD B3\)$/);
});

test('a Gowin .fs: its bytes, its IDCODE, its frames; comments and blank lines skipped', () => {
  const r = gowinFsInfo(gowinFs());
  assert.equal(idHex(r.idcode), '0x1100481b');
  assert.equal(r.frames, 11);
  assert.deepEqual([...r.bytes.subarray(20, 30)], [0xa5, 0xc3, 0x06, 0, 0, 0, 0x11, 0x00, 0x48, 0x1b]);
  assert.equal(r.bytes.length, 20 + 2 + 8 + 8 * 12);
  assert.deepEqual(gowinFsInfo(Buffer.from(`\n${gowinFs({ comment: false })}\n\n`)).bytes, r.bytes);
});

test('not a Gowin .fs: another character, a line not of bytes, no frame', () => {
  assert.throws(() => gowinFsInfo('0101010x\n'), /^Error: not a Gowin \.fs \(line 1: not 8-bit groups of 0s and 1s\)$/);
  assert.throws(() => gowinFsInfo('//c\n010\n'), /^Error: not a Gowin \.fs \(line 2: not 8-bit groups of 0s and 1s\)$/);
  assert.throws(() => gowinFsInfo('// only a comment\n'), /^Error: not a Gowin \.fs \(no frame\)$/);
});

test('checked against the project\'s device: the same part none; another part, another IDCODE: the warning; an unknown part not checked', () => {
  const e = ecp5BitInfo(ecp5Bit()), g = gowinFsInfo(gowinFs());
  assert.equal(checkOpenBitstream('ecp5', e, { part: 'lfe5u-85f' }), null);
  assert.equal(checkOpenBitstream('ecp5', e, { part: 'lfe5u-25f' }), "bitstream was built for 'LFE5U-85F-6CABGA381' but the target device is 'LFE5U-25F'");
  // (a comment that names the part, an IDCODE of another: the IDCODE's warning)
  assert.equal(checkOpenBitstream('ecp5', ecp5BitInfo(ecp5Bit({ idcode: 0x41111043 })), { part: 'lfe5u-85f' }), "bitstream is for the IDCODE 0x41111043 but the target device 'LFE5U-85F' is 0x41113043");
  assert.equal(checkOpenBitstream('gowin', g, { part: 'gw1nr-9c' }), null);
  assert.equal(checkOpenBitstream('gowin', gowinFsInfo(gowinFs({ idcode: 0x0900281b })), { part: 'gw1nr-9c' }), "bitstream is for the IDCODE 0x0900281b but the target device 'GW1NR-9C' is 0x1100481b");
  assert.equal(checkOpenBitstream('gowin', g, { part: 'gw2a-18' }), null);
  assert.equal(checkOpenBitstream('ice40', {}, { part: 'ice40up5k' }), null);
});

test('every ECP5 part and the Gowin\'s parts Silinx has an IDCODE, each a Lattice / Gowin JEDEC one', () => {
  assert.deepEqual(Object.keys(ECP5_IDCODES).sort(), Object.keys(ECP5_PARTS).sort());
  for (const [p, id] of Object.entries(ECP5_IDCODES)) assert.equal(id & 0xfff, 0x043, p);   // (Lattice's manufacturer code, 0x021)
  for (const p of GOWIN_PARTS) if (!GOWIN_IDCODES[p]) assert.fail(`${p}: no IDCODE`);
  for (const [p, id] of Object.entries(GOWIN_IDCODES)) assert.equal(id & 0xfff, 0x81b, p);   // (Gowin's, 0x40d)
});

test('#6200 the MachXO2\'s and MachXO3\'s .bit, Lattice\'s: read as the ECP5\'s, checked by its part and IDCODE (Project Trellis\'s); each part of nextpnr-machxo2 has one', () => {
  assert.deepEqual(Object.keys(MACHXO_IDCODES).sort(), [...Object.keys(MACHXO2_PARTS), ...Object.keys(MACHXO3_PARTS)].sort());
  for (const [p, id] of Object.entries(MACHXO_IDCODES)) assert.equal(id & 0xfff, 0x043, p);
  assert.deepEqual(['ecp5', 'machxo2', 'machxo3', 'gowin', 'ice40', 'spartan3e'].map(latticeBitFamily), [true, true, true, false, false, false]);
  assert.deepEqual(Object.keys(OPEN_BITSTREAMS), ['ecp5', 'machxo2', 'machxo3', 'gowin']);
  const x3 = openBitInfo('machxo3', ecp5Bit({ part: 'LCMXO3LF-6900C-5BG256C', idcode: 0x612bd043 }));
  assert.deepEqual([x3.part, idHex(x3.idcode)], ['LCMXO3LF-6900C-5BG256C', '0x612bd043']);
  assert.equal(checkOpenBitstream('machxo3', x3, { part: 'lcmxo3lf-6900c' }), null);
  assert.equal(checkOpenBitstream('machxo3', x3, { part: 'lcmxo3l-6900c' }), "bitstream was built for 'LCMXO3LF-6900C-5BG256C' but the target device is 'LCMXO3L-6900C'");
  assert.equal(checkOpenBitstream('machxo2', ecp5BitInfo(ecp5Bit({ part: 'LCMXO2-1200ZE-1TG100C', idcode: 0x012ba043 })), { part: 'lcmxo2-1200ze' }),
    "bitstream is for the IDCODE 0x012ba043 but the target device 'LCMXO2-1200ZE' is 0x012b2043");
  assert.equal(gowinFsInfo(gowinFs()).idcode, openBitInfo('gowin', gowinFs()).idcode);
});
