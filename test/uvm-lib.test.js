// Accellera's UVM library (#8665): its pin, its tarball checked and read (core/uvm-lib.js), kept by the local server
// (server/uvm-lib.js), its sources compiled with a design (a library's folder, its headers: compile's incdir and header).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { UVM_TARBALL, UVM_RELEASE, PINNED, usesUvm, uvmFiles, uvmSources, withUvm, hierarchyUsesUvm, UVM_PKG_PATH } from '../core/uvm-lib.js';
import { compile, simulate } from '../core/compile.js';

// a .tar.gz of { path: text }, under a first folder (as GitHub's), for the tests that need no download
function tgz(files) {
  const blocks = [];
  for (const [p, text] of Object.entries(files)) {
    const data = Buffer.from(text), h = Buffer.alloc(512);
    h.write(`uvm-core-x/${p}`, 0); h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
    h.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124); h.write('00000000000\0', 136); h.write('        ', 148); h.write('0', 156); h.write('ustar\0', 257); h.write('00', 263);
    h.write(`${[...h].reduce((a, b) => a + b, 0).toString(8).padStart(6, '0')}\0 `, 148);
    blocks.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  return new Uint8Array(zlib.gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)])));
}
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

test('#8665 the pin: Accellera\'s uvm-core 2020.3.1, its tag\'s commit and its tarball\'s SHA-256', () => {
  assert.equal(UVM_RELEASE, 'uvm-core-2020.3.1');
  assert.deepEqual(PINNED.map(p => [p.kind, p.repo ?? p.url, p.tag ?? p.sha256]), [
    ['tag', 'accellera-official/uvm-core', '2020.3.1'],
    ['sha256', 'https://codeload.github.com/accellera-official/uvm-core/tar.gz/refs/tags/2020.3.1', 'f55bdbc02cc500d4a2f41b31bad127653289eb2073f806ce156fb82662b362b8'],
  ]);
  assert.equal(PINNED[0].commit, '78c06547a2a0a29b3dc9dcafae62b75b2ff61544');
});

test('#8665 usesUvm: a source that includes uvm_macros.svh or imports uvm_pkg', () => {
  assert.equal(usesUvm('`include "uvm_macros.svh"\nmodule tb; endmodule'), true);
  assert.equal(usesUvm('module tb; import uvm_pkg::*; endmodule'), true);
  assert.equal(usesUvm('import uvm_pkg :: uvm_test;'), true);
  // (a comment's name, another package, nothing)
  assert.equal(usesUvm('module tb; import my_uvm_pkg::*; endmodule'), false);
  assert.equal(usesUvm('`include "my_macros.svh"'), false);
  assert.equal(usesUvm(null), false);
});

test('#8665 uvmFiles: a tarball that is not the pinned one refused, its SHA-256 said', async () => {
  const bytes = tgz({ 'src/uvm_pkg.sv': 'package uvm_pkg; endpackage\n' });
  await assert.rejects(uvmFiles(bytes), { message: `Accellera's UVM library (uvm-core 2020.3.1, IEEE 1800.2-2020): its tarball is not the one Silinx expects (its SHA-256 ${sha(bytes)}, not ${UVM_TARBALL.sha256})` });
});

test('#8665 compile: a library\'s headers included from its folder (incdir) before a base name, never compiled alone', () => {
  // (two headers of the same base name, as UVM's macros/ and deprecated/macros/; a header .sv that alone has errors)
  const lib = [
    { path: 'lib/pkg_top.sv', text: '`include "p.sv"\n', incdir: 'lib/src' },
    { path: 'lib/src/p.sv', text: 'package p;\n`include "b/defs.svh"\n  localparam int V = `VAL;\nendpackage\n', incdir: 'lib/src', header: true },
    { path: 'lib/src/a/defs.svh', text: '`define VAL 1\n', incdir: 'lib/src', header: true },
    { path: 'lib/src/b/defs.svh', text: '`define VAL 7\n', incdir: 'lib/src', header: true },
  ];
  const r = compile([...lib, { path: 'tb.sv', text: 'module tb; initial $display("%0d", p::V); endmodule\n' }]);
  assert.deepEqual(r.errors.map(e => `${e.file}:${e.line}: ${e.message}`), []);
  assert.deepEqual(r.parsed.map(x => x.file), ['lib/pkg_top.sv', 'tb.sv']);
  const pkg = r.parsed[0].units.find(u => u.name === 'p');
  assert.deepEqual(pkg.decls.find(d => d.name === 'V').value, { op: 'int', value: '7' });
});

