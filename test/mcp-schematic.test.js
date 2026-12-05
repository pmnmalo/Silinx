// The MCP server's rearrange_wires and rearrange_schematic (server/mcp-schematic.js, #2674, #1994): a schematic's
// Rearrange Wires and Rearrange Schematic, as its editor's menu does them, with the same messages: the gates example's
// schematic (its HDL file the same: the connections did not change), a channel of two wires crossing twice (no crossing,
// spread evenly), a selection (the wires of a marker), a selection with no wire, a second time (nothing to do), a file
// that is not a schematic or not there. set_wire_style (#4081): how its wires are drawn, the HDL the same.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-schematic-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const P = (x, y) => ({ x, y });
const port = (id, name, dir, x, y) => ({ id, name, dir, width: 1, x, y });

test('rearrange_wires / rearrange_schematic: the gates example\'s schematic, its HDL the same; a second time, nothing to do', async () => {
  await ok('new_project_from_example', { name: 'g', example: 'gates-fpga' });
  const hdl0 = (await ok('read_file', { project: 'g', path: 'basys2/src/gates.vhd' })).text;
  const r = await ok('rearrange_wires', { project: 'g', path: 'basys2/src/gates.sch.json' });
  // (two pairs of wires into a gate, their runs spread between the gates: 770 and 780 -> 760 and 780)
  assert.deepEqual(r, { isError: false, text: 'Rearrange Wires: 4 wires drawn again',
    data: { project: 'g', path: 'basys2/src/gates.sch.json', changed: ['W29', 'W30', 'W59', 'W60'], stats: { bends: 35, crossings: 54, diagonals: 0, clashes: {} }, hdl: { file: 'basys2/src/gates.vhd', written: false } } });
  const sch = JSON.parse((await ok('read_file', { project: 'g', path: 'basys2/src/gates.sch.json' })).text);
  assert.deepEqual(sch.wires.find(w => w.id === 'W29').points, [P(740, 710), P(760, 710), P(760, 740), P(800, 740)]);
  assert.equal((await ok('read_file', { project: 'g', path: 'basys2/src/gates.vhd' })).text, hdl0);
  assert.equal((await ok('rearrange_wires', { project: 'g', path: 'basys2/src/gates.sch.json' })).text, 'Rearrange Wires: the wires are already as clear as they can be');
  const s = await ok('rearrange_schematic', { project: 'g', path: 'basys2/src/gates.sch.json' });
  assert.equal(s.text, 'Rearrange Schematic: the schematic laid out again');
  assert.equal(s.data.laidOut, true);
  assert.equal((await ok('read_file', { project: 'g', path: 'basys2/src/gates.vhd' })).text, hdl0);
  assert.deepEqual(await ok('rearrange_schematic', { project: 'g', path: 'basys2/src/gates.sch.json' }), { isError: false,
    text: 'Rearrange Schematic: the schematic is already laid out this way', data: { project: 'g', path: 'basys2/src/gates.sch.json', laidOut: false, changed: [] } });
});

