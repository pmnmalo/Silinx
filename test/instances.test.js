// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A module's instances (core/hier-order.js, moved from web/js/app.js, #7198): its instances in its source's order, a generate
// loop's and branch's label their prefix, an else-if chain's branches each once; web/js/app.js exports the same function.
// The repository's examples: the same as app.js's of before (its text, copied here as it was).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compile } from '../core/compile.js';
import { instancesOf } from '../core/hier-order.js';
import { genChain } from '../core/util.js';

// web/js/app.js's instancesOf as it was before the move (#7198), the reference
function before(mod) {
  const out = [];
  const visit = (items, prefix) => {
    for (const it of items || []) {
      if (it.kind === 'instance') out.push({ name: prefix + it.name, module: it.module, loc: it.loc });
      if (it.kind === 'generate_for') visit(it.items, `${prefix}${it.label}.`);
      if (it.kind === 'generate_if') {
        for (const g of genChain(it)) {
          visit(g.then, prefix + (g.label ? g.label + '.' : ''));
          if (!g.elseChain) visit(g.else, prefix);
        }
      }
    }
  };
  visit(mod.items, '');
  return out;
}

test('#7198 instancesOf: a generate loop\'s and a branch\'s label their prefix', () => {
  const lib = compile([{ path: 'top.vhd', text: `library ieee;
use ieee.std_logic_1164.all;
entity leaf is port (a : in std_logic; y : out std_logic); end leaf;
architecture r of leaf is begin y <= a; end r;
library ieee;
use ieee.std_logic_1164.all;
entity top is generic (G : boolean := true); port (a : in std_logic_vector(1 downto 0); y : out std_logic_vector(1 downto 0)); end top;
architecture r of top is
begin
  u0 : entity work.leaf port map (a(0), y(0));
  g : for i in 1 to 1 generate
    u : entity work.leaf port map (a(i), open);
  end generate;
  c : if G generate
    v : entity work.leaf port map (a(1), y(1));
  end generate;
end r;
` }]);
  assert.deepEqual(instancesOf(lib.modules.get('top')).map((x) => [x.name, x.module]), [['u0', 'leaf'], ['g.u', 'leaf'], ['c.v', 'leaf']]);
  assert.deepEqual(instancesOf(lib.modules.get('leaf')), []);
});

test('#7198 every example\'s modules: their instances as web/js/app.js\'s of before gave them', () => {
  const root = path.join(import.meta.dirname, '..', 'examples');
  let n = 0;
  for (const e of fs.readdirSync(root)) {
    let pj;
    try { pj = JSON.parse(fs.readFileSync(path.join(root, e, 'silinx.json'), 'utf8')); } catch { continue; }
    const srcs = (pj.files || []).filter((f) => /^(vhdl|verilog)$/.test(f.lang)).map((f) => ({ path: f.path, text: fs.readFileSync(path.join(root, e, f.path), 'utf8') }));
    let lib;
    try { lib = compile(srcs); } catch { continue; }
    for (const m of lib.modules.values()) { if (m.kind === 'package') continue; assert.deepEqual(instancesOf(m), before(m), `${e}: ${m.name}`); n++; }
  }
  assert.ok(n > 50, `${n} modules`);
});
