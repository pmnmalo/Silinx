// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A schematic's palette blocks are no parts of the project's modules (#7488, core/circuit-modules.js moduleParts; #7052
// listed them): traffic-circuit's counter block, crossing_cnt (its HDL Silinx's, made for the CNT2 symbol), left out and
// said why; its composition's levels (INC2, HA) none either; the project's own modules as before. With no sources (no
// block known) the modules alone, as #6839's; a project's own module named as a level kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { moduleParts } from '../core/circuit-modules.js';
import { compile } from '../core/compile.js';
import { modulesFromLibrary } from '../core/schdoc-from-hdl.js';
import { drawnSources } from '../core/drawn-sources.js';
import { diskStore } from './chip-equality.mjs';

const ROOT = path.join(import.meta.dirname, '..');
// traffic-circuit's modules and their HDL's texts (its drawings', made in memory: a bench has no HDL file, #8219)
const files = Object.fromEntries((await drawnSources(diskStore(path.join(ROOT, 'examples/traffic-circuit')), 'x')).map((s) => [s.path.replace(/\.\w+\.json$/, '.vhd'), s.text]));
const mods = modulesFromLibrary(compile(Object.entries(files).map(([p, text]) => ({ path: p, lang: 'vhdl', text }))), { sources: files });

test('#7488 a palette block no part of the project\'s modules, nor its composition\'s levels; said why; the project\'s own as before', () => {
  const { defs, skipped } = moduleParts(mods, { sources: files });
  assert.deepEqual(defs.map((d) => [d.type, d.kicad.value]), [['module:crossing', 'crossing'], ['module:lamps', 'lamps'], ['module:traffic', 'traffic']]);
  assert.deepEqual(skipped, [{ module: 'crossing_cnt', reason: 'a palette block of a schematic: its HDL is Silinx\'s, made for its symbol' }]);
  // (no sources: the modules alone, as #6839's; a project's own module named as a level kept)
  assert.deepEqual(moduleParts(mods).defs.map((d) => d.kicad.value), ['crossing', 'crossing_cnt', 'lamps', 'traffic']);
  const own = moduleParts({ ...mods, ha: { name: 'ha', ports: [{ name: 'x', dir: 'in', width: 1 }, { name: 'y', dir: 'out', width: 1 }] } }, { sources: files }).defs;
  assert.deepEqual(own.map((d) => d.kicad.value), ['crossing', 'ha', 'lamps', 'traffic']);
});
