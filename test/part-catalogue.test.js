// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The online catalogue of part packages (#6563, core/part-catalogue.js, scripts/part-catalogue.mjs): its index's
// grammar and its refusals, the pinned index and a part's file read only when their bytes are the pinned ones, a
// hostile package in it refused as any import refuses it; its index built from its parts by its CI's script (a part
// that fails, whose tests fail, misnamed, refused). The fixture is the catalogue at its pinned commit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkCatalogue, readCatalogue, cataloguePart, searchCatalogue, catalogueIndexOf, catalogueUrl, CATALOGUE_PIN, PINNED } from '../core/part-catalogue.js';
import { PartError } from '../core/part-check.js';
import { sha256Hex } from '../core/kicad-pcm.js';
import { buildIndex, checkFolder } from '../scripts/part-catalogue.mjs';

const DIR = new URL('./fixtures/part-catalogue/', import.meta.url);
const INDEX = fs.readFileSync(new URL('index.json', DIR), 'utf8');
const PART = (id) => fs.readFileSync(new URL(`parts/${id}.silinx-part.json`, DIR), 'utf8');
const IDS = ['button_led', 'maj3', 'pot_module', 'toggle'];
// a web of the pinned commit's files (the URLs asked for, said)
const web = (files) => { const asked = []; const get = async (url) => { asked.push(url); if (!(url in files)) throw new Error(`no ${url}`); return files[url]; }; return { get, asked }; };
const pinned = () => ({ [catalogueUrl('index.json')]: INDEX, ...Object.fromEntries(IDS.map((id) => [catalogueUrl(`parts/${id}.silinx-part.json`), PART(id)])) });
const refused = (t, reason) => assert.throws(() => checkCatalogue(typeof t === 'string' ? t : JSON.stringify(t)), (e) => e instanceof PartError && e.message === reason, reason);

test('#6563 the fixture is the catalogue at its pinned commit; the pin as pins.yml follows it', async () => {
  assert.equal(await sha256Hex(new TextEncoder().encode(INDEX)), CATALOGUE_PIN.sha256, 'test/fixtures/part-catalogue is the pinned index (node scripts/part-catalogue.mjs --pin moves both)');
  assert.deepEqual(PINNED, [{ kind: 'commit', name: 'The parts catalogue (its index.json)', repo: 'pmnmalo/silinx-parts', commit: CATALOGUE_PIN.commit, branch: 'main',
    update: 'core/part-catalogue.js CATALOGUE_PIN: the new commit and its index.json\'s SHA-256 (node scripts/part-catalogue.mjs --pin <commit>)' }]);
  assert.equal(catalogueUrl('index.json'), `https://raw.githubusercontent.com/pmnmalo/silinx-parts/${CATALOGUE_PIN.commit}/index.json`);
});

test('#6563 the pinned index read, a part fetched and read as any package; searched', async () => {
  const w = web(pinned());
  const cat = await readCatalogue(w.get);
  assert.deepEqual(cat.parts.map((e) => [e.id, e.number, e.behaviour]), [['button_led', 'BTNLED', 'drawn'], ['maj3', 'MAJ3', 'table'], ['pot_module', 'POT10K', 'drawn'], ['toggle', 'TGL1', 'fsm']]);
  const r = await cataloguePart(w.get, cat.parts[1]);
  assert.equal(r.text, PART('maj3'));
  assert.equal(r.part.name, 'Majority of three');
  assert.deepEqual(w.asked, [catalogueUrl('index.json'), catalogueUrl('parts/maj3.silinx-part.json')], 'its pinned commit\'s files only');
  assert.deepEqual(searchCatalogue(cat, 'module').map((e) => e.id), ['button_led', 'pot_module']);
  assert.deepEqual(searchCatalogue(cat, 'pot analog').map((e) => e.id), ['pot_module']);
  assert.deepEqual(searchCatalogue(cat, '').length, 4);
});

test('#6563 bytes that are not the pinned ones refused: the index, a part (its size, its SHA-256), a part unlike its entry', async () => {
  const files = pinned();
  await assert.rejects(readCatalogue(web({ ...files, [catalogueUrl('index.json')]: INDEX.replace('Majority', 'Minority') }).get), /^Error: the catalogue's index's SHA-256 is [0-9a-f]{64}, not the [0-9a-f]{64} it should be: not read$/);
  const cat = await readCatalogue(web(files).get);
  const maj = cat.parts.find((e) => e.id === 'maj3');
  const bad = (t) => cataloguePart(web({ ...files, [catalogueUrl(maj.file)]: t }).get, maj);
  await assert.rejects(bad(PART('maj3') + ' '), { message: `the catalogue's parts/maj3.silinx-part.json is ${maj.bytes + 1} bytes, not the ${maj.bytes} of its index: not read` });
  await assert.rejects(bad(PART('maj3').replace('"MAJ3"', '"MAJ4"')), /^Error: the catalogue's parts\/maj3\.silinx-part\.json's SHA-256 is [0-9a-f]{64}, not the /);
  // (a hostile package whose bytes the index pins: read as any import, refused for what it is)
  const evil = PART('maj3').replace('"footprint"', '"onload": "x", "footprint"');
  const e2 = { ...maj, bytes: new TextEncoder().encode(evil).length, sha256: await sha256Hex(new TextEncoder().encode(evil)) };
  await assert.rejects(cataloguePart(web({ [catalogueUrl(maj.file)]: evil }).get, e2), { message: 'the part has "onload", which a part may not have' });
  // (a package whose bytes are pinned but whose identity is not its entry's)
  const other = PART('maj3').replace('"Majority of three"', '"Majority of 3"');
  const e3 = { ...maj, bytes: new TextEncoder().encode(other).length, sha256: await sha256Hex(new TextEncoder().encode(other)) };
  await assert.rejects(cataloguePart(web({ [catalogueUrl(maj.file)]: other }).get, e3), { message: 'the catalogue\'s parts/maj3.silinx-part.json: its name is not its index\'s' });
});

