// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A schematic's palette blocks as the circuits' parts (#7052, core/circuit-modules.js): traffic-circuit's counter block,
// crossing_cnt, named by its symbol (CNT2), what is placed its module; its composition's levels below it, INC2 and HA,
// parts of their own, their HDL generated from the composition, written into a circuit's HDL renamed for it
// (<circuit>_ha), compiled and elaborated in VHDL and in Verilog; Try it runs them (a half adder's and a 2-bit
// incrementer's truth tables); Check Circuit with no warnings; a project's own module of a level's name kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { moduleParts } from '../core/circuit-modules.js';
import { setModuleParts, partDef } from '../core/circuit-parts.js';
import { levelRunner, liveModel } from '../core/circuit-live-model.js';
import { chipCircuit } from '../core/chip-bench.js';
import { normalizeCircuit } from '../core/circuit.js';
import { generateCircuit } from '../core/circuit-hdl.js';
import { checkCircuit } from '../core/circuit-check.js';
import { compile, elaborate } from '../core/compile.js';
import { modulesFromLibrary } from '../core/schdoc-from-hdl.js';

const ROOT = path.join(import.meta.dirname, '..');
// traffic-circuit's modules and their HDL's texts
const files = Object.fromEntries(['src/crossing.vhd', 'src/traffic.vhd', 'src/lamps.vhd'].map((f) => [f, fs.readFileSync(path.join(ROOT, 'examples/traffic-circuit', f), 'utf8')]));
const mods = modulesFromLibrary(compile(Object.entries(files).map(([p, text]) => ({ path: p, lang: 'vhdl', text }))), { sources: files });
// a circuit of the part `type` on its own, its ports on switches and LEDs (core/chip-bench.js chipCircuit), named `name`
function circuitOf(type, name) {
  const d = partDef(type);
  const ports = [...new Map(d.pins.map((q) => [q.port, q])).values()].map((q) => {
    const w = d.pins.filter((x) => x.port === q.port).length;
    return { name: q.port, dir: q.dir, width: w, ...(w > 1 ? { msb: w - 1, lsb: 0 } : {}) };
  });
  const locs = Object.fromEntries(d.pins.map((q) => [q.bit == null ? q.port : `${q.port}<${q.bit}>`, q.name]));
  const r = chipCircuit({ id: 'U1', type, x: 0, y: 0 }, ports, locs);
  assert.deepEqual(r.unwired, [], type);
  return normalizeCircuit({ name, lang: 'vhdl', parts: r.parts, wires: r.wires });
}

test('#7052 a palette block named by its symbol, its levels parts of their own; with no sources as before', () => {
  const { defs } = moduleParts(mods, { sources: files });
  assert.deepEqual(defs.map((d) => [d.type, d.kicad.value]), [['module:crossing', 'crossing'], ['module:crossing_cnt', 'CNT2'], ['module:lamps', 'lamps'],
    ['module:traffic', 'traffic'], ['module:inc2', 'INC2'], ['module:ha', 'HA']]);
  const cnt = defs.find((d) => d.type === 'module:crossing_cnt');
  assert.deepEqual([cnt.module, cnt.title, cnt.palette, cnt.hdls], ['crossing_cnt', 'CNT2', { symbol: 'CNT2', module: 'crossing_cnt' }, undefined]);
  const inc = defs.find((d) => d.type === 'module:inc2');
  assert.deepEqual([inc.module, inc.level, inc.hdls.map((h) => h.name)], ['INC2', 'CNT2', ['HA', 'INC2']]);
  assert.match(inc.hdls[1].vhdl, /entity INC2 is/);
  assert.match(inc.hdls[1].verilog, /module INC2/);
  // (no sources: the modules alone, as #6839's; a project's module named as a level kept, the level left out)
  assert.deepEqual(moduleParts(mods).defs.map((d) => d.kicad.value), ['crossing', 'crossing_cnt', 'lamps', 'traffic']);
  const own = moduleParts({ ...mods, ha: { name: 'ha', ports: [{ name: 'x', dir: 'in', width: 1 }, { name: 'y', dir: 'out', width: 1 }] } }, { sources: files }).defs;
  assert.deepEqual(own.filter((d) => d.type === 'module:ha').map((d) => [d.module, d.level ?? null]), [['ha', null]]);
});

test('#7052 a level run live: the half adder\'s and the 2-bit incrementer\'s truth tables, its ports in any case', () => {
  const { defs } = moduleParts(mods, { sources: files });
  const ha = levelRunner(defs.find((d) => d.type === 'module:ha')).make();
  assert.deepEqual([[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, c]) => ha.run({ A: String(a), CI: String(c) })), [{ s: '0', co: '0' }, { s: '1', co: '0' }, { s: '1', co: '0' }, { s: '0', co: '1' }]);
  const inc = levelRunner(defs.find((d) => d.type === 'module:inc2')).make();
  assert.deepEqual(inc.run({ 'A[1]': '1', 'A[0]': '1', CI: '1' }), { 's[1]': '0', 's[0]': '0', co: '1' });
  assert.deepEqual(inc.run({ 'A[1]': '1', 'A[0]': '0', CI: '1' }), { 's[1]': '1', 's[0]': '1', co: '0' });
  // (a module's ports named in upper case run as in lower case: the live model's, #7052)
  const lib = compile([{ path: 'u.vhd', text: 'library ieee; use ieee.std_logic_1164.all;\nentity u is port (A : in std_logic; Y : out std_logic); end u;\narchitecture rtl of u is begin Y <= not A; end rtl;\n' }]);
  assert.deepEqual(liveModel(lib, 'u').run({ A: '1' }), { y: '0' });
});

test('#7052 a circuit of a level: its HDL holds the level\'s, renamed for it, compiled and elaborated in VHDL and Verilog; checked with no warnings', () => {
  setModuleParts(moduleParts(mods, { sources: files }).defs);
  for (const [type, name, entities] of [['module:ha', 'hat', ['hat_ha', 'hat']], ['module:inc2', 'inct', ['inct_ha', 'inct_inc2', 'inct']]]) {
    const m = circuitOf(type, name);
    assert.deepEqual(checkCircuit(m).map((d) => d.message), [], name);
    for (const lang of ['vhdl', 'verilog']) {
      const text = generateCircuit(m, lang).code;
      assert.match(text, new RegExp(`${name}_ha`), `${name} ${lang}`);
      assert.doesNotMatch(text, /^(entity HA is|module HA\b)/m, `${name} ${lang}: renamed`);
      const lib = compile([{ path: `${name}.${lang === 'vhdl' ? 'vhd' : 'v'}`, lang, text }]);
      assert.deepEqual([...lib.modules.keys()].sort(), [...entities].sort(), `${name} ${lang}`);
      const d = elaborate(lib, name);
      assert.deepEqual((d.diags || []).filter((x) => (x.severity || 'error') === 'error').map((x) => x.message), [], `${name} ${lang}`);
    }
  }
});
