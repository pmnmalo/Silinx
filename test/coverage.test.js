// A simulation run's coverage report (#8661, core/coverage.js, core/coverage-fsm.js): the state machines found in VHDL and
// Verilog (an enumeration's, localparams', a drawing's generated HDL) with their states reached and transitions taken,
// counted by hand from each test bench's timeline (a self-loop and a decoder's case not counted); the cover points
// (`-- @cover`, `// @cover`) with their exact warnings; the totals without the test bench; the summary line; a drawing's
// states and transitions by id.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { generateFsm } from '../core/fsm.js';
import { coverageReport, coverPoints, startCoverage } from '../core/coverage.js';
import { drawingCoverage, fsmsOf } from '../core/coverage-fsm.js';

function run(files, top, until = 1e6) {
  const sources = Object.entries(files).map(([path, text]) => ({ path, text }));
  const lib = compile(sources);
  const design = elaborate(lib, top);
  assert.deepEqual([...lib.errors, ...design.diags].filter(d => d.severity === 'error'), []);
  const sim = new Simulator(design, {});
  startCoverage(sim);
  sim.run(until);
  return { sim, report: coverageReport(sim, sources) };
}
const fsmText = (f) => [f.signal, f.states.items.map(s => `${s.name}=${s.count}`).join(' '), f.transitions.items.map(t => `${t.from}>${t.to}=${t.count}`).join(' ')];

// one process; DONE stays in itself while go is 1 (a self-loop: no transition); ERR never reached. The clock rises at
// 5, 15, 25, 35 ns; go is 1 until 22 ns: IDLE → RUN at 5, RUN → DONE at 15, DONE → IDLE at 25, IDLE stays at 35
const F_VHD = `library ieee; use ieee.std_logic_1164.all;
entity f is port (clk, go : in std_logic; busy : out std_logic); end f;
architecture rtl of f is
  type st_t is (IDLE, RUN, DONE, ERR);
  signal st : st_t := IDLE;
begin
  process (clk) begin
    if rising_edge(clk) then
      case st is
        when IDLE => if go = '1' then st <= RUN; end if;
        when RUN => st <= DONE;
        when DONE => if go = '0' then st <= IDLE; else st <= DONE; end if;
        when ERR => st <= IDLE;
      end case;
    end if;
  end process;
  busy <= '1' when st = RUN else '0';
end rtl;
`;
const F_TB = `library ieee; use ieee.std_logic_1164.all;
entity tb is end tb;
architecture t of tb is
  signal clk : std_logic := '0'; signal go : std_logic := '1'; signal busy : std_logic;
begin
  u: entity work.f port map (clk, go, busy);
  clk <= not clk after 5 ns;
  go <= '0' after 22 ns;
  mon: process (busy) begin
    if busy = '1' then null; -- @cover busy_high
    elsif busy = 'Z' then null; -- @cover busy_floating
    end if;
  end process;
  -- @cover nowhere
end t;
`;

test('VHDL: an enumeration\'s state machine (a self-loop not counted), cover points, totals without the test bench', () => {
  const { report } = run({ 'f.vhd': F_VHD, 'tb.vhd': F_TB }, 'tb', 40000);
  const u = report.units.find(x => x.path === 'tb.u');
  assert.deepEqual(u.fsms.map(fsmText), [['st', 'idle=2 run=1 done=1 err=0', 'idle>run=1 run>done=1 done>idle=1 err>idle=0']]);
  assert.deepEqual([u.fsms[0].file, u.fsms[0].line, u.fsms[0].module], ['f.vhd', 9, 'f']);
  const tb = report.units.find(x => x.path === 'tb');
  assert.equal(tb.bench, true);
  // busy: U, then 0 (the process at 0 ns: neither), 1 at 5 ns, 0 at 15 ns: busy_high once
  assert.deepEqual(tb.points.map(p => `${p.name}@${p.line}=${p.count}`), ['busy_high@10=1', 'busy_floating@11=0']);
  assert.deepEqual(report.warnings, [
    'cover point nowhere (tb.vhd line 14) is on no statement: it is not counted',
    'cover point busy_floating (tb.vhd line 11) was never reached in tb',
    'state err of st in tb.u never reached',
  ]);
  // the design's alone: the test bench's statements and branches left out; its cover points counted
  assert.deepEqual(report.totals.statements, { hit: u.statements.hit, total: u.statements.total });
  assert.deepEqual(report.totals.states, { hit: 3, total: 4 });
  assert.deepEqual(report.totals.transitions, { hit: 3, total: 4 });
  assert.deepEqual(report.totals.points, { hit: 1, total: 2 });
  // f's own, by hand: statements 8 of 10 (ERR's and DONE's else assignment never run), branches 8 of 10 (the same two
  // arms), toggles 5 of 6 (go never rises); the case complete, no implicit others
  assert.deepEqual([u.statements.hit, u.statements.total, u.branches.hit, u.branches.total, u.toggles.hit, u.toggles.total], [8, 10, 8, 10, 5, 6]);
  assert.equal(report.summary, 'Coverage of tb: statements 8/10 (80%), branches 8/10 (80%), toggles 5/6 (83%), states 3/4 (75%), '
    + 'transitions 3/4 (75%), cover points 1/2 (50%)');
});

