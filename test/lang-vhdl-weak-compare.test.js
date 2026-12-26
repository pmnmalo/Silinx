// VHDL's comparisons of weak values in a simulation (#11184): 'H' is not '1' and 'L' is not '0' to =, /=, <, a case and `clk'event and clk = '1'`, as in
// GHDL 6.1.0 (--std=93 -fsynopsys), whose answers these are, with a warning that names to_X01; numeric_std's and Synopsys's comparisons read the level.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate, compile, elaborate } from '../core/compile.js';
import { netlistOf } from '../core/compiled-sim.js';
import { weakValue } from '../core/compiled-weak.js';
import { toVerilog } from '../core/synth-verilog.js';
import { loadPrimitives, primitiveSources } from '../core/unisim-lazy.js';
import { normalizeRegmap } from '../core/regmap.js';
import { generateRegmap } from '../core/regmap-hdl.js';
import { hdlText } from '../web/js/i18n-hdl.js';

await loadPrimitives();
const USE = 'library ieee; use ieee.std_logic_1164.all;';
const run = (sources, top = 't') => {
  const src = sources.map((s, i) => (typeof s === 'string' ? { path: `f${i}.vhd`, text: s } : s));
  const r = simulate([...primitiveSources(src), ...src], top, { until: 1e8 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map((d) => d.message), []);
  return { said: r.sim.log.filter((l) => l.kind !== 'warning').map((l) => l.text.trim()), warnings: r.sim.log.filter((l) => l.kind === 'warning').map((l) => `${l.line}: ${l.text}`) };
};
// each expression (a boolean) for c = the values, one line an expression from the 6th
const table = (values, exprs, { use = '', decl = 'signal c : std_logic;' } = {}) => run([`${USE} ${use}
entity t is end;
architecture a of t is ${decl}
begin
process begin
for k in 0 to 0 loop
${exprs.map((e) => `null; ${[...values].map((v) => `c <= ${v.length > 1 ? `"${v}"` : `'${v}'`}; wait for 1 ns; if ${e} then report "T"; else report "F"; end if;`).join(' ')}`).join('\n')}
end loop; wait; end process;
end;`]);
const weak = (line, v, l, name = 'c', what = 'comparison') => `${line}: the weak value '${v}' of ${name} is not '${l}' in this ${what}: to_X01(${name}) reads its level`;

test("#11184 = and /= of std_logic: 'H' is not '1', 'L' is not '0', said once a line", () => {
  const r = table('1H0L', ["c = '1'", "c = '0'", "c /= '1'", "c /= '0'"]);
  assert.equal(r.said.join(''), 'TFFF' + 'FFTF' + 'FTTT' + 'TTFT');
  assert.deepEqual(r.warnings, [weak(7, 'H', '1'), weak(8, 'L', '0'), weak(9, 'H', '1'), weak(10, 'L', '0')]);
});

test('#11184 no warning where the weak value is meant, or its level is read', () => {
  const r = table('1H0L', ["to_X01(c) = '1'", "c = 'H'", "c = '1' or c = 'H'", "to_bit(c) = '1'"]);
  assert.equal(r.said.join(''), 'TTFF' + 'FTFF' + 'TTFF' + 'TTFF');
  assert.deepEqual(r.warnings, [weak(9, 'H', '1')]);   // (`c = '1'` there is a comparison of its own)
});

test("#11184 to_X01 gives '0', '1' or 'X' alone: of 'Z', 'W' and '-' too", () => {
  assert.deepEqual(table('1H0LZWX-', ["to_X01(c) = '1'", "to_X01(c) = '0'", "to_X01(c) = 'X'", "to_X01(c) = 'Z'"]), { said: [...'TTFFFFFF', ...'FFTTFFFF', ...'FFFFTTTT', ...'FFFFFFFF'], warnings: [] });
  assert.deepEqual(table(['ZHL-', 'WX01'], ['to_X01(c) = "X10X"', 'to_X01(c) = "XX01"'], { decl: 'signal c : std_logic_vector(3 downto 0);' }), { said: ['T', 'F', 'F', 'T'], warnings: [] });
});

test('#11184 a case takes another choice, others or none', () => {
  const r = run([`${USE}
entity t is end;
architecture a of t is signal c : std_logic; begin
process begin
for k in 0 to 3 loop
  case k is when 0 => c <= '1'; when 1 => c <= 'H'; when 2 => c <= 'L'; when others => c <= '0'; end case; wait for 1 ns;
  case c is when '1' => report "one"; when '0' => report "zero"; when others => report "others"; end case;
  case c is when '1' | 'H' => report "high"; when others => report "low"; end case;
end loop; wait; end process;
end;`]);
  assert.deepEqual(r.said, ['one', 'high', 'others', 'high', 'others', 'low', 'zero', 'low']);
  assert.deepEqual(r.warnings, [weak(7, 'H', '1', 'c', 'case')]);
});

test("#11184 clk'event and clk = '1' misses an edge to 'H'; rising_edge sees it", () => {
  const r = run([`${USE}
entity t is end;
architecture a of t is signal clk : std_logic := '0'; signal n, m : integer := 0; begin
process (clk) begin
  if clk'event and clk = '1' then n <= n + 1; end if;
  if rising_edge(clk) then m <= m + 1; end if;
end process;
process begin clk <= 'H'; wait for 1 ns; clk <= 'L'; wait for 1 ns; clk <= '1'; wait for 1 ns; clk <= 'H'; wait for 1 ns; report integer'image(n) & integer'image(m); wait; end process;
end;`]);
  assert.deepEqual(r.said, ['12']);
  assert.deepEqual(r.warnings, [weak(5, 'H', '1', 'clk')]);
});

test("#11184 std_logic_vector: std_logic_1164's = value by value; numeric_std's and Synopsys's by level", () => {
  const v = { decl: 'signal c : std_logic_vector(1 downto 0);' }, values = ['11', '1H', 'H0'];
  const own = table(values, ['c = "11"', 'c /= "10"'], v);
  assert.equal(own.said.join(''), 'TFF' + 'TTT');
  assert.deepEqual(own.warnings, ['7: the weak value "1H" of c is not "11" in this comparison: to_X01(c) reads its level', '8: the weak value "H0" of c is not "10" in this comparison: to_X01(c) reads its level']);
  for (const o of [{ ...v, use: 'use ieee.std_logic_unsigned.all;' }, { use: 'use ieee.numeric_std.all;', decl: 'signal c : unsigned(1 downto 0);' }]) {
    const r = table(values, ['c = "11"', 'c /= "10"'], o);
    assert.equal(r.said.join(''), 'TTF' + 'TTF');
    assert.deepEqual(r.warnings, []);
  }
});

const PULLED = (read) => `${USE}
library unisim; use unisim.vcomponents.all;
entity t is end;
architecture a of t is signal s, o : std_logic; signal en : std_logic := '0'; begin
  p : PULLUP port map (O => s);
  ${read}
  process begin wait for 1 ns; if o = '1' then report "high"; else report "low"; end if; en <= '1'; wait for 1 ns; if o = '1' then report "high"; else report "low"; end if; wait; end process;
end;`;
test('#11184 a pulled-up pin read through IOBUF or IBUF is a strong 1: no warning', () => {
  for (const read of ["b : IOBUF port map (I => '0', T => not_en, O => o, IO => s);", "s <= '0' when en = '1' else 'Z'; b : IBUF port map (I => s, O => o);"]) {
    const text = PULLED(read).replace('signal en ', "signal not_en : std_logic; signal en ").replace('  p :', '  not_en <= not en; p :');
    assert.deepEqual(run([text]), { said: ['high', 'low'], warnings: [] }, read);
  }
});

test("#11184 mixed languages: a VHDL 'H' stays weak through a Verilog net; a Verilog tri1 is a '1'", () => {
  const vhd = `${USE}
entity r is port (s : in std_logic; q : out std_logic); end; architecture a of r is begin
q <= '1' when s = '1' else '0'; end;
${USE}
entity p is port (s : inout std_logic); end; architecture a of p is begin s <= 'H'; end;`;
  const go = (body) => run([vhd, { path: 't.v', text: `module t; ${body} endmodule` }]);
  assert.deepEqual(go('wire w, q; p x(w); r u(w, q); initial #1 $display("%b %b %b", w, q, w === 1\'b1);'), { said: ['1 0 1'], warnings: [weak(3, 'H', '1', 's')] });
  assert.deepEqual(go('tri1 w; wire q; r u(w, q); initial #1 $display("%b %b", w, q);'), { said: ['1 1'], warnings: [] });
});

const design = (text) => { const d = elaborate(compile([{ path: 't.vhd', text }]), 't'); assert.deepEqual(d.diags, []); return d; };
const unit = (body, decl = '') => `${USE}\nentity t is port (s : in std_logic; q : out std_logic); end;\narchitecture a of t is ${decl} begin\n${body}\nend;`;
test('#11184 the synthesis is by level, as before: a weak constant is its 0 or 1', () => {
  const text = (v) => toVerilog(design(unit(`q <= s when k = '1' else '0';`, `constant k : std_logic := '${v}';`)), {}).text;
  // (left for Yosys to work out, a comparison of two constants)
  assert.equal(text('H').replace("(1'h1 == 1'h1)", "1'h1"), text('1'));
  assert.equal(text('L').replace("(1'h0 == 1'h1)", "1'h0"), text('0'));
});

test('#11184 the compiled engine, of 0 and 1 alone, leaves a design with a weak value to the event-driven one', async () => {
  const at = (body, decl) => weakValue(design(unit(body, decl)));
  assert.equal(at("q <= 'H';"), 't.vhd, line 4');
  assert.equal(at("q <= '1' when s = 'H' else '0';"), 't.vhd, line 4');
  assert.equal(at("q <= '1' when s /= 'L' else '0';"), 't.vhd, line 4');
  assert.equal(at('q <= f;', "function f return std_logic is begin return 'H'; end;"), 't.vhd, line 4');
  assert.equal(at('q <= w;', "signal w : std_logic := 'L';"), 'the initial value of w');
  for (const body of ["q <= '1' when s = '1' or s = 'H' else '0';", 'q <= to_X01(s);', "process (s) begin case s is when '1' | 'H' => q <= '1'; when others => q <= '0'; end case; end process;"]) assert.equal(at(body), null, body);
  await assert.rejects(netlistOf(design(unit("q <= 'H';")), { run: () => assert.fail('not synthesized') }), /^(Compile)?Error: the compiled simulator has no weak values \('H', 'L', 'W'\): t\.vhd, line 4$/);
});

test("#11184 the register map's I2C module reads its lines by level", () => {
  const map = normalizeRegmap({ format: 'silinx-regmap', version: 1, name: 'regs', bus: 'i2c', address: 0x42, registers: [{ name: 'duty', addr: 0, access: 'rw', width: 8 }] });
  const code = generateRegmap(map, { lang: 'vhdl' }).code;
  const r = run([code, `${USE}
entity t is end;
architecture a of t is signal clk : std_logic := '0'; signal scl, sda : std_logic; signal duty : std_logic_vector(7 downto 0); begin
  scl <= 'H'; sda <= 'H'; clk <= not clk after 10 ns when now < 80 us else '0';
  u : entity work.regs port map (clk => clk, scl => scl, sda => sda, duty => duty);
  process
    procedure half is begin wait for 1 us; end;
    procedure put(b : std_logic_vector(7 downto 0)) is begin
      for i in 7 downto 0 loop
        if b(i) = '0' then sda <= '0'; else sda <= 'Z'; end if; half; scl <= 'Z'; half; scl <= '0';
      end loop;
      sda <= 'Z'; half; scl <= 'Z'; half; report std_logic'image(to_X01(sda)); scl <= '0';
    end;
  begin
    scl <= 'Z'; sda <= 'Z'; half; sda <= '0'; half; scl <= '0';
    put("10000100"); put("00000000"); put("10100101"); half;
    report integer'image(conv_integer(unsigned(duty))); wait;
  end process;
end;`.replace(USE, `${USE} use ieee.std_logic_arith.all;`)]);
  assert.deepEqual(r, { said: ["'0'", "'0'", "'0'", '165'], warnings: [] });
});

test('#11184 the warning in Portuguese', () => {
  assert.equal(hdlText("the weak value 'H' of sda is not '1' in this comparison: to_X01(sda) reads its level"), "o valor fraco 'H' de sda não é '1' nesta comparação: to_X01(sda) lê o seu nível");
  assert.equal(hdlText("the weak value 'L' of c is not '0' in this case: to_X01(c) reads its level"), "o valor fraco 'L' de c não é '0' neste case: to_X01(c) lê o seu nível");
  assert.equal(hdlText('the weak value "1H" is not "11" in this comparison: to_01 reads its level'), 'o valor fraco "1H" não é "11" nesta comparação: to_01 lê o seu nível');
});
