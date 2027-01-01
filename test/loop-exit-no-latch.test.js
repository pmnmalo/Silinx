// A loop that gives a variable and is then left with exit (#11910): its first turn always gives the variable, so the circuit has no latch and
// the synthesis warns of none; both forms of the issue, and one whose variable is not always given, which keeps its latch and its warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffSynth } from './diff-synth.js';

const loop = body => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity t is port (a, b, d : in std_logic; y : out std_logic); end;
architecture r of t is begin
  process (a, b, d) variable v : std_logic; begin
    for j in 0 to 2 loop ${body} end loop;
    y <= v;
  end process;
end;
` }];
const warnings = async body => {
  const r = await diffSynth({ name: 't', sources: loop(body), top: 't', sim: { cycles: 100 }, seed: 3 });
  assert.equal(r.status, 'pass', r.reason);
  return r.warnings.map(w => w.replace(/ from process .*/, ''));
};

test('#11910 exit when, after the variable is given: no warning', async () => assert.deepEqual(await warnings("v := d; exit when a = '1'; v := b;"), []));
test('#11910 if … then exit, after the variable is given: no warning', async () => assert.deepEqual(await warnings("v := d; if a = '1' then exit; end if; v := b;"), []));
test('#11910 exit before the variable is given: its latch, and the warning', async () =>
  assert.deepEqual(await warnings("exit when a = '1'; v := b;"), ['Warning: Latch inferred for signal `\\t.\\p0_v0\'', 'Warning: found logic loop in module t:']));
