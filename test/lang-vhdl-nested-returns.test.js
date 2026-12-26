// A VHDL function that calls itself and whose last turn returns from inside an if, a case or a loop, with nothing else after it
// (#11083, packages/silinx-hdl/src/elab-stmt.js bindTurnIf, turnCase, returns): its turns are told, so it is right in the simulator, in
// the compiled engine and synthesized; and one whose turns are truly not told still says so, the design checks ending (#10892).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { FAST_SYNTH } from '../packages/silinx-fpga/src/synth-open.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { flowFrontEnd, synthesizeOpen } from '../core/synth-front.js';
import { compiledOf, designOf } from './compiled-diff.js';
import { compareNetlist } from './diff-synth.js';

const S = 'std_logic_vector';
const vhdl = (f, call) => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity t is port (c : in ${S}(3 downto 0); e : in std_logic; k : in integer range 0 to 3; j : in integer; y : out ${S}(3 downto 0)); end t;
architecture a of t is
${f}
begin
y <= ${call};
end a;
` }];
// f(v, e, n): v's bits n to 0 where e is 1, as many zeros where it is not; its last turn is n = 0
const f = (body, decl = '') => `function f(v : ${S}; e : std_logic; n : natural) return ${S} is ${decl}begin ${body} end f;`;
const MORE = `if e = '1' then return v(n downto n) & f(v, e, n - 1); end if; return "0" & f(v, e, n - 1);`;
const EITHER = `if e = '1' then return v(0 downto 0); else return "0"; end if;`;
const FORMS = {
  'an if in an if': f(`if n = 0 then ${EITHER} end if; ${MORE}`),
  'an if with an elsif in an if': f(`if n = 0 then if e = '0' then return "0"; elsif v(0) = '1' then return "1"; else return "0"; end if; end if; ${MORE}`),
  'three ifs': f(`if n = 0 then if e = '1' then if v(0) = '1' then return "1"; else return "0"; end if; else return "0"; end if; end if; ${MORE}`),
  'a case in an if': f(`if n = 0 then case e is when '1' => return v(0 downto 0); when others => return "0"; end case; end if; ${MORE}`),
  'a case of a boolean, with no others': f(`if n = 0 then case b is when true => return v(0 downto 0); when false => return "0"; end case; end if; ${MORE}`, "variable b : boolean := e = '1'; "),
  'a case of the turn': f(`case n is when 0 => ${EITHER} when others => ${MORE} end case;`),
  'a case of the turn, its choices a range': f(`case n is when 1 to 3 => ${MORE} when others => ${EITHER} end case;`),
  'a case of the turn, what is after it for the others': f(`case n is when 0 => ${EITHER} when others => null; end case; ${MORE}`),
  'a condition of the turn and of a signal': f(`if n = 0 and e = '1' then return v(0 downto 0); elsif n = 0 then return "0"; end if; ${MORE}`),
  'a condition of a signal and of the turn': f(`if e = '1' and n > 0 then return v(n downto n) & f(v, e, n - 1); elsif n > 0 then return "0" & f(v, e, n - 1); elsif e = '1' then return v(0 downto 0); else return "0"; end if;`),
  'a condition of the turn or of a signal': f(`if n > 0 or e = '0' then if n > 0 then ${MORE} end if; return "0"; end if; return v(0 downto 0);`),
  'statements before each return': f(`if n = 0 then if e = '1' then r := v(0 downto 0); return r; else r := "0"; return r; end if; end if; ${MORE}`, `variable r : ${S}(0 downto 0); `),
  'a loop that returns': f(`if n = 0 then for i in 0 to 0 loop ${EITHER} end loop; end if; ${MORE}`),
  'a loop that may be left before it returns': f(`if n = 0 then for i in 0 to 1 loop exit when e = '0'; return v(0 downto 0); end loop; return "0"; end if; ${MORE}`),
  'a loop of no turn': f(`if n = 0 then for i in 1 to 0 loop return "1"; end loop; ${EITHER} end if; ${MORE}`),
  'a call after the returns': f(`if n = 0 then ${EITHER} return f(v, e, n); end if; ${MORE}`),
  'with an else': f(`if n = 0 then ${EITHER} else ${MORE} end if;`),
};
const extended = `"${'0'.repeat(3)}" & f(c, e, 0) when k = 0 else "00" & f(c, e, 1) when k = 1 else '0' & f(c, e, 2) when k = 2 else f(c, e, k)`;
// the call, and the last bit it gives
const CALLS = { 'its turns a constant': ['f(c, e, 3)', () => 3], "its turns a signal's": [extended, (k) => k] };

for (const [name, text] of Object.entries(FORMS)) {
  for (const [turns, [call, last]] of Object.entries(CALLS)) {
    test(`#11083 a function that calls itself, its last turn: ${name}; ${turns}`, async () => {
      const files = vhdl(text, call), d = designOf(files, 't'), compiled = await compiledOf(files, 't'), wrong = [];
      assert.deepEqual(d.diags, []);
      assert.deepEqual(flowFrontEnd(files, 't').errors, []);
      assert.deepEqual(compiled.warnings, []);
      const sim = new Simulator(d, {}), ports = new Map(d.top.ports.map((p) => [p.name, p.sig]));
      let time = 0;
      for (let x = 0; x < 128; x++) {
        const at = { c: x & 15, e: (x >> 4) & 1, k: x >> 5 }, want = at.e ? at.c & (2 ** (last(at.k) + 1) - 1) : 0;
        for (const [n, v] of Object.entries(at)) {
          sim.force(ports.get(n), V.fromInt(BigInt(v), ports.get(n).t.w, !!ports.get(n).t.s));
          compiled.set(n, v);
        }
        sim.run(++time * 1000);
        compiled.cycle(1);
        const got = [V.toBin(ports.get('y').val), Number(compiled.get('y'))];
        if (got[0] !== want.toString(2).padStart(4, '0') || got[1] !== want) wrong.push(`${JSON.stringify(at)}: ${got}, not ${want}`);
      }
      assert.deepEqual(wrong.slice(0, 3), []);
    });
  }
}

