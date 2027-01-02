// The MCP server's New Source (#2674, server/mcp-new-source.js): every type of the wizard, in VHDL and in Verilog, from
// its templates: the module (its ports) and its test bench compiled, elaborated and simulated; the drawings' Check
// Syntax with its exact warnings (an empty state diagram or ASM chart has its HDL too, #7839); every empty source's target
// file in every target language (#7839); the
// constraints file the project's when it has none; the wizard's refusals. A circuit is no FPGA's source (#8042): refused
// in the FPGA's project, its cases made in a Circuit project (no device: its files in src/).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (args, message) => { const r = await call('new_source', { project: 'p', ...args }); assert.equal(r.isError, true, r.text); assert.equal(r.text, `new_source: ${message}`); };
const read = (f, project = 'p') => fs.readFileSync(path.join(P.projectDir(project), f), 'utf8');
const checks = async (top, simulation = false, project = 'p') => (await ok('check_syntax', { project, top, simulation })).text;

before(async () => {
  tmp = await scratchEnv('silinx-mcp-new-source-');
  await ok('new_project', { name: 'p', board: 'basys2' });
  await ok('new_project', { name: 'c', start: 'circuit' });   // (the circuits', #8042)
});

// new_source's types (#5873: no constraints file; a microcontroller's program's)
const TYPES = 'module, test_bench, package, mem, c, cpp, ps, schematic, fsm, asm, petri, boolean, circuit, regmap, lab, sketch, c_source, cpp_source, assembly, c_header, python';

// #6801: New Source's four choices: the project's (none kept), VHDL-93 or VHDL-2008 (a VHDL file's own standard),
// Verilog (a drawing's own language); each compiled and simulated
test('#6801 new_source: the four choices of its language; the choice kept as the source\'s own; compiled and simulated', async () => {
  await ok('new_project', { name: 'p4', board: 'basys2', language: 'vhdl-2008' });
  const entry = async (f) => (await P.readProject('p4')).files.find(x => x.path === f);
  const ports = [{ name: 'a', dir: 'in' }, { name: 'y', dir: 'out' }];
  for (const [language, n, L, file, std] of [['project', 'm_p', 'VHDL-2008', 'basys2/src/m_p.vhd', undefined], ['vhdl-93', 'm_93', 'VHDL-93', 'basys2/src/m_93.vhd', '93'],
    ['vhdl-2008', 'm_08', 'VHDL-2008', 'basys2/src/m_08.vhd', '2008'], ['verilog', 'm_v', 'Verilog', 'basys2/src/m_v.v', undefined], [undefined, 'm_d', 'VHDL-2008', 'basys2/src/m_d.vhd', undefined]]) {
    const m = await ok('new_source', { project: 'p4', type: 'module', name: n, ports, ...(language ? { language } : {}) });
    assert.equal(m.text, `Created Module (HDL) (${L}) '${file}'.`);
    assert.equal((await entry(file)).vhdlStandard, std, file);
  }
  // a drawing: its own language kept (a VHDL-93 one in a VHDL-2008 project, a Verilog one), the project's none
  for (const [language, n, own, hdl] of [['vhdl-93', 'd_93', 'vhdl-93', 'basys2/src/d_93.vhd'], ['verilog', 'd_v', 'verilog', 'basys2/src/d_v.v'], ['project', 'd_p', undefined, 'basys2/src/d_p.vhd']]) {
    const r = await ok('new_source', { project: 'p4', type: 'boolean', name: n, language });
    assert.equal(r.data.hdl, hdl, n);
    assert.equal((await P.readProject('p4')).sourceLanguage?.[`basys2/src/${n}.bool.json`], own);
  }
  const { fileStandard } = await import('../core/preferred-language.js');
  const pj = await P.readProject('p4');
  assert.deepEqual([fileStandard(pj, 'basys2/src/d_93.vhd', 'basys2/src/d_93.bool.json'), fileStandard(pj, 'basys2/src/d_p.vhd', 'basys2/src/d_p.bool.json')], ['93', '2008']);
  // the test bench of the VHDL-2008 module, VHDL-93 of its own: checked and simulated
  const t = await ok('new_source', { project: 'p4', type: 'test_bench', name: 'tb_m_08', language: 'vhdl-93', module: 'm_08' });
  assert.equal(t.text, 'Created Test Bench (VHDL-93) \'basys2/sim/tb_m_08.vhd\'.');
  assert.equal((await entry('basys2/sim/tb_m_08.vhd')).vhdlStandard, '93');
  assert.match((await ok('check_syntax', { project: 'p4', top: 'tb_m_08', simulation: true })).text, /^Process "Check Syntax" of <tb_m_08> completed successfully(?! with)/);
  const sim = await ok('simulate', { project: 'p4', top: 'tb_m_08', time_ns: 1000, signals: [] });
  assert.deepEqual([sim.data.failed, sim.data.warnings], [false, []]);
  const p = await call('new_source', { project: 'p4', type: 'package', name: 'pk', language: 'verilog' });
  assert.deepEqual([p.isError, p.text], [true, 'new_source: a package is VHDL\'s']);
});