test('#6563 the index\'s grammar: its refusals, each with its reason', () => {
  const m = JSON.parse(INDEX), e = m.parts[1];
  const I = (parts, over = {}) => ({ ...m, parts, ...over });
  refused('[', 'the catalogue\'s index is not JSON (Unexpected end of JSON input)');
  refused('x'.repeat((1 << 20) + 1), 'the catalogue\'s index is not a text of at most 1 MB');
  refused(I([], { extra: 1 }), 'the catalogue\'s index is not an object of format, version and parts');
  refused(I([], { version: 2 }), 'the catalogue\'s index is not of format "silinx-part-catalogue", version 1');
  refused(I(Array.from({ length: 2001 }, () => e)), 'the catalogue\'s "parts" is not a list of at most 2000 parts');
  refused(I([e, e]), 'the catalogue lists the part maj3 twice');
  refused(I([{ ...e, url: 'https://evil' }]), 'the catalogue\'s part 1 has "url", which an entry may not have');
  refused(I([{ ...e, name: '<b>‮</b>' }]), 'the catalogue\'s part 1: "name" is not a text of 1 to 60 characters on one line');
  refused(I([{ ...e, id: '../x' }]), 'the catalogue\'s part 1: the part\'s "id" is not 2 to 32 lower-case letters, digits and single underscores, starting with a letter');
  refused(I([{ ...e, file: '../../etc/passwd' }]), 'the catalogue\'s part 1\'s "file" is not parts/maj3.silinx-part.json');
  refused(I([{ ...e, behaviour: 'js' }]), 'the catalogue\'s part 1\'s "behaviour" is not one of drawn, table, fsm, hdl');
  refused(I([{ ...e, bytes: 1e9 }]), 'the catalogue\'s part 1\'s "bytes" is not its file\'s size, 1 to 65536');
  refused(I([{ ...e, sha256: 'ABC' }]), 'the catalogue\'s part 1\'s "sha256" is not 64 lower-case hexadecimal digits');
  // a name that is HTML: a text, kept as written
  assert.equal(checkCatalogue(JSON.stringify(I([{ ...e, name: '<img src=x onerror=alert(1)>' }]))).parts[0].name, '<img src=x onerror=alert(1)>');
});

test('#6563 the catalogue\'s CI: its index built from its parts and checked; a part that fails, misnamed, whose tests fail, refused', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-part-catalogue-'));
  try {
    fs.mkdirSync(path.join(dir, 'parts'));
    for (const id of IDS) fs.writeFileSync(path.join(dir, 'parts', `${id}.silinx-part.json`), PART(id));
    assert.deepEqual(await checkFolder(dir), ['index.json: none (node scripts/part-catalogue.mjs <folder> --write)']);
    const built = await buildIndex(dir);
    assert.deepEqual([built.text, built.problems], [INDEX, []], 'the index the parts make: the pinned one');
    fs.writeFileSync(path.join(dir, 'index.json'), built.text);
    assert.deepEqual(await checkFolder(dir), []);
    // a part changed: the index no longer the one its parts make
    fs.writeFileSync(path.join(dir, 'parts', 'maj3.silinx-part.json'), PART('maj3').replace('"1.0"', '"1.1"'));
    assert.deepEqual(await checkFolder(dir), ['index.json: not the one its parts make (node scripts/part-catalogue.mjs <folder> --write)']);
    // the refused: a hostile part, a misnamed one, failing tests, a file that is not a package
    fs.writeFileSync(path.join(dir, 'parts', 'evil.silinx-part.json'), PART('maj3').replace('"footprint"', '"onload": "x", "footprint"'));
    fs.writeFileSync(path.join(dir, 'parts', 'other.silinx-part.json'), PART('toggle'));
    fs.writeFileSync(path.join(dir, 'parts', 'button_led.silinx-part.json'), PART('button_led').replace('"expect": { "OUT": "1" }', '"expect": { "OUT": "0" }'));
    fs.writeFileSync(path.join(dir, 'parts', 'notes.txt'), 'x');
    assert.deepEqual((await buildIndex(dir)).problems, ['parts/notes.txt: not a part package (.silinx-part.json)',
      'parts/button_led.silinx-part.json: its tests fail: step 1: OUT is 1, not 0', 'parts/evil.silinx-part.json: the part has "onload", which a part may not have',
      'parts/other.silinx-part.json: its id is toggle: its file is parts/toggle.silinx-part.json']);
    assert.deepEqual((await catalogueIndexOf({})).index, { format: 'silinx-part-catalogue', version: 1, parts: [] });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
