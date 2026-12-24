// #10099: the XC3S1600E's own bit database (bitdb/) and device description (devices/), measured and not offered yet: its files
// against the die (DS312) and the family's, and designs of Silinx's scripts written to the frames of ISE's bitstreams
// (fixtures/fpga/xc3s1600e-designs.json.gz: the designs, the SHA-256 of ISE's frames, the tile and place of each pad).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { DB_DIR, hasBitDb } from '../src/fpga/bitdb-node.js';
import { DCM_PAD } from '../src/fpga/clock-reach.js';
import { dbFileNames, dbFilesFrom, withDcmClkinGclk } from '../src/fpga/bitdb.js';
import { makeDb, frameData } from '../src/fpga/bitgen.js';
import { loadDb, loadDeviceCache } from '../src/node.js';
import { deviceSites } from '../src/fpga/device-sites.js';
import { padsFromDevice } from '../src/fpga/bitgen.js';
import { unknownPips, timingExport } from '../research/nextpnr-s3e/lib.mjs';
import { S3E_DEVICES, S3E_NOT_OFFERED } from '../src/fpga/bitstream.js';

const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const json = Object.fromEntries(Object.entries(dbFileNames('xc3s1600e', 'fg320')).map(([k, f]) => [k, read(`${DB_DIR}/${f}`)]));
const shipped = f => read(`${DB_DIR}/xc3s1200e-${f}.json`);
const fixture = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('fixtures/fpga/xc3s1600e-designs.json.gz', import.meta.url))));
const database = (files = json) => { const f = dbFilesFrom(files, 'fg320'); return makeDb({ ...f, tiles: withDcmClkinGclk(f.tiles), pads: fixture.pads }); };
const sum = a => crypto.createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex');

test('XC3S1600E: the layout, its six clock rows and the LUTs of every slice (#10099)', () => {
  const L = json.layout, rows = Object.keys(L.rows).map(Number), maxY = Math.max(...rows);
  assert.deepEqual([+L.idcode, L.frameWords, L.frames], [0x01c3a093, 157, 1187]);
  // (DS312: 76 rows of CLBs; a frame is two 80-bit I/O rows and 64 bits a CLB row)
  assert.equal(L.frameWords * 32, 160 + 64 * 76);
  assert.equal(L.rows[maxY], 0);
  assert.equal(L.rows[0], L.frameWords * 32 - 80);
  for (let y = 1; y < maxY; y++) assert.equal(L.rows[y], 80 + 64 * (maxY - 1 - y), `row ${y}`);
  assert.equal(new Set(Object.values(L.cols)).size, Object.keys(L.cols).length);
  assert.deepEqual(L.typeRows.GCLKH, { 6: 5023, 14: 5022, 30: 5021, 46: 2, 62: 3, 70: 4 });
  const { colFrame, rowBit } = json.lut.lutF;
  // (DS312: 14,752 slices of the 58 x 76 CLBs' places, the block RAMs' and the DCMs' left out)
  assert.equal(new Set(Object.values(colFrame)).size, Object.keys(colFrame).length);
  assert.equal(new Set(Object.values(rowBit)).size, Object.keys(rowBit).length);
  assert.equal(Object.keys(rowBit).length, 152);
});

test('XC3S1600E: the 36 block RAMs, every memory bit in a place of its own, a block as the XC3S1200E\'s (#10099)', () => {
  const B = json.bram, A = shipped('bram'), at = new Set();
  assert.deepEqual([Object.keys(B.colFrame).length, Object.keys(B.rowBit).length, B.df.length], [2, 18, 18432]);
  assert.deepEqual([B.df, B.db, B.inverted], [A.df, A.db, A.inverted]);
  for (const c of Object.values(B.colFrame)) for (const y of Object.values(B.rowBit)) for (let i = 0; i < 18432; i++) at.add((c + B.df[i]) * 5024 + y + B.db[i]);
  assert.equal(at.size, 36 * 18432);
});

test('XC3S1600E: the FG320\'s pads have the settings of the XC3S1200E\'s, their registers, delays and bidirectional settings too; the splitters\' 384 switches (#10099)', () => {
  const pads = json.pads.padFeatures, want = shipped('fg320-pads').padFeatures, settings = p => Object.keys(p).filter(f => /^[IO]:/.test(f)).sort();
  assert.equal(Object.keys(pads).length, 250);
  assert.equal(Object.values(pads).filter(p => p['O:LVCMOS33']).length, 194);
  const of = p => (p['O:LVCMOS33'] ? 'output' : 'input'), sets = { output: settings(Object.values(want).find(p => of(p) === 'output')), input: settings(Object.values(want).find(p => of(p) === 'input')) };
  for (const [p, f] of Object.entries(pads)) assert.deepEqual(settings(f), sets[of(f)], p);
  // the registers', delays' and bidirectional settings: every one the XC3S1200E's pads have, and no other; which, by the pad's shape
  const more = l => [...new Set(l.flatMap(p => Object.keys(p)).filter(f => !/^[IO]:/.test(f)))].sort();
  for (const k of ['output', 'input']) assert.deepEqual(more(Object.values(pads).filter(p => of(p) === k)), more(Object.values(want).filter(p => of(p) === k)), k);
  assert.equal(Object.values(pads).reduce((n, p) => n + more([p]).length, 0), 27446);
  const own = json.ownTiles.types, ll = Object.keys(own).filter(t => Object.keys(own[t].features || {}).length).sort();
  assert.deepEqual(ll, ['CLKB_LL', 'CLKH_LL', 'CLKLH_DCM_LL', 'CLKL_IOIS_LL', 'CLKRH_DCM_LL', 'CLKR_IOIS_LL', 'CLKT_LL', 'CLKV_LL']);
  for (const t of ll) assert.equal(Object.keys(own[t].features).length, 48, t);
});

