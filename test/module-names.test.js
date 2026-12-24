// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A module's name is unique in its place, and a Library module's in every one (#9242): the rule (core/module-names.js), and
// every command that makes, copies, moves or renames a module through the MCP server, between two devices of different
// families; both built names used: each device's counter made by New Source, checked and run, in VHDL and in Verilog, no warnings.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { nameTaken, takenMessage } from '../core/module-names.js';

const tmp = await scratchEnv('silinx-names-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t: pt, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: !!r.isError }; };
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, `${name}: ${r.text}`); return r; };
const no = async (name, args, re) => { const r = await call(name, args); assert.equal(r.isError, true, `${name}: ${r.text}`); assert.match(r.text, re); };
const BENCH = 'bench.circ.json';
const mod = (name) => `module ${name}(input clk, output led);\n  reg n = 0;\n  always @(posedge clk) n <= ~n;\n  assign led = n;\nendmodule\n`;
async function project(name, files = {}) {
  await ok('new_project', { name, start: 'multi' });
  await ok('edit_circuit', { project: name, path: BENCH, operations: [['s3', 'fpga-basys2'], ['ice', 'fpga-icestick']].map(([label, type], i) => ({ op: 'add', type, at: [i * 400, 0], label })) });
  for (const [p, text] of Object.entries(files)) await ok('write_file', { project: name, path: p, text });
}
const all = async (name) => Object.fromEntries(await Promise.all((await P.fileTree(name)).map(async (f) => [f, await P.readFile(name, f)])));

test('#9242 the rule: a place\'s own and the Library\'s take a name, another place\'s does not; a new Library name is every place\'s', () => {
  const at = (...files) => files.map((file) => ({ name: 'Counter', file }));
  const by = (mods, path, own) => nameTaken(mods, 'counter', path, own)?.file ?? null;
  assert.equal(by(at('s3/counter.v'), 'ice/counter.v'), null);
  assert.equal(by(at('s3/counter.v'), 'src/counter.v'), null);
  assert.equal(by(at('src/counter.v'), 's3/counter.v'), null);
  assert.equal(by(at('s3/src/a.v'), 's3/counter.v'), 's3/src/a.v');
  assert.equal(by(at('src/a.v'), 'sim/counter.v'), 'src/a.v');
  for (const p of ['s3/counter.v', 'src/counter.v', 'lib/x.v']) assert.equal(by(at('lib/counter.v'), p), 'lib/counter.v');
  assert.equal(by(at('ice/counter.v'), 'lib/counter.v'), 'ice/counter.v');
  // (the file replaced, or renamed, takes nothing; a circuit's IC's name taken everywhere)
  assert.equal(by(at('s3/counter.v'), 's3/counter.v'), null);
  assert.equal(by(at('s3/counter.v'), 's3/', ['s3/counter.v']), null);
  assert.equal(by([{ name: 'counter', file: 's3/c.vhd', part: true }], 'ice/counter.v'), 's3/c.vhd');
  // (a folder of no device, read by every one: its names are every place's)
  const d = ['s3', 'ice'];
  assert.equal(nameTaken(at('gen/counter.v'), 'counter', 'ice/counter.v', [], d)?.file, 'gen/counter.v');
  assert.equal(nameTaken(at('ice/counter.v'), 'counter', 'gen/x.v', [], d)?.file, 'ice/counter.v');
  assert.equal(nameTaken(at('S3/counter.v'), 'counter', 'ice/x.v', [], d), null);
});

