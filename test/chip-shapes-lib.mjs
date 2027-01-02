// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The shapes of a chip's reset a student writes, each in Verilog and in VHDL, of either level, its registers with initial values and
// without (#12265, #12271). The output q is 1 once the design runs with d at 1, and never while it stays in reset.
//   designs() = [{ what, lang, name (the reset's port, '' none), high, init, second (a second reset's port), source: { path, lang, text } }]
//   working() = the same, of designs that work while they are in reset (WORKING)
//   leavesReset(project.v's text, ui_in) = q, the wrapper's uo_out[0], 25 clock cycles after rst_n is released (null: unknown)
//   SHAPES: [Verilog's registers, its processes, VHDL's signals, its statements] with INIT (a register's initial value), ON (the reset active), EDGE
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';

const vClocked = (on, reset, runs, edge = '') => `always @(posedge clk${edge}) if (${on}) begin ${reset} end else begin ${runs} end`;
const hClocked = (on, reset, runs) => `process (clk) begin if rising_edge(clk) then if ${on} then ${reset} else ${runs} end if; end if; end process;`;
const V4 = ['c <= 0; r <= 0;', 'c <= c + 1; r <= d;'], H4 = ["c <= (others => '0'); r <= '0';", 'c <= c + 1; r <= d;'];
const sync = (stages, on) => [`reg [${stages - 1}:0] s INIT; always @(posedge clk) s <= {s[${stages - 2}:0], ON};`, vClocked(on[0], ...V4),
  `signal s : std_logic_vector(${stages - 1} downto 0) INITS;`, `process (clk) begin if rising_edge(clk) then s <= s(${stages - 2} downto 0) & BIT; end if; end process; ${hClocked(on[1], ...H4)}`];
