// The primitives' libraries loaded on first use (#7107, core/unisim-lazy.js): its primitiveSources says it is not loaded until
// loadPrimitives() is done, then gives core/unisim.js's own, to every copy of the module (a bundle may hold two); the UNISIM primitives' names apart (core/unisim-names.js, the
// Design pane's isUnisimPrimitive) are the models' own entities, UNISIM_VHDL's, every one; none of the libraries at start-up
// (test/boot-size.test.js: what app.js's static closure holds).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { primitiveSources, loadPrimitives, primitivesLoaded } from '../core/unisim-lazy.js';
import { UNISIM_NAMES, isUnisimPrimitive } from '../core/unisim-names.js';
import { bootSize } from '../scripts/boot-size.mjs';

const BENCH = [{ path: 'top.vhd', lang: 'vhdl', text: 'library UNISIM;\nuse UNISIM.VCOMPONENTS.ALL;\nentity top is end top;\narchitecture a of top is begin end a;\n' }];

test('primitiveSources before the libraries are loaded: said; after: core/unisim.js\'s own', async () => {
  assert.throws(() => primitiveSources(BENCH), /^Error: the primitives' libraries are not loaded yet: await loadPrimitives\(\) before primitiveSources$/);
  assert.equal(primitivesLoaded(), false);
  const lib = await loadPrimitives();
  assert.equal(primitivesLoaded(), true);
  assert.equal(await loadPrimitives(), lib);   // (once)
  assert.deepEqual(primitiveSources(BENCH).map((s) => s.path), ['<silinx>/unisim.vhd']);
  assert.deepEqual(primitiveSources(BENCH), lib.primitiveSources(BENCH));
  assert.deepEqual(primitiveSources([{ path: 'a.v', lang: 'verilog', text: 'module a; DFFE r (.D(1\'b0), .CLK(1\'b0), .CE(1\'b1), .Q()); endmodule\n' }]).map((s) => s.path), ['<silinx>/gowin.vhd']);
});

test('two copies of the module in one page (two paths to it, a bundle\'s symbolic link): one load, both see it', async () => {
  // (a second instance of the module: another URL; the first one loaded above)
  const other = await import(`../core/unisim-lazy.js?copy=${Date.now()}`);
  assert.notEqual(other.primitiveSources, primitiveSources);
  assert.deepEqual(other.primitiveSources(BENCH).map((s) => s.path), ['<silinx>/unisim.vhd']);
  assert.equal(await other.loadPrimitives(), await loadPrimitives());
});

test('the UNISIM primitives\' names apart: UNISIM_VHDL\'s entities, every one, and none else', async () => {
  const { UNISIM_VHDL } = await loadPrimitives();
  const entities = new Set([...UNISIM_VHDL.matchAll(/^entity\s+(\w+)\s+is\b/gim)].map((m) => m[1].toUpperCase()));
  assert.deepEqual([...UNISIM_NAMES].sort(), [...entities].sort());
  assert.equal(UNISIM_NAMES.size, 171);
  assert.deepEqual(['bufg', 'DCM_SP', 'RAMB16_S9', 'counter', '', null].map(isUnisimPrimitive), [true, true, true, false, false, false]);
});

test('none of the primitives\' libraries in app.js\'s static closure: the names and the loader only', async () => {
  const { graph } = await bootSize();
  const closure = [...graph.keys()];
  assert.deepEqual(closure.filter((f) => /silinx-hdl\/src\/(unisim(-xc7|-s6|-ps7|-jtag)?|gowin-prims|ecp5-prims|ice40-prims|gatemate-prims|nexus-(prims|bram|dsp)|lattice-libs)\.js$/.test(f)), []);
  assert.ok(closure.includes('core/unisim-lazy.js') && closure.includes('core/unisim-names.js'));
});
