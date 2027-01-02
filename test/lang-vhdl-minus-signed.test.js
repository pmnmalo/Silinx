// VHDL: numeric_std's - and abs of one operand are a signed's alone, so what they give is a signed even of bits joined, - (e & f): a function of a
// package's name that the design declares for an unsigned is not the one called with it, one for a signed is (#12113). The values are GHDL 6.1.0's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';

// what the bench reports of the statement s, e and f '0' and '1', with no message of any kind, Check Syntax's too
const value = (own, s, std) => {
  const src = [{ path: 't.vhd', lang: 'vhdl', std, vhdl2008: std === '2008', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb is end;
architecture a of tb is
${own}
signal e : std_logic := '0'; signal f : std_logic := '1'; signal s : signed(2 downto 0);
begin
${s}
process begin wait for 1 ns; report integer'image(to_integer(s)); wait; end process;
end;` }];
  const r = simulate(src, 'tb', { until: 1e8 });
  assert.deepEqual([...(r.errors ?? []), ...(r.design?.diags ?? [])].map(x => x.message), [], s);
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: src, lint: false }).diags.map(x => x.message), [], s);
  return r.sim.log.map(l => `${l.kind === 'warning' ? 'warning ' : ''}${l.text.trim()}`);
};
const SHIFT = 'function shift_left(x : unsigned; n : natural) return unsigned is begin return "011"; end;';
const RESIZE = 'function resize(x : unsigned; n : natural) return unsigned is begin return "011"; end;';
const TWO = 'function h(x : unsigned) return signed is begin return "011"; end; function h(x : signed) return signed is begin return x; end;';

for (const std of ['1993', '2008']) {
  test(`#12113 the package's function of - or abs of bits joined, not the design's of an unsigned (VHDL-${std})`, () => {
    for (const [own, s, v] of [
      [SHIFT, "s <= shift_left(- ('0' & e & f), 1);", '-2'], [SHIFT, "s <= shift_left(abs ('1' & e & f), 1);", '-2'], [SHIFT, "s <= shift_left(- (- ('0' & e & f)), 1);", '2'],
      [RESIZE, 's <= resize(- (e & f), 3);', '-1'], [RESIZE, 's <= resize(abs (f & e), 3);', '-2'],
    ]) assert.deepEqual(value(own, s, std), [v], s);
  });
  test(`#12113 of the design's two, the one of a signed (VHDL-${std})`, () => {
    assert.deepEqual(value(TWO, "s <= h(- ('0' & e & f));", std), ['-1']);
    assert.deepEqual(value(TWO, "s <= h(abs ('1' & e & f));", std), ['3']);
  });
  test(`#12113 the design's own is still the one of an unsigned (VHDL-${std})`, () => {
    assert.deepEqual(value(`${SHIFT} signal u : unsigned(2 downto 0) := "100";`, 's <= signed(shift_left(u, 1));', std), ['3']);
  });
}
