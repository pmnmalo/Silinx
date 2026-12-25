// The MCP server's related views (#2834, server/mcp-views.js): related_view makes, read-only and writing nothing, the
// views the interface shows beside a source: an HDL source's translation (traffic's VHDL to Verilog, pong's Verilog to
// VHDL, a schematic ADD's carry in, #5853), a state diagram's ASM chart and its schematic (traffic's, its gate-level implementation, #4910), a truth table's
// schematic (traffic's lamps), a Petri net's state machine,
// each the same as the core's converters make; a truth table's results, as the editor's results panel (#2927); an ASM chart that is not a plain state machine, a state diagram with errors
// and the wrong kinds of source refused, each with its reason.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { translateSource } from '../core/translate.js';
import { fsmToAsm, normalizeFsm } from '../core/fsm.js';
import { schematicFromTable, normalizeTable, newTable, canonicalAsts, formatExpr, analyzeOutput } from '../core/logic.js';
import { newPetri } from '../core/petri.js';
import { petriToFsm } from '../core/petri-fsm.js';
import { circuitSchematic } from '../core/circuit-sch.js';
import { fsmSchematic } from '../core/fsm-schematic.js';
import { halfAdder } from './circuit-helpers.mjs';
import { normalizeDoc, symbolPins } from '../core/schdoc.js';
import { generateHdl } from '../core/schdoc-hdl.js';