export const SHAPES = {
  'direct': ['', vClocked('ON', ...V4), '', hClocked('ON', ...H4)],
  'asynchronous': ['', vClocked('ON', ...V4, 'EDGE'), '', `process (clk, NAME) begin if ON then ${H4[0]} elsif rising_edge(clk) then ${H4[1]} end if; end process;`],
  'through a synchronizer': sync(2, ['s[1]', "s(1) = '1'"]),
  'through a glitch filter': sync(2, ['&s', 's = "11"']),
  'through a filter of three': sync(3, ['&s', 's = "111"']),
  'through a debouncing counter': ['reg [2:0] s INIT; always @(posedge clk) if (!(ON)) s <= 0; else if (s != 7) s <= s + 1;', vClocked('s == 7', ...V4),
    'signal s : unsigned(2 downto 0) INITS;', `process (clk) begin if rising_edge(clk) then if not (ON) then s <= "000"; elsif s /= 7 then s <= s + 1; end if; end if; end process; ${hClocked('s = 7', ...H4)}`],
  'of a one-shot timer': ['', vClocked('ON', 'c <= 0;', 'if (c != 15) c <= c + 1; r <= c == 15;'), '', hClocked('ON', "c <= (others => '0');", "if c /= 15 then c <= c + 1; r <= '0'; else r <= '1'; end if;")],
  'of a saturating counter': ['', vClocked('ON', 'c <= 0; r <= 0;', 'if (c != 15) c <= c + 1; else r <= 1;'), '', hClocked('ON', H4[0], "if c /= 15 then c <= c + 1; else r <= '1'; end if;")],
  'of two, one a register': ['', `${vClocked('ON', 'c <= 0;', 'c <= c + 1;')} ${vClocked('ON2', 'r <= 0;', 'r <= d;')}`, '', `${hClocked('ON', "c <= (others => '0');", 'c <= c + 1;')} ${hClocked('ON2', "r <= '0';", 'r <= d;')}`],
  'of a counter, clearing a memory meanwhile': ['reg [2:0] a; reg m [0:7];', `${vClocked('ON', 'a <= a + 1; m[a] <= 0;', 'a <= 0; m[c[2:0]] <= d;')} ${vClocked('ON', ...V4)}`,
    'type mem is array (0 to 7) of std_logic; signal m : mem; signal a : unsigned(2 downto 0);', `${hClocked('ON', "a <= a + 1; m(to_integer(a)) <= '0';", 'a <= "000"; m(to_integer(c(2 downto 0))) <= d;')} ${hClocked('ON', ...H4)}`],
  'none': ['', 'always @(posedge clk) begin r <= d; c <= {c[2:0], d}; end', '', "process (clk) begin if rising_edge(clk) then r <= d; c <= c(2 downto 0) & d; end if; end process;"],
};
const NAMES = { rst: 'clr', rst_n: 'clr_n', reset: 'clear', btn: 'btn2' };
// Designs that work while they are in reset and rest out of it, which looks like the other level: of each, [its ports, its text], `on` the reset active.
// Each has a counter or a state that its reset, often through a register, must set.
export const WORKING = {
  'a small memory cleared, a counter reset through a register': on => ['input we, input [2:0] addr, input [1:0] d, output reg [1:0] q, output reg [3:0] c = 0', `reg r; reg [2:0] a; reg [1:0] m [0:7]; always @(posedge clk) begin r <= ${on}; if (${on}) begin a <= a + 1; m[a] <= 0; end else begin a <= 0; if (we) m[addr] <= d; end q <= m[addr]; if (r) c <= 0; else c <= c + 1; end`],
  '64 words cleared, a counter reset through a register': on => ['input we, input [1:0] addr, input [1:0] d, output reg [1:0] q, output reg [3:0] c = 0', `reg r; reg [5:0] a; reg [1:0] m [0:63]; always @(posedge clk) begin r <= ${on}; if (${on}) begin a <= a + 1; m[a] <= 0; end else begin a <= 0; if (we) m[{4'b0, addr}] <= d; end q <= m[{4'b0, addr}]; if (r) c <= 0; else c <= c + 1; end`],
  'a busy flag, a counter reset through a register': on => ['output reg busy, output reg [3:0] c = 0', `reg r; reg [3:0] k; always @(posedge clk) begin r <= ${on}; if (${on}) begin k <= k + 1; busy <= k[3]; end else begin k <= 0; busy <= 0; end if (r) c <= 0; else c <= c + 1; end`],
  'a LED that blinks in reset, a counter reset through two registers': on => ['output reg led, output reg [3:0] c = 0', `reg r1, r2; always @(posedge clk) begin r1 <= ${on}; r2 <= r1; led <= ${on} ? ~led : 1'b0; if (r2) c <= 0; else c <= c + 1; end`],
  'the same, the counter reset directly': on => ['output reg led, output reg [3:0] c = 0', `always @(posedge clk) begin led <= ${on} ? ~led : 1'b0; if (${on}) c <= 0; else c <= c + 1; end`],
  'the same, the counter reset asynchronously through a register': on => ['output reg led, output reg [3:0] c = 0', `reg r; always @(posedge clk) begin r <= ${on}; led <= ${on} ? ~led : 1'b0; end always @(posedge clk or posedge r) if (r) c <= 0; else c <= c + 1;`],
  'a state machine reset through a register, a ready flag': on => ['input go, output reg rdy, output reg [1:0] s = 0', `reg r; always @(posedge clk) begin r <= ${on}; rdy <= !(${on}); if (r) s <= 0; else if (go) s <= s + 1; end`],
};
export const working = () => Object.entries(WORKING).flatMap(([what, of]) => [['rst', true], ['rst_n', false], ['reset', false], ['rst_n', true]].map(([name, high]) => {
  const [ports, body] = of(high ? name : `!${name}`);
  return { what, lang: 'verilog', name, high, source: { path: 'src/m.v', lang: 'verilog', text: `module m (input clk, input ${name}, ${ports});\n  ${body}\nendmodule\n` } };
}));
export function designs() {
  const out = [];
  for (const [what, [vDecl, vBody, hDecl, hBody]] of Object.entries(SHAPES)) for (const name of what === 'none' ? [''] : Object.keys(NAMES)) for (const high of name ? [true, false] : [true]) for (const init of [true, false]) for (const lang of ['verilog', 'vhdl']) {
    const second = /two/.test(what) ? NAMES[name] : '', v = lang === 'verilog', on = n => (v ? `${high ? '' : '!'}${n}` : `${n} = '${+high}'`);
    const fill = s => s.replaceAll('ON2', on(second)).replaceAll('ON', on(name)).replaceAll('BIT', `${high ? '' : '(not '}${name}${high ? '' : ')'}`).replaceAll('EDGE', ` or ${high ? 'pos' : 'neg'}edge ${name}`).replaceAll('NAME', name)
      .replaceAll(' INITS', init ? " := (others => '0')" : '').replaceAll(' INIT', init ? ' = 0' : '');
    const ins = ['clk', name, second, 'd'].filter(Boolean);
    const text = v ? `module m (${ins.map(n => `input ${n}`).join(', ')}, output q, output [3:0] y);\n  reg r${init ? ' = 0' : ''}; reg [3:0] c${init ? ' = 0' : ''}; assign q = r; assign y = c;\n  ${fill(vDecl)}\n  ${fill(vBody)}\nendmodule\n`
      : `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\nentity m is port (${ins.join(', ')} : in std_logic; q : out std_logic; y : out std_logic_vector(3 downto 0)); end m;\narchitecture a of m is\n  signal r : std_logic${init ? " := '0'" : ''}; signal c : unsigned(3 downto 0)${init ? " := (others => '0')" : ''};\n  ${fill(hDecl)}\nbegin\n  q <= r; y <= std_logic_vector(c);\n  ${fill(hBody)}\nend a;\n`;
    out.push({ what, lang, name, high, init, second, source: { path: v ? 'src/m.v' : 'src/m.vhd', lang, text } });
  }
  return out;
}
export function leavesReset(text, ui = 255) {
  const design = elaborate(compile([{ path: 'project.v', lang: 'verilog', text }]), 'tt_um_m'), sim = new Simulator(design, { maxWaveEvents: 0 }), port = n => design.top.ports.find(x => x.name === n).sig;
  const set = (n, v) => sim.setSignal(port(n), V.mk(port(n).t.w, BigInt(v))), at = Object.entries({ clk: 0, ena: 1, ui_in: ui, uio_in: 0 });
  let t = 0;
  const step = f => { t += 1000; sim.at(t, f); sim.run(t); };
  sim.run(0);
  for (let i = 0; i < 35; i++) { step(() => { for (const [n, v] of at) set(n, v); set('rst_n', i < 10 ? 0 : 1); }); step(() => set('clk', 1)); }
  const v = port('uo_out').val;
  return v.x & 1n ? null : Number(v.v & 1n);
}
