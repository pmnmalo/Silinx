// The MCP server's rename_symbol (#10605, server/mcp-rename-symbol.js) and core/rename-symbol.js, the HDL editor's Rename
// Symbol… (F2) by the same function: a name in its file, a port in its module's instances in the other files, a package's
// declaration in the files that use it; what is refused, nothing written; a drawing's generated HDL left as it is, said.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { renamedText, renameUses, symbolUses } from '../core/rename-symbol.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-rename-symbol-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
const call = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
};
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); return r.text; };
const project = async (name, language, files, top) => {
  await ok('new_project', { name, board: 'basys2', language });
  for (const [p, text] of Object.entries(files)) await ok('write_file', { project: name, path: p, text });
  await ok('set_top', { project: name, top });
};
const clean = async (name, top) => { const c = await ok('check_syntax', { project: name, top }); assert.deepEqual([c.data.errors, c.data.warnings], [[], []]); };

const SUB = 'basys2/src/sub.v', TOP = 'basys2/src/top.v';
const V = {
  [SUB]: 'module sub(input a, output y);\n  wire t; // t is a wire\n  assign t = ~a;\n  assign y = t;\nendmodule\n',
  [TOP]: 'module top(input a, output y);\n  sub u (.a(a), .y(y));\nendmodule\n',
};

test('#10605 rename_symbol, Verilog: a wire in its file, not in the comment; a port in the instances too, or in its file alone; no warnings', async () => {
  await project('rv', 'verilog', V, 'top');
  const r = await ok('rename_symbol', { project: 'rv', file: SUB, line: 3, symbol: 't', to: 'inv' });
  assert.equal(r.text, "Renamed 't' to 'inv' (3 places).");
  assert.deepEqual(r.data, { project: 'rv', file: SUB, kind: 'signal', from: 't', to: 'inv', count: 3, changed: [SUB], not_changed: [] });
  assert.equal(await P.readFile('rv', SUB), 'module sub(input a, output y);\n  wire inv; // t is a wire\n  assign inv = ~a;\n  assign y = inv;\nendmodule\n');
  const p = await ok('rename_symbol', { project: 'rv', file: SUB, line: 1, symbol: 'a', to: 'din' });
  assert.equal(p.text, `Renamed 'a' to 'din': 2 in this file, and in 1 other file.\n  ${TOP}: 1`);
  assert.deepEqual(p.data.changed, [SUB, TOP]);
  assert.equal(await P.readFile('rv', TOP), 'module top(input a, output y);\n  sub u (.din(a), .y(y));\nendmodule\n');
  await clean('rv', 'top');
  assert.match(JSON.stringify((await ok('versions', { action: 'list', project: 'rv' })).data), /before-rename|before a signal renamed/);
  const alone = await ok('rename_symbol', { project: 'rv', file: SUB, line: 1, symbol: 'y', to: 'q', this_file: true });
  assert.deepEqual(alone.data.changed, [SUB]);
  assert.match(await P.readFile('rv', TOP), /\.y\(y\)/);
});

test('#10605 rename_symbol, VHDL: a package\'s constant in the files that use the package, in any letter case; no warnings', async () => {
  const PKG = 'basys2/src/p.vhd', USE = 'basys2/src/m.vhd';
  await project('rh', 'vhdl', {
    [PKG]: 'package p is\n  constant LEVEL : bit := \'1\';\nend p;\n',
    [USE]: 'use work.p.all;\nentity m is port (a : in bit; y : out bit); end m;\narchitecture rtl of m is\nbegin\n  y <= a and level;\nend rtl;\n',
  }, 'm');
  const r = await ok('rename_symbol', { project: 'rh', file: PKG, line: 2, symbol: 'level', to: 'ON_LEVEL' });
  assert.deepEqual([r.data.kind, r.data.from, r.data.changed], ['constant', 'LEVEL', [PKG, USE]]);
  assert.match(await P.readFile('rh', USE), /y <= a and ON_LEVEL;/);
  await clean('rh', 'm');
});

