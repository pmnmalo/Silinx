// An IC's core, written once in VHDL, in a circuit's HDL (core/circuit-hdl-core.js, #4397): its own text in VHDL; in Verilog
// Silinx's translation of it, by the writer the circuits take alone (#9688: the page's start-up needs no writer of VHDL),
// the same the whole translator gives; its module named after the circuit's chip, compiled with no message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coreText } from '../core/circuit-hdl-core.js';
import { PARTS } from '../core/circuit-parts.js';
import { compile } from '../core/compile.js';
import { translateSource } from '../core/translate.js';
import { loadTranslator } from '../core/translate-lazy.js';

await loadTranslator();   // (the circuits' Verilog, #10009)

const CORES = Object.values(PARTS).filter((d) => d.core?.vhdl && !d.core.verilog);
const textOf = (d, V) => { const L = []; coreText(L, `u1_${d.type}`, d, V); return L; };
const named = (d, text) => text.replace(new RegExp(`\\b${d.core.entity}\\b`, 'g'), `u1_${d.type}_core`);

test('each core in VHDL: its own text, the entity named after the chip', () => {
  assert.ok(CORES.length >= 60, String(CORES.length));
  for (const d of CORES) {
    const [head, ...body] = textOf(d, true);
    assert.equal(head, `-- ${d.chip}'s model (Silinx's, written in VHDL)`);
    assert.equal(body.join('\n').trim(), named(d, d.core.vhdl.trim()), d.type);
  }
});

test('each core in Verilog: the translator\'s text but its header, one module, compiled with no message', () => {
  for (const d of CORES) {
    const [head, ...body] = textOf(d, false), text = body.join('\n').trim();
    assert.equal(head, `// ${d.chip}'s model (Silinx's, written in VHDL and translated)`);
    const t = translateSource(d.core.vhdl, { path: `${d.core.entity}.vhd`, to: 'verilog' });
    assert.deepEqual([t.ok, t.errors], [true, []], d.type);
    assert.equal(text, named(d, t.text.split('\n').filter((l) => !/^\/\//.test(l)).join('\n').trim()), d.type);
    const lib = compile([{ path: 'core.v', text }]);
    assert.deepEqual(lib.errors, [], d.type);
    assert.deepEqual([...text.matchAll(/^module (\w+)/gm)].map((m) => m[1]), [`u1_${d.type}_core`], d.type);
  }
});

test('a core that cannot be translated: an error that names the chip, the line and why', () => {
  const d = { type: 'bad', chip: 'BAD', core: { entity: 'bad_core', vhdl: 'library ieee;\nuse ieee.std_logic_1164.all;\nentity bad_core is port (a : in std_logic; y : out std_logic); end bad_core;\narchitecture rtl of bad_core is\nbegin\n  process begin wait on a until a = \'1\' for 3 ns; y <= a; end process;\nend rtl;\n' } };
  assert.throws(() => coreText([], 'u1', d, false), /^Error: bad's core cannot be translated to Verilog: line 6: /);
});
