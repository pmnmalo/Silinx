// The open families' bitstreams read before programming (#2298, core/open-bitstream.js): the ECP5's .bit (its part and
// IDCODE), the Gowin's .fs (its bytes and IDCODE), checked against the project's device; the files that are not one refused.
// The flows' real files: test/ecp5.test.js, test/gowin.test.js. A .fs's checksum as openFPGALoader computes it (#7043).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ecp5BitInfo, gowinFsInfo, gowinFsChecksum, checkOpenBitstream, idHex, ECP5_IDCODES, GOWIN_IDCODES, MACHXO_IDCODES, OPEN_BITSTREAMS, latticeBitFamily, openBitInfo } from '../core/open-bitstream.js';
import { MACHXO2_PARTS, MACHXO3_PARTS } from '../packages/silinx-fpga/src/open-flow-steps.js';
import { ECP5_PARTS, GOWIN_PARTS } from '../packages/silinx-fpga/src/index.js';
import { ecp5Bit, gowinFs, gowinFsConf } from './fixtures/open-bitstreams.js';
import { asApicula032 } from './gowin-fs-lib.mjs';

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
  assert.deepEqual(['ecp5', 'machxo2', 'machxo3', 'crosslinknx', 'certusnx', 'gowin', 'ice40', 'spartan3e'].map(latticeBitFamily), [true, true, true, true, true, false, false, false]);
  assert.deepEqual(Object.keys(OPEN_BITSTREAMS), ['ecp5', 'machxo2', 'machxo3', 'crosslinknx', 'certusnx', 'gowin']);
  const x3 = openBitInfo('machxo3', ecp5Bit({ part: 'LCMXO3LF-6900C-5BG256C', idcode: 0x612bd043 }));
  assert.deepEqual([x3.part, idHex(x3.idcode)], ['LCMXO3LF-6900C-5BG256C', '0x612bd043']);
  assert.equal(checkOpenBitstream('machxo3', x3, { part: 'lcmxo3lf-6900c' }), null);
  assert.equal(checkOpenBitstream('machxo3', x3, { part: 'lcmxo3l-6900c' }), "bitstream was built for 'LCMXO3LF-6900C-5BG256C' but the target device is 'LCMXO3L-6900C'");
  assert.equal(checkOpenBitstream('machxo2', ecp5BitInfo(ecp5Bit({ part: 'LCMXO2-1200ZE-1TG100C', idcode: 0x012ba043 })), { part: 'lcmxo2-1200ze' }),
    "bitstream is for the IDCODE 0x012ba043 but the target device 'LCMXO2-1200ZE' is 0x012b2043");
  assert.equal(gowinFsInfo(gowinFs()).idcode, openBitInfo('gowin', gowinFs()).idcode);
});

// the sum of 16-bit words of a run of bytes (big-endian pairs), as the test's own reference
const wordSum = bytes => { let s = 0; for (let i = 0; i < bytes.length; i += 2) s = (s + (bytes[i] << 8) + (bytes[i + 1] ?? 0)) & 0xffff; return s; };

test('#7043 a .fs\'s checksum as openFPGALoader 1.2.0 computes it: its frames\' data words summed in 16 bits (CRC and ones dropped), compressed ones expanded', async () => {
  const { text, data } = gowinFsConf();
  assert.equal(gowinFsChecksum(text), wordSum(data.flat()));
  assert.equal(gowinFsChecksum(new TextEncoder().encode(text)), wordSum(data.flat()));
  // (only the 0x3B line's count of frames; the CRC off: its 2 bytes kept)
  const short = text.replace(/^00111011100000000000000000000110$/m, '00111011100000000000000000000100');
  assert.equal(gowinFsChecksum(short), wordSum(data.slice(0, 4).flat()));
  const noCrc = text.replace(/^00111011100000000000000000000110$/m, '00111011000000000000000000000110');
  assert.equal(gowinFsChecksum(noCrc), wordSum(data.flatMap((d, f) => [...d, f, 0xa5])));
  // (compressed: the keys FE, FD, FC for 8, 4 and 2 zero bytes)
  const c = gowinFsConf({ compressed: true, frames: 2 });
  const lines = c.text.split('\n'), at = lines.findIndex(l => /^00111011/.test(l)) + 1, bits = b => b.map(x => x.toString(2).padStart(8, '0')).join('');
  lines[at] = bits([1, 0xfe, 2, 0xfd, 3, 0xfc, 4, 5, 6, 7, 8, 0xfc, 0x11, 0x22, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
  lines[at + 1] = bits([0xfd, 0xfc, 0x41, 0x42, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x33, 0x44, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
  const z = n => new Array(n).fill(0);
  assert.equal(gowinFsChecksum(lines.join('\n')), wordSum([1, ...z(8), 2, ...z(4), 3, ...z(2), 4, 5, 6, 7, 8, ...z(2), ...z(4), ...z(2), 0x41, 0x42, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a]));
  // (the GW1N-9's: each line's first 4 bits skipped)
  const g9 = gowinFsConf({ idcode: 0x1100481b, frames: 4, width: 4 });
  const nib = g9.data.map(d => d.map(x => x.toString(2).padStart(8, '0')).join('').slice(4)).join('');
  assert.equal(gowinFsChecksum(g9.text), Array.from({ length: nib.length / 16 }, (_, i) => parseInt(nib.slice(i * 16, i * 16 + 16), 2)).reduce((x, y) => (x + y) & 0xffff, 0));
  assert.throws(() => gowinFsChecksum(gowinFsConf({ idcode: 0x1100481b, frames: 2, width: 4 }).text), /^Error: not a Gowin \.fs openFPGALoader reads \(its configuration not of 16-bit words\)$/);
  assert.throws(() => gowinFsChecksum(gowinFs()), /^Error: not a Gowin \.fs openFPGALoader reads \(no 0x3B line: its configuration's length\)$/);
});

test('#7043 a real GW5A-25A .fs\'s checksum (the 25K\'s counter, gowin_pack\'s port): 0xc9f1, as a Python re-implementation of openFPGALoader\'s FsParser gives', async () => {
  const zlib = await import('node:zlib'), fs = await import('node:fs');
  const { gowinPack } = await import('../packages/silinx-fpga/src/fpga/gowin/pack.js');
  const { loadChipdb } = await import('../packages/silinx-fpga/src/fpga/gowin/chipdb.js');
  const { installedPackageFile } = await import('../packages/silinx-fpga/src/nextpnr-gowin-node.js');
  const { apyculaDatabase } = await import('../packages/silinx-fpga/src/fpga/gowin/gowin-files.js');
  const { gowinResourcePart } = await import('../packages/silinx-fpga/src/nextpnr-gowin-io.js');
  const db = loadChipdb(await apyculaDatabase(i => installedPackageFile('@yowasp/nextpnr-himbaechel-gowin', gowinResourcePart(i)), 'GW5A-25A'));
  const routed = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./fixtures/gowin-pack/count-gw5a-25a.routed.json.gz', import.meta.url))));
  const text = gowinPack(routed, db, 'GW5A-25A', { sspi: true, cpu: true });
  // (0xc9f1 of Apicula 0.32's own .fs, its used pins with an unused pin's fuses too, #11466)
  assert.equal(gowinFsChecksum(await asApicula032(text, JSON.stringify(routed))), 0xc9f1);
  assert.equal(idHex(gowinFsInfo(text).idcode), '0x0001281b');
});
