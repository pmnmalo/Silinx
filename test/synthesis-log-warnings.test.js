// The warnings of a design's elaboration in the synthesis's own log (#11158): an input left unconnected and the like were
// Check Syntax's alone, so a build that runs none first (a device's of the bench, `silinx grade`, the package's runFlow)
// said nothing. Each is a line of the log with its file and line, counted in the report, once; a build Check Syntax has just
// said them for (`checked`) leaves them out. The flow, with the analyzer's capture, the MCP's run_process, a device's and
// the grader's.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';
import { runFlow } from '../packages/silinx-fpga/src/open-flow-core.js';
import { runOpenFlow } from '../core/flow-ide.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { captureFrontEnd } from '../core/ila-insert.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { synthesize } from '../server/grade-synth.js';

const tmp = await scratchEnv('silinx-synth-warnings-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { call, ok } = mcpTools(handle);

const V = (b) => `module gate2(input a, input b, output y);\n  assign y = a | b;\nendmodule\nmodule top(input a, output y);\n  gate2 u (.a(a)${b}, .y(y));\nendmodule\n`;
const BAD = V(''), GOOD = V(', .b(1\'b0)');
const said = (path = 'src/top.v') => `WARNING:Silinx - "${path}" line 5: input port 'b' of 'u' is not connected`;
// (Yosys's own on the same input, as before)
const YOSYS = 'WARNING:Yosys - Wire top.\\u.b is used but has no driver.';
const spec = { top: 'top', part: 'xc3s250ecp132-4', device: 'xc3s250e', pkg: 'cp132', family: 'spartan3e', synthEffort: 'normal', steps: ['synth'] };
const src = (text, path = 'src/top.v') => [{ path, lang: 'verilog', text }];
const warned = (lines) => lines.filter((l) => /warning/i.test(l));
async function flow(run, text, more = {}, io = {}) {
  const store = {}, lines = [];
  const r = await run({ ...spec, ...more }, { log: (l) => lines.push(l), sources: () => src(text), ucf: null, yosys: yosysNode, save: () => {},
    write: (n, d) => { store[n] = d; return `build/${n}`; }, read: (n) => (typeof store[n] === 'string' ? store[n] : null), ...io });
  assert.ok(r.ok, `${r.error}\n${lines.join('\n')}`);
  return { warnings: warned(lines), count: r.report.synthesis.warnings };
}

test('#11158 the front end gives the warnings of the sources, each once, none of a design with none', () => {
  assert.deepEqual(flowFrontEnd(src(BAD), 'top').warnings, [said().slice('WARNING:Silinx - '.length)]);
  assert.deepEqual(flowFrontEnd(src(GOOD), 'top').warnings, []);
  // (two instances of the module that holds the fault: its line once)
  const twice = `${BAD}module two(input a, output y, z);\n  top t1 (.a(a), .y(y));\n  top t2 (.a(a), .y(z));\nendmodule\n`;
  assert.deepEqual(flowFrontEnd(src(twice), 'two').warnings, [said().slice('WARNING:Silinx - '.length)]);
});

test('#11158 the flow\'s log says it once and counts it, the package\'s with a front end too; not when Check Syntax has just said it', { timeout: 300000 }, async () => {
  const packaged = (s, io) => runFlow(s, { ...io, frontEnd: flowFrontEnd });
  for (const run of [runOpenFlow, packaged]) {
    assert.deepEqual(await flow(run, BAD), { warnings: [said(), YOSYS], count: 2 });
    assert.deepEqual(await flow(run, BAD, { checked: true }), { warnings: [YOSYS], count: 1 });
    assert.deepEqual(await flow(run, GOOD), { warnings: [], count: 0 });
  }
  // (a front end that gives none, another's: nothing said)
  const plain = (s, io) => runFlow(s, { ...io, frontEnd: (...a) => { const { errors, input } = flowFrontEnd(...a); return { errors, input }; } });
  assert.deepEqual(await flow(plain, BAD), { warnings: [YOSYS], count: 1 });
});

test('#11158 with the logic analyzer inserted: the design\'s warnings, none of the analyzer\'s own sources', () => {
  const text = `module gate2(input a, input b, output y);\n  assign y = a | b;\nendmodule\nmodule top(input clk, input a, output reg y);\n  wire w; gate2 u (.a(a), .y(w));\n  always @(posedge clk) y <= w;\nendmodule\n`;
  const fe = captureFrontEnd(flowFrontEnd, { clock: 'clk', probes: ['y'], depth: 16 })(src(text), 'top');
  assert.deepEqual(fe.errors, []);
  assert.ok(fe.capture);
  assert.deepEqual(fe.warnings, [said().slice('WARNING:Silinx - '.length)]);
});

const UCF = 'NET "a" LOC = "P11" | IOSTANDARD = LVCMOS33;\nNET "y" LOC = "M5" | IOSTANDARD = LVCMOS33;\n';
test('#11158 the MCP\'s run_process: the warning in its text and its warnings, once, with its place; a device\'s of the bench the same', { timeout: 600000 }, async () => {
  const project = 'logwarn', file = 'basys2/src/top.v';
  await ok('new_project', { name: project, board: 'basys2', language: 'verilog' });
  await ok('write_file', { project, path: file, text: BAD });
  await ok('set_top', { project, top: 'top' });
  await P.writeFile(project, 'basys2/constraints/top.ucf', UCF);
  await P.updateProject(project, (pj) => ({ ...pj, constraints: 'basys2/constraints/top.ucf' }));
  const seen = async (want, where) => {
    const r = await ok('run_process', { project, process: 'synthesize', ...where });
    assert.deepEqual(r.data.warnings.map((w) => w.text ?? w), want);
    for (const w of want) assert.ok(r.text.split('\n').includes(w), r.text);
  };
  await seen([said(file), YOSYS], {});
  await ok('edit_circuit', { project, path: 'bench.circ.json', operations: [{ op: 'add', type: 'fpga-basys2', at: [60, 0], label: 'fpga' }] });
  await seen([said(file), YOSYS], { node: 'basys2' });
  // (#11281: the page's build of a device, whose Check Syntax has just said them: not said again)
  const job = await (await import('../server/impl-routes.js')).startImplementation(project, { steps: ['synth'], node: 'basys2', checked: true });
  while (job.status === 'running') await new Promise((done) => setTimeout(done, 50));
  assert.equal(job.status, 'ok', job.lines.join('\n'));
  assert.deepEqual(job.lines.filter((l) => /WARNING/.test(l)), [YOSYS]);
  await ok('write_file', { project, path: file, text: GOOD });
  await seen([], { node: 'basys2' });
});

test('#11158 the grader\'s synthesis: the warning among its numbers\' warnings, none for a clean design', { timeout: 300000 }, async () => {
  const run = (text) => synthesize(src(text), 'top', { kind: 'synthesis', luts: 4 });
  const bad = await run(BAD), good = await run(GOOD);
  assert.deepEqual([bad.errors, bad.warnings], [[], [said(), YOSYS]]);
  assert.deepEqual([good.errors, good.warnings], [[], []]);
});

test('#11137 the MCP\'s run_process with Vivado, which reads the sources itself: the design\'s warnings before its log', { timeout: 120000 }, async () => {
  // (a project of the workspace, not one the MCP server makes, which waits for the user's trust)
  const project = 'vendorwarn', file = 'xc7a35t/src/top.v', dir = path.join(process.env.SILINX_WORKSPACE, project);
  fs.mkdirSync(path.join(dir, 'xc7a35t', 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ name: project, device: { family: 'artix7', part: 'xc7a35t', package: 'cpg236', speed: '-1' }, top: 'top', files: [{ path: file, lang: 'verilog', role: 'design' }] }));
  const run = async (text) => {
    fs.writeFileSync(path.join(dir, file), text);
    const r = await call('run_process', { project, process: 'synthesize', toolchain: 'vivado' });
    assert.ok(r.data, r.text);
    return r.data.warnings.map((w) => w.text ?? w).filter((w) => /^WARNING:Silinx - "/.test(w));   // (no Vivado in the tests' own configuration: the build itself fails)
  };
  const leaf = (value) => `module leaf(output [3:0] y); parameter [3:0] P = 0; assign y = P; endmodule\nmodule top(output [3:0] y);\n  parameter a = 3'd4, b = 3'd5;\n  leaf #(.P(${value})) u(y);\nendmodule\n`;
  assert.deepEqual(await run(leaf('a + b')), [`WARNING:Silinx - "${file}" line 4: parameter 'P' of 'leaf' is 9, its value computed at the parameter's 4 bits; ISE builds 1, computed at the 3 bits of the expression`]);
  assert.deepEqual(await run(leaf("{1'b0, a} + b")), []);
});