test('#9242 the refusal names the place, in Portuguese too', async () => {
  const m = (file) => ({ name: 'counter', file });
  const said = [takenMessage('counter', m('s3/counter.v'), 's3/x.v'), takenMessage('counter', m('src/counter.v'), 'src/x.v'), takenMessage('counter', m('s3/counter.v'), 'lib/x.v'), takenMessage('counter', m('lib/counter.v'), 's3/x.v'), takenMessage('counter', m('lib/counter.v'), 'lib/x.v')];
  assert.deepEqual(said, ["A module named 'counter' already exists in s3. Choose another name.", "A module named 'counter' already exists in the bench. Choose another name.",
    "A module named 'counter' already exists in s3: a Library module's name is every device's. Choose another name.",
    "'counter' is a Library module (lib/counter.v): a device's or the bench's module cannot have its name. Choose another name.", "'counter' is a Library module (lib/counter.v): the Library has one of that name already. Choose another name."]);
  for (const x of said) assert.match(pt(x), /Escolha outro nome\.$/, x);
});

test('#9242 New Source, the wizards, Rename, Duplicate and Import: a name another device has is free, its own or the Library\'s refused', async () => {
  await project('n_make', { 's3/counter.v': mod('counter'), 'lib/common.v': mod('common') });
  const taken = /A module named 'counter' already exists in s3\. Choose another name\.$/, lib = /'common' is a Library module \(lib\/common\.v\): a device's or the bench's module cannot have its name/;
  await no('new_source', { project: 'n_make', type: 'module', name: 'other', module: 'counter', node: 's3', ports: [] }, taken);
  await no('new_source', { project: 'n_make', type: 'module', name: 'common', node: 'ice', ports: [] }, lib);
  await no('new_source', { project: 'n_make', type: 'module', name: 'counter', node: 'lib', ports: [] }, /already exists in s3: a Library module's name is every device's/);
  await ok('new_source', { project: 'n_make', type: 'fsm', name: 'counter', node: 'ice' });
  await ok('write_file', { project: 'n_make', path: 'ice/ticks.v', text: mod('ticks') });
  await no('rename_module', { project: 'n_make', module: 'ticks', to: 'counter' }, /A module named 'counter' already exists in ice/);
  await ok('write_file', { project: 'n_make', path: 's3/ticks2.v', text: mod('ticks2') });
  await ok('rename_module', { project: 'n_make', module: 'ticks2', to: 'ticks' });   // (ice has a ticks)
  await no('rename_module', { project: 'n_make', module: 'ticks', node: 's3', to: 'common' }, lib);
});

test('#9242 the moves: a target with a module of that name refused, nothing changed; into the Library, any other place\'s', async () => {
  await project('n_move', { 's3/c.v': mod('counter'), 'ice/src/counter.v': mod('counter'), 's3/lone.v': mod('lone') });
  const had = await all('n_move');
  const { moveModule } = await import('../core/module-moves.js');
  const { moveToLibrary } = await import('../core/library-moves.js');
  await assert.rejects(moveToLibrary(P, 'n_move', 'counter', { at: 's3' }), /already exists in (s3|ice): a Library module's name is every device's/);
  await assert.rejects(moveModule(P, 'n_move', 'counter', 's3', { at: 'ice' }), /A module named 'counter' already exists in s3\. Choose another name\.$/);
  // (whose, asked: the MCP's)
  await no('move_module', { project: 'n_move', module: 'counter', to: 'bench' }, /'counter' is a module of (s3 and of ice|ice and of s3): say whose \(node: (s3 or ice|ice or s3)\)$/);
  assert.deepEqual(await all('n_move'), had);
  await moveModule(P, 'n_move', 'lone', 'ice');
  // (ice's to the bench, s3's stays)
  await ok('move_module', { project: 'n_move', module: 'counter', to: 'bench', node: 'ice' });
  assert.deepEqual((await P.fileTree('n_move')).filter((f) => /(counter|c)\.v$/.test(f)).sort(), ['s3/c.v', 'src/counter.v']);
  assert.ok((await P.fileTree('n_move')).some((f) => /^ice\/.*lone\.v$/.test(f)));
});