test('rearrange_wires: a channel spread evenly with no crossing; a marker\'s wires only; no wire in the selection; not a schematic', async () => {
  await ok('new_source', { project: 'g', type: 'schematic', name: 'chan' });
  const doc = JSON.parse((await ok('read_file', { project: 'g', path: 'basys2/src/chan.sch.json' })).text);
  doc.ports = [port('P1', 'a', 'in', 100, 100), port('P2', 'y', 'out', 500, 250), port('P3', 'b', 'in', 100, 200), port('P4', 'z', 'out', 500, 350)];
  doc.wires = [{ id: 'W1', points: [P(100, 100), P(200, 100), P(200, 250), P(500, 250)] }, { id: 'W2', points: [P(100, 200), P(210, 200), P(210, 350), P(500, 350)] }];
  const text = JSON.stringify(doc, null, 1);
  await ok('write_file', { project: 'g', path: 'basys2/src/chan.sch.json', text });
  const wires = async () => JSON.parse((await ok('read_file', { project: 'g', path: 'basys2/src/chan.sch.json' })).text).wires.map(w => w.points);
  // the whole sheet: the two runs ordered with no crossing, spread between the markers (230 and 370)
  const r = await ok('rearrange_wires', { project: 'g', path: 'basys2/src/chan.sch.json' });
  assert.equal(r.text, 'Rearrange Wires: 2 wires drawn again');
  assert.deepEqual(r.data.stats, { bends: 4, crossings: 0, diagonals: 0, clashes: {} });
  assert.deepEqual(await wires(), [[P(100, 100), P(370, 100), P(370, 250), P(500, 250)], [P(100, 200), P(230, 200), P(230, 350), P(500, 350)]]);
  assert.equal((await ok('rearrange_wires', { project: 'g', path: 'basys2/src/chan.sch.json' })).text, 'Rearrange Wires: the wires are already as clear as they can be');
  // the marker a's wire only (routed again: off b's wire), b's as it was
  await ok('write_file', { project: 'g', path: 'basys2/src/chan.sch.json', text });
  const m = await ok('rearrange_wires', { project: 'g', path: 'basys2/src/chan.sch.json', markers: ['P1'] });
  assert.deepEqual([m.text, m.data.changed, m.data.stats.crossings], ['Rearrange Wires: 1 wire drawn again', ['W1'], 0]);
  assert.deepEqual((await wires())[1], doc.wires[1].points);
  for (const [args, message] of [
    [{ path: 'basys2/src/chan.sch.json', wires: ['W9'] }, 'Rearrange Wires: no wire in the selection'],
    [{ path: 'basys2/src/gates.vhd' }, 'basys2/src/gates.vhd: not a schematic (.sch.json)'],
    [{ path: 'basys2/src/none.sch.json' }, 'no file \'basys2/src/none.sch.json\' in the project \'g\''],
  ]) {
    const e = await call('rearrange_wires', { project: 'g', ...args });
    assert.deepEqual([e.isError, e.text], [true, `rearrange_wires: ${message}`]);
  }
  const e = await call('rearrange_schematic', { project: 'g', path: 'basys2/src/gates.vhd' });
  assert.deepEqual([e.isError, e.text], [true, 'rearrange_schematic: basys2/src/gates.vhd: not a schematic (.sch.json)']);
});

// #3806: move_junction, as the editor's drag of a junction dot: the wires ending on it follow, the HDL file the same; a
// short of two named nets refused (the file as it was), an unnamed net joined said; no dot there, off the grid
test('move_junction: a junction dot moved, its wires following, the HDL the same; refused, said', async () => {
  await ok('new_project', { name: 'j' });
  await ok('new_source', { project: 'j', type: 'schematic', name: 'tee' });
  const doc = JSON.parse((await ok('read_file', { project: 'j', path: 'xc3s250e/src/tee.sch.json' })).text);
  doc.ports = [port('P1', 'a', 'in', 100, 200), port('P2', 'y', 'out', 400, 100), port('P3', 'z', 'out', 400, 300), port('P4', 'b', 'in', 300, 400)];
  doc.wires = [{ id: 'W1', points: [P(100, 200), P(200, 200)] }, { id: 'W2', points: [P(200, 200), P(200, 100), P(400, 100)] },
    { id: 'W3', points: [P(200, 200), P(200, 300), P(400, 300)] }, { id: 'W4', points: [P(300, 400), P(300, 200)] }];
  await ok('write_file', { project: 'j', path: 'xc3s250e/src/tee.sch.json', text: JSON.stringify(doc, null, 1) });
  const hdl0 = (await ok('read_file', { project: 'j', path: 'xc3s250e/src/tee.vhd' })).text;
  const sch = async () => JSON.parse((await ok('read_file', { project: 'j', path: 'xc3s250e/src/tee.sch.json' })).text);
  const r = await ok('move_junction', { project: 'j', path: 'xc3s250e/src/tee.sch.json', at: P(200, 200), to: P(250, 220) });
  assert.deepEqual(r, { isError: false, text: 'The junction dot at (200, 200) moved to (250, 220)',
    data: { project: 'j', path: 'xc3s250e/src/tee.sch.json', kept: true, hdl: { file: 'xc3s250e/src/tee.vhd', written: false } } });
  assert.deepEqual((await sch()).wires.slice(0, 3).map(w => w.points), [[P(100, 200), P(100, 220), P(250, 220)],
    [P(250, 220), P(250, 100), P(400, 100)], [P(250, 220), P(250, 300), P(400, 300)]]);
  assert.equal((await ok('read_file', { project: 'j', path: 'xc3s250e/src/tee.vhd' })).text, hdl0);
  const now = JSON.stringify(await sch());
  for (const [args, message] of [
    [{ at: P(250, 220), to: P(300, 200) }, 'The move would short net \'a\' and net \'b\': two named nets cannot be joined. Rename one of them first (the same name connects them).'],
    [{ at: P(200, 200), to: P(200, 250) }, 'no junction dot at (200, 200)'],
    [{ at: P(250, 220), to: P(255, 220) }, '(255, 220) is not on the grid (every 10)'],
    [{ path: 'xc3s250e/src/tee.vhd', at: P(250, 220), to: P(250, 230) }, 'xc3s250e/src/tee.vhd: not a schematic (.sch.json)'],
  ]) {
    const e = await call('move_junction', { project: 'j', path: 'xc3s250e/src/tee.sch.json', ...args });
    assert.deepEqual([e.isError, e.text], [true, `move_junction: ${message}`]);
  }
  assert.equal(JSON.stringify(await sch()), now, 'the file as it was');
  assert.equal((await ok('move_junction', { project: 'j', path: 'xc3s250e/src/tee.sch.json', at: P(250, 220), to: P(250, 220) })).text, 'The junction dot at (250, 220) is already there');
  // the unnamed net between two inverters joined to a's: said
  const d = await sch();
  d.symbols = [{ id: 'S1', type: 'inv', x: 300, y: 490, rot: 0, mirror: false, name: 'U1', params: { width: 1 } },
    { id: 'S2', type: 'inv', x: 500, y: 490, rot: 0, mirror: false, name: 'U2', params: { width: 1 } }];
  d.wires.push({ id: 'W8', points: [P(380, 500), P(440, 500)] }, { id: 'W9', points: [P(440, 500), P(500, 500)] });
  await ok('write_file', { project: 'j', path: 'xc3s250e/src/tee.sch.json', text: JSON.stringify(d, null, 1) });
  const k = await ok('move_junction', { project: 'j', path: 'xc3s250e/src/tee.sch.json', at: P(250, 220), to: P(440, 500) });
  assert.equal(k.text.split('\n').slice(0, 2).join('\n'), 'The junction dot at (250, 220) moved to (440, 500)\nConnections changed by this move (a pin now touches another net, or a wire could not be routed). Undo with Ctrl+Z if not intended.');
  assert.equal(k.data.kept, false);
});

