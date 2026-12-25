// #10099: a Spartan-3E die measured but not offered (the XC3S1600E): its files are in the repository, where nextpnr's chip
// database is built from, and in nothing published (scripts/not-offered.mjs: the release zip, the browser edition's
// assets; the npm package's own list, test/third-party.test.js); no edition offers the part.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { notOffered } from '../scripts/not-offered.mjs';
import { S3E_DEVICES, S3E_NOT_OFFERED } from '../packages/silinx-fpga/src/index.js';
import { hasBitDatabase, openStatus } from '../server/open-flow.js';

globalThis.SILINX_ASSETS = 'https://example.test/assets/';
// (the interface in Portuguese: i18n.js reads its language as it loads)
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { browserOpenStatus, BROWSER_DEVICES } = await import('../web/js/open-flow-browser.js');

const DATA = 'packages/silinx-fpga';
const files = d => fs.readdirSync(new URL(`../${DATA}/${d}/`, import.meta.url)).filter(f => /\.json(\.gz)?$/.test(f) && !/ \d+\.json/.test(f));

test('the files left out of what is published are the XC3S1600E\'s, all of them and no other', () => {
  const out = ['bitdb', 'devices', 'bitdb/s6', 'bitdb/xc7'].flatMap(d => files(d).map(f => `${DATA}/${d}/${f}`)).filter(notOffered).sort();
  assert.deepEqual(out, ['bitdb/xc3s1600e-bram.json', 'bitdb/xc3s1600e-fg320-pads.json', 'bitdb/xc3s1600e-layout.json',
    'bitdb/xc3s1600e-lut.json', 'bitdb/xc3s1600e-tiles.json', 'devices/xc3s1600efg320-4.json.gz'].map(f => `${DATA}/${f}`));
  // (by its name alone too, as the browser edition's folders are copied; no file of another kind)
  for (const f of ['xc3s1600e-lut.json', 'xc3s1600efg320-4.json.gz']) assert.equal(notOffered(f), true, f);
  for (const f of ['xc3s1200e-lut.json', 's3e-tiles.json', 'xc3s500efg320-4.json.gz', 'xc3s1600e.js', 'docs/xc3s1600e.md', '']) assert.equal(notOffered(f), false, f);
});

test('the release zip and the browser edition\'s assets are made with it', () => {
  const read = f => fs.readFileSync(new URL(`../scripts/${f}`, import.meta.url), 'utf8');
  assert.match(read('package-release.mjs'), /if \(NOT_RELEASED\.test\(rel\) \|\| notOffered\(rel\)\) continue;/);
  for (const d of ['devices', 'bitdb']) assert.match(read('build-standalone.mjs'), new RegExp(`'packages/silinx-fpga/${d}', f => .* && !notOffered\\(f\\)\\]`), d);
});

test('the XC3S1600E: its bitstream format known, and offered by neither edition', () => {
  assert.equal(S3E_DEVICES.xc3s1600e.idcode, 0x01c3a093);
  assert.deepEqual(S3E_NOT_OFFERED, ['xc3s1600e']);
  assert.equal(hasBitDatabase('xc3s1600e', 'fg320'), false);
  assert.equal(hasBitDatabase('xc3s1200e', 'fg320'), true);
  assert.ok(!Object.keys(BROWSER_DEVICES).some(k => k.startsWith('xc3s1600e')));
  const s = browserOpenStatus({ family: 'spartan3e', part: 'xc3s1600e', package: 'fg320', speed: '-4' });
  assert.equal(s.available, false);
  // (#10862: what is missing, nextpnr's chip database; not the bit database nor the device description, which are there)
  assert.match(s.reason, /^nextpnr has no chip database for the xc3s1600e yet \(only for the xc3s100e cp132, .+\)$/);
  assert.doesNotMatch(s.reason, /bit database|device description/);
});

test('#10862 the refusal of the XC3S1600E in Portuguese: in the server\'s words and in the browser edition\'s', async () => {
  const { t, lateDictionaries } = await import('../web/js/i18n.js');
  await lateDictionaries;
  const device = { family: 'spartan3e', part: 'xc3s1600e', package: 'fg320', speed: '-5' };
  assert.equal(t(openStatus(device).reason), 'o nextpnr ainda não tem base de dados do chip xc3s1600e (só dos XC3S100E (CP132), XC3S250E (CP132), XC3S500E (FG320), XC3S1200E (FG320))');
  assert.match(t(browserOpenStatus(device).reason), /^o nextpnr ainda não tem base de dados do chip xc3s1600e \(só dos xc3s100e cp132, .+\)$/);
  assert.match(t(`the Silinx toolchain cannot implement this design: ${openStatus(device).reason}.`), /^a Toolchain Silinx não pode implementar este projeto: o nextpnr ainda não tem base de dados do chip xc3s1600e /);
});