// (the real tarball: kept by the local server, downloaded once; SILINX_UVM_CACHE a shared one)
test('#8665 the pinned tarball: its files, the sources it adds, its includes all found', async () => {
  const { uvmLibraryFiles } = await import('../server/uvm-lib.js');
  const files = await uvmLibraryFiles();
  const src = Object.keys(files).filter(p => p.startsWith('src/'));
  assert.equal(src.length, 181);
  assert.ok(files['LICENSE.txt'].includes('Apache License'));
  assert.ok(files['NOTICE.txt'].includes('Accellera'));
  const sources = uvmSources(files);
  assert.deepEqual(sources[0], { path: UVM_PKG_PATH, text: '`define UVM_HDL_NO_DPI\n`include "uvm_pkg.sv"\n', role: 'library', incdir: 'uvm/src' });
  assert.equal(sources.length, 182);
  assert.ok(sources.slice(1).every(s => s.header && s.role === 'library' && s.path.startsWith('uvm/src/')));
  // (every `include the library makes found, and the whole library read: no error, since #8665 part 2k, #9053; no
  // header compiled alone, #8884)
  const r = compile([...sources, { path: 'sim/tb.sv', text: '`include "uvm_macros.svh"\nmodule tb; endmodule\n' }]);
  assert.deepEqual(r.errors.map(e => `${e.file}:${e.line}: ${e.message}`), []);
});

// (part 3: a test run by run_test, its phases, an objection raised and dropped, uvm_info and the report's summary in the
// console, no warning: neither Silinx's nor the library's, its C for the command line and regular expressions the
// simulator's, #9140)
test('#8665 a UVM test runs: run_test, the phases, an objection, uvm_info, the report summary, $finish when it drops', async () => {
  const { uvmLibraryFiles } = await import('../server/uvm-lib.js');
  const tb = `\`include "uvm_macros.svh"
module tb;
  import uvm_pkg::*;
  class my_test extends uvm_test;
    \`uvm_component_utils(my_test)
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
    task run_phase(uvm_phase phase);
      phase.raise_objection(this);
      \`uvm_info("TEST", "hello from run_phase", UVM_LOW)
      #10;
      phase.drop_objection(this);
    endtask
  endclass
  initial run_test("my_test");
endmodule
`;
  const r = simulate([...uvmSources(await uvmLibraryFiles()), { path: 'tb.sv', text: tb }], 'tb');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.design.diags.map(d => `${d.severity} ${d.file}:${d.line}: ${d.message}`), [], 'no warnings');
  const log = r.sim.log.map(e => `${e.kind}: ${e.text}`);
  assert.equal(log.filter(l => !l.startsWith('print: ')).join('|'), 'note: simulation finished ($finish) at 10 ns');
  const lines = log.map(l => l.replace(/^(print|note): /, ''));
  assert.equal(lines[0], 'UVM_INFO base/uvm_root.svh(476) @ 0: reporter [UVM/RELNOTES] ');
  assert.ok(lines.includes('Accellera:1800.2:UVM:2020.3.1'));
  assert.deepEqual(lines.slice(lines.indexOf('UVM_INFO @ 0: reporter [RNTST] Running test my_test...')), [
    'UVM_INFO @ 0: reporter [RNTST] Running test my_test...',
    'UVM_INFO tb.sv(9) @ 0: uvm_test_top [TEST] hello from run_phase',
    'UVM_INFO base/uvm_report_server.svh(1009) @ 10: reporter [UVM/REPORT/SERVER] ',
    '--- UVM Report Summary ---', '', '** Report counts by severity',
    'UVM_INFO :    3', 'UVM_WARNING :    0', 'UVM_ERROR :    0', 'UVM_FATAL :    0',
    '** Report counts by id',
    '[RNTST]     1', '[TEST]     1', '[UVM/RELNOTES]     1', '',
    'simulation finished ($finish) at 10 ns',
  ]);
  assert.equal(r.status.now, 10000);
});

