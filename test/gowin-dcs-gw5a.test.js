// gowin_pack's DCS on the GW5A-25A (#7041, the Tang Primer 25K): Silinx's port (packages/silinx-fpga/src/fpga/gowin/hclk.js
// dcsFuses, gowin_pack's set_dcs_fuses: the mode in its spine's table, in every tile with the cell's own) against Apicula 0.32's
// own gowin_pack, run offline. nextpnr-himbaechel-gowin 0.11.825 crashes routing a design with a DCS on the GW5A, so the designs
// are the 25K counter's routed design with DCS cells added (test/fixtures/gowin-pack/designs-gw5a.mjs GW5A_DCS, dcsNetlist;
// apicula-0.32-gw5a-25a.json primitives): each of the four places gowin_pack packs, with four modes, and the four together; the
// other four refused as gowin_pack fails on them. On the GW5A, no DHCEN (no cell of its own) and no DQCE (nextpnr routes none):
// refused by name.
// (the pins a design uses have their own fuses alone, #11466: its .fs is Apicula 0.32's once an unused pin's are put back, asApicula032)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { loadChipdb } from '../packages/silinx-fpga/src/fpga/gowin/chipdb.js';
import { gowinPack } from '../packages/silinx-fpga/src/fpga/gowin/pack.js';
import { installedPackageFile } from '../packages/silinx-fpga/src/nextpnr-gowin-node.js';
import { apyculaDatabase } from '../packages/silinx-fpga/src/fpga/gowin/gowin-files.js';
import { gowinResourcePart } from '../packages/silinx-fpga/src/nextpnr-gowin-io.js';
import { GW5A_DCS, GW5A_DCS_REFUSED, dcsNetlist } from './fixtures/gowin-pack/designs-gw5a.mjs';
import { asApicula032 } from './gowin-fs-lib.mjs';

const REF = JSON.parse(fs.readFileSync(new URL('./fixtures/gowin-pack/apicula-0.32-gw5a-25a.json', import.meta.url), 'utf8')).primitives;
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const counter = () => JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./fixtures/gowin-pack/count-gw5a-25a.routed.json.gz', import.meta.url))));
// (the database decoded for each pack: gowin_pack changes it)
const database = async () => loadChipdb(await apyculaDatabase(i => installedPackageFile('@yowasp/nextpnr-himbaechel-gowin', gowinResourcePart(i)), 'GW5A-25A'));
const OPTS = { sspi: true, cpu: true, ready: true, done: true };

test('the DCS on the GW5A-25A: each of the four places gowin_pack packs and the four together, Apicula\'s .fs byte for byte', async () => {
  const seen = new Set();
  for (const [name, specs] of Object.entries(GW5A_DCS)) {
    const json = dcsNetlist(counter(), specs), text = JSON.stringify(json);
    assert.equal(sha(text), REF[name].routed, name);
    const fsText = gowinPack(JSON.parse(text), await database(), 'GW5A-25A', OPTS);
    assert.equal(fsText.length, REF[name].fsBytes, name);
    assert.equal(sha(await asApicula032(fsText, text)), REF[name].fs, `${name}: the .fs is not Apicula's`);
    seen.add(sha(fsText));
  }
  // (each mode and place its own bits, none the counter's alone)
  seen.add(sha(gowinPack(counter(), await database(), 'GW5A-25A', OPTS)));
  assert.equal(seen.size, Object.keys(GW5A_DCS).length + 1);
});

test('the DCS on the GW5A-25A: the four places gowin_pack fails on refused, naming the table; the DHCEN and the DQCE refused by name', async () => {
  for (const [place, [table, ttyp]] of Object.entries(GW5A_DCS_REFUSED)) {
    const db = await database();
    assert.throws(() => gowinPack(dcsNetlist(counter(), [`${place}:RISING`]), db, 'GW5A-25A', OPTS), err => err.message === `gowin_pack: no fuse table ${table} for the tile type ${ttyp}`, place);
  }
  for (const type of ['DHCEN', 'DQCE']) {
    const json = counter(), db = await database();
    json.modules.top.cells.extra = { type, parameters: {}, attributes: { NEXTPNR_BEL: `X10Y0/${type}0` }, port_directions: {}, connections: {} };
    assert.throws(() => gowinPack(json, db, 'GW5A-25A', OPTS), err => err.message === `gowin_pack: the primitive ${type} (extra) is not supported on the GW5A-25A yet`, type);
  }
});
