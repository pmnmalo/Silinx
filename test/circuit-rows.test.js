// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A circuit's rows in the Design pane's hierarchy (#8223, core/circuit-rows.js): its ICs (`U1 : SN74LS04`, the 74 and the
// 4000 series) and its virtual chips (`U5 : helper`), in the natural order of their instances, its other parts none; the
// bench's, then the modules no chip of it uses. On the examples' benches and circuits; withInstances (core/module-uses.js)
// with them, the MCP's project_info's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { circuitChips, benchChipRows, circuitModuleName } from '../core/circuit-rows.js';
import { withInstances } from '../core/module-uses.js';
import { compile } from '../core/compile.js';
import { partDef } from '../core/circuit-parts.js';

const model = (p) => JSON.parse(fs.readFileSync(new URL(`../examples/${p}`, import.meta.url), 'utf8'));
const said = (rows) => rows.map((r) => (r.kind === 'ic' ? `${r.instance} : ${r.chip}` : r.kind === 'chip' ? `${r.instance} : ${r.module} [virtual]` : r.module));

test('#8223 circuitChips: the examples\' ICs, each its instance and its chip; their other parts none', () => {
  assert.deepEqual(said(circuitChips(model('gates-circuit/bench/bench.circ.json'))), ['U1 : SN74LS04', 'U2 : SN74LS10', 'U3 : SN74LS10', 'U4 : SN74LS20']);
  assert.deepEqual(said(circuitChips(model('stopwatch-circuit/bench/bench.circ.json'))), ['U1 : SN74LS08', 'U2 : SN74LS90', 'U3 : SN74LS90', 'U4 : SN74LS47', 'U5 : SN74LS47']);
  assert.deepEqual(said(circuitChips(model('lock-circuit/src/sync.circ.json'))), ['U1 : SN74LS175']);
  // (a bench of a project with a device: its ICs, its board none)
  assert.deepEqual(said(circuitChips(model('blinky-esp32c3/bench/bench.circ.json'))), ['U1 : SN74LS595', 'U2 : SN74LS595']);
  // (a bench of devices alone: none)
  assert.deepEqual(circuitChips(model('uart-avr/bench/bench.circ.json')), []);
  // (each IC's data: its id, its type, its title, the library's)
  assert.deepEqual(circuitChips(model('gates-circuit/bench/bench.circ.json'))[0], { kind: 'ic', instance: 'U1', chip: 'SN74LS04', type: '7404', title: partDef('7404').title, id: 'U1' });
  // (every IC on the examples' benches is the library's: its chip its part's name, SN74… or CD4…)
  for (const e of fs.readdirSync(new URL('../examples/', import.meta.url)).filter((d) => fs.existsSync(new URL(`../examples/${d}/bench/bench.circ.json`, import.meta.url)))) {
    for (const c of circuitChips(model(`${e}/bench/bench.circ.json`)).filter((x) => x.kind === 'ic')) assert.match(c.chip, /^(SN74|CD4)/, `${e} ${c.instance}`);
  }
});

test('#8223 circuitChips: the 4000 series, the virtual chips and the ICs in the natural order of their instances, a label first', () => {
  const m = { parts: [{ id: 'U10', type: '4011' }, { id: 'U2', type: 'module:helper' }, { id: 'U1', type: '7400', label: 'gate' }, { id: 'D1', type: 'led' }, { id: 'S1', type: 'logic-switch' },
    { id: 'F1', type: 'fpga-basys2' }, { id: 'X1', type: 'no-such-part' }, { id: 'U3', type: 'chip:xc3s250e-pq208' }] };
  assert.deepEqual(said(circuitChips(m)), ['gate : SN74LS00', 'U2 : helper [virtual]', 'U10 : CD4011B']);
  assert.deepEqual(circuitChips(m).map((c) => c.id), ['U1', 'U2', 'U10']);
  // (no model, none; a model with no parts, none)
  assert.deepEqual(circuitChips(null), []);
  assert.deepEqual(circuitChips({}), []);
});

test('#8223 benchChipRows: the chips, then the modules no chip uses, each its name alone, in their order; a use in any case', () => {
  const m = { parts: [{ id: 'U5', type: 'module:helper' }, { id: 'U1', type: '7404' }] };
  assert.deepEqual(said(benchChipRows(m, ['Helper', 'spare', 'alpha'])), ['U1 : SN74LS04', 'U5 : helper [virtual]', 'spare', 'alpha']);
  assert.deepEqual(benchChipRows(null, ['spare']), [{ kind: 'module', module: 'spare' }]);
  assert.deepEqual(benchChipRows(m), circuitChips(m));
  assert.equal(circuitModuleName('src/sync.circ.json'), 'sync');
  assert.equal(circuitModuleName('Gates.CIRC.JSON'), 'Gates');
});

// (a Verilog module `n` instantiating `kids`, [instance, module])
const V = (n, kids = []) => `module ${n}(input a, output y);\n${kids.map(([i, k]) => `  ${k} ${i} (.a(a), .y());\n`).join('')}  assign y = a;\nendmodule\n`;

test('#8223 withInstances: a bench\'s ICs and its virtual chips with their instances, its modules no chip uses; a circuit module\'s rows its chips', () => {
  const lib = compile([{ path: 'src/top.v', text: V('top', [['u_c', 'circ'], ['u_l', 'leaf']]) }, { path: 'src/circ.v', text: V('circ', [['u_U1', 'circ_sn74ls04']]) },
    { path: 'src/circ_sn74ls04.v', text: V('circ_sn74ls04') }, { path: 'src/leaf.v', text: V('leaf') }, { path: 'src/helper.v', text: V('helper', [['h1', 'leaf']]) }, { path: 'src/spare.v', text: V('spare') }]);
  const circuits = { 'src/circ.circ.json': { parts: [{ id: 'U1', type: '7404' }, { id: 'U2', type: 'module:leaf' }] }, 'bench.circ.json': { parts: [{ id: 'U5', type: 'module:helper' }, { id: 'U1', type: '4011' }] } };
  const tree = { kind: 'bench', node: 'bench', circuit: 'bench.circ.json', children: [{ kind: 'node', node: 'fpga', children: [] }] };
  const circuitOf = (m) => (String(m).toLowerCase() === 'circ' ? circuitChips(circuits['src/circ.circ.json']) : null);
  const lines = (r, d = 0) => [`${'  '.repeat(d)}${r.kind === 'ic' ? `${r.instance} : ${r.chip}` : r.kind === 'module' ? r.module : r.instance ? `${r.instance} : ${r.module}` : r.node}`, ...r.children.flatMap((c) => lines(c, d + 1))];
  const out = withInstances(tree, lib, { topOf: () => 'top', chipsOf: (c) => benchChipRows(circuits[c], ['helper', 'spare']), circuitOf });
  assert.deepEqual(lines(out), ['bench', '  fpga', '    top : top', '      u_c : circ', '        U1 : SN74LS04', '        U2 : leaf', '      u_l : leaf', '  U1 : CD4011B', '  U5 : helper', '    h1 : leaf', '  spare']);
  assert.deepEqual(out.children.slice(1).map((r) => r.kind), ['ic', 'chip', 'module']);
  assert.deepEqual(out.children[1], { kind: 'ic', instance: 'U1', chip: 'CD4011B', type: '4011', children: [] });
  // (no circuitOf: the circuit's HDL's instances, as before)
  assert.deepEqual(lines(withInstances(tree, lib, { topOf: () => 'top' })), ['bench', '  fpga', '    top : top', '      u_c : circ', '        u_U1 : circ_sn74ls04', '      u_l : leaf']);
});