test('#8665 withUvm: the library\'s sources before a design\'s that uses it, once; none, and not read, for one that does not', async () => {
  const files = { 'src/uvm_pkg.sv': 'package uvm_pkg; endpackage\n', 'src/uvm_macros.svh': '' };
  let reads = 0;
  const load = async () => { reads++; return files; };
  const plain = [{ path: 'tb.sv', text: 'module tb; endmodule\n' }];
  assert.equal(await withUvm(plain, load), plain);
  assert.equal(reads, 0);
  const tb = [{ path: 'sim/tb.sv', text: 'module tb; import uvm_pkg::*; endmodule\n' }];
  const r = await withUvm(tb, load);
  assert.deepEqual(r.map(s => s.path), [UVM_PKG_PATH, 'uvm/src/uvm_pkg.sv', 'uvm/src/uvm_macros.svh', 'sim/tb.sv']);
  assert.equal(await withUvm(r, load), r);   // (already there: not added again)
  assert.equal(reads, 1);
  // (a library's own source naming UVM asks for nothing)
  assert.deepEqual(await withUvm([{ path: 'x.sv', text: 'import uvm_pkg::*;', role: 'library' }], load), [{ path: 'x.sv', text: 'import uvm_pkg::*;', role: 'library' }]);
});

// (part 4, #9087: a UVM test bench as a course writes it, test/fixtures/uvm-adder-tb.sv: an adder behind an interface given
// through uvm_config_db, a sequence item with field macros, a sequence, a sequencer, a driver, a monitor and its analysis
// port, a scoreboard and its analysis imp, an agent, an environment, a test, each made by the factory; its scoreboard's
// count and UVM's report; then the adder made wrong: the scoreboard's errors, each sum's)
const ADDER_TB = fs.readFileSync(new URL('./fixtures/uvm-adder-tb.sv', import.meta.url), 'utf8');
async function runAdder(text) {
  const { uvmLibraryFiles } = await import('../server/uvm-lib.js');
  const r = simulate([...uvmSources(await uvmLibraryFiles()), { path: 'tb.sv', text }], 'tb');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.design.diags.map(d => `${d.severity} ${d.file}:${d.line}: ${d.message}`), [], 'no warnings');
  const lines = r.sim.log.map(e => e.text);
  return { r, lines: lines.slice(lines.indexOf('UVM_INFO @ 0: reporter [RNTST] Running test add_test...')) };
}
const SUMMARY = (info, errors, sb) => [
  '--- UVM Report Summary ---', '', '** Report counts by severity',
  `UVM_INFO :    ${info}`, 'UVM_WARNING :    0', `UVM_ERROR :    ${errors}`, 'UVM_FATAL :    0',
  '** Report counts by id',
  '[RNTST]     1', `[SB]     ${sb}`, '[UVM/RELNOTES]     1', '',
  'simulation finished ($finish) at 100 ns',
];

test('#9087 a UVM test bench: sequence, sequencer, driver, monitor, scoreboard, agent, environment, uvm_config_db, the factory', async () => {
  const { r, lines } = await runAdder(ADDER_TB);
  assert.deepEqual(lines, [
    'UVM_INFO @ 0: reporter [RNTST] Running test add_test...',
    'UVM_INFO tb.sv(88) @ 100: uvm_test_top.env.sb [SB] 4 right, 0 wrong',
    'UVM_INFO base/uvm_report_server.svh(1009) @ 100: reporter [UVM/REPORT/SERVER] ',
    ...SUMMARY(3, 0, 1),
  ]);
  assert.equal(r.status.now, 100000);
});

