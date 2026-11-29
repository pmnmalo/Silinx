// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The MCP server and a state diagram's don't-care outputs (#4891): set_fsm_outputs takes X, "1X0", 3'b1x0 as written
// (returned and saved so; its HDL made again, each language's don't care), Check has nothing to say, simulate_drawing
// shows X, and the diagram's ASM chart (convert_drawing, related_view) keeps them, and back (#4895). A hand-written
// module's don't cares read by convert_module into its ASM chart and its state diagram (#5842).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { escRegExp } from '../core/escape.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-fsm-dc-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

const machine = (lang) => ({
  name: 'dc', lang, inputs: [{ name: 'go', width: 1 }], outputs: [{ name: 'z', width: 3, default: '"000"' }, { name: 'y', width: 1, default: '0' }],
  states: [{ id: 'a', name: 'A', x: 100, y: 100 }, { id: 'b', name: 'B', x: 300, y: 100, outputs: { y: '1' } }],
  transitions: [{ id: 't1', from: 'a', to: 'b', cond: 'go' }, { id: 't2', from: 'b', to: 'a', cond: '' }], initial: 'a',
});

test('#4891 set_fsm_outputs: a don\'t care as written (X, "1X0", 3\'b0x1), its HDL each language\'s; Check; simulate_drawing shows X; its ASM chart keeps it', async () => {
  for (const lang of ['vhdl', 'verilog']) {
    const pj = `dc${lang}`, F = 'src/dc.fsm.json', H = `src/dc.${lang === 'vhdl' ? 'vhd' : 'v'}`;
    await ok('new_project', { name: pj });
    await ok('write_file', { project: pj, path: F, text: JSON.stringify(machine(lang), null, 2) });
    const r = await ok('set_fsm', { action: 'outputs', project: pj, path: F, state: 'A', values: { z: '"1X0"', y: 'X' } });
    assert.deepEqual(r, { isError: false, text: `State A: outputs set: z = "1X0", y = X\n${H} updated from ${F}`,
      data: { project: pj, path: F, state: 'A', outputs: { z: '"1X0"', y: 'X' }, kind: 'moore', hdl: { file: H, written: true } } });
    const t = await ok('set_fsm', { action: 'outputs', project: pj, path: F, transition: 't1', values: { z: "3'b0x1" } });
    assert.deepEqual([t.text.split('\n')[0], t.data.outputs, t.data.kind], ["Transition A → B: outputs set: z = 3'b0x1, y = (the state's)", { z: "3'b0x1" }, 'mealy']);
    const saved = JSON.parse((await ok('read_file', { project: pj, path: F })).text);
    assert.deepEqual([saved.states[0].outputs, saved.transitions[0].outputs], [{ z: '"1X0"', y: 'X' }, { z: "3'b0x1" }]);
    const hdl = (await ok('read_file', { project: pj, path: H })).text.split('\n').filter((l) => /^\s+(S_B: )?[zy] (<=|=) /.test(l)).map((l) => l.trim().replace(/^S_B: /, ''));   // (Verilog: B's a case item of one line)
    assert.deepEqual(hdl, lang === 'vhdl' ? ['z <= "000";', "y <= '0';", 'z <= "1-0";', "y <= '-';", 'z <= "0-1";', "y <= '1';"]
      : ["z = 3'b000;", "y = 1'b0;", "z = 3'b1x0;", "y = 1'bx;", "z = 3'b0x1;", "y = 1'b1;"], lang);
    // refused: too wide, a name (lower case x)
    for (const [values, why] of [[{ z: '"1X0X"' }, 'the value "1X0X" of z does not fit in 3 bit(s)'], [{ y: 'x' }, "the value 'x' of y must be a constant (e.g. 0, 1, 4'b1010, 5)"]]) {
      const e = await call('set_fsm', { action: 'outputs', project: pj, path: F, state: 'B', values });
      assert.deepEqual([e.isError, e.text], [true, `set_fsm: State B: ${why} (not applied)`]);
    }
    // Check: no error, no warning
    assert.equal((await ok('check_drawing', { project: pj, file: F })).text, 'Process "Check State Diagram" of dc.fsm.json completed successfully.');
    // simulated: X
    const s = await ok('simulate_drawing', { project: pj, file: F, cycles: [{ go: 0 }, { go: 1 }, {}] });
    assert.deepEqual(s.data.cycles.map((x) => [x.state, x.outputs]), [['A', { z: '1X0', y: 'X' }], ['A', { z: '0X1', y: 'X' }], ['B', { z: 0, y: 1 }]]);
    assert.match(s.text, /cycle 1: state A; inputs go=1; outputs z=0X1 y=X; transition t1; next state B/);
    // its ASM chart (#4895): the don't cares kept, Check clean, simulated as the diagram; and back
    const c = await ok('convert_drawing', { project: pj, path: F, to: 'asm' });
    const A = c.data.made[0];
    const asm = JSON.parse((await ok('read_file', { project: pj, path: A })).text);
    assert.deepEqual(asm.nodes.filter((n) => n.actions?.length).map((n) => n.actions), [['z = "1X0"', 'y = X'], ['y = 1'], ["z = 3'b0x1"]]);
    assert.match((await ok('check_drawing', { project: pj, file: A })).text, /completed successfully\.$/);
    const sa = await ok('simulate_drawing', { project: pj, file: A, cycles: [{ go: 0 }, { go: 1 }, {}] });
    assert.deepEqual(sa.data.cycles.map((x) => [x.state, x.outputs]), [['A', { z: '1X0', y: 'X' }], ['A', { z: '0X1', y: 'X' }], ['B', { z: 0, y: 1 }]]);
    assert.match(sa.text, /cycle 1: state A; inputs go=1 rst=0; outputs z=0X1 y=X; path go → 1, \[z = 3'b0x1\]; next state B/);
    const v = await ok('related_view', { project: pj, path: F, view: 'asm' });
    assert.deepEqual(v.data.view, 'asm');
    const back = await ok('convert_drawing', { project: pj, path: A, to: 'fsm' });
    const f2 = JSON.parse((await ok('read_file', { project: pj, path: back.data.made[0] })).text);
    assert.deepEqual([f2.states.map((x) => x.outputs), f2.transitions.map((x) => x.outputs)], [[{ z: '"1X0"', y: 'X' }, { y: '1' }], [{ z: "3'b0x1" }, {}]]);
  }
});

const HAND = {
  vhdl: `library ieee; use ieee.std_logic_1164.all;
entity dc is port(clk, rst, go: in std_logic; z: out std_logic_vector(2 downto 0); y: out std_logic); end;
architecture rtl of dc is
  type st is (A, B); signal s, n: st;
begin
  process(clk, rst) begin if rst = '1' then s <= A; elsif rising_edge(clk) then s <= n; end if; end process;
  process(s, go) begin
    z <= (others => '-'); y <= '0'; n <= s;
    case s is
      when A => z <= "1-0"; if go = '1' then n <= B; end if;
      when B => y <= '-'; n <= A;
    end case;
  end process;
end;
`,
  verilog: `module dc(input clk, input rst, input go, output reg [2:0] z, output reg y);
  localparam A = 1'b0, B = 1'b1;
  reg s, n;
  always @(posedge clk or posedge rst) if (rst) s <= A; else s <= n;
  always @* begin
    z = 'bx; y = 1'b0; n = s;
    case (s)
      A: begin z = 3'b1x0; if (go) n = B; end
      B: begin y = 1'bx; n = A; end
    endcase
  end
endmodule
`,
};

test('#5842 convert_module: a hand-written module\'s don\'t cares (\'-\', "1-0", (others => \'-\'); 1\'bx, 3\'b1x0, \'bx) its ASM chart\'s and its state diagram\'s X; checked, simulated', async () => {
  for (const lang of ['vhdl', 'verilog']) {
    const H = `src/dc.${lang === 'vhdl' ? 'vhd' : 'v'}`, z = lang === 'vhdl' ? '"1X0"' : "3'b1x0";
    for (const to of ['asm', 'fsm']) {
      const pj = `hand${lang}${to}`;
      await ok('new_project', { name: pj });
      await ok('write_file', { project: pj, path: H, text: HAND[lang] });
      const c = await ok('convert_module', { project: pj, module: 'dc', to });
      const F = `src/dc.${to}.json`;
      assert.match(c.text, new RegExp(`^'dc' converted to the ${to === 'asm' ? 'ASM chart' : 'state diagram'} ${escRegExp(F)}`), c.text);
      const d = JSON.parse((await ok('read_file', { project: pj, path: F })).text);
      assert.deepEqual(d.outputs.map((o) => o.default), ['X', '0']);
      if (to === 'asm') assert.deepEqual(d.nodes.filter((n) => n.actions?.length).map((n) => n.actions), [[`z = ${z}`], ['y = X']]);
      else assert.deepEqual(d.states.map((x) => x.outputs), [{ z }, { y: 'X' }]);
      assert.match((await ok('check_drawing', { project: pj, file: F })).text, /completed successfully\.$/);
      const s = await ok('simulate_drawing', { project: pj, file: F, cycles: [{ go: 0 }, { go: 1 }, { go: 0 }] });
      assert.deepEqual(s.data.cycles.map((x) => [x.state, x.outputs]), [['A', { z: '1X0', y: 0 }], ['A', { z: '1X0', y: 0 }], ['B', { z: 'XXX', y: 'X' }]]);
    }
  }
});
