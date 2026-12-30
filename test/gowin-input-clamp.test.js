// The Gowin inputs' PCI clamp, on as Gowin's tools write it, and the resets of the I/O logic (#11835): place.js and iologic.js depart from
// Apicula 0.32 there. The reference is Apicula's gowin_pack at 2b32dffbbb0c, run on the same routed designs: the .fs's bits it changes from
// 0.32's (fixtures/gowin-pack/apicula-2b32dffb-inputs.json). No real board was tried.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build, database, sha } from './gowin-pack-lib.mjs';
import { clampFuses, readFs } from './gowin-fs-lib.mjs';
import { gowinPack } from '../packages/silinx-fpga/src/fpga/gowin/pack.js';
import { DESIGNS } from './fixtures/gowin-pack/designs-inputs.mjs';

const { designs: REF } = JSON.parse(fs.readFileSync(new URL('./fixtures/gowin-pack/apicula-2b32dffb-inputs.json', import.meta.url), 'utf8'));
const warnings = log => log.filter(l => /warning/i.test(l));

test('every design has its reference, every reference its design', () => assert.deepEqual(Object.keys(DESIGNS).sort(), Object.keys(REF).sort()));

describe('the bits Apicula 2b32dffb sets and clears', { concurrency: 2 }, () => {
  for (const [name, d] of Object.entries(DESIGNS)) test(name, { timeout: 120000 }, async () => {
    const { r, log, files } = await build(d.top ?? 't', d, d.part), db = await database(d.part?.chip);
    assert.ok(r.ok, r.error);
    assert.deepEqual(warnings(log), d.warnings ?? []);
    assert.equal(sha(files['open/routed.json']), REF[name].routed, 'the routed design is not the reference\'s');
    const grid = readFs(files[`${d.top ?? 't'}.fs`], db).rows, at = b => { const [y, x] = b.split(',').map(Number); return grid[y][x]; };
    assert.deepEqual([REF[name].set.filter(b => !at(b)), REF[name].clear.filter(at)], [[], []]);
  });
});

test('the clamp: one fuse an input, on the pins alone that are inputs; PCI_CLAMP=OFF takes its own away, another value is refused', async () => {
  const one = async (name, cst = DESIGNS[name].cst) => build('t', { ...DESIGNS[name], cst }, DESIGNS[name].part);
  const on = await one('inputs'), off = await one('input_off'), db = await database();
  assert.equal(clampFuses(on.files['open/routed.json'], db).length, 2);
  assert.equal(clampFuses(off.files['open/routed.json'], db).length, 1);
  const grids = [on, off].map(x => readFs(x.files['t.fs'], db).rows), differ = [];
  grids[0].forEach((line, y) => line.forEach((v, x) => { if (v !== grids[1][y][x]) differ.push([y, x]); }));
  assert.equal(differ.length, 1);
  // (the GW1NZ-1 has a clamp only at PCI33)
  assert.deepEqual(clampFuses((await one('inputs_1k')).files['open/routed.json'], await database('GW1NZ-1')), []);
  const { r } = await one('input_off', DESIGNS.input_off.cst.replace('PCI_CLAMP=OFF', 'PCI_CLAMP=PERHAPS'));
  assert.equal(r.ok, false);
  assert.match(r.error, /^gowin_pack failed: gowin_pack: no code for CLAMP=PERHAPS$/);
});

test('the reset of a deserialiser turned off is not the one on: they differ in the main cell\'s fuse and, by 8, its second cell\'s', async () => {
  const db = await database();
  for (const [name, n] of [['ides4', 1], ['ides8', 2], ['oser4', 1]]) {
    const d = DESIGNS[`${name}_no_reset`], { files } = await build(name, d), routed = JSON.parse(files['open/routed.json']), on = JSON.parse(files['open/routed.json']);
    for (const c of Object.values(on.modules.top.cells)) if (c.parameters.LSREN) c.parameters.LSREN = 'true';
    const [a, b] = [routed, on].map(j => readFs(gowinPack(j, db), db).rows);
    assert.equal(a.flatMap((line, y) => [...line].filter((v, x) => v !== b[y][x])).length, n, name);
  }
});