// two processes (s <= n), localparams; a decoder's case (on x, never assigned) is no state machine. The clock rises at 5,
// 15, 25, 35, 45 ns; x is 1 until 12, 0 until 32, then 1: A → B at 5, B → A at 15, A stays at 25, A → B at 35, B → C at 45
const G_V = `module g(input clk, input rst, input x, output reg z, output reg d);
  localparam A = 2'd0, B = 2'd1, C = 2'd2;
  localparam ON = 1'b1;
  reg [1:0] s = A, n;
  always @(posedge clk) if (rst) s <= A; else s <= n;
  always @* begin
    n = s; z = 0;
    case (s)
      A: if (x) n = B;
      B: begin z = 1; if (x) n = C; else n = A; end
      C: n = A;
      default: n = A;
    endcase
  end
  always @* case (x) ON: d = 1; default: d = 0; endcase
endmodule
module tb;
  reg clk = 0, rst = 0, x = 1; wire z, d;
  g u(.clk(clk), .rst(rst), .x(x), .z(z), .d(d));
  always #5 clk = ~clk;
  initial begin #12 x = 0; #20 x = 1; end
endmodule
`;

test('Verilog: localparams\' state machine of two processes (its next state), a decoder not one', () => {
  const { report } = run({ 'g.v': G_V }, 'tb', 50000);
  const u = report.units.find(x => x.path === 'tb.u');
  assert.deepEqual(u.fsms.map(fsmText), [['s', 'A=2 B=2 C=1', 'A>B=2 B>C=1 B>A=1 C>A=0']]);
  assert.deepEqual(report.warnings, []);
  assert.equal(report.units.find(x => x.path === 'tb').bench, true);
  assert.equal(report.top, 'tb');
});

test('a restart counts the states and transitions again', () => {
  const { sim, report } = run({ 'g.v': G_V }, 'tb', 50000);
  sim.reset();
  const fresh = coverageReport(sim, []).units.find(x => x.path === 'tb.u');
  assert.deepEqual(fresh.fsms.map(fsmText), [['s', 'A=1 B=0 C=0', 'A>B=0 B>C=0 B>A=0 C>A=0']]);
  sim.run(50000);
  assert.deepEqual(coverageReport(sim, []).units.find(x => x.path === 'tb.u').fsms, report.units.find(x => x.path === 'tb.u').fsms);
});

test('a state diagram\'s generated HDL, VHDL and Verilog: its states and transitions by name, then by the drawing\'s ids', () => {
  const model = JSON.parse(fs.readFileSync(new URL('../examples/traffic-fpga/src/traffic.fsm.json', import.meta.url), 'utf8'));
  for (const lang of ['vhdl', 'verilog']) {
    for (const encoding of ['binary', 'enum', 'onehot']) {
      const { code } = generateFsm({ ...model, lang, encoding });
      const design = elaborate(compile([{ path: 'traffic.fsm.json', text: code, lang }]), 'traffic');
      const fsms = fsmsOf(design);
      assert.equal(fsms.length, 1, `${lang} ${encoding}`);
      assert.equal(fsms[0].signal, 'state_reg');
      assert.deepEqual(fsms[0].states.map(s => s.name.toLowerCase()), model.states.map(s => `s_${s.name}`.toLowerCase()), `${lang} ${encoding}`);
      assert.equal(fsms[0].transitions.length, model.transitions.filter(t => t.from !== t.to).length, `${lang} ${encoding}`);
    }
  }
  // the counts by the drawing's ids: a state's, a transition's; a self-loop's null
  const counted = {
    states: { items: model.states.map((s, i) => ({ name: `S_${s.name}`, count: i })) },
    transitions: { items: model.transitions.map((t, i) => ({ from: `S_${model.states.find(s => s.id === t.from).name}`, to: `S_${model.states.find(s => s.id === t.to).name}`, count: 10 + i })) },
  };
  const withLoop = { ...model, transitions: [...model.transitions, { id: 'loop', from: model.states[0].id, to: model.states[0].id, cond: '' }] };
  const d = drawingCoverage(counted, withLoop);
  assert.deepEqual(Object.values(d.states), model.states.map((s, i) => i));
  assert.deepEqual(d.transitions, { ...Object.fromEntries(model.transitions.map((t, i) => [t.id, 10 + i])), loop: null });
  // an ASM chart: its state nodes
  const asm = { nodes: [{ id: 'n1', type: 'state', name: 'CARS' }, { id: 'n2', type: 'decision' }, { id: 'n3', type: 'state', name: 'NIGHT' }] };
  assert.deepEqual(drawingCoverage(counted, asm), { states: { n1: 0, n3: 6 }, transitions: {} });
});

test('the cover points of the sources: either language\'s comment, its line', () => {
  assert.deepEqual(coverPoints([
    { path: 'a.vhd', text: 'x <= 1;\n  y <= 2; -- @cover y_set\n' },
    { path: 'b.v', text: '// @cover top.level\nalways @* q = 1; //@cover q_one\n// cover not_a_point\n' },
  ]), [{ name: 'y_set', file: 'a.vhd', line: 2 }, { name: 'top.level', file: 'b.v', line: 1 }, { name: 'q_one', file: 'b.v', line: 2 }]);
  assert.deepEqual(coverPoints([]), []);
});
