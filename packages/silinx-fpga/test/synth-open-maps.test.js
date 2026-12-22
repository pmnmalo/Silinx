// The techmap files given to Yosys, a module of their own (src/synth-open-maps.js, #9581): each one's modules, and the files and
// commands of synth-open.js that use them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as maps from '../src/synth-open-maps.js';
import * as synth from '../src/synth-open.js';

const modules = (v) => [...v.matchAll(/^module (\S+)/gm)].map((m) => m[1]);

test('each map: its Verilog modules, every one ended', () => {
  assert.deepEqual(modules(maps.LUT6_MAP), ['\\$lut']);
  assert.deepEqual(modules(maps.SRL_CELLS), ['SRL16E_1']);
  assert.deepEqual(modules(maps.SRL_MAP), ['\\$__XILINX_SHREG_']);
  assert.deepEqual(modules(maps.MUXF_MAP), ['\\$_MUX4_', '\\$_MUX8_', '\\$_MUX16_']);
  for (const m of ['LUT6_MAP', 'SRL_CELLS', 'SRL_MAP', 'MUXF_MAP']) assert.equal((maps[m].match(/^endmodule/gm) ?? []).length, modules(maps[m]).length, m);
});

test('synth-open.js gives the shift registers\' files to Yosys and its commands read the maps by their names', () => {
  const files = synth.yosysFiles('t', 'module t; endmodule');
  assert.equal(files[maps.SRL_MAP_FILE], maps.SRL_MAP);
  assert.equal(files[maps.SRL_CELLS_FILE], maps.SRL_CELLS);
  const muxf = synth.muxfRemapCommands('t', 'spartan3e');
  assert.ok(muxf.includes(maps.MUXCOVER) && muxf.includes(`-map ${maps.MUXF_MAP_FILE}`), muxf);
});

test('synth-open.js still exports what moved', () => {
  for (const n of ['MUXF_MAP_FILE', 'MUXF_MAP', 'LUT6_MAP_FILE', 'LUT6_MAP', 'SRL_MAP_FILE', 'SRL_CELLS_FILE', 'SRL_CELLS']) assert.equal(synth[n], maps[n], n);
});