test('new_source: a module with its ports and its test bench, in VHDL and in Verilog: compiled, elaborated, simulated', async () => {
  const ports = [{ name: 'clk', dir: 'in' }, { name: 'rst', dir: 'in' }, { name: 'q', dir: 'out', msb: 7, lsb: 0 }];
  for (const [lang, L, ext] of [['vhdl', 'VHDL-93', 'vhd'], ['verilog', 'Verilog', 'v']]) {
    const m = await ok('new_source', { project: 'p', type: 'module', name: `cnt_${ext}`, language: lang, ports });
    assert.equal(m.text, `Created Module (HDL) (${L}) 'basys2/src/cnt_${ext}.${ext}'.`);
    assert.deepEqual([m.data.path, m.data.role], [`basys2/src/cnt_${ext}.${ext}`, 'design']);
    assert.match(read(`basys2/src/cnt_${ext}.${ext}`), lang === 'vhdl' ? /entity cnt_vhd is\n {4}Port \(\n {11}clk {4}: IN {4}STD_LOGIC;\n {11}rst {4}: IN {4}STD_LOGIC;\n {11}q {6}: OUT {3}STD_LOGIC_VECTOR \(7 downto 0\)\);\nend cnt_vhd;/ : /module cnt_v\(\n {4}input clk,\n {4}input rst,\n {4}output \[7:0\] q\n {4}\);/);
    assert.match(read(`basys2/src/cnt_${ext}.${ext}`), /Create Date: +\d{4}-\d\d-\d\d \d\d:\d\d/);
    assert.equal(await checks(`cnt_${ext}`), `Process "Check Syntax" of <cnt_${ext}> completed successfully (3 signals, 0 processes).`);
    const t = await ok('new_source', { project: 'p', type: 'test_bench', name: `tb_cnt_${ext}`, language: lang, module: `cnt_${ext}` });
    assert.equal(t.text, `Created Test Bench (${L}) 'basys2/sim/tb_cnt_${ext}.${ext}'.`);
    assert.equal(t.data.role, 'sim');
    assert.match(await checks(`tb_cnt_${ext}`, true), new RegExp(`^Process "Check Syntax" of <tb_cnt_${ext}> completed successfully \\(\\d+ signals?, \\d+ process(?:es)?\\)\\.$`));
    const s = await ok('simulate', { project: 'p', top: `tb_cnt_${ext}`, time_ns: 200, signals: ['clk', 'rst'] });
    assert.equal(s.data.failed, false, s.text);
    assert.deepEqual(s.data.warnings, []);
    assert.ok(s.data.signals.clk.totalChanges > 2, s.text);
  }
  // the module named otherwise than its file; a VHDL architecture's name
  const n = await ok('new_source', { project: 'p', type: 'module', name: 'alu_file', module: 'alu', architecture: 'rtl', ports: [] });
  assert.match(read('basys2/src/alu_file.vhd'), /entity alu is\nend alu;\n\narchitecture rtl of alu is/);
  assert.equal(n.data.language, 'vhdl');
});

test('new_source: the drawings, empty, in VHDL and in Verilog; their Check Syntax', async () => {
  for (const [lang, ext] of [['vhdl', 'v'], ['verilog', 'g']]) {
    for (const [type, label, fileExt] of [['schematic', 'Schematic', 'sch.json'], ['fsm', 'Finite State Machine (FSM)', 'fsm.json'], ['asm', 'Algorithmic State Machine (ASM)', 'asm.json'], ['petri', 'Petri Net', 'pn.json'], ['boolean', 'Boolean Algebra', 'bool.json'], ['circuit', 'Digital Electronic Circuit', 'circ.json'], ['regmap', 'Register Map', 'regs.json']]) {
      // (a circuit in the Circuit project, #8042: the FPGA's refuses it)
      const [project, dir] = type === 'circuit' ? ['c', 'src'] : ['p', 'basys2/src'];
      if (type === 'circuit') await fails({ type, name: `${type}_${ext}`, language: lang }, 'Digital Electronic Circuit: not a source of an FPGA');
      const r = await ok('new_source', { project, type, name: `${type}_${ext}`, language: lang });
      // its HDL file, as the interface gives it (#3184): an empty state diagram's and ASM chart's too (#7839); a module of
      // the bench none, its HDL made in memory (#8219)
      const hdl = project === 'c' ? null : `${dir}/${type}_${ext}.${lang === 'vhdl' ? 'vhd' : 'v'}`;
      assert.equal(r.text, [`Created ${label} '${dir}/${type}_${ext}.${fileExt}'.`, ...(hdl ? [`${hdl} generated from ${dir}/${type}_${ext}.${fileExt}`] : [])].join('\n'));
      const d = JSON.parse(read(`${dir}/${type}_${ext}.${fileExt}`, project));
      // (its language, written into the drawing: its HDL is made in it)
      assert.equal(d.lang, lang);
      assert.equal(d.generatedFile, hdl ?? undefined);
      assert.deepEqual([r.data.hdl, r.data.role], hdl ? [hdl, 'design'] : [undefined, null]);
      if (hdl) assert.match(read(hdl, project), lang === 'vhdl' ? new RegExp(`^entity ${type}_${ext} is`, 'm') : new RegExp(`^module ${type}_${ext}\\b`, 'm'));
    }
    assert.equal(await checks(`schematic_${ext}`), `Process "Check Syntax" of <schematic_${ext}> completed successfully (0 signals, 0 processes).`);
    assert.equal(await checks(`petri_${ext}`), `Process "Check Syntax" of <petri_${ext}> completed successfully (2 signals, 1 process).`);
    // a circuit (#3897): its breadboard and its supply, no ports
    assert.equal(await checks(`circuit_${ext}`, false, 'c'), `Process "Check Syntax" of <circuit_${ext}> completed successfully (0 signals, 0 processes).`);
    const line = lang === 'vhdl' ? 13 : 9;
    assert.equal(await checks(`boolean_${ext}`), ['a', 'b', 'c'].map(i => `WARNING:Silinx:647 - "basys2/src/boolean_${ext}.${lang === 'vhdl' ? 'vhd' : 'v'}" Line ${line}: Input <${i}> is never used.`).join('\n')
      + `\nProcess "Check Syntax" of <boolean_${ext}> completed successfully with 3 warning(s) (4 signals, 1 process).`);
    // an empty state diagram or ASM chart: its module all the same, its clock and reset (#7839, once no module until it had a
    // state, #3934)
    for (const k of ['fsm', 'asm']) {
      const d = `${k}_${ext}`;
      assert.equal(await checks(d), `Process "Check Syntax" of <${d}> completed successfully (2 signals, 0 processes).`);   // (no warnings)
    }
  }
});

