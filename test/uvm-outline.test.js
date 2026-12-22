// The list of a project's modules when a test bench uses UVM (#9327, core/uvm-outline.js compileForList): its modules, their
// ports and instances read without Accellera's library, at the lines the library itself gives them (the reference: the
// same sources compiled with it); the macros blanked, a file's lines kept; sources with no UVM compiled as before; the
// MCP's project_info, set_top, rename_module and rename_file's copy with no library kept and none downloaded.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compile, topCandidates } from '../core/compile.js';
import { instancesOf } from '../core/hier-order.js';
import { blankUvmMacros, compileForList } from '../core/uvm-outline.js';
import { uvmSources } from '../core/uvm-lib.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';
import { scratchEnv } from './server-helpers.js';

await loadInterfaces();
const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const ISQRT = read('../examples/isqrt-sim/sim/tb_isqrt_uvm.sv');
const errors = lib => lib.errors.map(e => `${e.severity} ${e.file}:${e.line}: ${e.message}`);
// what a list shows of the files `paths`: their modules (line, ports, instances) and packages
const listed = (lib, paths) => ({
  modules: [...lib.modules.values()].filter(m => paths.includes(m.file)).map(m => [m.name, m.file, m.loc.line, m.ports.map(p => `${p.dir} ${p.name}`), instancesOf(m).map(i => `${i.name}:${i.module}:${i.loc?.line}`)]),
  packages: [...lib.packages.values()].filter(p => paths.includes(p.file)).map(p => p.name),
});

test('#9327 isqrt-sim\'s UVM test bench listed with no library: tb_isqrt_uvm, its unit under test, no error; none of the names\' package', () => {
  const srcs = [{ path: 'sim/tb_isqrt_uvm.sv', lang: 'verilog', text: ISQRT, role: 'sim' }];
  // (compiled alone it has no unit: what the Design pane showed)
  assert.deepEqual([...compile(srcs).modules.keys()], []);
  const lib = compileForList(srcs);
  assert.deepEqual(errors(lib), [], 'no errors, no warnings');
  assert.deepEqual(topCandidates(lib), ['tb_isqrt_uvm']);
  assert.deepEqual(instancesOf(lib.modules.get('tb_isqrt_uvm')).map(i => [i.name, i.module]), [['dut', 'isqrt']]);
  assert.deepEqual([...lib.packages.keys()], ['isqrt_pkg']);
  assert.deepEqual(lib.parsed.map(p => [p.file, p.role, p.text === ISQRT]), [['sim/tb_isqrt_uvm.sv', 'sim', true]], 'the project\'s file alone, its text as written');
});

test('#9327 the same modules, lines, ports and instances as with Accellera\'s library', async () => {
  const { uvmLibraryFiles } = await import('../server/uvm-lib.js');
  const lib = uvmSources(await uvmLibraryFiles());
  for (const [p, text] of [['tb_isqrt_uvm.sv', ISQRT], ...['uvm-adder-tb.sv', 'uvm-factory-tb.sv', 'uvm-fields-tb.sv'].map(f => [f, read(`./fixtures/${f}`)])]) {
    const srcs = [{ path: p, text }], list = compileForList(srcs), whole = compile([...lib, ...srcs]);
    assert.deepEqual(errors(whole), [], p);
    assert.deepEqual(errors(list), [], p);
    assert.ok(listed(list, [p]).modules.length, p);
    assert.deepEqual(listed(list, [p]), listed(whole, [p]), p);
  }
});

test('#9327 blankUvmMacros: arguments over lines, strings and comments with parentheses, values, the project\'s own macros, a macro\'s body', () => {
  assert.equal(blankUvmMacros('if (a) `uvm_info("X", $sformatf(") %0d", f(1)), /* ) */ UVM_LOW)\nelse b;'), 'if (a) ;\nelse b;');
  assert.equal(blankUvmMacros('`uvm_error("A",\n  "b") // )\nx'), ';\n // )\nx');
  assert.equal(blankUvmMacros('int n = `UVM_MAX_STREAMBITS; string f = `uvm_file; int l = `uvm_line;'), 'int n = 1; string f = ""; int l = 1;');
  assert.equal(blankUvmMacros('  `include "uvm_macros.svh"\nmodule t;'), '  \nmodule t;');
  assert.equal(blankUvmMacros('// `uvm_info(\n"`uvm_info(" `uvm_mine(1)', new Set(['uvm_mine'])), '// `uvm_info(\n"`uvm_info(" `uvm_mine(1)');
  assert.equal(blankUvmMacros('`define SAY(m) `uvm_info("S", \\\n  m, UVM_LOW) \\\n  x'), '`define SAY(m) ;\\\n \\\n  x');
  // (not closed, as one types it: the rest its arguments, the lines kept)
  assert.equal(blankUvmMacros('`uvm_info("X", (a\nb\n'), ';\n\n');
  assert.equal(blankUvmMacros(''), '');
});

