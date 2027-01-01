// VHDL's clock edge and enable in one condition (#12184): the circuit of the enable in an if of its own inside the clock's. Through Yosys to the
// netlist, against the simulator, with no warnings, and the same flip-flops as the nested form; what is no flip-flop is refused, with its reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toVerilog } from '../core/synth-verilog.js';
import { designOf } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';

const entity = (statements, decls = '') => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is port (clk, rst, en, go : in std_logic; c : in std_logic_vector(1 downto 0); a, b : in std_logic_vector(3 downto 0); q : out std_logic_vector(3 downto 0)); end;
architecture r of t is ${decls}
begin
  ${statements}
end;
`;
const inProcess = (condition, body = 'q <= a;') => entity(`process (clk, rst) begin if ${condition} then ${body} end if; end process;`);
const nested = (condition, edge = 'rising_edge(clk)') => inProcess(edge, `if ${condition} then q <= a; end if;`);
const run = text => diffSynth({ name: 't', sources: [{ path: 't.vhd', lang: 'vhdl', text, vhdl2008: true }], top: 't', clock: 'clk', sim: { cycles: 200, clock: 'clk' }, seed: 3 });
const cells = r => Object.fromEntries(Object.entries(r.cells).sort());
const EN = nested("en = '1'"), BOTH = nested("en = '1' and go = '1'"), EVENT = "clk'event and clk = '1'", RUN = 'signal run : boolean;';
const RESET = inProcess("rst = '1'", "q <= \"0000\"; elsif rising_edge(clk) then if en = '1' then q <= a; end if;");

// name: [the form, the same with nested ifs]
const FORMS = {
  'the edge, then the enable': [inProcess("rising_edge(clk) and en = '1'"), EN],
  'the enable, then the edge': [inProcess("en = '1' and rising_edge(clk)"), EN],
  "clk'event": [inProcess(`${EVENT} and en = '1'`), nested("en = '1'", EVENT)],
  "clk'event, the enable first": [inProcess(`en = '1' and ${EVENT}`), nested("en = '1'", EVENT)],
  "clk'event, the enable between": [inProcess("clk'event and en = '1' and clk = '1'"), nested("en = '1'", EVENT)],
  'brackets around the edge': [inProcess(`(${EVENT}) and (en = '1')`), nested("en = '1'", EVENT)],
  falling_edge: [inProcess("falling_edge(clk) and en = '1'"), nested("en = '1'", 'falling_edge(clk)')],
  'several enables': [inProcess("rising_edge(clk) and en = '1' and go = '1'"), BOTH],
  'an enable that is an and itself': [inProcess("rising_edge(clk) and (en = '1' and go = '1')"), BOTH],
  'a longer enable': [inProcess("rising_edge(clk) and (en = '1' or unsigned(c) > 1) and not (go = '1')"), nested("(en = '1' or unsigned(c) > 1) and not (go = '1')")],
  'a boolean': [entity("run <= c = \"10\"; process (clk) begin if rising_edge(clk) and run then q <= a; end if; end process;", RUN),
    entity('run <= c = "10"; process (clk) begin if rising_edge(clk) then if run then q <= a; end if; end if; end process;', RUN)],
  'after an asynchronous reset': [inProcess("rst = '1'", "q <= \"0000\"; elsif rising_edge(clk) and en = '1' then q <= a;"), RESET],
  'branches of the same edge': [inProcess("rising_edge(clk) and en = '1'", "q <= a; elsif rising_edge(clk) and go = '1' then q <= b;"),
    inProcess('rising_edge(clk)', "if en = '1' then q <= a; elsif go = '1' then q <= b; end if;")],
  'the last of them with the edge alone': [inProcess("rising_edge(clk) and en = '1'", 'q <= a; elsif rising_edge(clk) then q <= b;'),
    inProcess('rising_edge(clk)', "if en = '1' then q <= a; else q <= b; end if;")],
  'when, in a concurrent assignment': [entity("q <= a when rising_edge(clk) and en = '1';"), EN],
  'when, after a reset': [entity("q <= \"0000\" when rst = '1' else a when rising_edge(clk) and en = '1';"), RESET],
  'when, else its own value': [entity("s <= a when rising_edge(clk) and en = '1' else s; q <= s;", 'signal s : std_logic_vector(3 downto 0);'), EN],
  'the clock a bit of a vector': [entity("k(0) <= clk; k(1) <= en; process (k) begin if rising_edge(k(0)) and k(1) = '1' then q <= a; end if; end process;", 'signal k : std_logic_vector(1 downto 0);'), EN],
  'the clock\'s level said again': [inProcess("rising_edge(clk) and clk = '1' and en = '1'"), EN],
};
for (const [name, [form, same]] of Object.entries(FORMS)) {
  test(`#12184 ${name}: the circuit of the nested ifs, the simulation's`, { timeout: 120000 }, async () => {
    const r = await run(form), n = await run(same);
    assert.deepEqual([r.status, r.reason ?? null, r.warnings], ['pass', null, []]);
    assert.deepEqual(cells(r), cells(n));
  });
}

test('#12184 what is no flip-flop is refused, with its reason', async () => {
  const OR = /^the clock's edge is in a condition with 'or', 'not' or another edge, which is no flip-flop: write it alone, or with the other conditions by 'and' \(line 5\)$/;
  const ELSE = /^a condition with the clock's edge and others, and an else after it, which is no flip-flop: write 'if rising_edge\(clk\) then', and inside it an if with the other conditions and its else \(line 5\)$/;
  for (const [text, why] of [
    [inProcess("rising_edge(clk) or en = '1'"), OR], [inProcess("(rising_edge(clk) or en = '1') and go = '1'"), OR], [inProcess('rising_edge(clk) and rising_edge(rst)'), OR],
    [inProcess("rising_edge(clk) and en = '1'", 'q <= a; else q <= b;'), ELSE], [inProcess("rising_edge(clk) and en = '1'", "q <= a; elsif go = '1' then q <= b;"), ELSE],
    [inProcess("rising_edge(clk) and en = '1'", "q <= a; elsif falling_edge(clk) and go = '1' then q <= b;"), ELSE], [entity("q <= a when rising_edge(clk) and en = '1' else b;"), ELSE],
  ]) {
    const r = await run(text);
    assert.equal(r.status, 'unsupported', text);
    assert.match(r.reason, why);
  }
});

test('#12184 a primitive\'s simulation model, which has such conditions and others with or, is left as it is: a cell alone', () => {
  const text = `module t(input clk, en, input [15:0] a, b, output [31:0] q);
  SB_MAC16 #(.A_REG(1'b1), .B_REG(1'b1)) m(.CLK(clk), .CE(en), .A(a), .B(b), .C(16'd0), .D(16'd0), .O(q));
endmodule
`, r = toVerilog(designOf([{ path: 't.v', lang: 'verilog', text }], 't'));
  assert.deepEqual([r.primitives, r.warnings, (r.text.match(/\balways\b/g) ?? []).length], [['SB_MAC16'], [], 0]);
});
