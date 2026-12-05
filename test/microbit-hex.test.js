// A micro:bit's .hex for its USB drive (#6646's phase 4, core/microbit-hex.js, core/microbit-build.js,
// core/microbit-firmware.js): its chunks against the micro:bit Foundation's microbit-fs's own test data (its
// micropython-fs-builder.spec.ts, v0.11.0, MIT: a file in one chunk, one byte short of a full chunk, a full chunk that takes
// the next, just over one); MicroPython v2.1.2's firmware (downloaded once, its SHA-256 checked: server/microbit-firmware.js)
// its flash regions as microbit-fs reads its beta's (its file system at 0x6D000 to 0x73000), files written and read back,
// the firmware's records kept; the errors (no table, a name too long, an empty file, no room, files there already); a
// node's Build (main.py its program, a file in a folder refused); its pin and plan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { readIntelHex, flashRegions, microbitHex, readMicrobitFiles, fileChunksBytes } from '../core/microbit-hex.js';
import { microbitFiles, buildMicrobitHex, microbitHexPath, isMicrobitNode } from '../core/microbit-build.js';
import { MICROBIT_FIRMWARE, MICROBIT_FS_BYTES, PINNED } from '../core/microbit-firmware.js';
import { systemBuildPlan } from '../core/system-plan.js';
import { memorySizes } from '../core/mcu-memory.js';

process.env.SILINX_MICROBIT_CACHE ??= path.join(os.tmpdir(), 'silinx-microbit');
const { microbitFirmwareText, microbitFirmwarePath } = await import('../server/microbit-firmware.js');
const firmware = () => microbitFirmwareText();
const hexBytes = lines => lines.flatMap(l => l.slice(9, -2).match(/../g).map(h => parseInt(h, 16)));
const abc = n => 'abcdefghijklmnopqrstuvwxyz\n'.repeat(3) + 'abcdefghijklmnopqrstuvwxyz'.slice(0, n);

// microbit-fs's spec's chunks (their data records' bytes, from its file system's start)
const REFERENCE = [
  { name: 'one_chunk_minus.py', text: `a = """${abc(13)}"""\n`, bytes: hexBytes([
    ':108C0000FE7D126F6E655F6368756E6B5F6D696E7A', ':108C100075732E707961203D202222226162636487', ':108C200065666768696A6B6C6D6E6F70717273747C',
    ':108C300075767778797A0A616263646566676869D0', ':108C40006A6B6C6D6E6F707172737475767778790C', ':108C50007A0A6162636465666768696A6B6C6D6EE7',
    ':108C60006F707172737475767778797A0A6162635E', ':108C70006465666768696A6B6C6D2222220AFFFF71']) },
  { name: 'one_chunk_plus.py', text: `a = """${abc(15)}"""\n`, bytes: hexBytes([
    ':108C0000FE00116F6E655F6368756E6B5F706C75EB', ':108C1000732E707961203D20222222616263646597', ':108C2000666768696A6B6C6D6E6F7071727374756C',
    ':108C3000767778797A0A6162636465666768696ADB', ':108C40006B6C6D6E6F707172737475767778797AFC', ':108C50000A6162636465666768696A6B6C6D6E6FF2',
    ':108C6000707172737475767778797A0A6162636469', ':108C700065666768696A6B6C6D6E6F2222220A02F4', ':108C800001FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF2']) },
  { name: 'two_chunks.py', text: `a = """${abc(20)}"""\n`, bytes: hexBytes([
    ':108C0000FE010D74776F5F6368756E6B732E7079FC', ':108C100061203D2022222261626364656667686983', ':108C20006A6B6C6D6E6F707172737475767778792C',
    ':108C30007A0A6162636465666768696A6B6C6D6E07', ':108C40006F707172737475767778797A0A6162637E', ':108C50006465666768696A6B6C6D6E6F707172735C',
    ':108C60007475767778797A0A616263646566676895', ':108C7000696A6B6C6D6E6F7071727374222222025E', ':108C8000010AFFFFFFFFFFFFFFFFFFFFFFFFFFFFE7']) },
];

test('#6646 its pin: the micro:bit Foundation\'s v2.1.2 release, its SHA-256, a tag and a download to follow; its file system 20 KiB', () => {
  assert.deepEqual([MICROBIT_FIRMWARE.version, MICROBIT_FIRMWARE.file, MICROBIT_FIRMWARE.sha256], ['v2.1.2', 'micropython-microbit-v2.1.2.hex', '66fae07b71777e9e3a6b5122a27930b24cc0be5002ab9a67e92494c54a1645ef']);
  assert.deepEqual(PINNED.map(p => [p.kind, p.repo ?? p.url]), [['tag', 'microbit-foundation/micropython-microbit-v2'], ['sha256', MICROBIT_FIRMWARE.url]]);
  assert.equal(MICROBIT_FS_BYTES, 20480);
  // (the memory report's, core/mcu-memory.js's own number, the same)
  assert.equal(memorySizes({ board: 'microbit-v2' }).fs.size, MICROBIT_FS_BYTES);
});