test('#9087 the UVM test bench\'s adder made wrong: its scoreboard says each wrong sum, UVM\'s report counts them', async () => {
  const { lines } = await runAdder(ADDER_TB.replace('vif.s <= vif.a + vif.b;', 'vif.s <= vif.a + vif.b + 1;'));
  const sb = lines.filter(l => /^UVM_ERROR \w/.test(l));   // (its errors' lines, not the summary's count)
  assert.deepEqual(sb, [
    'UVM_ERROR tb.sv(85) @ 20: uvm_test_top.env.sb [SB] 161 + 48 gave 210',
    'UVM_ERROR tb.sv(85) @ 40: uvm_test_top.env.sb [SB] 210 + 241 gave 452',
    'UVM_ERROR tb.sv(85) @ 60: uvm_test_top.env.sb [SB] 232 + 105 gave 338',
    'UVM_ERROR tb.sv(85) @ 80: uvm_test_top.env.sb [SB] 127 + 59 gave 187',
  ]);
  for (const l of sb) {   // (each the wrong adder's: a + b + 1)
    const [, a, b, s] = /\[SB\] (\d+) \+ (\d+) gave (\d+)$/.exec(l);
    assert.equal(+s, +a + +b + 1, l);
  }
  assert.ok(lines.includes('UVM_INFO tb.sv(88) @ 100: uvm_test_top.env.sb [SB] 0 right, 4 wrong'));
  assert.deepEqual(lines.slice(-SUMMARY(3, 4, 5).length), SUMMARY(3, 4, 5));
});

// (part 4c, #9087: the factory's overrides, by type and by name, for a type and for an instance's path; uvm_config_db's
// wildcards; the field macros' print, sprint, clone, compare and copy, of integral, enum, string, queue, dynamic, fixed
// and associative array, real and object fields, their flags; a class's own do_print, do_compare, do_copy and
// convert2string; the factory's print. The references: Accellera's output for these, its lines as the library writes them)
async function runTb(file) {
  const { uvmLibraryFiles } = await import('../server/uvm-lib.js');
  const text = fs.readFileSync(new URL(`./fixtures/${file}`, import.meta.url), 'utf8');
  const r = simulate([...uvmSources(await uvmLibraryFiles()), { path: 'tb.sv', text }], 'tb');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.design.diags.map(d => `${d.severity} ${d.file}:${d.line}: ${d.message}`), [], 'no warnings');
  const lines = r.sim.log.map(e => e.text);
  return lines.slice(lines.indexOf('UVM_INFO @ 0: reporter [RNTST] Running test t...'));
}

test('#9087 the factory\'s overrides, uvm_config_db\'s wildcards, a sequence item\'s print, sprint, clone, compare and copy', async () => {
  assert.deepEqual(await runTb('uvm-factory-tb.sv'), [
    'UVM_INFO @ 0: reporter [RNTST] Running test t...',
    'type item2',
    '-------------------------------------',
    'Name     Type             Size  Value',
    '-------------------------------------',
    'x        item2            -     @264 ',
    '  addr   integral         8     \'h5a ',
    '  op     op_e             32    WR   ',
    '  tag    string           5     hello',
    '  q      queue(integral)  3     -    ',
    '    [0]  integral         32    \'h1  ',
    '    [1]  integral         32    \'h2  ',
    '    [2]  integral         32    \'h3  ',
    '-------------------------------------',
    'x: (item2@264) { addr: \'h5a  op: WR  tag: hello  q: { [0]: \'h1  [1]: \'h2  [2]: \'h3  } } ',
    '',
    'cmp 1',
    'UVM_INFO base/uvm_comparer.svh(576) @ 0: reporter [MISCMP] Miscompare for x.addr: lhs = \'h5a : rhs = \'h1',
    'UVM_INFO base/uvm_comparer.svh(528) @ 0: reporter [MISCMP] 1 Miscompare(s) for object x@264 vs. x@282',
    'cmp 0',
    'copy 90 hello 3',
    'comp comp2 4 7',
    'UVM_INFO base/uvm_report_server.svh(1009) @ 0: reporter [UVM/REPORT/SERVER] ',
    '--- UVM Report Summary ---',
    '',
    '** Report counts by severity',
    'UVM_INFO :    4',
    'UVM_WARNING :    0',
    'UVM_ERROR :    0',
    'UVM_FATAL :    0',
    '** Report counts by id',
    '[MISCMP]     2',
    '[RNTST]     1',
    '[UVM/RELNOTES]     1',
    '',
    'simulation finished ($finish) at 0 ns',
  ]);
});

