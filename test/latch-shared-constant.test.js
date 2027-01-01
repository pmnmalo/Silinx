// A value that a latch and another output read keeps its constants for the other (#11855): Yosys's proc_dlatch took a constant among the
// multiplexers of a latch's data for the latch's set or reset, and took it away from what else reads them: v = a; if (!c) v = 1;
// if (c) z = v; w = v; had w = a. Each form through Yosys to the netlist, against the simulator, with its exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toVerilog } from '../core/synth-verilog.js';
import { designOf } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';

const sv = (decl, body, { head = 'always @*', ports = 'output logic w, z' } = {}) => ({ path: 't.sv', lang: 'verilog', text: `module t (input a, b, c, r, input [3:0] d, ${ports});
  ${decl}
  ${head} begin ${body} end
endmodule
` });
const vhdl = (decl, body) => ({ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity t is port (a, b, c : in std_logic; w, z : out std_logic); end;
architecture x of t is ${decl} begin ${body} end;
` });
const V = 'logic v;', ONE = 'v = a; if (!c) v = 1;';
const FORMS = {
  'a constant where the latch is closed': [sv(V, `${ONE} if (c) z = v; w = v;`), ['z']],
  'a default of 0 at the top': [sv(V, 'v = 0; if (c) v = a; if (c) z = v; w = v;'), ['z']],
  'on some of the paths where the latch is open': [sv(V, 'v = a; if (b) v = 1; if (c) z = v; w = v;'), ['z']],
  'always_comb': [sv(V, `${ONE} if (c) z = v; w = v;`, { head: 'always_comb' }), ['z']],
  'a vector': [sv('logic [3:0] v;', "v = d; if (!c) v = 4'b1010; if (c) z = v; w = v;", { ports: 'output logic [3:0] w, z' }), ['z']],
  'a bit of a vector': [sv(V, `${ONE} z[1] = b; if (c) z[0] = v; w = v;`, { ports: 'output logic w, output logic [1:0] z' }), ['z [0]']],
  'a value that names the latch': [sv(V, `${ONE} z = c ? v : (b ? a : z); w = v;`), ['z']],
  'a value that names a bit of it': [sv('logic v; logic [1:0] q; assign z = ^q;', `${ONE} q = c ? {v, b} : {q[1], a}; w = v;`), ['q [1]']],
  'the other output itself': [sv('', 'w = c ? a : 1; if (c) z = w;'), ['z']],
  'a multiplexer outside the block': [sv('logic k; assign k = c ? a : 1;', 'if (c) z = k; w = k;'), ['z']],
  'a task that gives the latch': [sv(`${V} task automatic q(output o); o = v; endtask`, `${ONE} if (c) q(z); w = v;`), ['z']],
  'a task\'s inout, wider than the latch': [sv(`${V} task automatic q(inout [3:0] p, input i); if (c) p = {3'b0, i}; endtask`, `${ONE} q(z, v); w = v;`), ['z']],
  'a variable that carries the latch': [sv(`${V} logic [1:0] o;`, `${ONE} o = {1'b0, z}; if (c) o = {1'b0, v}; z = o[0]; w = v;`), ['z']],
  'two that carry it': [sv(`${V} logic [1:0] o, p;`, `${ONE} o = {1'b0, z}; p = o; if (c) p = {1'b0, v}; o = p; z = o[0]; w = v;`), ['z']],
  'a comparison in the conditions': [sv(V, 'v = a; if (c <= b) v = 1; if (c > b) z = v; w = v;'), ['z']],
  'an early return': [sv(`${V} task automatic q; if (!c) return; z = v; endtask`, `${ONE} q; w = v;`), ['z']],
  'a name with other characters': [sv(`${V} logic \\q+1 ; assign z = \\q+1 ;`, `${ONE} if (c) \\q+1 = v; w = v;`), ['q+1']],
  'the latch with its own reset': [sv(V, `${ONE} if (r) z = 0; else if (c) z = v; w = v;`), ['z']],
  'VHDL, a variable': [vhdl('', "process (all) variable v : std_logic; begin v := a; if c = '0' then v := '1'; end if; if c = '1' then z <= v; end if; w <= v; end process;"), ['z']],
  'VHDL, a record\'s field': [vhdl('type r_t is record f, g : std_logic; end record; signal r : r_t;', "process (all) variable v : std_logic; begin v := a; if c = '0' then v := '1'; end if; if c = '1' then r.f <= v; end if; r.g <= b; w <= v; end process; z <= r.f and r.g;"), ['r [1]']],
};
for (const [name, [source, latches]] of Object.entries(FORMS)) {
  test(`#11855 a constant that a latch's data and another output share: ${name}`, { timeout: 120000 }, async () => {
    const r = await diffSynth({ name: 't', sources: [source], top: 't', sim: { cycles: 200 }, seed: 1 });
    assert.deepEqual([r.status, r.reason ?? null], ['pass', null]);
    assert.deepEqual(r.warnings.map(w => /Latch inferred for signal `\\t\.\\(.+?)' from/.exec(w)?.[1].trim() ?? w), latches);
  });
}

test('#11855 only what a latch is given is written so: its reset stays a reset, a block with no latch is as it was', async () => {
  const text = src => toVerilog(designOf([src], 't')).text;
  const own = text(FORMS['the latch with its own reset'][0]);
  assert.deepEqual(own.match(/^ +z = .*$/gm).map(l => l.trim()), ["z = 1'($signed(32'h0));", 'z = ~(~(v));']);
  assert.ok(!text(sv(V, `${ONE} z = v; w = v;`)).includes('~(~('));
  const r = await diffSynth({ name: 't', sources: [FORMS['the latch with its own reset'][0]], top: 't', sim: { cycles: 200 }, seed: 1 });
  assert.equal(r.cells.LDCE, 1);
});
