// The Pico's firmware published with the browser edition's site (#8581, core/rp2040-firmware.js): its folder's name, a new
// release's a new one (its tags'); the NOTICE.txt beside the files, each file with where it comes from and its licence, the
// bootrom's mufplib's source, the licences' texts after; the sections of THIRD-PARTY-NOTICES.md it takes them from are there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { RP2040_FILES, RP2350_FILES, RP2040_FIRMWARE_RELEASE, RP2040_NOTICE_SECTIONS, MICROPYTHON_PICO_RELEASE, PINNED, rp2040Notice } from '../core/rp2040-firmware.js';

test('#8581 the site\'s folder of the Pico\'s firmware: named by the releases pinned', () => {
  assert.equal(RP2040_FIRMWARE_RELEASE, 'micropython-v1.29.0-circuitpython-11.0.1');
  const tags = PINNED.filter((p) => p.kind === 'tag').map((p) => p.tag);
  assert.deepEqual(tags, ['v1.29.0', '11.0.1']);
  // (each firmware's file named by its release: a new release, a new file and a new folder)
  for (const f of [...RP2040_FILES, ...RP2350_FILES].filter((x) => x.runtime)) assert.ok(f.file.includes(f.runtime === 'micropython' ? tags[0] : tags[1]), f.file);
  assert.match(RP2040_FIRMWARE_RELEASE, /^[\w.-]+$/, 'a path segment');
});

test('#8581 the NOTICE.txt beside the files: each one, its address and licence, mufplib\'s source, the licences\' texts', () => {
  const text = rp2040Notice(undefined, '## LICENCES\n');
  const lines = text.split('\n');
  for (const f of [...RP2040_FILES, ...RP2350_FILES]) {
    const i = lines.findIndex((l) => l.startsWith(`${f.file}: ${f.what}, from ${f.url}`));
    assert.ok(i >= 0, f.file);
    assert.equal(lines[i + 1], `  Licence: ${f.licence}.`);
  }
  assert.ok(lines.includes('rp2040-bootrom-b1.bin: the RP2040\'s bootrom, revision B1 (Raspberry Pi\'s pico-bootrom), from https://raw.githubusercontent.com/wokwi/rp2040js/f9becba867f6d7afbf99551270cc9a2e841742eb/demo/bootrom.ts (its 32-bit words as bytes, little-endian).'));
  assert.ok(text.includes('https://github.com/raspberrypi/pico-bootrom-rp2040/tree/b1/bootrom (mufplib.S, mufplib-double.S).'));
  assert.ok(text.endsWith('\n## LICENCES\n'));
  // (no licences given: the list alone; a file list of one)
  const one = rp2040Notice([RP2040_FILES[0]]);
  assert.equal(one.split('\n').filter((l) => / from https:/.test(l)).length, 1);
  assert.ok(one.endsWith('(mufplib.S, mufplib-double.S).\n\n'), JSON.stringify(one.slice(-60)));
  // (the sections the build takes the licences from, THIRD-PARTY-NOTICES.md's)
  const notices = fs.readFileSync(new URL('../THIRD-PARTY-NOTICES.md', import.meta.url), 'utf8');
  for (const k of RP2040_NOTICE_SECTIONS) assert.match(notices, new RegExp(`^## ${k.replace(/\./g, '\\.')} `, 'm'), k);
});

test('#11271 MicroPython\'s files come from Silinx\'s own release, never from micropython.org, whose page is named as their origin', () => {
  assert.equal(MICROPYTHON_PICO_RELEASE, 'micropython-pico-v1.29.0');
  const mp = [...RP2040_FILES, ...RP2350_FILES].filter((f) => f.runtime === 'micropython');
  assert.deepEqual(mp.map((f) => [f.url, f.origin]), [
    ['https://github.com/pmnmalo/Silinx/releases/download/micropython-pico-v1.29.0/RPI_PICO-20260824-v1.29.0.uf2', 'https://micropython.org/download/RPI_PICO/'],
    ['https://github.com/pmnmalo/Silinx/releases/download/micropython-pico-v1.29.0/RPI_PICO2-20260824-v1.29.0.uf2', 'https://micropython.org/download/RPI_PICO2/']]);
  // (what Pins downloads each month: none of that site's either)
  assert.deepEqual(PINNED.filter((p) => /micropython\.org/.test(p.url ?? '')), []);
  // (the site's NOTICE.txt says both; a file from its author's own address has no origin to say)
  const text = rp2040Notice();
  for (const f of mp) assert.ok(text.includes(`${f.file}: ${f.what}, from ${f.url}, a copy of its author's (${f.origin}).\n`), f.file);
  assert.equal(text.split('a copy of its author\'s').length - 1, mp.length);
});