test('#9087 the field macros\' arrays, real and object fields and flags, a class\'s own do_* methods, an override by name, the factory\'s print', async () => {
  assert.deepEqual(await runTb('uvm-fields-tb.sv'), [
    'UVM_INFO @ 0: reporter [RNTST] Running test t...',
    '---------------------------------------',
    'Name     Type            Size  Value   ',
    '---------------------------------------',
    'a        pkt             -     @235    ',
    '  d      da(integral)    2     -       ',
    '    [0]  integral        32    \'h4     ',
    '    [1]  integral        32    \'h5     ',
    '  s      sa(integral)    2     -       ',
    '    [0]  integral        4     \'h1     ',
    '    [1]  integral        4     \'h2     ',
    '  aa     aa(int,string)  1     -       ',
    '    [x]  int             32    \'h7     ',
    '  r      real            64    1.500000',
    '  o      sub             -     @236    ',
    '    k    integral        32    \'d9     ',
    '---------------------------------------',
    'deep 1 same 1 cmp 1',
    'UVM_INFO base/uvm_comparer.svh(576) @ 0: reporter [MISCMP] Miscompare for a.o.k: lhs = 9 : rhs = 1',
    'UVM_INFO base/uvm_comparer.svh(528) @ 0: reporter [MISCMP] 1 Miscompare(s) for object a@235 vs. a@251',
    'cmp 0',
    'mine2 v=12',
    '---------------------------',
    'Name  Type      Size  Value',
    '---------------------------',
    'm     mine2     -     @258 ',
    '  v   integral  32    \'hc  ',
    '---------------------------',
    '12 1',
    'mode fast',
    'UVM_INFO base/uvm_factory.svh(2050) @ 0: reporter [UVM/FACTORY/PRINT] ',
    '#### Factory Configuration (*)',
    '',
    'No instance overrides are registered with this factory',
    '',
    'Type Overrides:',
    '',
    '  Requested Type  Override Type',
    '  --------------  -------------',
    '  mine            mine2',
    '',
    'All types registered with the factory: 146 total',
    '  Type Name',
    '  ---------',
    '  mine',
    '  mine2',
    '  pkt',
    '  sub',
    '  t',
    '(*) Types with no associated type name will be printed as <unknown>',
    '',
    '####',
    '',
    '',
    'UVM_INFO base/uvm_report_server.svh(1009) @ 0: reporter [UVM/REPORT/SERVER] ',
    '--- UVM Report Summary ---',
    '',
    '** Report counts by severity',
    'UVM_INFO :    5',
    'UVM_WARNING :    0',
    'UVM_ERROR :    0',
    'UVM_FATAL :    0',
    '** Report counts by id',
    '[MISCMP]     2',
    '[RNTST]     1',
    '[UVM/FACTORY/PRINT]     1',
    '[UVM/RELNOTES]     1',
    '',
    'simulation finished ($finish) at 0 ns',
  ]);
});

