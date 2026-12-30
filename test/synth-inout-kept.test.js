// A variable of a combinational process given to a procedure (a SystemVerilog function) as inout, and left as it was on some path,
// keeps its value (#11819): Yosys's netlist as the simulator, with one latch and its warning. The circuit's output followed d instead.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toVerilog } from '../core/synth-verilog.js';
import { designOf } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';

const vhdl = (type, body, call, out) => ({ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity t is port (a, d : in std_logic; y : out std_logic); end;
architecture r of t is begin
  process (a, d)
    variable v : ${type};
    procedure p(x : inout std_logic) is begin ${body} end;
  begin ${call} y <= ${out}; end process;
end;
` });
const sv = body => ({ path: 't.sv', lang: 'verilog', text: `module t (input a, d, output logic y);
  logic v;
  function automatic void p(input a, d, inout logic x); ${body} endfunction
  always @* begin p(a, d, v); y = v; end
endmodule
` });
const HELD = {
  'an if with no else': vhdl('std_logic', "if a = '0' then x := d; end if;", 'p(v);', 'v'),
  'an early return': vhdl('std_logic', "if a = '1' then return; end if; x := d;", 'p(v);', 'v'),
  'an element of a vector': vhdl('std_logic_vector(1 downto 0)', "if a = '0' then x := d; end if;", 'v(0) := d; p(v(1));', 'v(1)'),
  'SystemVerilog, an if with no else': sv('if (!a) x = d;'),
  'SystemVerilog, an early return': sv('if (a) return; x = d;'),
};
const latches = cells => Object.entries(cells ?? {}).reduce((n, [type, k]) => n + (/^LD/.test(type) ? k : 0), 0);
const build = source => diffSynth({ name: 't', sources: [source], top: 't', sim: { cycles: 100 }, seed: 1 });

for (const [name, source] of Object.entries(HELD)) {
  test(`#11819 an inout variable left as it was on some path keeps its value: ${name}`, { timeout: 120000 }, async () => {
    const r = await build(source);
    assert.deepEqual([r.status, r.reason ?? null, latches(r.cells), r.warnings.length], ['pass', null, 1, 1]);
    assert.match(r.warnings[0], /Latch inferred for signal/);
  });
}

for (const [name, source] of Object.entries({
  'an if and its else': vhdl('std_logic', "if a = '0' then x := d; else x := not d; end if;", 'p(v);', 'v'),
  'SystemVerilog, an if and its else': sv('if (!a) x = d; else x = ~d;'),
  'an early return (#11774)': vhdl('std_logic', "if a = '0' then x := d; return; end if; x := not d;", 'p(v);', 'v'),
  'a loop left by its exit (#11774)': vhdl('std_logic', "for i in 0 to 1 loop x := d; exit when a = '1'; x := not d; end loop;", 'p(v);', 'v'),
  'SystemVerilog, an early return (#11774)': sv('if (!a) begin x = d; return; end x = ~d;'),
})) {
  test(`#11819 an inout variable given on every path: no latch, no warning: ${name}`, { timeout: 120000 }, async () => {
    const r = await build(source);
    assert.deepEqual([r.status, r.reason ?? null, latches(r.cells), r.warnings], ['pass', null, 0, []]);
  });
}