test('new_source: a circuit from the Digital Electronic Circuit Wizard\'s assemblies (#4061); their refusals', async () => {
  let r = await ok('new_source', { project: 'c', type: 'circuit', name: 'bench3', template: 'boards', template_params: { n: 3, size: 'full' } });
  let d = JSON.parse(read('src/bench3.circ.json', 'c'));
  assert.deepEqual(d.parts.map((p) => p.id), ['P1', 'BB1', 'BB2', 'BB3']);
  assert.equal(d.parts[1].type, 'breadboard-full');
  assert.equal(r.data.hdl, undefined);   // (a module of the bench: no HDL file, #8219)
  r = await ok('new_source', { project: 'c', type: 'circuit', name: 'panel_io', template: 'io', template_params: { n: 2 }, language: 'verilog' });
  d = JSON.parse(read('src/panel_io.circ.json', 'c'));
  assert.deepEqual(d.parts.filter((p) => p.label).map((p) => p.label), ['sw[0]', 'sw[1]', 'led[0]', 'led[1]', 'led[2]', 'led[3]']);
  assert.equal(d.lang, 'verilog');
  assert.equal(fs.existsSync(path.join(P.projectDir('c'), 'src/panel_io.v')), false);
  // no empty one (#4161): refused, naming the valid ones, and nothing written
  await fails({ project: 'c', type: 'circuit', name: 'blank', template: 'empty' }, 'template: one of boards, io, seg7, counter, adder, gates, comparator, decoder, shift, flipflop');
  assert.equal(fs.existsSync(path.join(P.projectDir('c'), 'src/blank.circ.json')), false);
  await fails({ project: 'c', type: 'circuit', name: 'big', template: 'boards', template_params: { n: 7 } }, 'Breadboards (N): a whole number from 1 to 4.');
  await fails({ type: 'schematic', name: 'sx', template: 'io' }, 'template and template_params: a circuit\'s or a state diagram\'s (fsm)');
  // (not a template at all: the schema's list, the circuits' and the state diagrams', #4902)
  await fails({ project: 'c', type: 'circuit', name: 'cx', template: 'nope' }, 'template: one of boards, io, seg7, counter, adder, gates, comparator, decoder, shift, flipflop, empty, updown, enable, ring, johnson, detector, traffic');
});

test('#4902 new_source: a state diagram from the FSM Wizard\'s templates, the sequence detector of a regular expression; its HDL checked; the refusals', async () => {
  for (const [lang, ext] of [['vhdl', 'vhd'], ['verilog', 'v']]) {
    const r = await ok('new_source', { project: 'p', type: 'fsm', name: `det_${ext}`, language: lang, template: 'detector', template_params: { pattern: ' 10+1 ', overlap: 'no', type: 'mealy' } });
    assert.equal(r.text, `Created Finite State Machine (FSM) 'basys2/src/det_${ext}.fsm.json'.\nbasys2/src/det_${ext}.${ext} generated from basys2/src/det_${ext}.fsm.json`);
    const m = JSON.parse(read(`basys2/src/det_${ext}.fsm.json`));
    // as the wizard makes it (core/seq-detector.js): S0, S1 (a 1), S2 (1 then 0s); z on the move that reads the last 1, back to S0
    assert.deepEqual([m.type, m.states.map((s) => s.name), m.inputs.map((i) => i.name), m.outputs.map((o) => o.name)], ['mealy', ['S0', 'S1', 'S2'], ['x'], ['z']]);
    const name = Object.fromEntries(m.states.map((s) => [s.id, s.name]));
    assert.deepEqual(m.transitions.map((t) => `${name[t.from]}-${t.cond}->${name[t.to]}${t.outputs?.z ? '/z' : ''}`), ['S0-x->S1', 'S0-!x->S0', 'S1-x->S1', 'S1-!x->S2', 'S2-x->S0/z', 'S2-!x->S2']);
    assert.equal(await checks(`det_${ext}`), `Process "Check Syntax" of <det_${ext}> completed successfully (6 signals, 3 processes).`);
  }
  // the defaults: 1011, overlapping, Moore (five states); another template: a counter of 5
  await ok('new_source', { project: 'p', type: 'fsm', name: 'det_def', template: 'detector' });
  assert.deepEqual(JSON.parse(read('basys2/src/det_def.fsm.json')).states.map((s) => s.name), ['S0', 'S1', 'S2', 'S3', 'S4']);
  await ok('new_source', { project: 'p', type: 'fsm', name: 'cnt5', template: 'counter', template_params: { n: 5 } });
  assert.equal(JSON.parse(read('basys2/src/cnt5.fsm.json')).states.length, 5);
  // the wizard's refusals, nothing written
  await fails({ type: 'fsm', name: 'dx', template: 'detector', template_params: { pattern: '1(0' } }, 'Pattern: \'(\' at position 2 without its ).');
  await fails({ type: 'fsm', name: 'dx', template: 'detector', template_params: { pattern: '0*' } }, 'Pattern: it matches the empty string (no bits), so z would always be 1: make every match at least one bit long.');
  await fails({ type: 'fsm', name: 'dx', template: 'detector', template_params: { pattern: '1', type: 'both' } }, 'Machine type: choose one.');
  await fails({ type: 'fsm', name: 'dx', template: 'boards' }, 'template: one of empty, counter, updown, enable, ring, johnson, detector, traffic');
  assert.equal(fs.existsSync(path.join(P.projectDir('p'), 'basys2/src/dx.fsm.json')), false);
});

test('new_source: the Digital Electronic Circuit Wizard\'s assemblies of ICs (#4164), their parameters; their refusals; no warnings', async () => {
  const cases = [['seg7', { display: 'cc' }, ['7448', 'seg7-cc']], ['counter', { chip: '74161', hz: 10 }, ['74161', '7447', 'seg7-ca']], ['adder', { chip: '74283' }, ['74283']],
    ['gates', { chip: '7486' }, ['7486']], ['comparator', undefined, ['7485']], ['decoder', { chip: '74151' }, ['74151']], ['shift', { chip: '74194' }, ['74194']], ['flipflop', undefined, ['7474']]];
  for (const [template, template_params, chips] of cases) {
    const r = await ok('new_source', { project: 'c', type: 'circuit', name: `asm_${template}`, template, ...(template_params ? { template_params } : {}) });
    assert.equal(r.text, `Created Digital Electronic Circuit 'src/asm_${template}.circ.json'.`);   // (a module of the bench: no HDL file, #8219)
    const d = JSON.parse(read(`src/asm_${template}.circ.json`, 'c'));
    assert.deepEqual(d.parts.filter((p) => /^(U|DS)\d/.test(p.id)).map((p) => p.type), chips, template);
    // (its HDL checked with no warnings: "completed successfully")
    assert.match(await checks(`asm_${template}`, false, 'c'), new RegExp(`^Process "Check Syntax" of <asm_${template}> completed successfully \\(\\d+ signals?, \\d+ process(?:es)?\\)\\.$`), template);
  }
  assert.equal(JSON.parse(read('src/asm_counter.circ.json', 'c')).parts.find((p) => p.type === 'clock').hz, 10);
  // the defaults: a 7490 at 1 Hz
  await ok('new_source', { project: 'c', type: 'circuit', name: 'asm_count2', template: 'counter' });
  assert.deepEqual(JSON.parse(read('src/asm_count2.circ.json', 'c')).parts.filter((p) => /^U/.test(p.id)).map((p) => p.type), ['7490', '7447']);
  await fails({ project: 'c', type: 'circuit', name: 'cz', template: 'counter', template_params: { hz: 60 } }, 'Clock (Hz): a whole number from 1 to 50.');
  await fails({ project: 'c', type: 'circuit', name: 'cz', template: 'gates', template_params: { chip: '7410' } }, 'Gate IC: choose one.');
});

