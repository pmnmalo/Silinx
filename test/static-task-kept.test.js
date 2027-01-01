// A static Verilog task's own variable keeps its value from one call to the next (IEEE 1364-2005, 10.2.3; #11907): one that a call may read before
// it assigns it is one latch, or one register, for all the calls of a block. Through Yosys to the netlist, against the simulator, with the exact warnings;
// and the same circuit as with the variable declared in the module.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toVerilog } from '../core/synth-verilog.js';
import { ownStatics } from '../packages/silinx-hdl/src/synth-static.js';
import { designOf } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';

const module = (decls, body) => `module t (input clk, a, b, d, e, output reg y, z);\n${decls}\n${body}\nendmodule\n`;
const source = text => [{ path: 't.sv', lang: 'verilog', text }];
const latch = w => /Latch inferred for signal `\\t\.\\(.+?)' from/.exec(w)?.[1].trim() ?? w.trim();
const run = text => diffSynth({ name: 't', sources: source(text), top: 't', sim: { cycles: 300, ...(/posedge/.test(text) && { clock: 'clk' }) }, seed: 1 });
const ALL = 'always @(a, b, d, e)', HOLDS = 'task p; reg q; begin if (a) q = d; y = q; end endtask';
const GIVEN = 'task p; input g, x; output r; reg q; begin r = q; if (g) q = x; end endtask';

// name: [the text, its latches (LDCE), its registers (FDRE), its warnings]
const FORMS = {
  'read after a path that leaves it': [module(HOLDS, `${ALL} begin p; z = b; end`), 1, 0, ['p0_v0']],
  'through a variable of the module': [module('reg v; task p; reg q; begin if (a) q = d; v = q; end endtask', `${ALL} begin p; y = v; z = ~v; end`), 1, 0, ['p0_v0']],
  'a vector, a bit on each path': [module('task p; reg [1:0] q; begin if (a) q[0] = d; if (b) q[1] = e; y = q[0]; z = ^q; end endtask', `${ALL} p;`), 2, 0, ['p0_v0 [0]', 'p0_v0 [1]']],
  'assigned in a loop': [module('task p; reg q; integer i; begin for (i = 0; i < 2; i = i + 1) if (i == 0 ? a : b) q = i ? d : e; y = q; end endtask', `${ALL} begin p; z = b; end`), 1, 0, ['p0_v0']],
  'before a return': [module('task p; reg q; begin if (a) q = d; if (b) return; y = q; end endtask', `${ALL} begin y = 0; p; z = b; end`), 1, 0, ['p0_v0']],
  'in a task that a task calls': [module(`${HOLDS.replace('task p', 'task r')} task p; begin r; z = y ^ b; end endtask`, `${ALL} p;`), 1, 0, ['p0_v0']],
  'in a task that an automatic one calls': [module(`${HOLDS.replace('task p', 'task r')} task automatic p; reg s; begin s = e; r; z = y ^ s; end endtask`, `${ALL} p;`), 1, 0, ['p0_v0']],
  'in a clocked block': [module(HOLDS, 'always @(posedge clk) begin p; z <= b; end'), 0, 2, []],
  'in a clocked block, by two calls: one register': [module(GIVEN, 'always @(posedge clk) begin p(a, d, y); p(b, e, z); end'), 0, 3, []],
  'an automatic task\'s, given each time': [module('task automatic p; reg q; begin q = 0; if (a) q = d; y = q; end endtask', `${ALL} begin p; z = b; end`), 0, 0, []],
  'given on every path: none kept': [module('task p; reg q; begin if (a) q = d; else q = e; y = q; end endtask', `${ALL} begin p; z = b; end`), 0, 0, []],
  'given on every path, by two blocks': [module('task p; input g, x; output r; reg q; begin q = g & x; r = q; end endtask', `${ALL} p(a, d, y);\n${ALL} p(b, e, z);`), 0, 0, []],
};
for (const [name, [text, latches, registers, warnings]] of Object.entries(FORMS)) {
  test(`#11907 a static task's own variable ${name}: the circuit is the simulation's`, { timeout: 120000 }, async () => {
    const r = await run(text);
    assert.deepEqual([r.status, r.reason ?? null, r.cells.LDCE ?? 0, r.cells.FDRE ?? 0, r.warnings.map(latch).sort()], ['pass', null, latches, registers, warnings]);
  });
}

test('#11907 two calls share the variable, as when it is the module\'s: the same circuit', { timeout: 120000 }, async () => {
  const text = inside => module(`${inside ? '' : 'reg q;'} task p; input g; ${inside ? 'reg q;' : ''} begin if (g) q = d; y = q; end endtask`, `${ALL} begin z = e; p(a); if (b) p(e); end`);
  const [own, module_] = [await run(text(true)), await run(text(false))];
  assert.deepEqual([own.status, own.cells], ['pass', module_.cells]);
  assert.equal(own.cells.LDCE, 1);
  assert.equal(own.warnings.length, module_.warnings.length);
});

const TWO = module('task p; input g, x; output r; reg q; begin if (g) q = x; r = q; end endtask', `${ALL} p(a, d, y);\n${ALL} p(b, e, z);`);
const SAID = "task p: its variable 'q' keeps its value from one call to the next, and more than one always block calls it: in the circuit each block has its own (line 2)";
test('#11907 a task that two blocks call: each has its own variable, said once', () => {
  const { text, warnings } = toVerilog(designOf(source(TWO), 't'));
  assert.deepEqual(warnings, [SAID]);
  assert.equal(text.match(/: the value p\d_v0 keeps/g).length, 2);
});

test('#11907 the processes with no such variable are left as they are', () => {
  for (const name of ['an automatic task\'s, given each time', 'given on every path: none kept']) {
    const { procs } = designOf(source(FORMS[name][0]), 't');
    ownStatics(procs, () => assert.fail('shared')).forEach((p, k) => assert.equal(p, procs[k]));
  }
});
