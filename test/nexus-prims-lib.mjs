// The Lattice Nexus primitives' tests' helpers (#9212): the cases of test/nexus-prims.test.js and nexus-bram.test.js, and the
// simulations of test/nexus-prims-yosys.test.js and nexus-ram-yosys.test.js.
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { checkCases } from './lattice-prims-lib.mjs';

/** A cell's pins ("A", "DI:18"), inputs and outputs, as the harness's. */
export const pins = (ins, outs) => Object.fromEntries([...ins.map((p) => [p, 'in']), ...outs.map((p) => [p, 'out'])]
  .map(([p, dir]) => { const [name, w] = p.split(':'); return [name, { dir, w: Number(w || 1) }]; }));
/** The cases checked in Verilog and in VHDL. */
export const ck = (cases, label) => checkCases('nexus', cases, label);
/** A value as the Nexus's parameters write it, "0x…". */
export const hex = (v, digits) => `0x${BigInt(v).toString(16).toUpperCase().padStart(digits, '0')}`;

/** A test bench's run: its log, warnings and errors marked; no message of the compiler's (the
 *  simulator's own line of a $finish left out). */
export const run = (srcs, top) => {
  const r = simulate(srcs, top, { until: 1e12 });
  assert.deepEqual([...r.lib.errors, ...r.design.diags].map((d) => `${d.file}:${d.line} ${d.message}`), [], top);
  return r.sim.log.filter((e) => !/^simulation finished \(\$finish\) at /.test(e.text)).map((e) => `${e.kind === 'warning' ? 'WARNING: ' : e.kind === 'error' ? 'ERROR: ' : ''}${e.text}`);
};