test('write_file: a drawing with no HDL file gets it, then follows its drawing (#3184)', async () => {
  const table = (f, extra = {}) => JSON.stringify({ version: 1, name: 'maj', inputs: ['a', 'b', 'c'], outputs: ['f'], table: { f }, exprs: {}, notes: '', form: 'sop', lang: 'vhdl', ...extra }, null, 2);
  const w = await ok('write_file', { project: 'p', path: 'basys2/src/maj.bool.json', text: table('00010111') });
  assert.equal(w.text, `Created basys2/src/maj.bool.json (${table('00010111').length} characters).\nbasys2/src/maj.vhd generated from basys2/src/maj.bool.json`);
  assert.deepEqual(w.data.hdl, { file: 'basys2/src/maj.vhd', written: true, removed: null, stale: null });
  assert.equal(JSON.parse(read('basys2/src/maj.bool.json')).generatedFile, 'basys2/src/maj.vhd');
  assert.match(read('basys2/src/maj.vhd'), /f <= \(b and c\) or \(a and c\) or \(a and b\);/);
  assert.equal((await ok('project_info', { project: 'p' })).data.files.find(f => f.path === 'basys2/src/maj.vhd')?.role, 'design');
  assert.equal(await checks('maj'), 'Process "Check Syntax" of <maj> completed successfully (4 signals, 1 process).');
  // written again: its HDL file follows it
  const again = table('01111111', { generatedFile: 'basys2/src/maj.vhd' });
  assert.deepEqual((await ok('write_file', { project: 'p', path: 'basys2/src/maj.bool.json', text: again })).data.hdl, { file: 'basys2/src/maj.vhd', written: true, removed: null, stale: null });
  assert.match(read('basys2/src/maj.vhd'), /f <= c or b or a;/);
  // a drawing whose HDL file name is taken by another file: none (#230, resolved from its menu), said (#4693)
  await ok('write_file', { project: 'p', path: 'basys2/src/taken_tt.vhd', text: '-- not the table\'s\n' });
  const tt = table('00000001').replace('"maj"', '"taken_tt"');
  const o = await ok('write_file', { project: 'p', path: 'basys2/src/taken_tt.bool.json', text: tt });
  assert.equal(o.text, `Created basys2/src/taken_tt.bool.json (${tt.length} characters).\nWARNING: basys2/src/taken_tt.bool.json has no HDL file: basys2/src/taken_tt.vhd exists already and holds something else. Generate HDL File… (its right-click menu in the Design pane) writes its HDL to basys2/src/taken_tt_bool.vhd.`);
  assert.deepEqual(o.data.hdl, { file: null, written: false, removed: null, stale: null, clash: { kind: 'other', file: 'basys2/src/taken_tt.vhd' } });
  assert.equal(JSON.parse(read('basys2/src/taken_tt.bool.json')).generatedFile, undefined);
  assert.equal(read('basys2/src/taken_tt.vhd'), '-- not the table\'s\n');
});

test('write_file: a drawing with no generatedFile over its module\'s HDL file: not made from it, said, with its way out (#4693)', async () => {
  const table = (name, f, extra = {}) => JSON.stringify({ version: 1, name, inputs: ['a', 'b'], outputs: ['f'], table: { f }, exprs: {}, notes: '', form: 'sop', lang: 'vhdl', ...extra }, null, 2);
  // the module's HDL file, written by hand: the drawing written next to it leaves it as it is, and says why
  const hand = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity own is\n  port (a, b : in std_logic; f : out std_logic);\nend own;\narchitecture rtl of own is\nbegin\n  f <= a or b;\nend rtl;\n';
  await ok('write_file', { project: 'p', path: 'basys2/src/own.vhd', text: hand });
  const t = table('own', '0001');
  const w = await ok('write_file', { project: 'p', path: 'basys2/src/own.bool.json', text: t });
  assert.equal(w.text, `Created basys2/src/own.bool.json (${t.length} characters).\nWARNING: basys2/src/own.bool.json has no HDL file: basys2/src/own.vhd exists already and defines its module own. Generate HDL File… (its right-click menu in the Design pane), or the drawing written with "generatedFile": "basys2/src/own.vhd", replaces basys2/src/own.vhd with the HDL generated from it.`);
  assert.deepEqual(w.data.hdl, { file: null, written: false, removed: null, stale: null, clash: { kind: 'same', file: 'basys2/src/own.vhd' } });
  assert.equal(read('basys2/src/own.vhd'), hand);
  assert.equal(JSON.parse(read('basys2/src/own.bool.json')).generatedFile, undefined);
  // its way out: written with that file as its generatedFile, it replaces it
  const linked = table('own', '0001', { generatedFile: 'basys2/src/own.vhd' });
  assert.deepEqual((await ok('write_file', { project: 'p', path: 'basys2/src/own.bool.json', text: linked })).data.hdl, { file: 'basys2/src/own.vhd', written: true, removed: null, stale: null });
  assert.match(read('basys2/src/own.vhd'), /f <= a and b;/);
  // its module defined in another file of the project: that file named
  await ok('write_file', { project: 'p', path: 'basys2/src/defs_el.vhd', text: hand.replace(/\bown\b/g, 'el') });
  const e = await ok('write_file', { project: 'p', path: 'basys2/src/el.bool.json', text: table('el', '0110') });
  assert.equal(e.text.split('\n')[1], 'WARNING: basys2/src/el.bool.json has no HDL file: basys2/src/defs_el.vhd exists already and defines its module el. Generate HDL File… (its right-click menu in the Design pane), or the drawing written with "generatedFile": "basys2/src/defs_el.vhd", replaces basys2/src/defs_el.vhd with the HDL generated from it.');
  assert.deepEqual(e.data.hdl.clash, { kind: 'same', file: 'basys2/src/defs_el.vhd' });
  assert.equal(fs.existsSync(path.join(P.projectDir('p'), 'basys2/src/el.vhd')), false);
  // its module another drawing's: not replaced, one is renamed
  const d = await ok('write_file', { project: 'p', path: 'basys2/src/own_copy.bool.json', text: table('own', '0111') });
  assert.equal(d.text.split('\n')[1], 'WARNING: basys2/src/own_copy.bool.json has no HDL file: its module own is the module of basys2/src/own.bool.json (basys2/src/own.vhd). Rename one of them.');
  assert.deepEqual(d.data.hdl.clash, { kind: 'drawn', file: 'basys2/src/own.vhd' });
  assert.match(read('basys2/src/own.vhd'), /f <= a and b;/);
});