// (#9117: a project's two test benches, a UVM one and another, and their design: a Verilog module, a VHDL entity it uses)
const BENCHES = [
  { path: 'src/dut.v', lang: 'verilog', text: '// tb_uvm drives it\nmodule dut(input a, output y); half h(.a(a), .y(y)); endmodule\n' },
  { path: 'src/half.vhd', lang: 'vhdl', text: 'entity half is port (a : in bit; y : out bit); end; -- tb_uvm\narchitecture r of half is begin y <= a; end;\n' },
  { path: 'sim/tb.sv', lang: 'verilog', text: 'module tb; /* tb_uvm */ dut d(.a(1\'b0), .y()); endmodule\n', role: 'sim' },
  { path: 'sim/tb_uvm.sv', lang: 'verilog', text: '`include "uvm_macros.svh"\nmodule tb_uvm; import uvm_pkg::*; `include "seq.svh"\n dut d(.a(1\'b0), .y()); endmodule\n', role: 'sim' },
  { path: 'sim/seq.svh', lang: 'verilog', text: 'class seq; endclass\n', role: 'sim' },
  { path: 'sim/top2.sv', lang: 'verilog', text: 'module top2; tb_uvm u(); endmodule\n', role: 'sim' },
  { path: 'sim/pkg.sv', lang: 'verilog', text: 'package uvm_bits; import uvm_pkg::*; endpackage\n', role: 'sim' },
  { path: 'sim/tb_pkg.sv', lang: 'verilog', text: 'module tb_pkg; int x = uvm_bits::N; endmodule\n', role: 'sim' },
];

test('#9117 hierarchyUsesUvm: the top\'s hierarchy, by the names its sources use and include; a name in a comment not one', () => {
  // (the other test bench, its design's Verilog and VHDL: the UVM bench's name only in their comments)
  assert.equal(hierarchyUsesUvm(BENCHES, 'tb'), false);
  assert.equal(hierarchyUsesUvm(BENCHES, 'dut'), false);
  assert.equal(hierarchyUsesUvm(BENCHES, 'HALF'), false);
  // (the UVM bench itself; a module instantiating it; a package that imports uvm_pkg, used by its scoped name)
  assert.equal(hierarchyUsesUvm(BENCHES, 'tb_uvm'), true);
  assert.equal(hierarchyUsesUvm(BENCHES, 'top2'), true);
  assert.equal(hierarchyUsesUvm(BENCHES, 'tb_pkg'), true);
  // (a header that uses it, included by the top's file)
  assert.equal(hierarchyUsesUvm([{ path: 'sim/t.sv', text: 'module t; `include "u.svh" endmodule' }, { path: 'sim/inc/u.svh', text: 'import uvm_pkg::*;' }], 't'), true);
  // (a top no source declares: cannot tell)
  assert.equal(hierarchyUsesUvm(BENCHES, 'nothing'), null);
});

test('#9117 withUvm of a run of a top: the library only when its hierarchy uses it, else the sources that use it left out', async () => {
  let loads = 0;
  const load = async () => { loads++; return { 'src/uvm_pkg.sv': 'package uvm_pkg; endpackage\n' }; };
  // (the other test bench: nothing loaded, the UVM bench and the package that imports it left out, the rest as it was)
  const other = await withUvm(BENCHES, load, { top: 'tb' });
  assert.equal(loads, 0);
  assert.deepEqual(other.map(s => s.path), ['src/dut.v', 'src/half.vhd', 'sim/tb.sv', 'sim/seq.svh', 'sim/top2.sv', 'sim/tb_pkg.sv']);
  // (the UVM test bench, a top this cannot tell, no top (Check Syntax of every file): the library first)
  for (const top of ['tb_uvm', 'nothing', null]) {
    const r = await withUvm(BENCHES, load, { top });
    assert.deepEqual([r[0].path, r.length], [UVM_PKG_PATH, BENCHES.length + 2], String(top));
  }
  assert.equal(loads, 3);
});

test('#8665 uvmSources: a library without src/uvm_pkg.sv refused', () => {
  assert.throws(() => uvmSources({ 'src/uvm_macros.svh': '' }), { message: 'Accellera\'s UVM library (uvm-core 2020.3.1, IEEE 1800.2-2020): no src/uvm_pkg.sv' });
});

