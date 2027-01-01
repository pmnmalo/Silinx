// VHDL's 'pred of a descending integer subtype (#11955): the value before, as 'succ is the next, whatever the direction (IEEE 1076-1993, 14.1);
// 'leftof and 'rightof follow it. The values are GHDL 6.1.0's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { runCells } from './diff-synth.js';

const ATTRS = ['pred', 'succ', 'leftof', 'rightof'];

test("#11955 'pred, 'succ, 'leftof and 'rightof of a descending, an ascending and an enumeration's type", () => {
  const all = ['n', 'm', 'integer'].map(t => `report ${ATTRS.map(a => `integer'image(${t}'${a}(5)) & integer'image(${t}'${a}(i))`).join(' & " " & ')};`).join('\n');
  const text = `entity t is end;
architecture a of t is subtype n is integer range 9 downto 0; subtype m is integer range 0 to 9; type e is (e0, e1, e2);
begin process variable i : integer := 7; begin ${all} report ${ATTRS.map(a => `e'image(e'${a}(e1))`).join(' & " " & ')}; wait; end process; end;`;
  const sources = [{ path: 't.vhd', lang: 'vhdl', text }];
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources, lint: false }).diags, []);
  const r = simulate(sources, 't', { until: 1 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags], []);
  assert.deepEqual(r.sim.log.map(l => `${l.kind}: ${l.text}`), ['note: 46 68 68 46', 'note: 46 68 46 68', 'note: 46 68 46 68', 'note: e0 e2 e0 e2']);
});

test('#11955 in the circuit', async () => {
  const text = `entity g is port (a : in integer range 1 to 8; p, s, l, r : out integer range 0 to 15); end;
architecture r of g is subtype n is integer range 9 downto 0; begin p <= n'pred(a); s <= n'succ(a); l <= n'leftof(a); r <= n'rightof(a); end;`;
  const lines = [], syn = await synthesizeOpen(elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text }]), 'g'), { run: yosysNode, onLine: l => lines.push(l) });
  assert.deepEqual(lines.filter(l => /warning/i.test(l)), []);
  const out = runCells(readYosysJson(syn.files[`${syn.top}.json`], { top: syn.top }), { clocks: [], sim: {}, stim: [1n, 5n, 8n].map(a => ({ a })), outs: ['p', 's', 'l', 'r'] });
  assert.deepEqual(out.map(o => ['p', 's', 'l', 'r'].map(n => Number(o[n].v))), [[0, 2, 2, 0], [4, 6, 6, 4], [7, 9, 9, 7]]);
});