test('#10605 rename_symbol refuses as the editor does, nothing written: a module, a name taken or reserved, one declared elsewhere, no such name, line or source', async () => {
  await project('rr', 'verilog', V, 'top');
  const no = (args, project = 'rr') => fails('rename_symbol', { project, file: SUB, line: 3, symbol: 't', to: 'x', ...args });
  assert.match(await no({ line: 1, symbol: 'sub' }), /'sub' is a module: rename_module renames it in the whole project/);
  assert.match(await no({ to: 'a' }), /'a'/);
  assert.match(await no({ to: 'wire' }), /wire/);
  assert.match(await no({ to: '1x' }), /./);
  assert.match(await no({ file: TOP, line: 2, symbol: 'y' }), /'y' is a port of 'sub', declared in another file: rename it there\./);
  assert.match(await no({ symbol: 'nope' }), new RegExp(`no 'nope' on ${SUB} line 3`));
  assert.match(await no({ line: 99 }), /has no line 99/);
  assert.match(await no({ file: 'basys2/src/none.v' }), /is no VHDL or Verilog source of 'rr'/);
  assert.equal(await P.readFile('rr', SUB), V[SUB]);
  assert.equal((await ok('rename_symbol', { project: 'rr', file: SUB, line: 3, symbol: 't', to: 't' })).data.count, 0);
});

test('#10605 rename_symbol: a drawing\'s generated HDL refused, its drawing named; a port a drawing instances renamed, the drawing said as not changed', async () => {
  await ok('new_project_from_example', { example: 'lock-fpga', name: 'rd' });
  const files = await P.fileTree('rd'), drawing = files.find((f) => /sync\.sch\.json$/.test(f)), hdl = JSON.parse(await P.readFile('rd', drawing)).generatedFile;
  assert.ok(hdl);
  assert.match(await fails('rename_symbol', { project: 'rd', file: hdl, line: 1, symbol: 'x', to: 'z' }), /is generated from its drawing: rename it in .*sync\.sch\.json/);
  // (digit_ok by hand, its drawing gone: control.sch.json has an instance of it)
  await ok('delete_file', { project: 'rd', path: 'basys2/src/digit_ok.bool.json' });
  const file = 'basys2/src/digit_ok.vhd', line = (await P.readFile('rd', file)).split('\n').findIndex((l) => /\bpos1\b.*:\s*in\b/i.test(l)) + 1;
  assert.ok(line > 0);
  const before = await P.readFile('rd', 'basys2/src/control.sch.json'), r = await ok('rename_symbol', { project: 'rd', file, line, symbol: 'pos1', to: 'high' });
  assert.deepEqual([r.data.kind, r.data.changed, r.data.not_changed], ['port', [file], ['basys2/src/control.sch.json']]);
  assert.match(r.text, /Not changed: the instances of 'digit_ok' in basys2\/src\/control\.sch\.json \(made from the drawing: change them there\)\./);
  assert.equal(await P.readFile('rd', 'basys2/src/control.sch.json'), before);
});

test('#10605 symbolUses, renameUses: the drawings that instance a unit counted apart; a name that clashes in another file refused', () => {
  const src = { path: 'sub.v', lang: 'verilog', text: V[SUB] }, top = { path: 'top.v', lang: 'verilog', text: V[TOP] };
  const u = symbolUses(src, 1, 18, { sources: [src, top], drawings: [{ ...top, path: 'd.sch.json' }] });
  assert.deepEqual([u.sym.name, u.unit.name, u.others.map((s) => s.path), u.drawings.map((s) => s.path), u.count], ['a', 'sub', ['top.v'], ['d.sch.json'], 2]);
  const r = renameUses(u, 'b');
  assert.deepEqual([r.count, r.files.map((f) => [f.path, f.edits.length]), renamedText(u.sym, 'b', r)], [2, [['top.v', 1]], "Renamed 'a' to 'b': 2 in this file, and in 1 other file."]);
  assert.deepEqual(renameUses(u, 'b', { others: false }).files, []);
  const pk = { path: 'p.vhd', lang: 'vhdl', text: 'package p is\n  constant K : integer := 1;\nend p;\n' };
  const m = { path: 'm.vhd', lang: 'vhdl', text: 'use work.p.all;\nentity m is end m;\narchitecture r of m is\n  signal s : integer := K;\nbegin\nend r;\n' };
  const uk = symbolUses(pk, 2, 12, { sources: [pk, m] });
  assert.deepEqual([uk.pkg.name, uk.others.map((s) => s.path)], ['p', ['m.vhd']]);
  assert.equal(renameUses(uk, 's').error, "'s' is already used for another object in m.vhd, where 'K' is visible: choose another name.");
  assert.equal(symbolUses(src, 2, 1, {}).error != null, true);
});