for (const name of ['an if in an if', 'a case of the turn', 'a condition of the turn and of a signal']) {
  test(`#11083 synthesized whole, its netlist as the source: ${name}`, async () => {
    const d = designOf(vhdl(FORMS[name], 'f(c, e, 3)'), 't'), r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, ...FAST_SYNTH });
    assert.deepEqual(r.warnings, []);
    const same = compareNetlist(d, r, { name });
    assert.equal(same.status, 'pass', same.report ?? same.reason);
  });
}

const UNKNOWN = "'f' calls itself a number of times that is not known: the length of what it returns, and its value, may be wrong (give its integer argument a range of 128 values at most)";
const CRASH = "'f' (t.vhd:4) calls itself more times than the synthesis can tell: write it with a loop, or give its integer argument a range of 128 values at most";
for (const [name, text, call] of [
  ['its argument any integer', FORMS['an if in an if'], 'f(c, e, j)'],
  ['its last turn returns only where a signal is 1', f(`if n = 0 then if e = '1' then return v(0 downto 0); end if; end if; ${MORE}`), 'f(c, e, 3)'],
  ['its last turn left by a loop that a signal ends', f(`if n = 0 then for i in 0 to 1 loop exit when e = '0'; return v(0 downto 0); end loop; end if; ${MORE}`), 'f(c, e, 3)'],
]) {
  test(`#11083 its turns truly not told, ${name}: the warning, no error of the checks, and what the synthesis says`, async () => {
    const files = vhdl(text, call);
    assert.deepEqual(designOf(files, 't').diags.map((x) => [x.severity, x.file, x.line, x.message]), [['warning', 't.vhd', 6, UNKNOWN]]);
    const front = flowFrontEnd(files, 't');
    assert.deepEqual(front.errors, []);
    await assert.rejects(synthesizeOpen(designOf(files, 't'), { run: yosysNode }), { message: CRASH });
  });
}
