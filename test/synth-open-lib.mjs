// The open synthesis's tests' helpers (#6991: shared by test/synth-open.test.js and test/synth-open-memories.test.js, each
// file within a test file's 15 minutes).
import { compile, elaborate } from '../core/compile.js';
import { synthesizeOpen as synthesizeOpenAll } from '../core/synth-front.js';

// Normal's own synthesis (its mappings on these small designs), not a small design's as at High (SMALL_RULE, #652: its
// own test in open-flow-core.test.js)
export const synthesizeOpen = (d, o = {}) => synthesizeOpenAll(d, { smallRule: { maxLuts: -1 }, ...o });
// a VHDL design elaborated
export const design = (text, top) => elaborate(compile([{ path: 'd.vhd', lang: 'vhdl', text }]), top);
// a netlist's cell: its ports' directions and connections
export const cell = (type, ins, outs) => ({ type, port_directions: { ...Object.fromEntries(Object.keys(ins).map(p => [p, 'input'])), ...Object.fromEntries(Object.keys(outs).map(p => [p, 'output'])) },
  connections: { ...Object.fromEntries(Object.entries(ins).map(([p, b]) => [p, [b]])), ...Object.fromEntries(Object.entries(outs).map(([p, b]) => [p, [b]])) } });
