// #10099: a Spartan-3E die's own bit database measured from nothing (research/s3e-bitstream/measure-die.mjs). Silinx's
// bitgen, byte-identical to ISE's on the shipped dies, takes ISE's place: the designs the scripts write, turned into
// bitstreams from the shipped database and measured without it, give the shipped files back.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { measureDie, STAGES } from '../research/s3e-bitstream/measure-die.mjs';
import { clockRows } from '../research/s3e-bitstream/clock-rows.mjs';
import { clockRowBits, frameGrid, tileNamesOf, typeTables } from '../research/s3e-bitstream/gen-layout.mjs';
import { predictPads, hiddenBits } from '../research/s3e-bitstream/predict-pads.mjs';
import { dbParts, measuredOn } from '../research/s3e-bitstream/db.mjs';
import { PARTS } from '../research/s3e-device/build-measured.mjs';
import { loadDb, DB_DIR } from '../src/fpga/bitdb-node.js';
import { bitgen } from '../src/fpga/bitgen.js';
import { parseXdl } from '../src/xdl.js';

const TOOLS = path.join(path.dirname(fileURLToPath(import.meta.url)), '../research/s3e-bitstream');
const read = (dir, f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const tool = (name, args, env = {}) => spawnSync(process.execPath, [path.join(TOOLS, name), ...args], { env: { ...process.env, ...env }, encoding: 'utf8', maxBuffer: 1 << 28 });
const temp = fn => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-die-')); try { return fn(d); } finally { fs.rmSync(d, { recursive: true, force: true }); } };
/** Silinx's bitgen in ISE's place: every .xdl of a folder to its .bit. */
const writer = part => {
  const db = loadDb(part);
  return dir => { for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.xdl'))) fs.writeFileSync(path.join(dir, f.replace(/xdl$/, 'bit')), bitgen(parseXdl(fs.readFileSync(path.join(dir, f), 'utf8')), db, {}).bytes); };
};
const sums = dir => Object.fromEntries(fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => [f, fs.readFileSync(path.join(dir, f), 'latin1')]));
const without = (o, ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

test('measure-die: the XC3S100E measured from nothing gives the shipped LUTs, layout, block RAMs and pads, and the other dies\' files unchanged (#10099)', () => temp(dir => {
  const part = 'xc3s100ecp132-4', die = 'xc3s100e', shipped = sums(DB_DIR), run = writer(part), log = [];
  // the design of the clock rows: gen-clock's, which crosses each of them, in ISE's place
  const implement = d => { for (const x of ['xdl', 'bit']) fs.copyFileSync(path.join(dir, 'clock', `BASE.${x}`), path.join(d, `top.${x}`)); };
  const n = measureDie({ part, dir, run, implement, stages: ['graph', 'map', 'clock', 'bram', 'pads', 'design', 'clkh', 'll', 'absent'], log: m => log.push(m) });
  // (no splitter on this die: nothing to run for them)
  assert.deepEqual([n.graph, n.design, n.clkh, n.ll], [undefined, 1, undefined, undefined]);
  const db = path.join(dir, 'bitdb'), got = sums(db);
  assert.equal(got[`${die}-lut.json`], shipped[`${die}-lut.json`], 'the LUTs');
  assert.equal(got[`${die}-bram.json`], shipped[`${die}-bram.json`], 'the block RAMs');
  // (the shipped layout's `source` is of before #2502)
  assert.deepEqual(without(read(db, `${die}-layout.json`), 'source'), without(read(DB_DIR, `${die}-layout.json`), 'source'));
  const pads = read(db, `${die}-cp132-pads.json`).padFeatures, want = read(DB_DIR, `${die}-cp132-pads.json`).padFeatures;
  assert.deepEqual(Object.keys(pads).sort(), Object.keys(want).sort());
  let features = 0;
  for (const p of Object.keys(pads)) for (const [f, bits] of Object.entries(pads[p])) { assert.deepEqual(bits, want[p][f], `${p} ${f}`); features++; }
  assert.ok(features > 200, `${features} pad features`);
  for (const f of Object.keys(shipped)) if (!f.startsWith(`${die}-`)) assert.equal(got[f], shipped[f], f);
  assert.deepEqual(sums(DB_DIR), shipped, 'the package\'s own files');
  // the results there: nothing is run again
  const again = measureDie({ part, dir, stages: ['map', 'clock', 'bram', 'pads', 'design'], run: () => assert.fail('run again'), implement: () => assert.fail('implemented again') });
  assert.deepEqual(again, { map: 0, clock: 0, bram: 0, pads: 0, design: 0 });
  // a clock row with another bit than the die's: the design's bitstream is not the same
  const wrong = read(db, `${die}-layout.json`), rows = wrong.typeRows.GCLKH, [y] = Object.keys(rows);
  rows[y] += 1; fs.writeFileSync(path.join(db, `${die}-layout.json`), JSON.stringify(wrong));
  assert.throws(() => measureDie({ part, dir, stages: ['design'], run, implement }), /stage design: not ISE's bitstream/);
  // a design that does not cross every clock row proves nothing on the others
  fs.writeFileSync(path.join(dir, 'design', 'top.xdl'), fs.readFileSync(path.join(dir, 'design', 'top.xdl'), 'utf8').split('\n').filter(l => !new RegExp(`pip GCLKH_X\\d+Y${y} `).test(l)).join('\n'));
  assert.throws(() => measureDie({ part, dir, stages: ['design'], run, implement }), new RegExp(`no clock through the rows at Y ${y}$`));
}));

test('measure-die mix: the XC3S100E\'s pad settings predicted from the other dies are the shipped ones, taken only when every design agrees (#10099)', () => temp(dir => {
  const part = 'xc3s100ecp132-4', name = 'xc3s100e-cp132-pads.json', want = read(DB_DIR, name), db = path.join(dir, 'bitdb'), log = [];
  measureDie({ part, dir, stages: [] });
  for (const f of ['layout', 'lut', 'bram', 'tiles']) fs.copyFileSync(path.join(DB_DIR, `xc3s100e-${f}.json`), path.join(db, `xc3s100e-${f}.json`));
  // the pads as the stage pads leaves them: LVCMOS33 and LVCMOS25 alone
  const first = JSON.stringify({ ...want, padFeatures: Object.fromEntries(Object.entries(want.padFeatures).map(([p, f]) => [p, Object.fromEntries(Object.entries(f).filter(([k]) => /^[IO]:LVCMOS(33|25)$/.test(k)))])) });
  fs.writeFileSync(path.join(db, name), first);
  // one setting of one pad with another bit in "ISE's" bitstreams: nothing is taken
  const good = loadDb(part), [pad, fs0] = Object.entries(want.padFeatures).find(([p, f]) => p !== 'B5' && p !== 'P1' && f['O:DRIVE:4']);
  const wrong = { ...good, padFeats: { ...good.padFeats, [pad]: { ...fs0, 'O:DRIVE:4': fs0['O:DRIVE:4'].slice(1) } } };
  const convert = by => d => { for (const f of fs.readdirSync(d).filter(x => x.endsWith('.xdl'))) fs.writeFileSync(path.join(d, f.replace(/xdl$/, 'bit')), bitgen(parseXdl(fs.readFileSync(path.join(d, f), 'utf8')), by, {}).bytes); };
  assert.throws(() => measureDie({ part, dir, stages: ['mix'], run: convert(wrong) }), /stage mix: 1 designs are not ISE's \(mix-differences\.txt\): nothing taken/);
  assert.equal(fs.readFileSync(path.join(db, name), 'utf8'), first);
  for (const f of fs.readdirSync(path.join(dir, 'mix')).filter(x => x.endsWith('.bit'))) fs.unlinkSync(path.join(dir, 'mix', f));
  assert.deepEqual(measureDie({ part, dir, stages: ['mix'], run: convert(good), log: m => log.push(m) }), { mix: 30 });
  assert.ok(log.includes('30 of 30 designs byte-identical'), log.join('\n'));
  assert.ok(log.includes('still to measure: B5 P1 (stage iostd)'), log.join('\n'));
  const got = read(db, name).padFeatures;
  for (const [p, f] of Object.entries(want.padFeatures)) for (const k of Object.keys(f).filter(x => /^[IO]:/.test(x) && !['B5', 'P1'].includes(p))) assert.deepEqual([...got[p][k]].sort(), [...f[k]].sort(), `${p} ${k}`);
  // with a design less, some bit could be wrong unseen
  const designs = fs.readdirSync(path.join(dir, 'mix')).filter(f => f.endsWith('.xdl')).map(f => parseXdl(fs.readFileSync(path.join(dir, 'mix', f), 'utf8')));
  const { padFeatures } = read(dir, 'predicted.json');
  assert.deepEqual(hiddenBits(designs, padFeatures, good), []);
  assert.ok(hiddenBits(designs.slice(1), padFeatures, good).length > 0);
}));

test('predict-pads: a setting is taken only when every pad of the same shape and place agrees; the rest is said (#10099)', () => {
  const base = { frame: 100, bit: 1000 }, pad = (name, key, features) => ({ pad: name, key, base, features });
  const A = { 'I:LVCMOS33': '1,2' }, donors = {
    d1: [pad('X', 'T|0', { ...A, 'I:LVTTL': '!3,4 5,6', 'O:DRIVE:2': '1,1', IFF1: '9,9' }), pad('Y', 'T|1', { ...A, 'I:LVTTL': '7,7' })],
    d2: [pad('X', 'T|0', { ...A, 'I:LVTTL': '!3,4 5,6', 'O:DRIVE:2': '1,2' }), pad('Z', 'T|0', { 'I:LVCMOS33': '1,3', 'I:LVTTL': '8,8' })],
  };
  const r = predictPads([pad('P', 'T|0', A), pad('Q', 'T|2', A), pad('R', 'T|1', { ...A, 'I:LVTTL': '0,0' }), pad('S', 'T|0', {})], donors);
  assert.deepEqual(r, { padFeatures: { P: { 'I:LVTTL': ['!103,1004', '105,1006'] }, R: {} }, without: ['Q', 'S'], split: ['P O:DRIVE:2'],
    candidates: { P: [{ 'O:DRIVE:2': ['101,1001'] }, { 'O:DRIVE:2': ['101,1002'] }] } });
  assert.deepEqual(predictPads([pad('P', 'T|0', A)], donors, { which: /./ }).padFeatures.P.IFF1, ['109,1009']);
});

test('measure-die: the LUTs, the clock rows, the layout and the block RAMs of the other three dies as shipped, and the splitters of the XC3S1200E\'s centre row (#10099)', () => {
  const rows = { xc3s250e: { 5: 2335, 13: 2334, 21: 2, 29: 3 }, xc3s500e: { 7: 3103, 15: 3102, 31: 2, 39: 3 }, xc3s1200e: { 6: 3999, 22: 3998, 38: 3, 54: 4 } };
  for (const die of Object.keys(rows)) temp(dir => {
    const db = path.join(dir, 'bitdb');
    measureDie({ part: PARTS[die], dir, run: writer(PARTS[die]), stages: ['map', 'clock', 'bram', ...(die === 'xc3s1200e' ? ['clkh'] : [])] });
    for (const f of ['lut', 'bram']) assert.ok(sums(db)[`${die}-${f}.json`] === sums(DB_DIR)[`${die}-${f}.json`], `${die} ${f}`);
    const layout = read(db, `${die}-layout.json`);
    assert.deepEqual(without(layout, 'source'), without(read(DB_DIR, `${die}-layout.json`), 'source'));
    assert.deepEqual(layout.typeRows.GCLKH, rows[die]);
    if (die !== 'xc3s1200e') return;
    const got = read(db, `${die}-tiles.json`).types;
    assert.deepEqual(Object.keys(got), ['CLKH_LL']);
    assert.equal(Object.keys(got.CLKH_LL.features).length, 48);
    assert.deepEqual(got.CLKH_LL, read(DB_DIR, `${die}-tiles.json`).types.CLKH_LL);
  });
});

test('measure-die --list: the ISE runs of each stage, with no machine and nothing run (#10099)', () => temp(dir => {
  const r = tool('measure-die.mjs', [dir, '--list', 'map', 'clock', 'bram', 'pads', 'design', 'clkh', 'mix'], { PART: 'xc3s1200efg320-4', SILINX_FUZZ_HOST: '' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
  assert.deepEqual(r.stdout.trim().split('\n'), ['map: 4', 'clock: 9', 'bram: 17', 'pads: 36', 'design: 1', 'clkh: 9', 'mix: 30'].map(s => `${s} ISE runs at most`));
  assert.ok(!fs.readdirSync(dir, { recursive: true }).some(f => String(f).endsWith('.bit')));
  assert.equal(tool('measure-die.mjs', [], { PART: '' }).status, 2);
  // a die with no description yet: said, with the stage that makes it
  assert.throws(() => measureDie({ part: 'xc3s1600efg400-4', dir: path.join(dir, 'x'), stages: ['clock'], list: true }), /no device description of xc3s1600efg400-4: stage graph first/);
  assert.throws(() => measureDie({ part: 'xc3s1600efg400-4', dir: path.join(dir, 'x'), stages: ['graph'] }), /stage graph: no .*device\.xdlrc\.gz/);
  assert.throws(() => measureDie({ part: 'xc3s1200efg320-4', dir: path.join(dir, 'x'), stages: ['none'] }), new RegExp(`no stage none \\(${STAGES.join(', ')}\\)`));
}));

test('gen-clockrows: a flip-flop above and below every clock row, in the first and the last column of CLBs (#10099)', () => temp(dir => {
  for (const [part, rows] of [['xc3s100ecp132-4', 2], ['xc3s250ecp132-4', 4], ['xc3s1200efg320-4', 4]]) {
    const r = tool('gen-clockrows.mjs', [part, dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, `${rows * 4} flip-flops beside ${rows} clock rows\n`);
    const ucf = fs.readFileSync(path.join(dir, 'top.ucf'), 'utf8'), v = fs.readFileSync(path.join(dir, 'top.v'), 'utf8');
    assert.equal(new Set(ucf.match(/SLICE_X\d+Y\d+/g)).size, rows * 4);
    assert.equal(v.match(/^ {4}ff\d+ <= /gm).length, rows * 4);
  }
}));

test('gen-layout: the tiles of a device description give every die the layout of its measured tiles; an unmeasured die\'s clock rows are asked for (#10099)', async () => {
  for (const [die, part] of Object.entries(PARTS)) {
    const layout = read(DB_DIR, `${die}-layout.json`), names = await tileNamesOf(part, { graph: part });
    const { cols, rows } = frameGrid(read(DB_DIR, `${die}-lut.json`).lutF, names);
    const t = typeTables(names, { cols, rows, frameWords: layout.frameWords, part });
    assert.deepEqual({ cols, rows, ...t }, { cols: layout.cols, rows: layout.rows, brkRows: layout.brkRows, typeCols: layout.typeCols, typeRows: layout.typeRows, typeFrames: layout.typeFrames, typeBits: layout.typeBits }, die);
  }
  const at = { centre: 40, FB: 5024 }, ys = [6, 22, 54, 70], part = 'xc3s1600efg320-4';
  assert.throws(() => clockRowBits(part, ys, at), /the clock rows of xc3s1600efg320-4 are not measured: --clock-rows/);
  assert.throws(() => clockRowBits(part, ys, { ...at, measured: { 6: 5023, 54: 3 } }), /no measured bit of the clock rows at Y 22, 70/);
  assert.deepEqual(clockRowBits(part, ys, { ...at, measured: { 6: 9, 22: 8, 54: 7, 70: 6 } }), { 6: 9, 22: 8, 54: 7, 70: 6 });
});

test('clock-rows: a row\'s bit is the one all its switches share; none, several, or one bit for two rows are said (#10099)', () => {
  const FW = 6, frame = 0, colFrame = [frame];   // (192 bits a frame: the I/O rows' 80 at each end)
  const base = new Uint32Array(FW * 19), key = codes => ({ tiles: Object.fromEntries(codes.map(([y, c]) => [`GCLKH_X1Y${y}`, c.map(code => ({ code }))])) });
  const set = bits => { const f = base.slice(); for (const b of bits) f[b >> 5] ^= 1 << (31 - (b & 31)); return f; };
  const bitOf = l => clockRows(key([[4, [[0, 1]]], [9, [[1, 2]]]]), base, l, FW, colFrame);
  const good = bitOf([set([3]), set([3, 180]), set([180])]);
  assert.deepEqual(good.bad, []);
  assert.equal(new Set(Object.values(good.rows)).size, 2);
  assert.deepEqual(good.switches, { 4: 1, 9: 1 });
  assert.match(bitOf([set([3]), set([3]), set([])]).bad.join(), /^row Y9: no bit common to its 1 switches$/);
  assert.match(bitOf([set([3, 5]), set([3, 5, 180]), set([180])]).bad.join(), /^row Y4: bits \d+, \d+ common to its 1 switches$/);
  assert.match(clockRows(key([[4, [[0]]], [9, [[0]]]]), base, [set([3])], FW, colFrame).bad.join(), /^two rows on bit \d+$/);
  assert.deepEqual(clockRows({ tiles: {} }, base, [], FW, colFrame).bad, ['no clock row in the designs']);
});

test('db.mjs: the parts are the database\'s, one of one\'s own with SILINX_BITDB; a file\'s source names the die and its day (#10099)', () => {
  assert.deepEqual(dbParts(DB_DIR), ['xc3s100ecp132-4', 'xc3s250ecp132-4', 'xc3s500efg320-4', 'xc3s1200efg320-4', 'xc3s1600efg320-4']);
  temp(dir => {
    for (const f of fs.readdirSync(DB_DIR).filter(x => x.endsWith('.json') && !x.startsWith('xc3s500e-'))) fs.copyFileSync(path.join(DB_DIR, f), path.join(dir, f));
    assert.deepEqual(dbParts(dir), ['xc3s100ecp132-4', 'xc3s250ecp132-4', 'xc3s1200efg320-4', 'xc3s1600efg320-4']);
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import { DB_DIR, hasBitDb } from ${JSON.stringify(new URL('../research/s3e-bitstream/db.mjs', import.meta.url).href)}; console.log(JSON.stringify([DB_DIR, hasBitDb('xc3s500e'), hasBitDb('xc3s250e')]))`], { env: { ...process.env, SILINX_BITDB: dir }, encoding: 'utf8' });
    assert.deepEqual(JSON.parse(r.stdout), [dir, false, true], r.stderr);
  });
  assert.equal(measuredOn('xc3s1200efg320-4', '2026-10-11'), '2026-10-11');
  assert.match(measuredOn('xc3s1600efg320-4', '2026-10-11'), /^\d{4}-\d\d-\d\d \(XC3S1600E\)$/);
});