test('#6646 the firmware: downloaded once, checked; its flash regions (the SoftDevice, MicroPython, the file system at 0x6D000 to 0x73000), its version', async () => {
  assert.match(await microbitFirmwarePath(), /micropython-microbit-v2\.1\.2\.hex$/);
  await assert.rejects(microbitFirmwarePath('other.hex'), { message: "no micro:bit firmware file 'other.hex' (micropython-microbit-v2.1.2.hex)" });
  const fw = readIntelHex(await firmware()), t = flashRegions(fw.bytes);
  assert.deepEqual(t.regions.map(r => [r.id, r.start, r.length]), [[3, 0x6d000, 0x6000], [2, 0x1c000, 0x4ba4c], [1, 0x1000, 0x1b000]]);
  assert.deepEqual([t.pageSize, t.fsStart, t.fsEnd, t.version], [4096, 0x6d000, 0x73000, 'micro:bit v2.1.2+0697c6d on 2023-10-30; MicroPython v1.18 on 2023-10-30']);
  // (a download whose bytes are not the pinned ones: refused, said)
  const bad = { ...MICROBIT_FIRMWARE, file: 'x.hex', sha256: '0'.repeat(64) };
  process.env.SILINX_MICROBIT_CACHE = path.join(os.tmpdir(), `silinx-microbit-bad-${process.pid}`);
  try {
    await assert.rejects(microbitFirmwarePath('x.hex', { f: bad, fetch: async () => new Response('nope') }), /is not the one Silinx expects \(its SHA-256 [0-9a-f]{64}, not 0{64}\): not used$/);
    await assert.rejects(microbitFirmwarePath('x.hex', { f: bad, fetch: async () => new Response('', { status: 404 }) }), /could not be downloaded from .* \(HTTP 404\): a micro:bit's \.hex needs it once$/);
  } finally { process.env.SILINX_MICROBIT_CACHE = path.join(os.tmpdir(), 'silinx-microbit'); }
});

test('#6646 its chunks as microbit-fs\'s: one byte short of a full chunk, a full chunk that takes the next, just over one', async () => {
  const fw = await firmware();
  for (const r of REFERENCE) {
    const out = readIntelHex(microbitHex(fw, [{ name: r.name, data: r.text }]).hex).bytes;
    assert.deepEqual([...out.subarray(0x6d000, 0x6d000 + r.bytes.length)], r.bytes, r.name);
    assert.equal(fileChunksBytes(r.name, new TextEncoder().encode(r.text)), r.bytes.length > 128 ? 256 : 128, r.name);
  }
});

test('#6646 files written and read back (one of 5 chunks, its chain; non-ASCII bytes), the firmware\'s records kept, the persistent page marked; its sizes', async () => {
  const fw = await firmware();
  const big = new Uint8Array(600).map((_, i) => (i * 7) & 0xff), files = [{ name: 'main.py', data: 'from microbit import *\ndisplay.show("é")\n' }, { name: 'data.bin', data: big }];
  const r = microbitHex(fw, files);
  assert.deepEqual([r.used, r.size, r.version], [6 * 128, 20480, 'micro:bit v2.1.2+0697c6d on 2023-10-30; MicroPython v1.18 on 2023-10-30']);
  assert.deepEqual(readMicrobitFiles(r.hex).map(f => [f.name, [...f.data]]), files.map(f => [f.name, [...(typeof f.data === 'string' ? new TextEncoder().encode(f.data) : f.data)]]));
  const a = readIntelHex(fw), b = readIntelHex(r.hex);
  assert.ok(a.records.every((l, i) => b.records[i] === l), 'the firmware\'s records first, as they are');
  assert.equal(b.bytes[0x72000], 0xfd);
  assert.ok(r.hex.endsWith(':00000001FF\n'));
  assert.deepEqual(readMicrobitFiles(microbitHex(fw, []).hex), []);
});

test('#6646 the errors: no table (not the micro:bit v2\'s MicroPython), a name too long, an empty file, no room, files there already, a bad record', async () => {
  const fw = await firmware();
  assert.throws(() => microbitHex(':0400000001020304F2\n:00000001FF\n', []), { message: 'no flash-regions table: not MicroPython\'s firmware for the micro:bit v2' });
  assert.throws(() => microbitHex(fw, [{ name: 'x'.repeat(121), data: 'a' }]), { message: `the file name ${'x'.repeat(121)} is too long (at most 120 characters)` });
  assert.throws(() => microbitHex(fw, [{ name: 'e.py', data: '' }]), { message: 'the file e.py is empty: the micro:bit\'s file system keeps no empty file' });
  assert.throws(() => microbitHex(fw, [{ name: 'big.txt', data: 'x'.repeat(21000) }]), { message: 'no room left for big.txt in the micro:bit\'s file system' });
  assert.throws(() => microbitHex(microbitHex(fw, [{ name: 'a.py', data: 'a' }]).hex, []), { message: 'its firmware has files already: a .hex of MicroPython alone is needed' });
  assert.throws(() => readIntelHex(':0400000001020304F3\n'), { message: 'line 1: its checksum is wrong' });
  assert.throws(() => readIntelHex('hello\n'), { message: 'line 1 is no Intel HEX record' });
});

test('#6646 a node\'s Build: its program main.py, its folder\'s other files at their names, a file in a folder refused; its plan', async () => {
  const n = { id: 'mb', kind: 'mcu', board: 'microbit-v2', lang: 'micropython', firmware: 'mb/blink.py', interfaces: [] };
  assert.deepEqual([isMicrobitNode(n), isMicrobitNode({ ...n, board: 'pico' }), microbitHexPath(n)], [true, false, 'mb/build/mb.hex']);
  assert.deepEqual(microbitFiles(n, ['mb/blink.py', 'mb/util.py', 'mb/notes.txt', 'mb/build/mb.hex', 'other/x.py']).files, [{ path: 'mb/blink.py', name: 'main.py' }, { path: 'mb/notes.txt', name: 'notes.txt' }, { path: 'mb/util.py', name: 'util.py' }]);
  assert.deepEqual(microbitFiles(n, ['mb/blink.py', 'mb/lib/x.py']), { error: 'mb/lib/x.py: in a folder: the micro:bit\'s file system has none (put it in mb/ itself)' });
  assert.deepEqual(microbitFiles(n, ['mb/blink.py', 'mb/main.py']), { error: 'mb: its program mb/blink.py is its main.py, and mb/main.py is one too: rename one' });
  const texts = { 'mb/blink.py': 'print(1)\n', 'mb/util.py': 'X = 2\n' };
  const r = await buildMicrobitHex(n, Object.keys(texts), f => texts[f], firmware);
  assert.deepEqual([r.ok, r.path, r.lines], [true, 'mb/build/mb.hex', ['System node mb: its .hex for the micro:bit\'s USB drive, mb/build/mb.hex: MicroPython v2.1.2 for the micro:bit v2 (MicroPython v1.18 on CODAL) and blink.py as main.py, util.py in its file system (256 of 20480 bytes).']]);
  assert.deepEqual(readMicrobitFiles(r.hex).map(f => [f.name, new TextDecoder().decode(f.data)]), [['main.py', 'print(1)\n'], ['util.py', 'X = 2\n']]);
  // (a drawing outside its folder it lists, #7388: its MicroPython in its file system beside its files; a clash refused)
  const fsm = (await import('node:fs')).readFileSync(new URL('../examples/traffic-fpga/src/traffic.fsm.json', import.meta.url), 'utf8');
  const withFsm = { ...texts, 'src/traffic.fsm.json': fsm };
  const l = await buildMicrobitHex({ ...n, modules: ['traffic'] }, Object.keys(withFsm), f => withFsm[f], firmware);
  assert.equal(l.ok, true, l.lines.join('\n'));
  assert.match(l.lines[0], /and blink\.py as main\.py, util\.py, traffic\.fsm\.json as traffic\.py in its file system/);
  assert.deepEqual(readMicrobitFiles(l.hex).map(f => f.name), ['main.py', 'util.py', 'traffic.py']);
  const twice = { ...withFsm, 'mb/traffic.py': 'X = 1\n' };
  assert.deepEqual((await buildMicrobitHex({ ...n, modules: ['traffic'] }, Object.keys(twice), f => twice[f], firmware)).lines,
    ['ERROR: mb: its module src/traffic.fsm.json is traffic.py in its file system, and its folder has one too: rename one']);
  const off = await buildMicrobitHex(n, Object.keys(texts), f => texts[f], async () => { throw new Error('offline'); });
  assert.deepEqual([off.ok, off.error], [false, 'mb: its .hex needs MicroPython\'s firmware: offline']);
  // (its plan: built into mb/build/mb.hex, programmed onto its MICROBIT drive; not buildable with no .py)
  const sys = { format: 'silinx-system', version: 2, name: 's', nodes: [n], links: [] };
  assert.deepEqual(systemBuildPlan(sys, { files: ['mb/blink.py'], exists: new Set() }).nodes.map(e => [e.build, e.image, e.programmer, e.state, e.reason]), [['microbit-hex', 'mb/build/mb.hex', 'microbit', 'not built', 'no mb/build/mb.hex yet']]);
  assert.deepEqual(systemBuildPlan(sys, { files: [], exists: new Set() }).nodes.map(e => [e.state, e.reason]), [['not buildable', 'no .py in its folder mb/ yet']]);
});
