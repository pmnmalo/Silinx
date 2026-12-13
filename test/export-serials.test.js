// A board's USB serial number stays on this computer (#8232, the maintainer's decision D): an exported or shared copy of
// a bench (Export Project's zip, a design's link, a live share) carries its boards' USB vendor and product, never their
// serial numbers; the project's own file keeps the one it had (an older project's, read as a default).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { withoutSerials } from '../core/usb-id.js';
import { encodeDesign, decodeDesign } from '../core/design-link.js';
import { projectDoc, publishProject, putFile, docFile } from '../core/collab-doc.js';
import { readZip } from '../core/zip.js';

const BENCH = {
  version: 1,
  parts: [
    { id: 'fpga', kind: 'fpga', board: 'basys2', x: 0, y: 0, usb: { vid: '1443', pid: '0007', serial: 'SN:210155ABCDEF' } },
    { id: 'uno', kind: 'mcu', board: 'arduino-uno', x: 400, y: 0, usb: { serial: '85036313530351F0E1A1' } },
    { id: 'u1', kind: 'chip', part: '7400', x: 200, y: 200 }
  ],
  wires: []
};
const TEXT = `${JSON.stringify(BENCH, null, 2)}\n`;
const noSerials = (text) => {
  const m = JSON.parse(text);
  assert.deepEqual(m.parts.map(p => p.usb ?? null), [{ vid: '1443', pid: '0007' }, null, null]);
  assert.equal(text.includes('serial'), false);
};

test('withoutSerials: a bench\'s serial numbers out, its vendor and product kept, a part with only a serial its usb gone', () => {
  const out = withoutSerials('bench.circ.json', TEXT);
  noSerials(out);
  assert.ok(out.endsWith('}\n'));
  assert.deepEqual(JSON.parse(out).parts[2], BENCH.parts[2]);
  noSerials(withoutSerials('bench/bench.circ.json', TEXT.trimEnd()));
  assert.equal(withoutSerials('bench/bench.circ.json', TEXT.trimEnd()).endsWith('\n'), false);
});

test('withoutSerials: any other file, a bench with none, a text that is not JSON: as they are', () => {
  assert.equal(withoutSerials('src/top.vhd', '-- "serial"\n'), '-- "serial"\n');
  assert.equal(withoutSerials('notes.json', TEXT), TEXT);
  const none = `${JSON.stringify({ version: 1, parts: [{ id: 'fpga', kind: 'fpga', usb: { vid: '1443' } }] }, null, 2)}\n`;
  assert.equal(withoutSerials('bench.circ.json', none), none);
  const named = `{"parts":[{"id":"serial","kind":"chip"}]}`;   // ("serial" in the text, no usb.serial: byte for byte)
  assert.equal(withoutSerials('bench.circ.json', named), named);
  assert.equal(withoutSerials('bench.circ.json', '{"serial": '), '{"serial": ');
  const bytes = new Uint8Array([1, 2, 3]);
  assert.equal(withoutSerials('bench.circ.json', bytes), bytes);
});

let tmp;
before(async () => { tmp = fs.realpathSync(await scratchEnv('silinx-serials-')); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('Export Project (Silinx\'s zip, and as a copy): its bench with no serial number; the project\'s own file kept', async () => {
  const P = await import('../server/projects.js');
  const { exportProjectZip } = await import('../server/project-zip.js');
  const { NODE_CODEC } = await import('../server/impl-routes.js');
  await P.createProject({ name: 'serials', template: 'gates-fpga' });
  const own = path.join(P.projectDir('serials'), 'bench.circ.json');
  fs.writeFileSync(own, TEXT);
  for (const copy of [false, true]) {
    const { zip } = await exportProjectZip(P, 'serials', 'silinx', { copy });
    const entries = await readZip(zip, NODE_CODEC);
    const bench = entries.find(e => e.path === 'bench.circ.json');
    assert.ok(bench, `the bench exported (copy ${copy})`);
    noSerials(Buffer.from(bench.data).toString('utf8'));
    assert.ok(entries.some(e => e.path === 'silinx.json'));
  }
  assert.equal(fs.readFileSync(own, 'utf8'), TEXT);
});

test('a design\'s link: its bench with no serial number, every other file as it was', async () => {
  const entries = [
    { path: 'silinx.json', data: JSON.stringify({ name: 'serials', files: [] }) },
    { path: 'bench.circ.json', data: TEXT },
    { path: 'src/notes.txt', data: 'serial: SN:210155ABCDEF\n' }
  ];
  const back = await decodeDesign((await encodeDesign(entries)).design);
  const files = Object.fromEntries(back.entries.map(e => [e.path, typeof e.data === 'string' ? e.data : Buffer.from(e.data).toString('utf8')]));
  noSerials(files['bench.circ.json']);
  assert.equal(files['src/notes.txt'], 'serial: SN:210155ABCDEF\n');
});

test('a live share (Share Project…): the published bench and one put later with no serial number', () => {
  const doc = projectDoc();
  publishProject(doc, { project: { name: 'serials', fileTree: ['bench.circ.json'] }, files: { 'bench.circ.json': TEXT }, owner: 'Ana' });
  noSerials(docFile(doc, 'bench.circ.json'));
  putFile(doc, 'bench/bench.circ.json', TEXT);
  noSerials(docFile(doc, 'bench/bench.circ.json'));
});
