// A design's instances (#10643): modules or entities that each hold two of the next double them at each level. They are
// counted (packages/silinx-hdl/src/instance-count.js): at the limit, which grows with the instances the source writes, the
// design is accepted with no message, one past it refused with one error, in VHDL and in Verilog, in Portuguese too; a flat
// netlist of more cells than FREE_INSTANCES, each holding instances of its own, is no such design.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { FREE_INSTANCES, PER_WRITTEN, instancesMessage } from '../packages/silinx-hdl/src/instance-count.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { hdlText } = await import('../web/js/i18n-hdl.js');

/** What the compilation and t's elaboration say, `severity: file:line: message`, warnings and all. */
function said(srcs) {
  const lib = compile(srcs), d = elaborate(lib, 't');
  return [...lib.errors, ...d.diags].map((e) => `${e.severity}: ${e.file}:${e.line}: ${e.message}`);
}

// `levels` modules of two instances of the next, 2**levels - 1 instances, and a generate's `loop` instances of a leaf
const vlog = (levels, loop) => [{ path: 't.v', text: [...Array.from({ length: levels }, (_, i) =>
  `module ${i ? `m${i}` : 't'};${i < levels - 1 ? ` m${i + 1} a(); m${i + 1} b();` : ''}${i ? '' : ` genvar i; generate for (i = 0; i < ${loop}; i = i + 1) begin : g leaf l(); end endgenerate`} endmodule`), 'module leaf; endmodule', ''].join('\n') }];
const vhdl = (levels, loop) => [{ path: 't.vhd', text: ['entity leaf is end; architecture a of leaf is begin end;', ...Array.from({ length: levels }, (_, i) => {
  const kids = (i < levels - 1 ? ` a: entity work.m${i + 1}; b: entity work.m${i + 1};` : '') + (i ? '' : ` g: for i in 0 to ${loop - 1} generate l: entity work.leaf; end generate;`);
  return `entity ${i ? `m${i}` : 't'} is end; architecture a of ${i ? `m${i}` : 't'} is begin${kids} end;`;
}).reverse(), ''].join('\n') }];

for (const [lang, design] of [['Verilog', vlog], ['VHDL', vhdl]]) {
  test(`the instances, ${lang}: at the limit none said, one more refused, and 40 levels of two`, () => {
    // (17 levels: 2**17 - 1 instances, 32 written, and the generate's one)
    const most = FREE_INSTANCES + PER_WRITTEN * 33, loop = most - (2 ** 17 - 1);
    assert.deepEqual(said(design(17, loop)), []);
    const past = said(design(17, loop + 1));
    assert.equal(past.length, 1, past.join('\n'));
    assert.match(past[0], /^error: t\.(v|vhd):\d+: /);
    assert.ok(past[0].includes(instancesMessage(most, 't.g')), past[0]);
    const deep = said(design(40, 1));
    assert.equal(deep.length, 1, deep.slice(0, 3).join('\n'));
    assert.match(deep[0], /more than 13\d{4} instances in the design's hierarchy, at t\./);
  });
}

test('a flat netlist of more cells than a hierarchy may have, each cell of two instances: no message', () => {
  const n = FREE_INSTANCES + 1000;
  const text = `module leaf; endmodule\nmodule cell2; leaf a(); leaf b(); endmodule\nmodule t;\n${Array.from({ length: n }, (_, i) => `cell2 u${i}();`).join('\n')}\nendmodule\n`;
  assert.deepEqual(said([{ path: 't.v', text }]), []);
});

test('in Portuguese', () => {
  assert.equal(hdlText(instancesMessage(131600, 't.a.b')), 'mais de 131600 instâncias na hierarquia do projeto, em t.a.b');
});