test('#8665 the local server: the tarball downloaded once, checked, kept; refused for a while, tried again; another refused', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-uvm-'));
  const old = process.env.SILINX_UVM_CACHE;
  process.env.SILINX_UVM_CACHE = dir;
  try {
    const { uvmTarballPath } = await import(`../server/uvm-lib.js?t=${Date.now()}`);
    const bytes = tgz({ 'src/uvm_pkg.sv': 'package uvm_pkg; endpackage\n' });
    const tarball = { file: 'test.tar.gz', url: 'https://example.invalid/test.tar.gz', sha256: sha(bytes), what: 'a test tarball' };
    const seen = [], waits = [];
    const answers = [{ ok: false, status: 429, headers: new Headers({ 'retry-after': '3' }) }, { ok: true, arrayBuffer: async () => bytes.buffer }];
    const fetch = async url => { seen.push(url); return answers.shift(); };
    const to = await uvmTarballPath({ tarball, fetch, wait: async ms => { waits.push(ms); } });
    assert.equal(to, path.join(dir, 'test.tar.gz'));
    assert.deepEqual([seen.length, waits], [2, [3000]]);
    assert.equal(sha(fs.readFileSync(to)), tarball.sha256);
    // (kept: not downloaded again)
    assert.equal(await uvmTarballPath({ tarball, fetch: async () => assert.fail('downloaded again') }), to);
    // (another tarball, not the one pinned: refused, nothing kept)
    const bad = { ...tarball, file: 'bad.tar.gz', sha256: '0'.repeat(64) };
    await assert.rejects(uvmTarballPath({ tarball: bad, fetch: async () => ({ ok: true, arrayBuffer: async () => bytes.buffer }) }),
      { message: `a test tarball downloaded from https://example.invalid/test.tar.gz is not the one Silinx expects (its SHA-256 ${sha(bytes)}, not ${'0'.repeat(64)}): not used` });
    assert.equal(fs.existsSync(path.join(dir, 'bad.tar.gz')), false);
    await assert.rejects(uvmTarballPath({ tarball: bad, fetch: async () => ({ ok: false, status: 404 }) }),
      { message: 'a test tarball could not be downloaded from https://example.invalid/test.tar.gz (HTTP 404): a UVM test bench needs it once' });
  } finally {
    if (old === undefined) delete process.env.SILINX_UVM_CACHE; else process.env.SILINX_UVM_CACHE = old;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// #9140: UVM's command line, uvm_cmdline_processor, reads the run's plusargs (the simulator's own C for its DPI,
// packages/silinx-hdl/src/sv-dpi-builtin.js): +UVM_VERBOSITY (a wrong one UVM's warning), +UVM_TIMEOUT, +UVM_MAX_QUIT_COUNT,
// +uvm_set_config_int, +uvm_set_verbosity, +uvm_set_severity, +uvm_set_action and +uvm_set_type_override applied, with
// UVM's own lines; no warning but the wrong verbosity's
const OPTS_TB = `\`include "uvm_macros.svh"
module tb;
  import uvm_pkg::*;
  class my_test extends uvm_test;
    \`uvm_component_utils(my_test)
    int n = 1;
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
    function void build_phase(uvm_phase phase);
      uvm_bitstream_t v;
      if (uvm_config_db#(uvm_bitstream_t)::get(this, "", "n", v)) n = v;
    endfunction
    task run_phase(uvm_phase phase);
      phase.raise_objection(this);
      \`uvm_info("TEST", $sformatf("n is %0d", n), UVM_LOW)
      \`uvm_info("HIGH", "a detail", UVM_HIGH)
      \`uvm_error("E1", "first")
      \`uvm_error("E2", "second")
      #100;
      phase.drop_objection(this);
    endtask
  endclass
  initial run_test("my_test");
endmodule
`;
test('#9140 UVM\'s command line options from the plusargs: verbosity, timeout, quit count, a config setting, an id\'s verbosity', { timeout: 600000 }, async () => {
  const { uvmLibraryFiles } = await import('../server/uvm-lib.js');
  const lib = uvmSources(await uvmLibraryFiles());
  // (each run's lines after the release notes, to the report server's, then how it finished)
  const run = plusargs => {
    const r = simulate([...lib, { path: 'tb.sv', text: OPTS_TB }], 'tb', { plusargs });
    assert.deepEqual(r.errors, []);
    const lines = r.sim.log.map(e => e.text), from = lines.indexOf('      (Specify +UVM_NO_RELNOTES to turn off this notice)') + 2;
    return [...lines.slice(from, lines.findIndex(l => /\[UVM\/REPORT\/SERVER\]/.test(l)) + 1), lines.at(-1)];
  };
  const RUN = 'UVM_INFO @ 0: reporter [RNTST] Running test my_test...', N1 = 'UVM_INFO tb.sv(14) @ 0: uvm_test_top [TEST] n is 1';
  const HIGH = 'UVM_INFO tb.sv(15) @ 0: uvm_test_top [HIGH] a detail', E1 = 'UVM_ERROR tb.sv(16) @ 0: uvm_test_top [E1] first';
  const E2 = 'UVM_ERROR tb.sv(17) @ 0: uvm_test_top [E2] second', END = 'UVM_INFO base/uvm_report_server.svh(1009) @ 100: reporter [UVM/REPORT/SERVER] ';
  const FIN = 'simulation finished ($finish) at 100 ns';
  assert.deepEqual(run([]), [RUN, N1, E1, E2, END, FIN]);
  assert.deepEqual(run(['UVM_VERBOSITY=UVM_HIGH']), [RUN, N1, HIGH, E1, E2, END, FIN]);
  assert.deepEqual(run(['UVM_VERBOSITY=LOUD']), [
    "UVM_WARNING base/uvm_cmdline_report.svh(114) @ 0: reporter [ILLVERB] Illegal verbosity value 'LOUD', converted to default of UVM_MEDIUM.",
    RUN, N1, E1, E2, END, FIN]);
  assert.deepEqual(run(['UVM_TIMEOUT=50,NO']), [RUN,
    "UVM_INFO @ 0: reporter [TIMOUTSET] '+UVM_TIMEOUT=50,NO' provided on the command line is being applied.", N1, E1, E2,
    'UVM_FATAL base/uvm_phase_hopper.svh(588) @ 50: reporter [PH_TIMEOUT] Explicit timeout of 50 hit, indicating a probable testbench issue',
    'UVM_INFO base/uvm_report_server.svh(1009) @ 50: reporter [UVM/REPORT/SERVER] ', 'simulation finished ($finish) at 50 ns']);
  assert.deepEqual(run(['UVM_MAX_QUIT_COUNT=1,NO']), [RUN,
    "UVM_INFO @ 0: reporter [MAXQUITSET] '+UVM_MAX_QUIT_COUNT=1,NO' provided on the command line is being applied.", N1, E1,
    'UVM_INFO base/uvm_report_server.svh(1009) @ 0: reporter [UVM/REPORT/SERVER] ', 'simulation finished ($finish) at 0 ns']);
  assert.deepEqual(run(['uvm_set_config_int=uvm_test_top,n,7', 'uvm_set_verbosity=uvm_test_top,HIGH,UVM_HIGH,run']), [RUN,
    'UVM_INFO @ 0: reporter [UVM_CMDLINE_PROC] Applying config setting from the command line: +uvm_set_config_int=uvm_test_top,n,7',
    'UVM_INFO tb.sv(14) @ 0: uvm_test_top [TEST] n is 7', HIGH, E1, E2, END, FIN]);
  assert.deepEqual(run(['uvm_set_severity=uvm_test_top,E1,UVM_ERROR,UVM_WARNING', 'uvm_set_action=uvm_test_top,E2,UVM_ERROR,UVM_NO_ACTION']),
    [RUN, N1, 'UVM_WARNING tb.sv(16) @ 0: uvm_test_top [E1] first', END, FIN]);
  // (a type override: applied at the root's build phase, after run_test made the test, as UVM does)
  assert.deepEqual(run(['uvm_set_type_override=my_test,uvm_test']), [RUN,
    'UVM_INFO @ 0: reporter [UVM_CMDLINE_PROC] Applying type override from the command line: +uvm_set_type_override=my_test,uvm_test',
    N1, E1, E2, END, FIN]);
});