test('#9327 compileForList: no UVM, compile\'s own list and errors; a project with the library\'s own package left to compile; an unfinished bench', () => {
  const plain = [{ path: 'a.v', text: 'module a(input x); b u(.x(x)); endmodule\n' }, { path: 'b.vhd', text: 'entity b is port (x : in bit); end;\narchitecture r of b is begin end;\n' }, { path: 'c.v', text: 'module c; `nope\n endmodule\n' }];
  const lib = compileForList(plain), ref = compile(plain);
  assert.deepEqual([[...lib.modules.keys()], errors(lib)], [[...ref.modules.keys()], errors(ref)]);
  assert.ok(errors(lib).some(e => e.includes('undefined macro `nope')), errors(lib).join('\n'));
  const own = [{ path: 'uvm_pkg.sv', text: 'package uvm_pkg; class uvm_test; endclass endpackage\n' }, { path: 't.sv', text: 'module t; import uvm_pkg::*; uvm_test x; endmodule\n' }];
  assert.deepEqual([...compileForList(own).packages.keys()], ['uvm_pkg']);
  // (a file with an error of its own keeps it; the project's other files are listed)
  const half = compileForList([{ path: 't.sv', text: '`include "uvm_macros.svh"\nmodule t; import uvm_pkg::*; initial `nope\nendmodule\n' }, plain[1]]);
  assert.ok(half.modules.has('b'));
  assert.ok(errors(half).some(e => e.startsWith('error t.sv:2: undefined macro `nope')), errors(half).join('\n'));
});

// ---- the MCP server, no library kept, its download refused
let tmp, fetchWas, cacheWas, asked = 0;
before(async () => {
  tmp = await scratchEnv('silinx-uvm-outline-');
  cacheWas = process.env.SILINX_UVM_CACHE;
  fetchWas = globalThis.fetch;
});
after(() => {
  globalThis.fetch = fetchWas;
  if (cacheWas === undefined) delete process.env.SILINX_UVM_CACHE; else process.env.SILINX_UVM_CACHE = cacheWas;
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('#9327 MCP: project_info lists a UVM test bench as any other, set_top takes it, rename_module and a copy find it, the library never asked for', async () => {
  const cache = path.join(tmp, 'no-uvm');
  process.env.SILINX_UVM_CACHE = cache;
  globalThis.fetch = async () => { asked++; throw new Error('no network'); };
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  const ok = async (name, args) => {
    const r = await call(name, args);
    assert.equal(r.isError, false, r.content[0].text);
    return { text: r.content[0].text, data: r.structuredContent };
  };
  await ok('new_project_from_example', { example: 'isqrt-sim', name: 'q' });
  let info = await ok('project_info', { project: 'q' });
  assert.deepEqual(info.data.simulationTree.benches.map(b => b.name), ['tb_isqrt_cov', 'tb_isqrt_uvm']);
  assert.deepEqual(info.data.simulationModules.filter(m => m.testBench).map(m => m.module), ['tb_isqrt_cov', 'tb_isqrt_uvm']);
  assert.ok(info.text.includes('tb_isqrt_uvm : isqrt (test bench)'), info.text);
  assert.equal((await ok('set_top', { project: 'q', sim_top: 'tb_isqrt_uvm' })).data.simTop, 'tb_isqrt_uvm');
  // (Duplicate reads its units too: its package said, not a file with no module)
  const copy = await call('rename_file', { project: 'q', from: 'sim/tb_isqrt_uvm.sv', to: 'sim/tb_two.sv', copy: true });
  assert.deepEqual([copy.isError, copy.content[0].text], [true, 'rename_file: sim/tb_isqrt_uvm.sv declares the package \'isqrt_pkg\': a copy would declare it twice.']);
  await ok('rename_module', { project: 'q', module: 'tb_isqrt_uvm', to: 'tb_uvm' });
  info = await ok('project_info', { project: 'q' });
  assert.deepEqual(info.data.simulationTree.benches.map(b => b.name), ['tb_isqrt_cov', 'tb_uvm']);
  assert.equal(info.data.simTop, 'tb_uvm');
  assert.deepEqual([asked, fs.existsSync(cache)], [0, false], 'nothing downloaded, nothing kept');
});