test('#9242 Import Source: a name its place or the Library has refused, another place\'s taken in; the file itself, or a drawing\'s own HDL, no clash', async () => {
  const { importSourceFile } = await import('../core/import-source.js');
  const bytes = (t) => new TextEncoder().encode(t);
  const library = [{ name: 'counter', file: 's3/src/c.v' }, { name: 'common', file: 'lib/common.v' }, { name: 'ctl', file: 's3/src/ctl.v', drawing: 's3/src/ctl.fsm.json' }];
  const get = (name, text, node) => importSourceFile(name, bytes(text), 'design', node, { library });
  assert.match(get('x.v', mod('counter'), 's3').message, /^x\.v: not imported: A module named 'counter' already exists in s3\. Choose another name\.$/);
  assert.equal(get('x.v', mod('counter'), 'ice').refused, undefined);
  assert.equal(get('c.v', mod('counter'), 's3').refused, get('c.v', mod('counter'), 's3').path === 's3/src/c.v' ? undefined : 'taken');
  assert.match(get('y.v', mod('common'), 'ice').message, /'common' is a Library module/);
  const at = get('ctl.fsm.json', JSON.stringify({ name: 'ctl' }), 's3');
  assert.equal(at.refused, at.path === 's3/src/ctl.fsm.json' ? undefined : 'taken', at.path);
});

test('#9242 a device changed for another board, its counter also another device\'s: its folder whole, nothing refused; the other as it was', async () => {
  await project('n_change', { 's3/counter.v': mod('counter'), 'ice/counter.v': mod('counter') });
  const had = await all('n_change');
  await ok('change_device', { project: 'n_change', device: 's3', board: 'nexys2' });
  const now = await all('n_change'), of = (x, d) => Object.entries(x).filter(([p]) => p.startsWith(`${d}/`));
  assert.deepEqual(of(now, 'ice'), of(had, 'ice'));
  assert.ok(Object.keys(now).some((p) => /^(?!ice\/).*counter\.v$/.test(p)));
});

for (const lang of ['verilog', 'vhdl']) {
  test(`#9242 a counter made in each of two devices by New Source (${lang}): each its device's top, checked and run, no warnings`, async () => {
    const name = `n_${lang}`, x = lang === 'vhdl' ? 'vhd' : 'v';
    await project(name);
    const ports = [{ name: 'clk', dir: 'in' }, { name: 'led', dir: 'out' }];
    for (const node of ['s3', 'ice']) {
      const r = await ok('new_source', { project: name, type: 'module', name: 'counter', node, language: lang === 'vhdl' ? 'vhdl' : 'verilog', ports });
      const path = (await P.fileTree(name)).find((f) => f.startsWith(`${node}/`) && f.endsWith(`counter.${x}`));
      assert.ok(path, r.text);
      const on = node === 's3' ? 1 : 0;
      await ok('write_file', { project: name, path, text: lang === 'vhdl'
        ? `library ieee;\nuse ieee.std_logic_1164.all;\nentity counter is port (clk : in std_logic; led : out std_logic); end counter;\narchitecture rtl of counter is\n  signal n : std_logic := '0';\nbegin\n  process (clk) begin if rising_edge(clk) then n <= not n; end if; end process;\n  led <= ${on ? "'1' or n" : "'0' and n"};\nend rtl;\n`
        : `module counter(input clk, output led);\n  reg n = 0;\n  always @(posedge clk) n <= ~n;\n  assign led = ${on ? "1'b1 | n" : "1'b0 & n"};\nendmodule\n` });
      await ok('set_top', { project: name, node, top: 'counter' });
    }
    await ok('write_file', { project: name, path: 's3/constraints/counter.ucf', text: 'NET "clk" LOC = "B8";\nNET "led" LOC = "M5";\n' });
    await ok('write_file', { project: name, path: 'ice/constraints/counter.pcf', text: 'set_io clk 21\nset_io led 99\n' });
    const r = await ok('try_it', { project: name, bench: BENCH, time_ns: 1000 });
    assert.deepEqual([r.data.boards.s3.leds[0], r.data.boards.ice.leds[0], r.data.warnings], [1, 0, []]);
  });
}