test('new_source: a package, a .mem, a C and a C++ function; no constraints file (#5873: I/O Pin Planning\'s)', async () => {
  assert.equal((await ok('new_source', { project: 'p', type: 'package', name: 'defs' })).text, 'Created VHDL Package \'basys2/src/defs.vhd\'.');
  assert.match(read('basys2/src/defs.vhd'), /package defs is[\s\S]*package body defs is/);
  await fails({ type: 'constraints', name: 'pins' }, `type: one of ${TYPES}`);
  assert.ok(!fs.existsSync(path.join(P.projectDir('p'), 'basys2/constraints/pins.ucf')));
  assert.equal((await ok('new_source', { project: 'p', type: 'mem', name: 'rom' })).text, 'Created Memory Initialization File (.mem) \'basys2/src/rom.mem\'.');
  assert.equal(read('basys2/src/rom.mem'), '// memory initialization file ($readmemh format)\n00\n01\n02\n03\n');
  for (const [type, label, ext] of [['c', 'C Function (HLS)', 'c'], ['cpp', 'C++ Function (HLS)', 'cpp']]) {
    assert.equal((await ok('new_source', { project: 'p', type, name: `f_${type}` })).text, `Created ${label} 'basys2/src/f_${type}.${ext}'.`);
    assert.equal(await checks(`f_${type}`), `Process "Check Syntax" of <f_${type}> completed successfully (18 signals, 14 processes).`);
  }
  // (an FPGA's types only: a microcontroller's program refused, nothing written; node a System's)
  for (const [type, label] of [['sketch', 'Arduino Sketch'], ['c_source', 'C Source'], ['cpp_source', 'C++ Source'], ['assembly', 'Assembly'], ['python', 'Python Program']]) {
    await fails({ type, name: 'fw' }, `${label}: not a source of an FPGA`);
  }
  assert.deepEqual(fs.readdirSync(path.join(P.projectDir('p'), 'basys2/src')).filter((f) => f.startsWith('fw')), []);
  await fails({ type: 'module', name: 'm9', node: 'fpga' }, 'node: no device \'fpga\' on the bench (basys2, bench)');
  // (#8612: the lone device's own id, as Add Source from its row: its folder, as with no node)
  assert.equal((await ok('new_source', { project: 'p', type: 'module', name: 'm10', node: 'basys2' })).text, 'Created Module (HDL) (VHDL-93) \'basys2/src/m10.vhd\'.');
});

