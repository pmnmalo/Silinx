// A drawing module placed in a schematic by the MCP's place_instance (#9217, server/mcp-symbol.js; core/drawing-sync.js
// projectModules): on the bench a drawing has no HDL file (#8219), its module read from its HDL made in memory, as the
// Symbols palette does: a Boolean algebra, a truth table, a state diagram, an ASM chart, another schematic, each with its
// ports, the schematic checked with no warnings; its symbol read and edited (read_symbol, edit_symbol, update_symbols); an
// FPGA's drawing the same; the schematic in itself and a module that is not there refused.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-place-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, text) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, text); };

const EX = path.join(import.meta.dirname, '..', 'examples');
const example = (f) => fs.readFileSync(path.join(EX, f), 'utf8');
const ALG = { version: 1, name: 'alg', inputs: ['a', 'b'], outputs: ['y'], table: { y: '0110' }, exprs: { y: 'a ^ b' } };
const portsOf = (doc, name) => doc.symbols.find((s) => s.name === name).params.ports.map((p) => `${p.dir} ${p.name}${p.width > 1 ? `:${p.width}` : ''}`).sort();
const sheet = async (pj, f) => JSON.parse(await P.readFile(pj, f));

test('#9217 a Circuit project: a drawing with no HDL file placed with its ports, checked with no warnings', async () => {
  await ok('new_project', { name: 'c', start: 'circuit' });
  await ok('write_file', { project: 'c', path: 'src/alg.bool.json', text: JSON.stringify(ALG) });
  await ok('new_source', { project: 'c', type: 'schematic', name: 'sheet' });
  assert.ok(!(await P.fileTree('c')).some((f) => /\.(vhd|v|sv)$/.test(f)), 'no HDL file on the bench');
  const r = await ok('place_instance', { project: 'c', path: 'src/sheet.sch.json', module: 'alg', name: 'U1', x: 300, y: 200 });
  assert.match(r.text, /^src\/sheet\.sch\.json: U1 \(alg\) placed at 300, 200\n/);
  assert.deepEqual(portsOf(await sheet('c', 'src/sheet.sch.json'), 'U1'), ['in a', 'in b', 'out y']);
  // wired to its markers: no error, no warning
  await ok('add_markers', { project: 'c', path: 'src/sheet.sch.json', instance: 'U1' });
  const chk = await ok('check_drawing', { project: 'c', file: 'src/sheet.sch.json' });
  assert.deepEqual([chk.data.ok, chk.data.errors, chk.data.warnings], [true, [], []], chk.text);
  // its symbol: read, edited, the instance redrawn
  assert.equal((await ok('read_symbol', { project: 'c', module: 'alg' })).text, 'alg: the default symbol (no symbol file): left: a, b; right: y; spacing 20, width auto, height auto, name top');
  assert.equal((await ok('update_symbols', { project: 'c', path: 'src/sheet.sch.json' })).text, 'src/sheet.sch.json: no symbol out of date');
  assert.match((await ok('edit_symbol', { project: 'c', module: 'alg', pins: [{ name: 'b' }] })).text, /^src\/alg\.sym\.json: the symbol of module 'alg' saved: left: b, a; right: y;/);
  assert.match((await ok('update_symbols', { project: 'c', path: 'src/sheet.sch.json' })).text, /U1/);
  // a schematic in another: the drawings' modules through it
  await ok('new_source', { project: 'c', type: 'schematic', name: 'outer' });
  await ok('place_instance', { project: 'c', path: 'src/outer.sch.json', module: 'sheet', name: 'U1', x: 300, y: 200 });
  assert.deepEqual(portsOf(await sheet('c', 'src/outer.sch.json'), 'U1'), ['in in1', 'in in2', 'out out1']);   // (its markers')
  // refused: itself, a module that is not there
  await fails('place_instance', { project: 'c', path: 'src/sheet.sch.json', module: 'sheet', x: 0, y: 0 }, "place_instance: 'sheet' is the schematic's own module: it cannot hold an instance of itself");
  await fails('place_instance', { project: 'c', path: 'src/sheet.sch.json', module: 'nope', x: 0, y: 0 }, "place_instance: no module 'nope' in the project's sources");
});

test('#9217 a state diagram, an ASM chart, a Petri net on the bench: each placed with its ports', async () => {
  await ok('new_project', { name: 'k', start: 'circuit' });
  for (const f of ['lock.fsm.json', 'timer.asm.json', 'alarm.pn.json']) await ok('write_file', { project: 'k', path: `src/${f}`, text: example(`lock-circuit/src/${f}`) });
  await ok('new_source', { project: 'k', type: 'schematic', name: 'every' });
  let y = 100;
  for (const m of ['lock', 'timer', 'alarm']) {
    await ok('place_instance', { project: 'k', path: 'src/every.sch.json', module: m, name: `u_${m}`, x: 300, y: y += 300 });
    assert.ok(portsOf(await sheet('k', 'src/every.sch.json'), `u_${m}`).length > 1, m);
  }
});

test('#9217 an FPGA\'s drawing, whose HDL file is made from it: placed as before', async () => {
  await ok('new_project', { name: 'f' });
  await ok('new_source', { project: 'f', type: 'schematic', name: 'sheet' });
  const SHEET = (await P.fileTree('f')).find((f) => f.endsWith('sheet.sch.json')), dir = path.posix.dirname(SHEET);
  await ok('write_file', { project: 'f', path: `${dir}/alg.bool.json`, text: JSON.stringify(ALG) });
  await ok('place_instance', { project: 'f', path: SHEET, module: 'alg', name: 'U1', x: 300, y: 200 });
  assert.deepEqual(portsOf(await sheet('f', SHEET), 'U1'), ['in a', 'in b', 'out y']);
});