// #3300: write_file of a schematic whose instance has an empty name gives it its automatic name, inst_n, as its
// editor does when the name is cleared: the file written with it, said; its HDL the same (a gate's is an expression
// there), Check Syntax with no warning
test('write_file: a schematic\'s instance with an empty name is given its automatic name, inst_n', async () => {
  await ok('new_project_from_example', { name: 'n', example: 'gates-fpga' });
  const sch = JSON.parse((await ok('read_file', { project: 'n', path: 'basys2/src/gates.sch.json' })).text);
  const hdl0 = (await ok('read_file', { project: 'n', path: 'basys2/src/gates.vhd' })).text;
  sch.symbols.find(s => s.id === 'S13').name = '';
  sch.symbols.find(s => s.id === 'S14').name = '  ';
  const r = await ok('write_file', { project: 'n', path: 'basys2/src/gates.sch.json', text: JSON.stringify(sch) });
  assert.deepEqual(r.text.split('\n').slice(1), ['The instance S13, its name empty, named inst_1 (an automatic name, not drawn).',
    'The instance S14, its name empty, named inst_2 (an automatic name, not drawn).']);
  assert.deepEqual(r.data.named, [{ id: 'S13', name: 'inst_1' }, { id: 'S14', name: 'inst_2' }]);
  const back = JSON.parse((await ok('read_file', { project: 'n', path: 'basys2/src/gates.sch.json' })).text);
  assert.deepEqual(back.symbols.filter(s => /^S1[345]$/.test(s.id)).map(s => s.name), ['inst_1', 'inst_2', 'nand_a']);
  assert.equal((await ok('read_file', { project: 'n', path: 'basys2/src/gates.vhd' })).text, hdl0);
  const c = await ok('check_syntax', { project: 'n' });
  assert.doesNotMatch(c.text, /WARNING|ERROR/i, c.text);
  // a schematic with every instance named: written as is, nothing said
  const again = await ok('write_file', { project: 'n', path: 'basys2/src/gates.sch.json', text: JSON.stringify(back) });
  assert.equal(again.data.named, undefined);
  assert.doesNotMatch(again.text, /automatic name/);
});

