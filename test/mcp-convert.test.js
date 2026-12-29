// The MCP server's conversions (#2674, server/mcp-convert.js): an HDL module to a schematic (stopwatch, blinky's top,
// a ripple-carry adder whose instances drive bits of vectors, #2901; vectors and ports not from 0, #2903, #2961), an ASM chart or a state diagram (traffic's state
// machine, from its HDL), each then the module's base, the test bench passing after it; a state diagram to an ASM chart
// and back, and to its Boolean algebra; a Verilog module; the converters' refusals.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { CASES } from './fixtures/hdl-to-sch-cases.js';


let tmp;
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
const read = (project, f) => fs.readFileSync(path.join(P.projectDir(project), f), 'utf8');
// the project's test bench: its messages, no warning, not failed
async function passes(project, time_ns, log) {
  const s = await ok('simulate', { project, time_ns, signals: [] });
  assert.deepEqual([s.data.log.map(l => l.text), s.data.warnings, s.data.failed], [log, [], false]);
}

// (a case's design file in the FPGA's folder, where its top is, #10770)
const inFpga = (f) => (f.startsWith('src/') ? `xc3s250e/${f}` : f);

before(async () => { tmp = await scratchEnv('silinx-mcp-convert-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('convert_module to a schematic: stopwatch\'s and blinky\'s top, the schematic their base, the test bench as before', async () => {
  await ok('new_project_from_example', { name: 's', example: 'stopwatch-fpga' });
  await passes('s', 2000000, ['Simulation finished OK']);
  const r = await ok('convert_module', { project: 's', module: 'stopwatch', to: 'schematic' });
  // (its LEDs at the board's level two generate blocks, LED_LOW's and not, #8481: 8 HDL blocks)
  assert.equal(r.text, '\'stopwatch\' converted to the schematic basys2/src/stopwatch.sch.json (11 symbols drawn, 8 HDL blocks keeping the HDL that is not drawn): it is now the module\'s base, basys2/src/stopwatch.vhd generated from it.');
  assert.equal(JSON.parse(read('s', 'basys2/src/stopwatch.sch.json')).generatedFile, 'basys2/src/stopwatch.vhd');
  // (the project's VHDL-2008, #6841: the drawing in it, nothing for the check to make again)
  assert.equal(JSON.parse(read('s', 'basys2/src/stopwatch.sch.json')).vhdlStandard, '2008');
  assert.match((await ok('check_syntax', { project: 's', simulation: true })).text, /^Process "Check Syntax" of <tb_stopwatch> completed successfully \(\d+ signals?, \d+ process(?:es)?\)\.$/);
  await passes('s', 2000000, ['Simulation finished OK']);
  await fails('convert_module', { project: 's', module: 'stopwatch', to: 'asm' }, '\'stopwatch\' is made from basys2/src/stopwatch.sch.json already: its file basys2/src/stopwatch.vhd is generated from that drawing');
  await ok('new_project_from_example', { name: 'b', example: 'blinky-fpga' });
  assert.equal((await ok('convert_module', { project: 'b', module: 'top', to: 'schematic' })).text,
    '\'top\' converted to the schematic basys2/src/top.sch.json (15 symbols drawn, 3 HDL blocks keeping the HDL that is not drawn): it is now the module\'s base, basys2/src/top.vhd generated from it.');
  assert.match((await ok('check_syntax', { project: 'b', simulation: true })).text, /^Process "Check Syntax" of <tb_top> completed successfully \(\d+ signals?, \d+ process(?:es)?\)\.$/);
});

test('convert_module to a schematic (#2901): a ripple-carry adder whose instances drive bits of vectors, every instance drawn', async () => {
  const c = CASES.find(x => x.name === 'vhdl-inst-bits');
  await ok('new_project', { name: 'r' });
  for (const [f, text] of Object.entries(c.files)) await ok('write_file', { project: 'r', path: inFpga(f), text });
  await ok('set_top', { project: 'r', top: 'add4', sim_top: 'tb_add4' });
  await passes('r', 6000, []);
  assert.equal((await ok('convert_module', { project: 'r', module: 'add4', to: 'schematic' })).text,
    '\'add4\' converted to the schematic xc3s250e/src/add4.sch.json (13 symbols drawn, 0 HDL blocks keeping the HDL that is not drawn): it is now the module\'s base, xc3s250e/src/add4.vhd generated from it.');
  const doc = JSON.parse(read('r', 'xc3s250e/src/add4.sch.json'));
  assert.deepEqual(doc.symbols.filter(s => s.type === 'module').map(s => s.name).sort(), ['U0', 'U1', 'U2', 'U3']);
  assert.match((await ok('check_syntax', { project: 'r' })).text, /^Process "Check Syntax" of <add4> completed successfully \(\d+ signals?, \d+ process(?:es)?\)\.$/);
  await passes('r', 6000, []);
});

test('convert_module to a schematic (#2903): internal vectors not from 0, c(3 downto 1) and d(1 to 3), read by bus taps, in VHDL and Verilog', async () => {
  for (const [name, n, log] of [['vhdl-vec-not-0', 'z', []], ['verilog-vec-not-0', 'zv', ['simulation finished ($finish) at 160 ns']]]) {
    const c = CASES.find(x => x.name === name);
    await ok('new_project', { name: n });
    for (const [f, text] of Object.entries(c.files)) await ok('write_file', { project: n, path: inFpga(f), text });
    await ok('set_top', { project: n, top: c.module, sim_top: c.tb });
    await passes(n, 200, log);
    const hdl = inFpga(c.file), sch = hdl.replace(/\.(vhd|v)$/, '.sch.json');
    assert.equal((await ok('convert_module', { project: n, module: c.module, to: 'schematic' })).text,
      `'${c.module}' converted to the schematic ${sch} (9 symbols drawn, 1 HDL block keeping the HDL that is not drawn): it is now the module's base, ${hdl} generated from it.`);
    const doc = JSON.parse(read(n, sch));
    assert.deepEqual(doc.labels.map(l => l.net).sort(), name.startsWith('vhdl') ? ['c(3:1)', 'd(1:3)'] : ['c[3:1]', 'd[1:3]']);
    assert.match((await ok('check_syntax', { project: n })).text, new RegExp(`^Process "Check Syntax" of <${c.module}> completed successfully \\(\\d+ signals?, \\d+ process(?:es)?\\)\\.$`));
    await passes(n, 200, log);
  }
});

test('convert_module to a schematic (#2961): ports not from 0, a(4 downto 1) and b(1 to 4), read by bus taps, in VHDL and Verilog', async () => {
  for (const [name, n, log, decl] of [
    ['vhdl-port-not-0', 'pz', [], /^ {4}a : in std_logic_vector\(4 downto 1\);$/m],
    ['verilog-port-not-0', 'pzv', ['simulation finished ($finish) at 160 ns'], /^ {2}input wire \[4:1\] a,$/m]]) {
    const c = CASES.find(x => x.name === name);
    await ok('new_project', { name: n });
    for (const [f, text] of Object.entries(c.files)) await ok('write_file', { project: n, path: inFpga(f), text });
    await ok('set_top', { project: n, top: c.module, sim_top: c.tb });
    await passes(n, 200, log);
    const hdl = inFpga(c.file), sch = hdl.replace(/\.(vhd|v)$/, '.sch.json');
    assert.equal((await ok('convert_module', { project: n, module: c.module, to: 'schematic' })).text,
      `'${c.module}' converted to the schematic ${sch} (9 symbols drawn, 1 HDL block keeping the HDL that is not drawn): it is now the module's base, ${hdl} generated from it.`);
    assert.match(read(n, hdl), decl);
    assert.match((await ok('check_syntax', { project: n })).text, new RegExp(`^Process "Check Syntax" of <${c.module}> completed successfully \\(\\d+ signals?, \\d+ process(?:es)?\\)\\.$`));
    await passes(n, 200, log);
  }
});

test('convert_module to a state diagram and to an ASM chart: traffic\'s state machine from its HDL, the test bench as before', async () => {
  for (const [to, word] of [['fsm', 'state diagram'], ['asm', 'ASM chart']]) {
    const n = `t_${to}`;
    await ok('new_project_from_example', { name: n, example: 'traffic-fpga' });
    await ok('delete_file', { project: n, path: 'basys2/src/traffic.fsm.json' });
    const hdl = read(n, 'basys2/src/traffic.vhd');
    const r = await ok('convert_module', { project: n, module: 'traffic', to });
    assert.equal(r.text, `'traffic' converted to the ${word} basys2/src/traffic.${to}.json; it stays in sync with basys2/src/traffic.vhd.`);
    // its HDL file as it was, until the drawing is edited; then made from it
    assert.equal(read(n, 'basys2/src/traffic.vhd'), hdl);
    const w = await ok('write_file', { project: n, path: `basys2/src/traffic.${to}.json`, text: read(n, `basys2/src/traffic.${to}.json`) });
    assert.match(w.text, new RegExp(`\\nbasys2/src/traffic\\.vhd updated from basys2/src/traffic\\.${to}\\.json$`));
    assert.equal((await ok('check_syntax', { project: n, simulation: true })).text, 'Process "Check Syntax" of <tb_traffic> completed successfully (44 signals, 34 processes).');
    await passes(n, 100000, ['Simulation finished OK']);
  }
});

test('convert_drawing: a state diagram to an ASM chart and back, and to its Boolean algebra', async () => {
  await ok('new_project_from_example', { name: 'd', example: 'traffic-fpga' });
  assert.equal((await ok('convert_drawing', { project: 'd', path: 'basys2/src/traffic.fsm.json', to: 'asm' })).text,
    'State diagram \'basys2/src/traffic.fsm.json\' -> ASM chart basys2/src/traffic_asm.asm.json (module \'traffic_asm\'; not linked to the diagram).');
  assert.equal((await ok('convert_drawing', { project: 'd', path: 'basys2/src/traffic_asm.asm.json', to: 'fsm' })).text,
    'ASM chart \'basys2/src/traffic_asm.asm.json\' -> state diagram basys2/src/traffic_asm_fsm.fsm.json (module \'traffic_asm_fsm\'; not linked to the chart).');
  // (a second one: a free name)
  assert.equal((await ok('convert_drawing', { project: 'd', path: 'basys2/src/traffic.fsm.json', to: 'asm' })).data.made[0], 'basys2/src/traffic_asm2.asm.json');
  for (const m of ['traffic_asm', 'traffic_asm_fsm']) assert.equal((await ok('check_syntax', { project: 'd', top: m })).text, `Process "Check Syntax" of <${m}> completed successfully (8 signals, 3 processes).`);
  assert.equal((await ok('convert_drawing', { project: 'd', path: 'basys2/src/traffic.fsm.json', to: 'boolean' })).text,
    'State diagram \'basys2/src/traffic.fsm.json\' -> Boolean algebra basys2/src/traffic_next.bool.json, basys2/src/traffic_out.bool.json (next-state and output logic of the binary encoding; unused codes are don\'t cares).');
  assert.match((await ok('check_syntax', { project: 'd', top: 'traffic_next' })).text, /^Process "Check Syntax" of <traffic_next> completed successfully(?! with)/);
});

test('convert_module: a Verilog state machine to a state diagram and a schematic', async () => {
  await ok('new_project', { name: 'v' });
  await ok('write_file', { project: 'v', path: 'xc3s250e/src/seq.v', text: 'module seq(input clk, input rst, input x, output y);\n  localparam A = 2\'d0, B = 2\'d1, C = 2\'d2;\n  reg [1:0] s;\n  always @(posedge clk)\n    if (rst) s <= A;\n    else case (s)\n      A: if (x) s <= B;\n      B: if (x) s <= C; else s <= A;\n      C: if (!x) s <= A;\n      default: s <= A;\n    endcase\n  assign y = (s == C);\nendmodule\n' });
  const f = await ok('convert_module', { project: 'v', module: 'seq', to: 'fsm' });
  assert.match(f.text, /^'seq' converted to the state diagram xc3s250e\/src\/seq\.fsm\.json; it stays in sync with xc3s250e\/src\/seq\.v\./);
  const d = JSON.parse(read('v', 'xc3s250e/src/seq.fsm.json'));
  assert.deepEqual(d.states.map(s => s.name).sort(), ['A', 'B', 'C']);
  await ok('write_file', { project: 'v', path: 'xc3s250e/src/seq.fsm.json', text: read('v', 'xc3s250e/src/seq.fsm.json') });
  assert.match((await ok('check_syntax', { project: 'v', top: 'seq' })).text, /^Process "Check Syntax" of <seq> completed successfully(?! with)/);
  await ok('write_file', { project: 'v', path: 'xc3s250e/src/and2.v', text: 'module and2(input a, input b, output y);\n  assign y = a & b;\nendmodule\n' });
  const s = await ok('convert_module', { project: 'v', module: 'and2', to: 'schematic' });
  assert.match(s.text, /^'and2' converted to the schematic xc3s250e\/src\/and2\.sch\.json \(\d+ symbols? drawn, \d+ HDL blocks? keeping the HDL that is not drawn\): it is now the module's base, xc3s250e\/src\/and2\.v generated from it\.$/);
  assert.match((await ok('check_syntax', { project: 'v', top: 'and2' })).text, /^Process "Check Syntax" of <and2> completed successfully(?! with)/);
});

test('the converters\' refusals', async () => {
  await fails('convert_module', { project: 's', module: 'debounce', to: 'fsm' }, '\'debounce\' cannot be shown as a state diagram: clocked process at line 22 has no reset: the state register must be reset to the initial state');
  await fails('convert_module', { project: 'b', module: 'knight', to: 'fsm' }, '\'knight\' cannot be shown as a state diagram: expression at line 36 uses concatenation, which a chart cannot express');
  await fails('convert_module', { project: 'b', module: 'nosuch', to: 'fsm' }, 'no module \'nosuch\' in the project\'s HDL files');
  await fails('convert_module', { project: 'b', module: 'knight', to: 'petri' }, 'to: one of schematic, asm, fsm');
  await fails('convert_drawing', { project: 'd', path: 'basys2/src/traffic.fsm.json', to: 'fsm' }, 'basys2/src/traffic.fsm.json: an ASM chart (.asm.json) becomes a state diagram');
  await fails('convert_drawing', { project: 'd', path: 'basys2/src/traffic_asm.asm.json', to: 'boolean' }, 'basys2/src/traffic_asm.asm.json: a state diagram (.fsm.json) becomes an ASM chart or Boolean algebra');
  await fails('convert_drawing', { project: 'd', path: 'basys2/src/none.fsm.json', to: 'asm' }, 'no drawing \'basys2/src/none.fsm.json\' in the project \'d\'');
});

test('#10798 convert_drawing: the user-defined state codes, which an ASM chart does not keep, said', async () => {
  await ok('new_project_from_example', { name: 'codes', example: 'traffic-fpga' });
  const path = 'basys2/src/traffic.fsm.json';
  await ok('set_fsm', { action: 'encoding', project: 'codes', path, encoding: 'gray' });
  await ok('set_fsm', { action: 'encoding', project: 'codes', path, encoding: 'user' });   // (the Gray codes, now the user's)
  const r = await ok('convert_drawing', { project: 'codes', path, to: 'asm' });
  const W = 'the user-defined state codes are not kept, an ASM chart having none of its own; the chart encodes the states in binary';
  assert.deepEqual(r.text.split('\n'), [`State diagram '${path}' -> ASM chart basys2/src/traffic_asm.asm.json (module 'traffic_asm'; not linked to the diagram).`, `WARNING: basys2/src/traffic_asm.asm.json: ${W}`]);
  assert.deepEqual(r.data.warnings, [W]);
  assert.equal(JSON.parse(read('codes', 'basys2/src/traffic_asm.asm.json')).encoding, 'binary');
  assert.equal((await ok('check_syntax', { project: 'codes', top: 'traffic_asm' })).text, 'Process "Check Syntax" of <traffic_asm> completed successfully (8 signals, 3 processes).');
  // (the diagram's own codes as they were; in binary, nothing to say)
  assert.equal(JSON.parse(read('codes', path)).encoding, 'user');
  await ok('set_fsm', { action: 'encoding', project: 'codes', path, encoding: 'binary' });
  assert.deepEqual((await ok('convert_drawing', { project: 'codes', path, to: 'asm' })).data.warnings, []);
});

test('#10815 convert_drawing and related_view: an ASM chart with errors refused, with them; nothing written', async () => {
  await ok('new_project_from_example', { name: 'bad', example: 'traffic-fpga' });
  const path = (await ok('convert_drawing', { project: 'bad', path: 'basys2/src/traffic.fsm.json', to: 'asm' })).data.made[0];
  const chart = JSON.parse(read('bad', path)), d = chart.nodes.find((n) => n.type === 'decision');
  chart.edges = chart.edges.filter((e) => !(e.from === d.id && e.port === 'false'));
  await ok('write_file', { project: 'bad', path, text: JSON.stringify(chart) });
  const why = `traffic_asm.asm.json cannot be shown as a state diagram: the chart has 1 error: Decision '${d.cond}' has no 0 (false) branch`;
  await fails('convert_drawing', { project: 'bad', path, to: 'fsm' }, why);
  assert.throws(() => read('bad', 'basys2/src/traffic_asm_fsm.fsm.json'), { code: 'ENOENT' });
  await fails('related_view', { project: 'bad', path, view: 'fsm' }, why);
});
