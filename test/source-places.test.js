// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// New Source's Location as a list of the project's places (#7592, core/source-places.js): the bench's root src/ and sim/,
// each device's folder and the folders it holds, the Library's lib/; the kind's folder first in each, each folder once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourcePlaces, placeOf } from '../core/source-places.js';

const TREE = ['bench.circ.json', 'src/glue.vhd', 'basys2/src/top.vhd', 'basys2/src/rtl/alu.vhd', 'basys2/sim/tb_top.vhd', 'basys2/constraints/top.ucf',
  'F2/src/x.v', 'lib/bool.bool.json', 'lib/sim/tb_bool.vhd', 'labs/l1.lab.json', 'build/top.bit', '.git/HEAD', 'basys2/.hidden/x'];
const PLACES = (dir) => [
  { id: 'bench', label: 'Bench', base: '', location: dir === 'sim' ? 'sim' : 'src' },
  { id: 'basys2', label: 'basys2', base: 'basys2', location: dir === 'src' ? 'basys2/src' : `basys2/${dir}` },
  { id: 'F2', label: 'F2', base: 'F2', location: dir === 'src' ? 'F2/src' : `F2/${dir}` },
  { id: 'lib', label: 'Library', base: 'lib', location: dir === 'sim' ? 'lib/sim' : 'lib' },
];
const values = (l) => l.map((o) => `${o.label}:${o.value}`);

test('#7592 sourcePlaces: each place\'s kind folder first, its folder and those it holds; the bench\'s src/ and sim/ only; no build/ nor hidden', () => {
  assert.deepEqual(values(sourcePlaces(PLACES('src'), TREE)), [
    'Bench:src',
    'basys2:basys2/src', 'basys2:basys2', 'basys2:basys2/constraints', 'basys2:basys2/sim', 'basys2:basys2/src/rtl',
    'F2:F2/src', 'F2:F2',
    'Library:lib', 'Library:lib/sim']);
  // (a test bench's: sim first in each; the bench's sim made yet)
  assert.deepEqual(values(sourcePlaces(PLACES('sim'), TREE)).filter((v) => /^(Bench|basys2):/.test(v)).slice(0, 4), ['Bench:sim', 'Bench:src', 'basys2:basys2/sim', 'basys2:basys2']);
  // (an empty project: the kinds' folders and the places' own)
  assert.deepEqual(values(sourcePlaces(PLACES('src'), [])), ['Bench:src', 'basys2:basys2/src', 'basys2:basys2', 'F2:F2/src', 'F2:F2', 'Library:lib']);
  // (each folder once, in any case)
  assert.deepEqual(values(sourcePlaces([{ id: 'a', label: 'A', base: 'A', location: 'A/src' }, { id: 'b', label: 'B', base: 'a', location: 'a/src' }], [])), ['A:A/src', 'A:A']);
});

test('#7592 placeOf: a folder\'s place, the deepest; the root\'s src/ sim/ labs/ the bench\'s; none', () => {
  const p = PLACES('src');
  assert.deepEqual(['basys2/src/rtl', 'basys2', 'F2/src', 'lib/sim', 'src', 'sim', 'other'].map((f) => placeOf(p, f)?.id ?? null), ['basys2', 'basys2', 'F2', 'lib', 'bench', 'bench', null]);
});