// a signal of the module that a task, or a function with no value, gives by its name: kept as if the statement were in the block (#11841),
// and written by one block alone where another variable keeps its value (#11843: two drivers, designs refused)
const named = (decl, body, ports = 'output logic [1:0] y') => ({ path: 't.sv', lang: 'verilog', text: `module t (input a, b, c, d, ${ports});
  ${decl}
  always @(a, b, c, d) begin ${body} end
endmodule
` });
const nested = { path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity t is port (a, c : in std_logic; y : out std_logic); end;
architecture r of t is begin
  process (a, c)
    variable v : std_logic;
    procedure p is begin if a = '1' then v := c; end if; end;
    procedure q is begin p; end;
  begin q; y <= v; end process;
end;
` };
const P = 'task automatic p(input a, c); if (a) v = c; endtask';
const NAMED = {
  'a task': [named(`logic v; ${P}`, 'p(a, c); y = {v, b};'), ['v']],
  'a static task': [named(`logic v; ${P.replace(' automatic', '')}`, 'p(a, c); y = {v, b};'), ['v']],
  'a function with no value': [named('logic v; function automatic void p(input a, c); if (a) v = c; endfunction', 'p(a, c); y = {v, b};'), ['v']],
  'a task that reads it': [named('logic v; task automatic p(input a, c); if (a) v = c; y = {v, b}; endtask', 'p(a, c);'), ['v']],
  'a task called by another': [named(`logic v; ${P} task automatic q(input a, c); p(a, c); endtask`, 'q(a, c); y = {v, b};'), ['v']],
  'a bit of a vector': [named('logic [1:0] v; task automatic p(input a, c); v[0] = c; if (a) v[1] = c; endtask', 'p(a, c); y = v;'), ['v [1]']],
  'given before the call: no latch': [named(`logic v; ${P}`, 'v = b; p(a, c); y = {v, b};'), []],
  'VHDL, a procedure called by another': [nested, ['p0_v0']],
  'beside a variable that keeps its value': [named('logic r; task p; z = c & d; endtask', 'p; if (a) r = b; y = {r, c};', 'output logic [1:0] y, output logic z'), ['r']],
  'an output, beside one that keeps its value': [named('logic r; task automatic p(input r); y = {r, r}; endtask', 'if (a) r = d; p(r);'), ['r']],
  'both keep their values': [named(`logic v, r; ${P}`, 'p(a, c); if (b) r = v; y = {v, r};'), ['r', 'v']],
};
for (const [name, [source, kept]] of Object.entries(NAMED)) {
  test(`#11841, #11843 what a called body gives by name keeps its value, and has one driver: ${name}`, { timeout: 120000 }, async () => {
    const r = await build(source);
    assert.deepEqual([r.status, r.reason ?? null, latches(r.cells)], ['pass', null, kept.length]);
    assert.deepEqual(r.warnings.map(w => /Latch inferred for signal `\\t\.\\(.+?)' from/.exec(w)?.[1] ?? w).sort(), kept);
  });
}

// a loop in a block whose latch is written apart: the variable of a loop in it, given before it is read, is not said to be a latch (that
// block started its copy at the variable's own value), nor is v, where a break ends the turn that gave it (#11774)
const LOOPS = {
  'one that moves its variable': ['for (i = 0; i < 4; i = i + 1) begin for (j = 0; j < 2; j = j + 1) v = a ^ d; if (i == 0) v = ~c; else i = i + 3; if (b) break; end', 0, []],
  'one left by a break': ['for (i = 0; i < 2; i = i + 1) begin for (j = 0; j < 2; j = j + 1) v = a ^ d; if (b) break; v = c; end', 0, []],
  'one left before it gives the value': ['for (i = 0; i < 2; i = i + 1) begin if (a) break; v = c; end', 1, ['v', 'Warning: found logic loop in module t:']],
};
for (const [name, [loop, count, warnings]] of Object.entries(LOOPS)) {
  for (const [where, decl, body] of [['in a task', `task automatic p; ${loop} endtask`, 'p;'], ['in the block', '', loop]]) {
    test(`#11819 the variable of a loop within a loop is no latch: ${name}, ${where}`, { timeout: 120000 }, async () => {
      const r = await build(named(`logic v; integer i, j; ${decl}`, `${body} y = {v, c};`));
      assert.deepEqual([r.status, r.reason ?? null, latches(r.cells)], ['pass', null, count]);
      assert.deepEqual(r.warnings.map(w => /Latch inferred for signal `\\t\.\\(.+?)' from/.exec(w)?.[1] ?? w), warnings);
    });
  }
}

// a process whose procedures give v its own value, at once or through a copy: v is left as it was
const P1 = "procedure q is begin if c = '1' then v := a; end if; end;";
const WHOLE = {
  'v := v after a call that gives v': [`variable v : std_logic := '0'; ${P1} procedure p is begin q; v := v; end;`, 'p; w <= v; z <= "00";', 1, ['p0_v0']],
  'v := v, then a return': ["variable v : std_logic := '0'; procedure p is begin if c = '1' then v := v; z <= a & (a xor v); return; end if; z <= v & a; end;", 'p; w <= v;', 0, []],
  // (every path gives v, under the exit's flag: no latch, #11774)
  'a constant, then an exit': ["variable v : std_logic := '0'; procedure p is begin for i in 0 to 1 loop v := '1'; exit; end loop; end;", 'p; w <= v; z <= a & c;', 0, []],
  'a constant, then an exit, in two loops': ["variable v : std_logic := '0'; procedure p is begin for k in 0 to 1 loop for i in 0 to 1 loop v := '1'; exit; end loop; end loop; return; end;", 'p; w <= v; z <= a & c;', 0, []],
  'v := v before it is given': [`variable v : std_logic := '0'; ${P1} procedure p is begin v := v; q; end;`, 'p; w <= v; z <= "00";', 1, ['p0_v0']],
  'v := v in a procedure within another': ["variable v : std_logic := '0'; procedure p is procedure q is begin v := v; if c = '1' then v := a; end if; end; begin q; end;", 'p; w <= v; z <= "00";', 1, ['p0_v0']],
  'v := a when c else v': ["variable v : std_logic := '0'; procedure p is begin v := a when c = '1' else v; end;", 'p; w <= v; z <= "00";', 1, ['p0_v0']],
  'v := v when c else a': ["variable v : std_logic := '0'; procedure p is begin v := v when c = '1' else a; end;", 'p; w <= v; z <= "00";', 1, ['p0_v0']],
  'a bit of v given itself': ["variable v : std_logic_vector(1 downto 0) := \"00\"; procedure p is begin v(0) := v(0); v(1) := a; if c = '1' then v(0) := a; end if; end;", 'p; w <= v(1); z <= v;', 1, ['p0_v0 [0]']],
  'v given back through a copy': [`variable v : std_logic := '0'; ${P1} procedure p is variable u : std_logic; begin u := v; v := u; q; end;`, 'p; w <= v; z <= "00";', 1, ['p0_v0']],
  'v given back through a copy, as an inout': ["variable v : std_logic := '0'; procedure p(x : inout std_logic) is variable u : std_logic; begin u := x; x := u; if c = '1' then x := a; end if; end;", 'p(v); w <= v; z <= "00";', 1, ['p0_v0']],
};
for (const [name, [decl, body, count, said]] of Object.entries(WHOLE)) {
  test(`#11819, #11867 a process and its procedures: ${name}`, { timeout: 120000 }, async () => {
    const text = `library ieee; use ieee.std_logic_1164.all;
entity t is port (a, c : in std_logic; w : out std_logic; z : out std_logic_vector(1 downto 0)); end;
architecture x of t is begin process (all) ${decl} begin ${body} end process; end;`;
    const r = await diffSynth({ name: 't', sources: [{ path: 't.vhd', lang: 'vhdl', text }], top: 't', sim: { cycles: 200 }, seed: 1 });
    assert.deepEqual([r.status, r.reason ?? null, latches(r.cells)], ['pass', null, count]);
    assert.deepEqual(r.warnings.map(w => /Latch inferred for signal `\\t\.\\(.+?)' from/.exec(w)?.[1] ?? w), said);
  });
}

test("#11819 a Verilog task's v = v, and v = c ? a : v: the latch is kept", { timeout: 120000 }, async () => {
  for (const [body, count, said] of [['v = v; if (a) v = b;', 1, ['v']], ['v = a ? b : v;', 1, ['v']]]) {
    const r = await build(named(`logic v; task automatic p; ${body} endtask`, 'p; y = {v, c};'));
    assert.deepEqual([r.status, r.reason ?? null, latches(r.cells)], ['pass', null, count], body);
    assert.deepEqual(r.warnings.map(w => /Latch inferred for signal `\\t\.\\(.+?)' from/.exec(w)?.[1] ?? w), said, body);
  }
});

// a procedure whose constant argument n decides whether x is given on every path, or kept where c is '0': each call by its own value
for (const [type, yes, no, other] of [['integer', '1', '-1', '4'], ['boolean', 'true', 'false', 'false'], ['kind', 'whole', 'part', 'none']]) {
  test(`#11819 an inout given or kept by the constant of the call: ${type}`, { timeout: 120000 }, async () => {
    const source = calls => ({ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity t is port (a, b, c : in std_logic; w, y : out std_logic); end;
architecture x of t is type kind is (none, part, whole); begin
process (all) variable u, v : std_logic := '0';
  procedure p(n : ${type}; x : inout std_logic; d : std_logic) is begin if n = ${yes} then x := '0'; end if; if c = '1' then x := d; end if; end;
begin ${calls} w <= u; y <= v; end process; end;
` });
    const kept = calls => toVerilog(designOf([source(calls)], 't')).text.match(/the value \S+ keeps/g) ?? [];
    assert.deepEqual(kept(`p(${yes}, u, a); p(${no}, v, b);`), ['the value p0_v1 keeps']);
    assert.deepEqual(kept(`p(${no}, u, a); p(${yes}, v, b);`), ['the value p0_v0 keeps']);
    assert.deepEqual(kept(`p(${yes}, u, a); p(${yes}, v, b);`), []);
    const r = await build(source(`p(${no}, u, a); p(${other}, v, b);`));
    assert.deepEqual([r.status, r.reason ?? null, latches(r.cells)], ['pass', null, 2]);
    assert.deepEqual(r.warnings.map(w => /Latch inferred for signal `\\t\.\\(.+?)' from/.exec(w)?.[1] ?? w).sort(), ['p0_v0', 'p0_v1']);
  });
}

// v given back from a copy of another width or sign, as an inout argument that is not v's own type is (#11893): the latch is kept,
// and what reads v gets its bits. (the copy written by hand: the same whichever way the argument itself is written)
const BACK = {
  'a wider copy': "q = v; if (c) q = {2'b0, s}; v = q;",
  'a narrower copy': "q2 = v; if (c) q2 = s; v = q2;",
  'a signed copy of 32 bits': 'qi = v; if (c) qi = s; v = qi;',
  'two copies, one after the other': "q = v; if (c) q = {2'b0, s}; v = q; qi = v; if (a) qi = {2'b0, b}; v = qi;",
};
for (const [name, body] of Object.entries(BACK)) {
  test(`#11819 v given back from a copy of another type: ${name}`, { timeout: 120000 }, async () => {
    const r = await diffSynth({ name: 't', sources: [{ path: 't.v', lang: 'verilog', text: `module t(input a, b, c, input [1:0] s, output reg [2:0] y, output reg z);
always @* begin : k reg [2:0] v; reg [3:0] q; reg [1:0] q2; integer qi; ${body} y = v; z = ^v & b; end
endmodule
` }], top: 't', sim: { cycles: 200 }, seed: 1 });
    assert.deepEqual([r.status, r.reason ?? null], ['pass', null]);
    assert.deepEqual([...new Set(r.warnings.map(w => /Latch inferred for signal `\\t\.\\(\w+)/.exec(w)?.[1] ?? w))], ['p0_v0']);
  });
}

// the variable of a loop within a loop that is left early, moved by a task: given whole before each call, so no value of before is read,
// and none is kept (the circuit was right, with a false latch said)
for (const [name, body] of Object.entries({
  'a break by a signal': 'for (i = 0; i < 2; i = i + 1) begin for (j = 1; j < 3; j = j + 1) m(j); if (!a) break; end',
  'a continue that is never taken': 'for (i = 1; i < 4; i = i + 1) begin for (j = i; j < 5; j = j + 1) m(j); if (i == 0) continue; end',
})) {
  test(`#11819 the variable of an inner loop that a task moves is no latch: ${name}`, { timeout: 120000 }, async () => {
    const r = await build(named('integer i, j; task automatic m(inout integer q); q = q + 1; endtask', `${body} y = {b, c};`));
    assert.deepEqual([r.status, r.reason ?? null, latches(r.cells), r.warnings], ['pass', null, 0, []]);
  });
}

// a variable that keeps its value, given to a procedure that only reads its inout: read from the latch, as one given to an in parameter
// (the procedure read the latch's data: y followed d)
const readOnly = (decl, call = 'm(v);') => ({ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity t is port (a, d, c : in std_logic; y : out std_logic); end;
architecture r of t is begin process (all) variable v, w : std_logic; ${decl} begin if a = '1' then v := d; end if; ${call} y <= w; end process; end;
` });
const readOnlySv = task => ({ path: 't.sv', lang: 'verilog', text: `module t (input a, d, c, output reg y); reg v; ${task}
  always @(a, d, c) begin if (a) v = d; m(v); end endmodule
` });
for (const [name, source] of Object.entries({
  'VHDL': readOnly('procedure m(q : inout std_logic) is begin w := q xor c; end;'),
  'VHDL, assigned on a path the call never takes': readOnly("procedure m(q : inout std_logic; k : in boolean) is begin w := q xor c; if k then q := '0'; end if; end;", 'm(v, false);'),
  'SystemVerilog, an automatic task': readOnlySv('task automatic m(inout q); y = q ^ c; endtask'),
  'Verilog, a static task': readOnlySv('task m(inout q); y = q ^ c; endtask'),
})) {
  test(`#11912 a kept variable given to a procedure that only reads its inout: ${name}`, { timeout: 120000 }, async () => {
    const r = await build(source);
    assert.deepEqual([r.status, r.reason ?? null, r.idle ?? false, latches(r.cells), r.warnings.length], ['pass', null, false, 1, 1]);
    assert.match(r.warnings[0], /Latch inferred for signal/);
  });
}
