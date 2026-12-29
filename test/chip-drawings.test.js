// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Every package Silinx offers, its chip part's drawing against its list of I/O pins (#11573): a user I/O pin that is not drawn
// has nothing for a wire of the bench to reach; and by its count, the balls or pins its name says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chipPart, packageForm } from '../core/circuit-parts.js';
import { PARTS } from '../core/devices.js';

const CORE = new URL('../core/', import.meta.url), bare = (p) => String(p).toUpperCase().replace(/^PIN_/, '');
const PACKAGES = PARTS.flatMap((p) => Object.keys(p.packages ?? {}).map((pkg) => ({ key: `${p.part}-${pkg}`.toLowerCase(), part: p.part, pkg })));
// each package's I/O pins (core/package-io-*.js), as its tools name them
async function pinLists() {
  const out = new Map();
  for (const f of fs.readdirSync(CORE).filter((x) => /^package-io-.*\.js$/.test(x))) {
    for (const table of Object.values(await import(new URL(f, CORE)))) {
      for (const [k, t] of Object.entries(table)) if (t && Object.hasOwn(t, 'io')) out.set(k, [...new Set([t.io, t.input, t.clock].flatMap((l) => (l ? l.split(' ') : [])).map(bare))]);
    }
  }
  return out;
}

test('#11573 every package\'s I/O pins are pins of its chip\'s drawing, each drawn once', async () => {
  const lists = await pinLists(), wrong = [];
  for (const { key, part, pkg } of PACKAGES) {
    const names = chipPart(part, pkg)?.pins.map((q) => bare(q.name)) ?? [], drawn = new Set(names), io = lists.get(key);
    if (!io) { wrong.push(`${key}: no list of its I/O pins`); continue; }
    if (drawn.size !== names.length) wrong.push(`${key}: a pin drawn twice`);
    const lost = io.filter((p) => !drawn.has(p));
    if (lost.length) wrong.push(`${key}: not drawn: ${lost.join(' ')}`);
  }
  assert.ok(PACKAGES.length > 280, `${PACKAGES.length} packages`);
  assert.deepEqual(wrong, []);
});

// (Xilinx's names of these say another count than their package files': core/package-balls.js, #8123, #8212)
const OTHER_COUNT = { 'xc5vlx20t-ff323': 324, 'xc5vlx30t-ff323': 324, 'xc7a15t-cpg236': 238, 'xc7a35t-cpg236': 238, 'xc7z012s-clg485': 484, 'xc7z015-clg485': 484, 'xc7z030-sbg485': 484 };
test('#11573 every package drawn with as many pins as its name says', () => {
  const other = PACKAGES.map(({ key, part, pkg }) => [key, chipPart(part, pkg)?.pins.length, packageForm(pkg)?.count]).filter(([, drawn, named]) => drawn !== named);
  assert.deepEqual(Object.fromEntries(other.map(([k, drawn]) => [k, drawn])), OTHER_COUNT);
});

test('#11573 the LIFCL-17\'s UWG72 as Lattice\'s pinout file gives it: eight full rows, A to H, of nine balls', () => {
  const d = chipPart('lifcl-17', 'uwg72'), rows = [...'ABCDEFGH'];
  assert.deepEqual(d.pins.map((q) => q.name).sort(), rows.flatMap((r) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((c) => r + c)));
  assert.deepEqual([d.form, d.grid], ['bga', 9]);
});
