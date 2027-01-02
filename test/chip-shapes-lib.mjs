// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The shapes of a chip's reset a student writes, each in Verilog and in VHDL, of either level, its registers with initial values and
// without (#12265, #12271). The output q is 1 once the design runs with d at 1, and never while it stays in reset.
//   designs() = [{ what, lang, name (the reset's port, '' none), high, init, second (a second reset's port), source: { path, lang, text } }]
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
  'none': ['', 'always @(posedge clk) begin r <= d; c <= {c[2:0], d}; end', '', "process (clk) begin if rising_edge(clk) then r <= d; c <= c(2 downto 0) & d; end if; end process;"],
};
const NAMES = { rst: 'clr', rst_n: 'clr_n', reset: 'clear', btn: 'btn2' };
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