test('XC3S1600E: designs of outputs, inputs, pad registers and long-line splitters are written to the frames of ISE\'s bitstreams (#10099)', () => {
  const db = database(), names = Object.keys(fixture.designs);
  assert.deepEqual(names, ['outputs', 'inputs', 'splitters', 'centre row', 'registers']);
  for (const n of names) {
    const r = frameData(fixture.designs[n].design, db);
    assert.deepEqual(r.unknown, [], n);
    assert.equal(sum(r.frames), fixture.designs[n].frames, n);
  }
  // one bit of one pad's standard wrong: not ISE's
  const { design, frames } = fixture.designs.outputs, pad = design.insts.find(i => i.type === 'IOB'), std = pad.cfg.find(c => c.attr === 'IOATTRBOX').value;
  const padFeatures = { ...json.pads.padFeatures, [pad.site]: { ...json.pads.padFeatures[pad.site], [`O:${std}`]: json.pads.padFeatures[pad.site][`O:${std}`].slice(1) } };
  assert.notEqual(sum(frameData(design, database({ ...json, pads: { padFeatures } })).frames), frames);
  // the reverse set / reset's bit given to the second input register, as other dies' files have it: not ISE's either
  const moved = structuredClone(json.pads.padFeatures);
  for (const f of Object.values(moved)) { const b = f['R:IREV_USED:0']; if (b?.length) { f['R:IFF2:#FF'] = [...f['R:IFF2:#FF'], ...b]; f['R:IREV_USED:0'] = []; } }
  assert.notEqual(sum(frameData(fixture.designs.registers.design, database({ ...json, pads: { padFeatures: moved } })).frames), fixture.designs.registers.frames);
});

test('XC3S1600E: the device description: the data sheet\'s sites, each pad in the tile ISE has it (#10099)', () => {
  const device = loadDeviceCache('xc3s1600efg320-4'), d = deviceSites(device);
  assert.equal(device.part, 'xc3s1600efg320-4');
  // (DS312: 14,752 slices, 250 pins of the FG320, 36 block RAMs and multipliers, 24 global buffers, 8 DCMs)
  assert.deepEqual([d.slices.size, d.pads.size, d.brams.length, d.mults.length, d.bufgmux.length, d.dcms.length], [14752, 250, 36, 36, 24, 8]);
  const pads = padsFromDevice(device);
  for (const [pad, at] of Object.entries(fixture.pads)) assert.deepEqual(pads[pad], at, pad);
  assert.deepEqual(Object.keys(json.pads.padFeatures).filter(p => !pads[p]), []);
});

test('XC3S1600E: what nextpnr\'s chip database is built from: the switches not to use and the delays, as the XC3S1200E\'s (#10099)', () => {
  const of = part => {
    const device = loadDeviceCache(part), { pips, total, unknown } = unknownPips(device, loadDb(part, { graph: device })), { timing, disagree } = timingExport(device);
    return { tiles: Object.keys(pips).length, total, unknown, templates: Object.keys(timing.pipClass).length, disagree, delays: { ...timing, pipClass: null } };
  };
  const a = of('xc3s1600efg320-4'), b = of('xc3s1200efg320-4');
  assert.deepEqual([a.total, a.unknown, a.tiles], [11403942, 68575, 4128]);
  assert.deepEqual([a.templates, a.disagree], [b.templates, b.disagree]);
  // (the model's delays, the family's; no class of a wire the other die has not)
  assert.deepEqual(a.delays, b.delays);
  // (the switches it does not know are no larger a share than the other die's)
  assert.ok(a.unknown / a.total < b.unknown / b.total, `${a.unknown} of ${a.total}, ${b.unknown} of ${b.total}`);
});

test('XC3S1600E: its bitstream format, the layout\'s; not offered, its files not in the npm package (#10099)', () => {
  const { idcode, frameWords, frames } = S3E_DEVICES.xc3s1600e;
  assert.deepEqual([Number(json.layout.idcode), json.layout.frameWords, json.layout.frames], [idcode, frameWords, frames]);
  assert.ok(S3E_NOT_OFFERED.includes('xc3s1600e'));
  assert.equal(hasBitDb('xc3s1600e', { pkg: 'fg320' }), true);
  const { files } = read(new URL('../package.json', import.meta.url));
  for (const f of ['!bitdb/xc3s1600e-*', '!devices/xc3s1600e*']) assert.ok(files.includes(f), f);
});

test('XC3S1600E: the clock pad of each DCM is ISE\'s own choice on this die: a clock input of the package (#10099)', () => {
  const pads = DCM_PAD.xc3s1600e;
  assert.deepEqual(pads, { DCM_X1Y3: 'B9', DCM_X2Y3: 'A10', DCM_X1Y0: 'V9', DCM_X2Y0: 'U10', DCM_X0Y1: 'K5', DCM_X0Y2: 'J5', DCM_X3Y1: 'K13', DCM_X3Y2: 'J17' });
  for (const p of Object.values(pads)) assert.ok(json.pads.padFeatures[p], p);
});