let tmp;
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (args) => { const r = await call('related_view', args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (args, message) => { const r = await call('related_view', args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `related_view: ${message}`); };
const read = (project, f) => fs.readFileSync(path.join(P.projectDir(project), f), 'utf8');
const files = (project) => fs.readdirSync(P.projectDir(project), { recursive: true }).sort();

// (the expressions in the text notation, /a.b + c, set as the interface's Settings ▸ Boolean Notation sets it, #3915)
before(async () => { tmp = await scratchEnv('silinx-mcp-views-'); assert.equal((await call('set_notation', { notation: 'slash' })).isError, false); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('related_view: traffic\'s translation, ASM chart and table\'s schematic, as the core makes them, nothing written', async () => {
  await call('new_project_from_example', { name: 't', example: 'traffic-fpga' });
  const before = files('t');
  const hdl = await P.readSources('t');
  const sources = hdl.filter((s) => !s.missing && (s.lang === 'vhdl' || s.lang === 'verilog'));
  // the generated HDL in Verilog
  const tr = await ok({ project: 't', path: 'basys2/src/traffic.vhd', view: 'translation' });
  const want = translateSource(read('t', 'basys2/src/traffic.vhd'), { path: 'basys2/src/traffic.vhd', to: 'verilog', sources });
  assert.equal(want.ok, true);
  assert.equal(tr.text, want.text);
  assert.match(tr.text, /^module traffic/m);
  assert.deepEqual({ ...tr.data, text: undefined, untrusted: undefined }, { project: 't', path: 'basys2/src/traffic.vhd', view: 'translation', lang: 'verilog', name: 'traffic.v', text: undefined, untrusted: undefined });
  // (the source's names and text: labelled, #4174)
  assert.equal(tr.data.untrusted.content, 'the view of basys2/src/traffic.vhd, which holds its names and text');
  // the state diagram's ASM chart
  const asm = await ok({ project: 't', path: 'basys2/src/traffic.fsm.json', view: 'asm' });
  assert.deepEqual(asm.data.model, fsmToAsm(normalizeFsm(JSON.parse(read('t', 'basys2/src/traffic.fsm.json')))));
  assert.equal(asm.text, JSON.stringify(asm.data.model, null, 2));
  assert.ok(asm.data.model.nodes.filter((n) => n.type === 'state').length > 1);
  // the truth table's schematic
  const sch = await ok({ project: 't', path: 'basys2/src/lamps.bool.json', view: 'schematic' });
  assert.deepEqual(sch.data.model, schematicFromTable(normalizeTable(JSON.parse(read('t', 'basys2/src/lamps.bool.json')))));
  assert.deepEqual(files('t'), before);
});

// #5853: a schematic's ADD with its carry in, its VHDL (the carry unsigned'(0 => CI)) in Verilog, as the core makes it
test('related_view: a schematic ADD with CI, its generated VHDL\'s translation (#5853)', async () => {
  const sym = { id: 'S1', type: 'add', name: 'U1', x: 400, y: 400, params: { width: 4, cin: true, cout: true } };
  const ports = symbolPins(normalizeDoc({ symbols: [sym] }).symbols[0]).map((p, i) => ({ id: `P${i}`, name: p.name, dir: p.dir, width: p.width || 1, x: p.x, y: p.y }));
  const g = generateHdl(normalizeDoc({ name: 'adder', lang: 'vhdl', symbols: [sym], ports, wires: [], labels: [] }), {});
  assert.match(g.code, /\+ unsigned'\(0 => CI\);/);
  await call('new_project', { name: 'ci' });
  await call('write_file', { project: 'ci', path: 'src/adder.vhd', text: g.code });
  const tr = await ok({ project: 'ci', path: 'src/adder.vhd', view: 'translation' });
  assert.equal(tr.text, translateSource(g.code, { path: 'src/adder.vhd', to: 'verilog' }).text);
  assert.match(tr.text, /^ {4}assign U1_sum = \{1'b0, A\} \+ \{1'b0, B\} \+ CI;$/m);
});

test('related_view: a Verilog source in VHDL (an if generate\'s branches, #3501); a Petri net\'s state machine', async () => {
  await call('new_project_from_example', { name: 'p', example: 'pong-fpga' });
  const tr = await ok({ project: 'p', path: 'basys2/src/sevenseg.v', view: 'translation' });
  assert.equal(tr.data.lang, 'vhdl');
  assert.equal(tr.data.name, 'sevenseg.vhd');
  assert.match(tr.text, /^entity sevenseg is/m);
  // (an if generate's branches, its body kept, #3501)
  const gen = 'module gen #(parameter N = 0) (input [7:0] a, output [7:0] y);\n  if (N == 0) begin : zero\n    assign y = a;\n  end else if (N == 1) begin : one\n    assign y = a + 1;\n  end else begin : more\n    assign y = 0;\n  end\nendmodule\n';
  await call('write_file', { project: 'p', path: 'basys2/src/gen.v', text: gen });
  const g = await ok({ project: 'p', path: 'basys2/src/gen.v', view: 'translation' });
  assert.equal(g.text, translateSource(gen, { path: 'basys2/src/gen.v', to: 'vhdl' }).text);
  assert.match(g.text, /^ {4}one: if not \(N = 0\) and \(N = 1\) generate\n {8}y <= std_logic_vector\(unsigned\(a\) \+ 1\);$/m);
  const net = newPetri('ctl', 'vhdl');
  await call('write_file', { project: 'p', path: 'basys2/src/ctl.pn.json', text: JSON.stringify(net, null, 2) });
  const fsm = await ok({ project: 'p', path: 'basys2/src/ctl.pn.json', view: 'fsm' });
  const want = petriToFsm(net, { notation: 'slash' });   // (the notation set, #3915)
  assert.deepEqual([fsm.data.model, fsm.data.states, fsm.data.truncated], [want.fsm, want.states, !!want.truncated]);
});

test('related_view: a truth table\'s results, as its editor shows them: the canonical SOP and POS first, each with its list (#2927, #2952), each output\'s HDL logic (#2951)', async () => {
  await call('new_project', { name: 'q' });
  await call('write_file', { project: 'q', path: 'src/m.bool.json', text: JSON.stringify({ ...newTable('m', ['a', 'b', 'c'], ['f', 'z']), table: { f: '01X10X10', z: '00000000' } }) });
  const before = files('q');
  const r = await ok({ project: 'q', path: 'src/m.bool.json', view: 'results', notation: 'textbook' });
  // (the editor's order, #3065, #3939: the circuit's two choices, the Karnaugh map's and Quine-McCluskey's, the canonical ones (their list, then their
  // expression, #3069; their terms and literals, #3072), XOR, NAND, NOR)
  assert.equal(r.text, `Least gates: f = c ⊕ a·b   (1 term(s), 3 literal(s); gates: 1 AND2, 1 XOR2)
Least delay: f = c ⊕ a·b   (1 term(s), 3 literal(s); gates: 1 AND2, 1 XOR2)
Karnaugh map SOP: f = a'·c + b·c'   (2 term(s), 4 literal(s); gates: 2 AND2B1, 1 OR2)
Karnaugh map POS: f = (b + c)·(a' + c')   (2 term(s), 4 literal(s); gates: 1 AND2, 1 OR2, 1 OR2B2)
Quine-McCluskey SOP: f = a'·c + b·c'   (2 term(s), 4 literal(s); gates: 2 AND2B1, 1 OR2)
  Prime implicants: 0-1 a'·c, -01 b'·c, 01- a'·b, -10 b·c'
  Essential: b·c'
Quine-McCluskey POS: f = (b + c)·(a' + c')   (2 term(s), 4 literal(s); gates: 1 AND2, 1 OR2, 1 OR2B2)
  Prime implicants of the 0s: 0-0 a + c, -00 b + c, 10- a' + b, 1-1 a' + c'
  Essential: a' + c'
Canonical SOP: f = Σm(1, 3, 6) + d(2, 5)   (3 term(s), 9 literal(s); gates: 2 AND3B1, 1 AND3B2, 1 OR3)
  f = a'·b'·c + a'·b·c + a·b·c'
Canonical POS: f = ΠM(0, 4, 7) · D(2, 5)   (3 term(s), 9 literal(s); gates: 1 AND3, 1 OR3, 1 OR3B1, 1 OR3B3)
  f = (a + b + c)·(a' + b + c)·(a' + b' + c')
XOR form: f = c ⊕ a·b   (1 term(s), 3 literal(s); gates: 1 AND2, 1 XOR2)
NAND form: f = (((a·a)'·c)'·(b·(c·c)')')'   (2 term(s), 4 literal(s); gates: 5 NAND2)
NOR form: f = ((b + c)' + ((a + a)' + (c + c)')')'   (2 term(s), 4 literal(s); gates: 5 NOR2)
HDL logic: Least gates: f = c ⊕ a·b   (least gates: XOR form, 3 literal(s), 2 gate(s), delay 2)

Least gates: z = 0   (0 term(s), 0 literal(s); gates: none)
Least delay: z = 0   (0 term(s), 0 literal(s); gates: none)
Karnaugh map SOP: z = 0   (0 term(s), 0 literal(s); gates: none)
Karnaugh map POS: z = 0   (0 term(s), 0 literal(s); gates: none)
Quine-McCluskey SOP: z = 0   (0 term(s), 0 literal(s); gates: none)
  Prime implicants: none
  Essential: none
Quine-McCluskey POS: z = 0   (0 term(s), 0 literal(s); gates: none)
  Prime implicants of the 0s: --- 0
  Essential: 0
Canonical SOP: z = Σm()   (0 term(s), 0 literal(s); gates: none)
  z = 0
Canonical POS: z = ΠM(0, 1, 2, 3, 4, 5, 6, 7)   (8 term(s), 24 literal(s); gates: 1 AND2, 1 AND3, 1 AND5, 1 OR3, 3 OR3B1, 3 OR3B2, 1 OR3B3)
  z = (a + b + c)·(a + b + c')·(a + b' + c)·(a + b' + c')·(a' + b + c)·(a' + b + c')·(a' + b' + c)·(a' + b' + c')
NAND form: z = 0   (0 term(s), 0 literal(s); gates: none)
NOR form: z = 0   (0 term(s), 0 literal(s); gates: none)
HDL logic: Least gates: z = 0   (least gates: minimal SOP, 0 literal(s), 0 gate(s), delay 0)`);
  assert.deepEqual([r.data.view, r.data.notation, r.data.inputs, r.data.outputs.map(o => o.output)], ['results', 'textbook', ['a', 'b', 'c'], ['f', 'z']]);
  // the canonical forms' terms, literals and gates, as the editor's (#3072)
  assert.deepEqual(r.data.outputs[0].canonicalCost, {
    sop: { terms: 3, literals: 9, gates: { and: 3, or: 1, not: 3, inputs: 12, literals: 9 } },
    pos: { terms: 3, literals: 9, gates: { and: 1, or: 3, not: 3, inputs: 12, literals: 9 } },
  });
  // the editor's default notation, the core's canonical forms
  const s = await ok({ project: 'q', path: 'src/m.bool.json', view: 'results' });
  assert.equal(s.data.notation, 'slash');
  assert.equal(s.data.outputs[0].canonicalSop, `f = ${formatExpr(canonicalAsts('01X10X10', ['a', 'b', 'c']).sop, 'slash')}`);
  assert.equal(s.data.outputs[0].canonicalPos, 'f = (a + b + c).(/a + b + c).(/a + /b + /c)');
  assert.deepEqual(files('q'), before);
  await fails({ project: 'q', path: 'src/m.bool.json', view: 'results', notation: 'latex' }, 'notation: one of engineering, slash, logic, vhdl, verilog, slash-compact, textbook, compact, ascii');
});

test('related_view results: every minimal solution when there are several (#2928), the one used marked (#2950); one: none listed', async () => {
  await call('new_project', { name: 'sol' });
  // the cyclic chart Σm(0,1,2,5,6,7): two minimal SOPs, one POS; z: 64 or more (the cap)
  const doc = { ...newTable('cyc', ['a', 'b', 'c'], ['f']), table: { f: '11100111' } };
  await call('write_file', { project: 'sol', path: 'src/cyc.bool.json', text: JSON.stringify(doc) });
  const r = await ok({ project: 'sol', path: 'src/cyc.bool.json', view: 'results' });
  const A = analyzeOutput(normalizeTable(doc), 'f'), sop = r.data.outputs[0].kmap.sop, pos = r.data.outputs[0].kmap.pos;
  assert.deepEqual(sop.solutions.map(x => x.expr), A.sop.alternatives.map(a => `f = ${formatExpr(a.ast, 'slash')}`));
  assert.deepEqual(sop.solutions.map(x => x.expr), ['f = /a./b + b./c + a.c', 'f = /a./c + /b.c + a.b']);
  assert.equal(sop.expr, sop.solutions[0].expr);
  assert.deepEqual(sop.solutions.map(x => [x.terms, x.literals, x.gates]), A.sop.alternatives.map(a => [3, 6, a.gates]));
  assert.deepEqual([sop.many, pos.many, pos.solutions.length, pos.solutions[0].expr], [false, false, 1, pos.expr]);
  assert.ok(r.text.includes(`Karnaugh map SOP: f = /a./b + b./c + a.c   (3 term(s), 6 literal(s); gates: 1 AND2, 1 AND2B1, 1 AND2B2, 1 OR3)
  2 minimal solutions exist.
  Solution 1 of 2: f = /a./b + b./c + a.c   (used)
  Solution 2 of 2: f = /a./c + /b.c + a.b
Karnaugh map POS: `), r.text);
  assert.doesNotMatch(r.text.slice(r.text.indexOf('Karnaugh map POS')), /minimal solutions|Solution \d/);
  // the cap: the first 64
  const many = { ...newTable('many', ['a', 'b', 'c', 'd', 'e'], ['f']), table: { f: '0X1X1X1X1101XXX0X11XX0X0X1X0011X' } };
  await call('write_file', { project: 'sol', path: 'src/many.bool.json', text: JSON.stringify(many) });
  const m = await ok({ project: 'sol', path: 'src/many.bool.json', view: 'results' });
  const ms = m.data.outputs[0].kmap.sop;
  assert.deepEqual([ms.many, ms.solutions.length, new Set(ms.solutions.map(x => x.expr)).size], [true, 64, 64]);
  assert.match(m.text, /\n {2}Many minimal solutions exist; the first 64 can be browsed\.\n {2}Solution 1 of 64: f = [^\n]+\n[\s\S]*\n {2}Solution 64 of 64: f = /);
});

test('related_view: a circuit\'s schematic, as its Design row\'s badge shows it (#4069); one with errors refused', async () => {
  await call('new_project', { name: 'cs', start: 'circuit' });   // (a Circuit project: a circuit is no FPGA's source, #8042)
  await call('write_file', { project: 'cs', path: 'src/half_adder.circ.json', text: JSON.stringify(halfAdder(), null, 2) });
  const r = await ok({ project: 'cs', path: 'src/half_adder.circ.json', view: 'schematic' });
  assert.deepEqual(r.data.view, 'schematic');
  assert.deepEqual(JSON.parse(r.text), (await circuitSchematic(halfAdder())).doc);
  const bad = { ...halfAdder(), parts: halfAdder().parts.map((p) => (p.id === 'D2' ? { ...p, label: 's' } : p)) };
  await call('write_file', { project: 'cs', path: 'src/bad.circ.json', text: JSON.stringify({ ...bad, name: 'bad' }, null, 2) });
  await fails({ project: 'cs', path: 'src/bad.circ.json', view: 'schematic' }, 'the schematic of bad.circ.json: D2: its label \'s\' is D1\'s too');
});

test('related_view: a state diagram\'s schematic, its gate-level implementation (#4910), in a design project too; one that cannot be drawn refused, why said', async () => {
  for (const start of ['single', 'circuit']) {
    const pj = `fs_${start}`;
    await call('new_project', { name: pj, start });
    const fsm = JSON.parse(fs.readFileSync(new URL('../examples/traffic-fpga/src/traffic.fsm.json', import.meta.url), 'utf8'));
    await call('write_file', { project: pj, path: 'src/traffic.fsm.json', text: JSON.stringify(fsm, null, 2) });
    const before = files(pj);
    const r = await ok({ project: pj, path: 'src/traffic.fsm.json', view: 'schematic' });
    assert.equal(r.data.view, 'schematic');
    assert.deepEqual(JSON.parse(r.text), fsmSchematic(fsm).doc);
    assert.deepEqual(JSON.parse(r.text).symbols.filter((x) => /^fd/.test(x.type)).map((x) => x.type), ['fdr', 'fdr', 'fdr']);
    assert.deepEqual(files(pj), before);
    await call('write_file', { project: pj, path: 'src/hot.fsm.json', text: JSON.stringify({ ...fsm, name: 'hot', encoding: 'onehot' }, null, 2) });
    await fails({ project: pj, path: 'src/hot.fsm.json', view: 'schematic' }, 'hot.fsm.json: No schematic: the encoded table is made for the binary, gray and user-defined encodings (choose one of them)');
  }
});

test('related_view refuses: an ASM chart that is not a plain state machine, a state diagram with errors, the wrong kind of source, a file not there', async () => {
  await call('new_project_from_example', { name: 'b', example: 'blinky-fpga' });
  await fails({ project: 'b', path: 'basys2/src/speed_ctrl.asm.json', view: 'fsm' }, 'speed_ctrl.asm.json cannot be shown as a state diagram: it is not a plain state machine: it has internal registers (cnt_f, deb_f, cnt_s, deb_s, level, ticks); it has generics/parameters (DEBOUNCE); it has registered outputs (step); it synchronises inputs; it has logic that runs on every cycle besides the states');
  // (a diagram with errors refused; an empty one, no error since #7839, an empty chart)
  await call('write_file', { project: 'b', path: 'basys2/src/twice.fsm.json', text: JSON.stringify({ name: 'twice', states: [{ id: 's1', name: 'A', x: 0, y: 0, outputs: {} }, { id: 's2', name: 'a', x: 200, y: 0, outputs: {} }], transitions: [], inputs: [], outputs: [], initial: 's1' }) });
  const r = await call('related_view', { project: 'b', path: 'basys2/src/twice.fsm.json', view: 'asm' });
  assert.deepEqual([r.isError, r.text], [true, "related_view: the ASM chart of twice.fsm.json: Two states are named 'a' (letter case does not count)"]);
  await call('write_file', { project: 'b', path: 'basys2/src/empty.fsm.json', text: JSON.stringify({ name: 'empty', states: [], transitions: [], inputs: [], outputs: [] }) });
  const e = await call('related_view', { project: 'b', path: 'basys2/src/empty.fsm.json', view: 'asm' });
  assert.equal(e.isError, false, e.text);
  assert.deepEqual([e.data.model.name, e.data.model.nodes, e.data.model.edges], ['empty', [], []]);
  await fails({ project: 'b', path: 'basys2/src/top.vhd', view: 'asm' }, 'basys2/src/top.vhd: a state diagram (.fsm.json) has an ASM chart');
  await fails({ project: 'b', path: 'basys2/src/top.vhd', view: 'schematic' }, 'basys2/src/top.vhd: a truth table (.bool.json, .tt.json), a circuit (.circ.json) or a state diagram (.fsm.json) has a schematic');
  await fails({ project: 'b', path: 'basys2/src/top.vhd', view: 'results' }, 'basys2/src/top.vhd: a truth table (.bool.json, .tt.json) has results');
  await fails({ project: 'b', path: 'basys2/src/top.vhd', view: 'fsm' }, 'basys2/src/top.vhd: an ASM chart (.asm.json) or a Petri net (.pn.json) has a state diagram');
  await fails({ project: 'b', path: 'basys2/src/speed_ctrl.asm.json', view: 'translation' }, 'basys2/src/speed_ctrl.asm.json: an HDL source (.vhd, .v) is translated');
  await fails({ project: 'b', path: 'basys2/src/none.vhd', view: 'translation' }, 'no file \'basys2/src/none.vhd\' in the project \'b\'');
});

test('#8613 related_view analysis: lock-fpga\'s alarm net as its editor\'s ∑ Analysis says it; nothing written; not a net refused', async () => {
  await call('new_project_from_example', { name: 'pn', example: 'lock-fpga' });
  const before = files('pn');
  const r = await ok({ project: 'pn', path: 'basys2/src/alarm.pn.json', view: 'analysis' });
  assert.equal(r.text, [
    'The token game, whatever the inputs (the guards are not taken into account): 4 reachable markings.',
    'Bounded: safe (at most 1 token in each place)', 'Deadlocks: 1 reachable marking where no transition can fire', 'Live: no', 'Reversible: no',
    'Conservative: yes: every place is in a P-invariant',
    'Places:', ...['none', 'one', 'two', 'alarmed'].map((p) => `  ${p}: most tokens 1, capacity 1 (reached), 1 flip-flop`),
    'Transitions:', ...['fail1', 'fail2', 'fail3', 'forgive1', 'forgive2'].map((t) => `  ${t}: can fire, but not always again`),
    'Deadlocks:', '  none=0  one=0  two=0  alarmed=1 after fail1, fail2, fail3',
    'P-invariants (weighted token sums that never change):', '  none + one + two + alarmed = 1',
    'T-invariants (firing counts that bring a marking back):', '  fail1 + forgive1', '  fail1 + fail2 + forgive2',
    'Reachability graph:', '  M0: none=1  one=0  two=0  alarmed=0  →  fail1: M1', '  M1: none=0  one=1  two=0  alarmed=0  →  fail2: M2, forgive1: M0',
    '  M2: none=0  one=0  two=1  alarmed=0  →  fail3: M3, forgive2: M0', '  M3: none=0  one=0  two=0  alarmed=1  (deadlock)'].join('\n'));
  assert.equal(r.data.view, 'analysis');
  assert.equal(r.data.states, 4);
  assert.equal(r.data.deadlockCount, 1);
  assert.deepEqual([r.data.safe, r.data.live, r.data.reversible, r.data.conservative, r.data.truncated], [true, false, false, true, false]);
  assert.deepEqual(r.data.deadlocks.map((d) => d.after), ['fail1, fail2, fail3']);
  assert.deepEqual(Object.values(r.data.bounds), [1, 1, 1, 1]);
  assert.deepEqual(files('pn'), before);
  // (a net of more markings than are explored, #10795: nothing said of what was not found)
  await call('write_file', { project: 'pn', path: 'basys2/src/big.pn.json', text: JSON.stringify({ kind: 'petri', name: 'big',
    places: ['a', 'b', 'c'].map(id => ({ id, name: id, capacity: 255 })), transitions: ['a', 'b', 'c'].map(id => ({ id: `t${id}`, name: `put_${id}` })), arcs: ['a', 'b', 'c'].map(id => ({ id: `x${id}`, from: `t${id}`, to: id })) }) });
  const big = await ok({ project: 'pn', path: 'basys2/src/big.pn.json', view: 'analysis' });
  assert.match(big.text, /20000\+ reachable markings \(stopped at 20000: the results are partial\)\.\nBounded: unknown \(partial graph\): at most \d+ tokens in a place in the markings explored\nDeadlocks: none in the markings explored \(partial graph\)\nLive: unknown \(partial graph\)\n/);
  assert.deepEqual([big.data.truncated, big.data.safe, big.data.live, big.data.reversible], [true, false, null, null]);
  // (its invariants too many to compute, #10826: conservative unknown)
  const ids = (c) => Array.from({ length: 72 }, (_, i) => `${c}${i}`);
  await call('write_file', { project: 'pn', path: 'basys2/src/wide.pn.json', text: JSON.stringify({ kind: 'petri', name: 'wide', places: [...ids('a'), ...ids('b')].map(id => ({ id, name: id })), transitions: [{ id: 't', name: 't' }],
    arcs: [...ids('a').map(p => ({ id: `x${p}`, from: p, to: 't' })), ...ids('b').map(p => ({ id: `x${p}`, from: 't', to: p }))] }) });
  const wide = await ok({ project: 'pn', path: 'basys2/src/wide.pn.json', view: 'analysis' });
  assert.match(wide.text, /\nConservative: unknown \(too many invariants to compute\)\n[^]*\nP-invariants \(weighted token sums that never change\):\n {2}too many to compute\n/);
  assert.equal(wide.data.conservative, null);
  await fails({ project: 'pn', path: 'basys2/src/lock.fsm.json', view: 'analysis' }, 'basys2/src/lock.fsm.json: a Petri net (.pn.json) has an Analysis');
});