// add_markers (#4000): the Add I/O Marker tool's rectangle, through core/schmarker-many.js, with the same names and
// messages: an instance's open pins, then a region's (a wire end of no direction skipped, said); nothing there; the
// errors (neither or both of instance and region, no such instance)
test('add_markers: an instance\'s open pins, then a region\'s, named in1, out1… after the names taken; the HDL made again', async () => {
  await ok('new_project_from_example', { name: 'm', example: 'gates-fpga' });
  await ok('new_source', { project: 'm', type: 'schematic', name: 'many' });
  const path = 'basys2/src/many.sch.json';
  const doc = JSON.parse((await ok('read_file', { project: 'm', path })).text);
  doc.symbols = [{ id: 'S1', type: 'and2', x: 200, y: 100, rot: 0, mirror: false, name: 'U1', params: {} }, { id: 'S2', type: 'inv', x: 200, y: 300, rot: 0, mirror: false, name: 'U2', params: { width: 8 } }];
  doc.ports = [port('P1', 'in1', 'in', 600, 600)];
  doc.wires = [{ id: 'W1', points: [P(600, 600), P(700, 600)] }, { id: 'W2', points: [P(600, 100), P(700, 100)] }];
  await ok('write_file', { project: 'm', path, text: JSON.stringify(doc, null, 1) });
  const r = await ok('add_markers', { project: 'm', path, instance: 'u1' });
  // (its check's warnings: W2, a wire on nothing, U2's input and in1, open still)
  assert.equal(r.text, ['3 I/O markers added: in2, in3, out1', 'WARNING: dangling wire not connected to any pin', 'WARNING: input pin I of U2 (inv) is not connected',
    "WARNING: I/O marker 'in1' is not connected", 'basys2/src/many.vhd updated from basys2/src/many.sch.json'].join('\n'));
  assert.deepEqual(r.data.markers, [{ id: 'P2', name: 'in2', dir: 'in', width: 1 }, { id: 'P3', name: 'in3', dir: 'in', width: 1 }, { id: 'P4', name: 'out1', dir: 'out', width: 1 }]);
  assert.deepEqual(r.data.skipped, []);
  assert.deepEqual(r.data.diagnostics.map(d => d.message), ['dangling wire not connected to any pin', 'input pin I of U2 (inv) is not connected', "I/O marker 'in1' is not connected"]);
  assert.equal(r.data.hdl.file, 'basys2/src/many.vhd');
  const g = await ok('add_markers', { project: 'm', path, region: { x: 150, y: 50, w: 600, h: 300 } });
  assert.deepEqual(g.text.split('\n').slice(0, 3), ['2 I/O markers added: in4(7:0), out2(7:0)',
    'WARNING: no I/O marker on the wire end at 600, 100: its direction is unknown (no symbol\'s pin on its net)',
    'WARNING: no I/O marker on the wire end at 700, 100: its direction is unknown (no symbol\'s pin on its net)']);
  assert.deepEqual(g.data.markers.map(m => [m.name, m.dir, m.width]), [['in4', 'in', 8], ['out2', 'out', 8]]);
  const hdl = (await ok('read_file', { project: 'm', path: 'basys2/src/many.vhd' })).text;
  assert.match(hdl, /in4 : in std_logic_vector\(7 downto 0\)/);
  assert.match(hdl, /out2 : out std_logic_vector\(7 downto 0\)/);
  // a second time: nothing open there, nothing written
  assert.deepEqual(await ok('add_markers', { project: 'm', path, instance: 'U2' }), { isError: false, text: 'No I/O marker added: no open pin or wire end there',
    data: { project: 'm', path, markers: [], skipped: [], diagnostics: [] } });
  for (const [args, msg] of [[{}, 'give either instance or region'], [{ instance: 'U1', region: { x: 0, y: 0, w: 1, h: 1 } }, 'give either instance or region'], [{ instance: 'U9' }, `no instance 'U9' in ${path}`]]) {
    const e = await call('add_markers', { project: 'm', path, ...args });
    assert.equal(e.isError, true);
    assert.match(e.text, new RegExp(msg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
});

// how a schematic's wires are drawn (#4081), as its editor's ⋮ menu's Wires: the file's wireStyle, the HDL the same
test('set_wire_style: direct, curved, orthogonal (the field dropped, as an older file), a second time nothing; the HDL the same; refusals', async () => {
  await ok('new_project_from_example', { name: 'ws', example: 'gates-fpga' });
  const sch = async () => JSON.parse((await ok('read_file', { project: 'ws', path: 'basys2/src/gates.sch.json' })).text);
  const hdl0 = (await ok('read_file', { project: 'ws', path: 'basys2/src/gates.vhd' })).text, points0 = (await sch()).wires.map(w => w.points);
  assert.equal('wireStyle' in await sch(), false, 'the example: orthogonal');
  assert.deepEqual(await ok('set_wire_style', { project: 'ws', path: 'basys2/src/gates.sch.json', style: 'orthogonal' }), { isError: false,
    text: 'basys2/src/gates.sch.json: the wires are already drawn Orthogonal', data: { project: 'ws', path: 'basys2/src/gates.sch.json', style: 'orthogonal', changed: false } });
  for (const [style, label] of [['direct', 'Direct'], ['curved', 'Curved']]) {
    const r = await ok('set_wire_style', { project: 'ws', path: 'basys2/src/gates.sch.json', style });
    assert.deepEqual(r, { isError: false, text: `basys2/src/gates.sch.json: the wires drawn ${label}`,
      data: { project: 'ws', path: 'basys2/src/gates.sch.json', style, changed: true, hdl: { file: 'basys2/src/gates.vhd', written: false } } });
    assert.equal((await sch()).wireStyle, style);
    assert.deepEqual((await sch()).wires.map(w => w.points), points0, `${style}: the wires' paths the same`);
    assert.equal((await ok('read_file', { project: 'ws', path: 'basys2/src/gates.vhd' })).text, hdl0, `${style}: the HDL the same`);
    assert.equal((await ok('set_wire_style', { project: 'ws', path: 'basys2/src/gates.sch.json', style })).text, `basys2/src/gates.sch.json: the wires are already drawn ${label}`);
  }
  assert.equal((await ok('set_wire_style', { project: 'ws', path: 'basys2/src/gates.sch.json', style: 'orthogonal' })).text, 'basys2/src/gates.sch.json: the wires drawn Orthogonal');
  assert.equal('wireStyle' in await sch(), false, 'orthogonal: no field, as an older file');
  for (const [args, msg] of [
    [{ path: 'basys2/src/gates.sch.json', style: 'zigzag' }, /^set_wire_style: style: one of direct, orthogonal, curved$/],
    [{ path: 'basys2/src/gates.vhd', style: 'direct' }, /src\/gates\.vhd: not a schematic \(\.sch\.json\)/],
    [{ path: 'basys2/src/none.sch.json', style: 'direct' }, /no file 'basys2\/src\/none\.sch\.json' in the project 'ws'/],
  ]) {
    const e = await call('set_wire_style', { project: 'ws', ...args });
    assert.equal(e.isError, true, e.text);
    assert.match(e.text, msg);
  }
  assert.equal((await ok('read_file', { project: 'ws', path: 'basys2/src/gates.vhd' })).text, hdl0);
});

// #4920: the wires drawn twice over (a stub a drag left, saved so) cleaned by the MCP's wire tools as by the editor
// (normalizeDoc's clean-up): move_junction on the dot the stub starts from, the stub gone, the HDL the same
test('move_junction: a doubled stub at the dot removed as the editor removes it, the HDL the same', async () => {
  await ok('new_project', { name: 'fold' });
  await ok('new_source', { project: 'fold', type: 'schematic', name: 'tee' });
  const doc = JSON.parse((await ok('read_file', { project: 'fold', path: 'xc3s250e/src/tee.sch.json' })).text);
  doc.ports = [port('P1', 'a', 'in', 100, 200), port('P2', 'y', 'out', 400, 100), port('P3', 'z', 'out', 400, 300)];
  doc.wires = [{ id: 'W1', points: [P(100, 200), P(200, 200)] }, { id: 'W2', points: [P(200, 200), P(200, 100), P(400, 100)] },
    { id: 'W3', points: [P(200, 200), P(200, 300), P(400, 300)] }];
  await ok('write_file', { project: 'fold', path: 'xc3s250e/src/tee.sch.json', text: JSON.stringify(doc, null, 1) });
  const hdl0 = (await ok('read_file', { project: 'fold', path: 'xc3s250e/src/tee.vhd' })).text;
  doc.wires.push({ id: 'W9', points: [P(200, 200), P(200, 250)] });   // (down over W3, ending in nothing)
  await ok('write_file', { project: 'fold', path: 'xc3s250e/src/tee.sch.json', text: JSON.stringify(doc, null, 1) });
  const r = await ok('move_junction', { project: 'fold', path: 'xc3s250e/src/tee.sch.json', at: P(200, 200), to: P(220, 200) });
  assert.equal(r.text, 'The junction dot at (200, 200) moved to (220, 200)');
  const sch = JSON.parse((await ok('read_file', { project: 'fold', path: 'xc3s250e/src/tee.sch.json' })).text);
  assert.deepEqual(sch.wires.map(w => [w.id, w.points]), [['W1', [P(100, 200), P(220, 200)]], ['W2', [P(220, 200), P(220, 100), P(400, 100)]],
    ['W3', [P(220, 200), P(220, 300), P(400, 300)]]]);
  assert.equal((await ok('read_file', { project: 'fold', path: 'xc3s250e/src/tee.vhd' })).text, hdl0);
});