test('new_source: a name typed with its drawing\'s extension, .circ.json as .sch.json, is the file\'s name (#4120)', async () => {
  // (the circuit in the Circuit project, #8042)
  for (const [type, file, project, dir] of [['circuit', 'typed.circ.json', 'c', 'src'], ['schematic', 'typed2.sch.json', 'p', 'basys2/src']]) {
    const r = await ok('new_source', { project, type, name: file });
    assert.match(r.text, new RegExp(`'${dir}/${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), r.text);
    assert.ok(fs.existsSync(path.join(P.projectDir(project), dir, file)), file);
    assert.ok(!fs.existsSync(path.join(P.projectDir(project), dir, `${file}${file.slice(file.indexOf('.'))}`)), `${file}: its extension once`);
  }
});

test('new_source: the wizard\'s refusals; an existing file not replaced', async () => {
  await fails({ type: 'module', name: '9bad' }, 'Enter a valid file name (letters, digits, _ and -).');
  await fails({ type: 'module', name: 'ok', location: '../out' }, 'Invalid location.');
  await fails({ type: 'module', name: 'ok', location: 'build' }, 'build/ is written by Silinx itself.');
  await fails({ type: 'module', name: 'ok', location: 'Build/rtl/' }, 'build/ is written by Silinx itself.');
  await fails({ type: 'lab', name: 'l1', location: 'src' }, 'A guided lab is in the labs folder: Location labs.');
  await fails({ type: 'module', name: 'cnt_vhd' }, 'basys2/src/cnt_vhd.vhd already exists: choose another name.');
  await fails({ type: 'module', name: 'other', module: 'cnt_v' }, 'A module named \'cnt_v\' already exists in basys2. Choose another name.');
  await fails({ type: 'module', name: 'm1', module: 'signal' }, '\'signal\' is a reserved word of VHDL: choose another name.');
  await fails({ type: 'module', name: 'm1', ports: [{ name: 'a' }, { name: 'A' }] }, 'Duplicate port names.');
  await fails({ type: 'module', name: 'm1', ports: [{ name: 'a b' }] }, 'Invalid port name \'a b\'.');
  await fails({ type: 'module', name: 'm1', ports: [{ name: 'a', dir: 'up' }] }, 'ports[0].dir: one of in, out, inout');
  await fails({ type: 'fsm', name: 'reg' }, '\'reg\' is a reserved word of Verilog: choose another name.');
  await fails({ type: 'fsm', name: 'cnt_v' }, 'A module named \'cnt_v\' already exists in basys2. Choose another name.');
  await fails({ type: 'fsm', name: 'other', ports: [] }, 'ports and architecture: a module\'s');
  await fails({ type: 'test_bench', name: 'tb_x', module: 'nosuch' }, 'no module \'nosuch\' in the project\'s HDL files');
  await fails({ type: 'test_bench', name: 'tb_y' }, 'module: the module the test bench tests (the project has no top)');
  await fails({ type: 'package', name: 'pk', language: 'verilog' }, 'a package is VHDL\'s');
  await fails({ type: 'netlist', name: 'n' }, `type: one of ${TYPES}`);
  // a drawing's HDL file taken
  await ok('write_file', { project: 'p', path: 'basys2/src/spare.vhd', text: '-- a file\n' });
  await fails({ type: 'asm', name: 'spare' }, 'basys2/src/spare.vhd already exists: the HDL generated from the new source would be written there. Choose another name.');
});

// #7341: a Location typed outside the single device's folder (fsm): the file in the folder (basys2/fsm/), where the open-time
// move would take it; not moved again as the project opens; labs/ and build/ as typed
test('#7341 new_source with a Location outside the device\'s folder: its file in the folder, not moved again; a lab in labs/, build/ refused', async () => {
  await ok('new_project_from_example', { name: 'loc', example: 'blinky-fpga' });
  const r = await ok('new_source', { project: 'loc', type: 'fsm', name: 'det', location: 'fsm' });
  assert.match(r.text, /basys2\/fsm\/det\.fsm\.json/, r.text);
  assert.ok((await P.fileTree('loc')).includes('basys2/fsm/det.fsm.json'));
  assert.ok(!(await P.fileTree('loc')).some((f) => f.startsWith('fsm/')));
  await ok('project_info', { project: 'loc' });
  assert.ok((await P.fileTree('loc')).includes('basys2/fsm/det.fsm.json'), 'not moved again');
  const lab = await ok('new_source', { project: 'loc', type: 'lab', name: 'l1', location: 'labs' });
  assert.match(lab.text, /labs\/l1\.lab\.json/, lab.text);
  const b = await call('new_source', { project: 'loc', type: 'module', name: 'm', location: 'build' });
  assert.deepEqual([b.isError, b.text], [true, 'new_source: build/ is written by Silinx itself.']);
});

// #7839: every source New Source makes, empty, has its target file from the start, in every target language: an FPGA's
// drawings their HDL (VHDL-93, VHDL-2008, Verilog), its module's file, Check Syntax's exact lines; a C or C++ function
// (Silinx HLS) its HDL made in memory (no file of its own, #1531), checked as well; a microcontroller's drawings their
// code (an Arduino's, a PIC24's, a dsPIC33's, #11169, a PIC32's, #12185, an STM32's and an MSP430's C, #7842; an ESP32's and a Pico's MicroPython), no warning.
test('#7839 new_source: every empty source has its target file from the start, in every target language', async () => {
  for (const [language, hdlExt] of [['vhdl-93', 'vhd'], ['vhdl-2008', 'vhd'], ['verilog', 'v']]) {
    const pj = `e_${language.replace(/-/g, '')}`;
    await ok('new_project', { name: pj, board: 'basys2', language });
    await ok('new_project', { name: `${pj}_c`, start: 'circuit', language });   // (a circuit's, #8042: no FPGA's source)
    for (const type of ['schematic', 'fsm', 'asm', 'petri', 'boolean', 'circuit', 'regmap']) {
      const [project, dir] = type === 'circuit' ? [`${pj}_c`, 'src'] : [pj, 'basys2/src'];
      const r = await ok('new_source', { project, type, name: `e_${type}` });
      // (a module of the bench, the circuit: no HDL file, its HDL made in memory, #8219)
      const hdl = type === 'circuit' ? undefined : `${dir}/e_${type}.${hdlExt}`;
      assert.deepEqual([r.data.hdl, r.data.role], hdl ? [hdl, 'design'] : [undefined, null], `${language} ${type}`);
      if (hdl) assert.match(fs.readFileSync(path.join(P.projectDir(project), hdl), 'utf8'), language === 'verilog' ? new RegExp(`^module e_${type}\\b`, 'm') : new RegExp(`^entity e_${type} is`, 'm'), `${language} ${type}`);
      else assert.deepEqual((await P.fileTree(project)).filter((f) => /\.(vhd|v)$/.test(f)), [], `${language} ${type}`);
      // (the drawing's language its project's, VHDL-2008's standard kept in it, #6801)
      const d = JSON.parse(fs.readFileSync(path.join(P.projectDir(project), `${dir}/e_${type}.${EXTS[type]}`), 'utf8'));
      assert.deepEqual([d.lang, d.vhdlStandard, d.generatedFile], [hdlExt === 'v' ? 'verilog' : 'vhdl', language === 'vhdl-2008' ? '2008' : undefined, hdl], `${language} ${type}`);
      const line = type === 'boolean' ? hdlExt === 'v' ? 9 : 13 : null;
      assert.equal((await ok('check_syntax', { project, top: `e_${type}` })).text, [
        ...(line ? ['a', 'b', 'c'].map((i) => `WARNING:Silinx:647 - "${hdl}" Line ${line}: Input <${i}> is never used.`) : []),
        `Process "Check Syntax" of <e_${type}> completed successfully${line ? ' with 3 warning(s)' : ''} (${COUNTS[type]}).`].join('\n'), `${language} ${type}`);
    }
    for (const type of ['c', 'cpp']) {
      const r = await ok('new_source', { project: pj, type, name: `e_${type}` });
      assert.equal(r.data.hdl, undefined, `${language} ${type}: its HDL in memory`);
      assert.equal((await ok('check_syntax', { project: pj, top: `e_${type}` })).text, `Process "Check Syntax" of <e_${type}> completed successfully (18 signals, 14 processes).`, `${language} ${type}`);
    }
  }
  // a microcontroller's: its drawings' code (a schematic, a circuit, a register map are hardware: refused, #5486)
  for (const [board, dir, ext, init] of [['arduino-uno', 'uno', 'c', /^void e_\w+_init\(void\) \{$/m], ['explorer-1632', 'pic', 'c', /^void e_\w+_init\(void\) \{$/m],
    ['explorer-1632-dspic33', 'dspic', 'c', /^void e_\w+_init\(void\) \{$/m], ['explorer-1632-pic32', 'pic32', 'c', /^void e_\w+_init\(void\) \{$/m],
    ['nucleo-f401re', 'nucleo', 'c', /^void e_\w+_init\(void\) \{$/m], ['bluepill', 'bluepill', 'c', /^void e_\w+_init\(void\) \{$/m],
    ['msp-exp430g2et', 'g2et', 'c', /^void e_\w+_init\(void\) \{$/m], ['msp-exp430fr2433', 'fr2433', 'c', /^void e_\w+_init\(void\) \{$/m],
    ['esp32-devkitc', 'esp32', 'py', /^def main\(\):$/m], ['pico', 'pico', 'py', /^def main\(\):$/m]]) {
    const pj = `e_${dir}`;
    await ok('new_project', { name: pj, start: 'single', board });
    for (const [type, fileExt] of [['fsm', 'fsm.json'], ['asm', 'asm.json'], ['petri', 'pn.json'], ['boolean', 'bool.json']]) {
      const r = await ok('new_source', { project: pj, type, name: `e_${type}` });
      const code = `${dir}/e_${type}.${ext}`;
      assert.equal(r.text, `Created ${LABELS[type]} '${dir}/e_${type}.${fileExt}'.\n${code} generated from ${dir}/e_${type}.${fileExt}`, `${board} ${type}`);
      assert.match(fs.readFileSync(path.join(P.projectDir(pj), code), 'utf8'), init, `${board} ${type}`);
      assert.equal(JSON.parse(fs.readFileSync(path.join(P.projectDir(pj), `${dir}/e_${type}.${fileExt}`), 'utf8')).generatedFile, code);
    }
  }
});
const COUNTS = { schematic: '0 signals, 0 processes', fsm: '2 signals, 0 processes', asm: '2 signals, 0 processes', petri: '2 signals, 1 process', boolean: '4 signals, 1 process', circuit: '0 signals, 0 processes', regmap: '17 signals, 4 processes' };
const EXTS = { schematic: 'sch.json', fsm: 'fsm.json', asm: 'asm.json', petri: 'pn.json', boolean: 'bool.json', circuit: 'circ.json', regmap: 'regs.json' };
const LABELS = { fsm: 'Finite State Machine (FSM)', asm: 'Algorithmic State Machine (ASM)', petri: 'Petri Net', boolean: 'Boolean Algebra' };

// #8034: SystemVerilog, a Preferred Language and a source's: its modules, test benches and wizards' files .sv, compiled
// and simulated; a drawing's HDL SystemVerilog too (#8034's phase 4: from its creation, its own or the project's);
// Check Syntax's warning on SystemVerilog in a .v file
test('#8034 new_source in SystemVerilog: .sv files, checked and simulated; a drawing\'s HDL SystemVerilog; SystemVerilog in a .v file said', async () => {
  const np = await ok('new_project', { name: 'psv', board: 'basys2', language: 'systemverilog' });
  assert.equal(np.isError, false);
  const pj = await P.readProject('psv');
  assert.deepEqual([pj.preferredLanguage, pj.verilogStandard], ['verilog', 'sv']);
  const ports = [{ name: 'a', dir: 'in', bus: true, msb: 3, lsb: 0 }, { name: 'y', dir: 'out' }];
  const m = await ok('new_source', { project: 'psv', type: 'module', name: 'm_sv', ports });
  assert.equal(m.text, 'Created Module (HDL) (SystemVerilog) \'basys2/src/m_sv.sv\'.');
  // (Verilog chosen in a SystemVerilog project: .v)
  assert.equal((await ok('new_source', { project: 'psv', type: 'module', name: 'm_v', ports, language: 'verilog' })).text, 'Created Module (HDL) (Verilog) \'basys2/src/m_v.v\'.');
  // its body in SystemVerilog, then its test bench: Check Syntax with no warnings, simulated
  const f = 'basys2/src/m_sv.sv';
  fs.writeFileSync(path.join(P.projectDir('psv'), f), read2('psv', f).replace(/endmodule/, '  assign y = a inside {[4\'d1:4\'d3]};\nendmodule'));
  const t = await ok('new_source', { project: 'psv', type: 'test_bench', name: 'tb_m_sv', module: 'm_sv' });
  assert.equal(t.text, 'Created Test Bench (SystemVerilog) \'basys2/sim/tb_m_sv.sv\'.');
  assert.match((await ok('check_syntax', { project: 'psv', top: 'm_sv' })).text, /^Process "Check Syntax" of <m_sv> completed successfully(?! with)/);
  const sim = await ok('simulate', { project: 'psv', top: 'tb_m_sv', time_ns: 100, signals: [] });
  assert.deepEqual([sim.data.failed, sim.data.warnings], [false, []]);
  // a drawing (#8034's phase 4): its HDL SystemVerilog (.sv) from its creation, the project's; Verilog its own (.v), then
  // SystemVerilog again (.sv, the .v removed); SystemVerilog its own in a Verilog project's too
  const d = await ok('new_source', { project: 'psv', type: 'boolean', name: 'd_p' });
  assert.equal(d.data.hdl, 'basys2/src/d_p.sv');
  assert.equal(JSON.parse(read2('psv', 'basys2/src/d_p.bool.json')).verilogStandard, 'sv');
  assert.match(read2('psv', 'basys2/src/d_p.sv'), /^ {4}input {2}logic a, b, c,\n {4}output logic f\n/m);
  const v = await ok('set_source_properties', { project: 'psv', path: 'basys2/src/d_p.bool.json', language: 'verilog' });
  assert.deepEqual([v.data.id, v.data.messages], ['verilog', ['basys2/src/d_p.bool.json: its HDL is now in Verilog, basys2/src/d_p.v (basys2/src/d_p.sv removed)']]);
  assert.doesNotMatch(read2('psv', 'basys2/src/d_p.v'), /\blogic\b/);
  const s = await ok('set_source_properties', { project: 'psv', path: 'basys2/src/d_p.bool.json', language: 'project' });
  assert.deepEqual([s.data.id, s.data.messages], ['systemverilog', ['basys2/src/d_p.bool.json: its HDL is now in SystemVerilog, basys2/src/d_p.sv (basys2/src/d_p.v removed)']]);
  const r = await ok('new_source', { project: 'psv', type: 'fsm', name: 'd_sv', language: 'systemverilog' });
  assert.equal(r.text, 'Created Finite State Machine (FSM) \'basys2/src/d_sv.fsm.json\'.\nbasys2/src/d_sv.sv generated from basys2/src/d_sv.fsm.json');
  assert.equal(JSON.parse(read2('psv', 'basys2/src/d_sv.fsm.json')).verilogStandard, 'sv');
  // (its empty table's warnings, as in Verilog)
  assert.equal((await ok('check_syntax', { project: 'psv', top: 'd_p' })).text, ['a', 'b', 'c'].map(x => `WARNING:Silinx:647 - "basys2/src/d_p.sv" Line 9: Input <${x}> is never used.`)
    .concat('Process "Check Syntax" of <d_p> completed successfully with 3 warning(s) (4 signals, 1 process).').join('\n'));
  // SystemVerilog in a .v file: Check Syntax's warning at the first of each construct, its hint the .sv; none in the .sv
  fs.writeFileSync(path.join(P.projectDir('psv'), 'basys2/src/m_v.v'), 'module m_v(input logic [3:0] a, output logic y);\n  always_comb y = a inside {1, 2};\nendmodule\n');
  const c = await ok('check_syntax', { project: 'psv', top: 'm_v' });
  assert.deepEqual(c.data.warnings.map(w => `${w.line}: ${w.message}`), [
    "1: SystemVerilog construct 'logic' in a Verilog file: rename it .sv",
    "2: SystemVerilog construct 'always_comb' in a Verilog file: rename it .sv",
    "2: SystemVerilog construct 'inside' in a Verilog file: rename it .sv"]);
  assert.deepEqual((await ok('simulate', { project: 'psv', top: 'tb_m_sv', time_ns: 100, signals: [] })).data.warnings, []);   // (Check Syntax's alone)
});
const read2 = (p, f) => fs.readFileSync(path.join(P.projectDir(p), f), 'utf8');

// #8939 (the maintainer's decision: the folder made): a drawing made on the bench of a new FPGA project, its FPGA's folder
// still empty, gives that FPGA its folder (its empty constraints file, nothing moved), so the root's src/ is the bench's:
// no HDL file now, none when the project opens again or the drawing is synced; a file written by path alone, the folder
// still empty, its FPGA's as before (#8769), its HDL file made
test('#8939 a bench drawing in a new FPGA project, its folder empty: the folder made, no HDL file now nor after reopening; one written by path the FPGA\'s', async () => {
  await ok('new_project', { name: 'bd' });
  const m = await ok('new_source', { project: 'bd', type: 'fsm', name: 'm', node: 'bench' });
  assert.equal(m.text, 'Created Finite State Machine (FSM) \'src/m.fsm.json\'.\nxc3s250e/: the FPGA\'s folder made, its constraints file xc3s250e/constraints/top.ucf empty, so the root\'s src/ is the bench\'s (#8939)');
  assert.equal(m.data.hdl, undefined);
  assert.equal(read('xc3s250e/constraints/top.ucf', 'bd'), '');
  assert.deepEqual((await P.fileTree('bd')).sort(), ['bench.circ.json', 'src/m.fsm.json', 'xc3s250e/constraints/top.ucf']);
  // (opened again, as the interface's opening and the MCP's sync: still the bench's, no HDL file made)
  const S = await import('../server/drawing-sync.js'), B = await import('../core/bench-hdl.js');
  assert.equal((await B.benchDrawingsOf(P, 'bd'))('src/m.fsm.json'), true);
  assert.equal(await S.adoptDrawing(P, 'bd', 'src/m.fsm.json', { deleted: true }), null);
  await ok('write_file', { project: 'bd', path: 'src/m.fsm.json', text: read('src/m.fsm.json', 'bd') });
  assert.deepEqual((await P.fileTree('bd')).filter((f) => /\.(vhd|v)$/.test(f)), []);
  // (a second drawing of the bench: the folder there, nothing more made, nothing said)
  assert.equal((await ok('new_source', { project: 'bd', type: 'asm', name: 'a', node: 'bench' })).text, 'Created Algorithmic State Machine (ASM) \'src/a.asm.json\'.');
  // (another family's: its own format, an iCE40's .pcf, a Gowin's .cst)
  for (const [board, ext] of [['icebreaker', 'pcf'], ['tangnano9k', 'cst']]) {
    await ok('new_project', { name: `b_${ext}`, board });
    await ok('new_source', { project: `b_${ext}`, type: 'schematic', name: 's', node: 'bench' });
    assert.deepEqual((await P.fileTree(`b_${ext}`)).sort(), ['bench.circ.json', 'src/s.sch.json', `${board}/constraints/top.${ext}`].sort(), board);
  }
  // (a circuit of the bench: the bench's already, #8391, no folder made)
  await ok('new_project', { name: 'bc' });
  await ok('new_source', { project: 'bc', type: 'circuit', name: 'k', node: 'bench' });
  assert.equal((await P.fileTree('bc')).some((f) => f.startsWith('xc3s250e/')), false);
  // (a file written by path alone, the folder still empty: its FPGA's, its HDL file made, no folder, #8769)
  await ok('new_project', { name: 'bw' });
  const w = await ok('write_file', { project: 'bw', path: 'src/m.fsm.json', text: read('src/m.fsm.json', 'bd') });
  assert.equal(w.data.hdl?.file, 'src/m.vhd', w.text);
  assert.deepEqual((await P.fileTree('bw')).sort(), ['bench.circ.json', 'src/m.fsm.json', 'src/m.vhd']);
});
