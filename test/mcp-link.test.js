// The MCP server's tools of a design's link (#2826, server/mcp-link.js): project_link (a project's link, the project
// inside it) and open_link (a project of a link: the design inside it, or an example), as the interface's Copy Link…
// and its opening of a link; a project that differs never replaced (#2829), a zip at an address never fetched, and
// the errors of a broken link or of a view the design does not have.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { scratchEnv } from './server-helpers.js';
import { decodeSvg } from './qr-helpers.js';
import { QR_MAX_BYTES } from '../core/qr.js';
import { kicadPartsProject } from './link-parts-helpers.js';

let tmp;
before(async () => { tmp = fs.realpathSync(await scratchEnv('silinx-mcp-link-')); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  // (the label of a design's text, #3528: test/mcp-untrusted.test.js; the data here without it)
  const { untrusted, ...data } = r.structuredContent || {};
  return { text: r.content[0].text, data: r.structuredContent && data, untrusted: untrusted?.content, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true); assert.equal(r.text, `${name}: ${message}`); };
const files = async name => Object.fromEntries(await Promise.all((await P.fileTree(name)).map(async f => [f, await P.readFile(name, f)])));

test('project_link / open_link: gates (a schematic) round trip into Try it, the same files, Check Syntax with no warnings', async () => {
  await ok('new_project_from_example', { name: 'gates', example: 'gates-fpga' });
  const r = await ok('link', { action: 'make', project: 'gates', view: 'try', base: 'http://localhost:3000/' });
  const link = r.data.link;
  assert.match(link, /^http:\/\/localhost:3000\/#design=[A-Za-z0-9_-]+&view=try$/);
  assert.equal(r.text, `WARNING: the link is ${link.length} characters long: some slide tools cut a link longer than 2000 (a zip hosted elsewhere makes a short one)\nThe link of 'gates', opening Try it (${link.length} characters; basys2/src/gates.vhd made again from its drawing):\n${link}`);
  assert.deepEqual(r.data.left, ['basys2/src/gates.vhd']);
  // into a new project: every file as it was
  const o = await ok('link', { action: 'open', link, name: 'gates_link' });
  assert.equal(o.text, 'Opened the link as the new project \'gates_link\': top gates, basys2; the link opens Try it (Try it is the interface\'s: a schematic\'s or a circuit\'s live simulation, a state diagram\'s, a Petri net\'s or an ASM chart\'s simulation, an HDL top module\'s on its board (try_it device)).');
  assert.deepEqual(o.data, { project: 'gates_link', created: true, view: 'try', top: null, board: 'basys2', warnings: [] });
  assert.deepEqual(await files('gates_link'), await files('gates'));
  const c = await ok('check_syntax', { project: 'gates_link' });
  assert.doesNotMatch(c.text, /WARNING|ERROR/);
  // opened again: the same project, kept
  const again = await ok('link', { action: 'open', link, name: 'gates_link' });
  assert.equal(again.text, 'The link\'s design is the project \'gates_link\' already (unchanged): top gates, basys2; the link opens Try it (Try it is the interface\'s: a schematic\'s or a circuit\'s live simulation, a state diagram\'s, a Petri net\'s or an ASM chart\'s simulation, an HDL top module\'s on its board (try_it device)).');
  assert.equal(again.data.created, false);
  // changed: never replaced (#2829)
  await P.writeFile('gates_link', 'basys2/sim/tb_gates.vhd', '-- the student\'s work\n');
  await fails('link', { action: 'open', link, name: 'gates_link' }, 'project \'gates_link\' exists and differs from the link\'s design: it is not replaced (give another name, or delete_project first)');
  assert.equal(await P.readFile('gates_link', 'basys2/sim/tb_gates.vhd'), '-- the student\'s work\n');
  // named after the design: 'gates', the same as the example's project
  assert.equal((await ok('link', { action: 'open', link: new URL(link).hash })).data.created, false);
});

test('#4119 regression: project_link with view try on a circuit (the breadboard example\'s, breadboard-circuit\'s bench, #8041): its link, opened back into a project of the same files', async () => {
  await ok('new_project_from_example', { name: 'breadboard', example: 'breadboard-circuit' });
  // (a Circuit project has no top: Try it of its bench, with no top too, #8053, or by its name)
  assert.match((await ok('link', { action: 'make', project: 'breadboard', view: 'try', base: 'http://localhost:3000/' })).data.link, /^http:\/\/localhost:3000\/#design=[A-Za-z0-9_-]+&view=try$/);
  const r = await ok('link', { action: 'make', project: 'breadboard', view: 'try', top: 'bench', base: 'http://localhost:3000/' });
  const link = r.data.link;
  assert.match(link, /^http:\/\/localhost:3000\/#design=[A-Za-z0-9_-]+&top=bench&view=try$/);
  assert.equal(r.text, `WARNING: the link is ${link.length} characters long: some slide tools cut a link longer than 2000 (a zip hosted elsewhere makes a short one)\nThe link of 'breadboard', opening Try it of bench (${link.length} characters):\n${link}`);
  assert.deepEqual(r.data.left, []);
  const o = await ok('link', { action: 'open', link, name: 'breadboard_link' });
  assert.equal(o.text, 'Opened the link as the new project \'breadboard_link\': top (none), no board; the link opens Try it of bench (Try it is the interface\'s: a schematic\'s or a circuit\'s live simulation, a state diagram\'s, a Petri net\'s or an ASM chart\'s simulation, an HDL top module\'s on its board (try_it device)).');
  assert.deepEqual(o.data, { project: 'breadboard_link', created: true, view: 'try', top: 'bench', board: null, warnings: [] });
  assert.deepEqual(await files('breadboard_link'), await files('breadboard'));
});

test('#8053 regression: link of a Circuit example with view try: made and opened (its bench, no top module)', async () => {
  const o = await ok('link', { action: 'open', link: 'http://localhost:3000/#open=example:breadboard-circuit&view=try', name: 'bb_circuit' });
  assert.equal(o.text, 'Opened the link as the new project \'bb_circuit\': top (none), no board; the link opens Try it (Try it is the interface\'s: a schematic\'s or a circuit\'s live simulation, a state diagram\'s, a Petri net\'s or an ASM chart\'s simulation, an HDL top module\'s on its board (try_it device)).');
  assert.deepEqual(o.data, { project: 'bb_circuit', created: true, view: 'try', top: null, board: null, warnings: [] });
  const r = await ok('link', { action: 'make', project: 'bb_circuit', view: 'try', base: 'http://localhost:3000/' });
  assert.match(r.data.link, /^http:\/\/localhost:3000\/#design=[A-Za-z0-9_-]+&view=try$/);
});

test('#4573 regression: project_link of a project whose imported KiCad libraries made its link too long: the parts no drawing uses left out, said; opened back with the parts it uses', async () => {
  await ok('new_project_from_example', { name: 'kparts', example: 'breadboard-circuit' });
  const { files: parts, kept, left } = kicadPartsProject();
  for (const [p, t] of Object.entries(parts)) await P.writeFile('kparts', p, t);
  const r = await ok('link', { action: 'make', project: 'kparts', base: 'http://localhost:3000/' });
  const link = r.data.link;
  assert.equal(r.text, `WARNING: the link is ${link.length} characters long: some slide tools cut a link longer than 2000 (a zip hosted elsewhere makes a short one)\nThe link of 'kparts' (${link.length} characters; 61 files of its KiCad parts that no drawing uses left out (parts/)):\n${link}`);
  assert.deepEqual(r.data.parts, left);
  assert.deepEqual(r.data.warnings, [`WARNING: the link is ${link.length} characters long: some slide tools cut a link longer than 2000 (a zip hosted elsewhere makes a short one)`]);
  const o = await ok('link', { action: 'open', link, name: 'kparts_link' });
  assert.deepEqual(o.data.warnings, []);
  const mine = await files('kparts'), back = await files('kparts_link');
  for (const p of [...kept, 'parts/README.md', 'src/kicad-parts.json', 'bench.circ.json']) assert.equal(back[p], mine[p], p);
  for (const p of left) assert.equal(back[p], undefined, p);
  // (an example with no KiCad parts: none left out, nothing said)
  assert.deepEqual((await ok('link', { action: 'make', project: 'kparts_link' })).data.parts, []);
});

test('link: the views a design has, the default base, the errors', async () => {
  await ok('new_project_from_example', { name: 'traffic', example: 'traffic-fpga' });
  const s = await ok('link', { action: 'make', project: 'traffic', view: 'simulate', top: 'tb_traffic' });
  assert.match(s.data.link, /^https:\/\/pmnmalo\.github\.io\/Silinx\/#design=[A-Za-z0-9_-]+&top=tb_traffic&view=simulate$/);
  assert.deepEqual(s.data.left.sort(), ['basys2/src/lamps.vhd', 'basys2/src/traffic.vhd']);
  const e = await ok('link', { action: 'make', project: 'traffic' });
  assert.doesNotMatch(e.data.link, /view=|top=/);
  // a state diagram's module (traffic's FSM, #2869): its Simulate
  assert.match((await ok('link', { action: 'make', project: 'traffic', view: 'try', top: 'traffic' })).data.link, /#design=[A-Za-z0-9_-]+&top=traffic&view=try$/);
  // (its HDL top module: its device's Try it on its board, #8051 phase 5; a module not the top nor a drawing: none)
  assert.match((await ok('link', { action: 'make', project: 'traffic', view: 'try' })).data.link, /#design=[A-Za-z0-9_-]+&view=try$/);
  await fails('link', { action: 'make', project: 'traffic', view: 'try', top: 'timer' }, 'Try it: \'timer\' is not a schematic, a state diagram, a Petri net, an ASM chart or a circuit');
  await fails('link', { action: 'make', project: 'traffic', top: 'nothere' }, 'the design has no module \'nothere\'');
  // the simulation's top= a test bench; the other views', a design module (#2878)
  assert.match((await ok('link', { action: 'make', project: 'traffic', view: 'simulate', top: 'tb_traffic' })).data.link, /&top=tb_traffic&view=simulate$/);
  await fails('link', { action: 'make', project: 'traffic', view: 'simulate', top: 'timer' }, '\'timer\' is not a test bench of the design');
  await fails('link', { action: 'make', project: 'traffic', top: 'tb_traffic' }, '\'tb_traffic\' is a test bench: a link opens it in the simulation');
  await fails('link', { action: 'make', project: 'traffic', view: 'run' }, 'view: one of try, simulate');
  await fails('link', { action: 'make', project: 'traffic', base: 'javascript:alert(1)' }, 'base: \'javascript:alert(1)\' is not an http(s) address');
  await fails('link', { action: 'make', project: 'traffic', base: 'nope' }, 'base: \'nope\' is not an address');
  // (#8721: only Silinx's site, a page under it, or a server of this computer; never a site an assistant chooses)
  const elsewhere = b => `base: '${b}' is neither Silinx's site (https://pmnmalo.github.io/Silinx/) nor a Silinx server of this computer (http://localhost:<port>/): a link opens only there`;
  for (const b of ['https://attacker.example/', 'https://pmnmalo.github.io/', 'https://pmnmalo.github.io/SilinxEvil/', 'http://pmnmalo.github.io/Silinx/',
    'http://127.evil.example:3000/', 'http://127.0.0.1.nip.io/', 'http://192.0.2.7:3000/'])
    await fails('link', { action: 'make', project: 'traffic', base: b }, elsewhere(b));
  for (const [b, at] of [['https://pmnmalo.github.io/Silinx/dev/', 'https://pmnmalo.github.io/Silinx/dev/#design='], ['http://127.0.0.1:8080/', 'http://127.0.0.1:8080/#design='],
    ['http://[::1]:3000/', 'http://[::1]:3000/#design='], ['https://LOCALHOST/', 'https://localhost/#design=']])
    assert.ok((await ok('link', { action: 'make', project: 'traffic', base: b })).data.link.startsWith(at), b);
  await fails('link', { action: 'make', project: 'nothere' }, 'no project \'nothere\' in the workspace');
  await ok('new_project', { name: 'empty' });
  // (the board emulator's view, gone with Emulate, #8051 phase 5)
  await fails('link', { action: 'make', project: 'traffic', view: 'emulate' }, 'view: one of try, simulate');
  await fails('link', { action: 'make', project: 'empty', view: 'simulate' }, 'the design has no test bench to simulate');
});

test('link: a project too large for a link', async () => {
  await ok('new_project', { name: 'big' });
  const noise = Array.from({ length: 60000 }, (_, i) => ((i * 2654435761) >>> 0).toString(36)).join(' ');
  await P.writeFile('big', 'basys2/src/noise.txt', noise);
  const r = await call('link', { action: 'make', project: 'big' });
  assert.equal(r.isError, true);
  assert.match(r.text, /^link: the design is too large for a link \(\d+ characters, at most 64000\): export it as a \.zip \(Export Project \(\.zip\)…, Silinx\) and link to that$/);
});

test('link: an example, on its board and on another (its pins the board\'s), in its Try it (#8051 phase 5: the board emulator\'s view of before refused)', async () => {
  const r = await ok('link', { action: 'open', link: 'https://pmnmalo.github.io/Silinx/#open=example:pong-fpga&view=try' });
  assert.equal(r.text, 'Opened the link as the new project \'pong-fpga\': top pong, basys2; the link opens Try it (Try it is the interface\'s: a schematic\'s or a circuit\'s live simulation, a state diagram\'s, a Petri net\'s or an ASM chart\'s simulation, an HDL top module\'s on its board (try_it device)).');
  assert.match((await call('link', { action: 'open', link: '#open=example:pong-fpga&view=emulate' })).text, /the link's view 'emulate' is not one of try, simulate/);
  const n = await ok('link', { action: 'open', link: '#open=example:blinky-fpga&board=nexys2', name: 'blinky_n2' });
  assert.equal(n.data.board, 'nexys2');
  assert.equal((await P.readProject('blinky_n2')).device.part, 'xc3s500e');
  // a project the MCP server made, as new_project_from_example's: untrusted (#2981)
  for (const pj of ['pong-fpga', 'blinky_n2']) assert.deepEqual([(await P.readProject(pj)).trusted, (await P.readProject(pj)).madeBy], [false, 'mcp'], pj);
  // opened again: the example's project as it is
  assert.equal((await ok('link', { action: 'open', link: '#open=example:pong-fpga' })).data.created, false);
  await P.writeFile('pong-fpga', 'basys2/src/extra.vhd', '-- mine\n');
  await fails('link', { action: 'open', link: '#open=example:pong-fpga' }, 'project \'pong-fpga\' exists and differs from the link\'s design: it is not replaced (give another name, or delete_project first)');
  await fails('link', { action: 'open', link: '#open=example:nothere' }, 'the link names no example \'nothere\' (list_examples)');
  await fails('link', { action: 'open', link: '#open=example:pong-fpga&board=zx81', name: 'p2' }, 'the link\'s board \'zx81\' is not a board (list_devices)');
  await fails('link', { action: 'open', link: '#open=example:gates-fpga&view=simulate&top=nothere', name: 'g2' }, 'the design has no module \'nothere\'');
  assert.equal(fs.existsSync(P.projectDir('g2')), false);
});

test('link: a broken or hostile link is refused, nothing made (#2829)', async () => {
  const before = (await P.listProjects()).length;
  await fails('link', { action: 'open', link: 'https://pmnmalo.github.io/Silinx/' }, 'the link has no design (#design=… or #open=…)');
  await fails('link', { action: 'open', link: '#token=abc' }, 'the link has no design (#design=… or #open=…)');
  await fails('link', { action: 'open', link: '#open=https://example.org/lecture3.zip' }, 'the link opens a zip at https://example.org/lecture3.zip: the MCP server fetches nothing from the network (download it into the exchange folder, then import_project)');
  await fails('link', { action: 'open', link: '#open=http://192.168.1.1/a.zip' }, 'the link\'s open= is not an https address (\'http://192.168.1.1/a.zip\')');
  await fails('link', { action: 'open', link: '#open=https://127.0.0.1/a.zip' }, 'the link\'s open= is an address of this computer or of a local network (\'127.0.0.1\')');
  await fails('link', { action: 'open', link: '#design=abc$' }, 'the design in the link is not base64url');
  const hostile = Buffer.from(zlib.deflateRawSync(JSON.stringify({ v: 1, project: { name: 'evil' }, files: { '../../escape.vhd': 'x' } }))).toString('base64url');
  await fails('link', { action: 'open', link: `#design=${hostile}` }, 'the link\'s design has a file outside the project (\'../../escape.vhd\')');
  const named = Buffer.from(zlib.deflateRawSync(JSON.stringify({ v: 1, project: { name: '<svg onload=alert(1)>' }, files: {} }))).toString('base64url');
  await fails('link', { action: 'open', link: `#design=${named}` }, 'the link\'s design has no valid project name (\'<svg onload=alert(1)>\')');
  await fails('link', { action: 'open', link: '#open=example:gates-fpga', name: '../x' }, 'invalid project name \'../x\': a letter, then up to 63 letters, digits, - and _');
  assert.equal((await P.listProjects()).length, before);
  assert.equal(fs.existsSync(path.join(tmp, 'escape.vhd')), false);
});

// (a test per example: the six in one ran into its 15 minutes on a slow machine, #11236)
for (const ex of ['traffic-fpga', 'pong-fpga', 'stopwatch-fpga', 'clock-fpga', 'vga-fpga', 'uart-fpga']) {
  test(`#2894 project_link / open_link of an example with constraints, ${ex}: the same .ucf, board, device and top; implemented with the same pinout and the same warnings; a module link and the project only too`, { timeout: 900000 }, async () => {
    const o = `${ex}_2894`, l = `${ex}_2894l`;
    await ok('new_project_from_example', { name: o, example: ex });
    const src = await P.readProject(o);
    // the project only, and a module's link (the top's first other module; Share Module…)
    const mod = (await Promise.all(src.files.filter(f => f.role !== 'basys2/sim').map(f => P.readFile(o, f.path)))).join('\n')
      .match(/^\s*(?:entity|module)\s+(\w+)/gim).map(m => m.trim().split(/\s+/)[1]).find(m => m.toLowerCase() !== src.top.toLowerCase());
    for (const [args, as] of [[{}, l], [{ top: mod }, `${l}m`], [{ view: 'try' }, `${l}e`]]) {
      const r = await ok('link', { action: 'open', link: (await ok('link', { action: 'make', project: o, ...args })).data.link, name: as });
      assert.deepEqual(r.data.warnings, [], `${as}`);
      const got = await P.readProject(as);
      for (const k of ['basys2/constraints', 'board', 'device', 'top', 'simTop', 'files']) assert.deepEqual(got[k], src[k], `${as}: ${k}`);
      assert.equal(await P.readFile(as, got.constraints), await P.readFile(o, src.constraints), `${as}: the same ${src.constraints}`);
      assert.deepEqual(await files(as), await files(o), as);
    }
    // implemented: the same pins (the placed design's pads), the same warnings
    const run = async p => { const r = await ok('run_process', { project: p, process: 'pins' }); return { warnings: r.data.warnings, pins: (await ok('get_report', { project: p, report: 'pins' })).text }; };
    const [a, b] = [await run(o), await run(l)];
    assert.deepEqual(b.warnings, a.warnings, `${ex}: no new warnings`);
    assert.equal(b.pins, a.pins, `${ex}: the same pinout`);
    assert.match(b.pins, /LOC = "B8"/, `${ex}: the clock on its pin`);
    // to the bitstream (pong, the link's copy): no warnings
    if (ex === 'pong-fpga') {
      const bit = await ok('run_process', { project: 'pong-fpga_2894l', process: 'bitstream' });
      assert.deepEqual(bit.data.warnings, []);
      assert.ok(fs.existsSync(path.join(P.projectDir('pong-fpga_2894l'), 'build', 'pong.bit')) || /bit/i.test(bit.text));
    }
  });
}

// #3637: project_link qr, the link's QR code as an SVG (decoded back); a link longer than a QR code holds has none, a
// warning saying so
test('#3637 project_link qr: the link\'s QR code; a link too long for one, the warning', async () => {
  // (an example's full link is longer: gates' about 5000 characters)
  await ok('new_project', { name: 'qr1' });
  const r = await ok('link', { action: 'make', project: 'qr1', qr: true });
  assert.ok(r.data.link.length <= QR_MAX_BYTES, `${r.data.link.length}`);
  assert.equal(decodeSvg(r.data.qr), r.data.link);
  assert.deepEqual(r.data.warnings, []);
  assert.equal(r.text, `The link of 'qr1' (${r.data.link.length} characters; its QR code: qr, an SVG):\n${r.data.link}`);
  // (no qr asked: none)
  assert.equal((await ok('link', { action: 'make', project: 'qr1' })).data.qr, undefined);
  // too long
  await ok('new_project_from_example', { name: 'qr2', example: 'gates-fpga' });
  const t = await ok('link', { action: 'make', project: 'qr2', qr: true });
  const n = t.data.link.length;
  assert.ok(n > QR_MAX_BYTES && n < 64000, `${n}`);
  assert.equal(t.data.qr, undefined);
  assert.deepEqual(t.data.warnings, [
    `WARNING: the link is ${n} characters long: some slide tools cut a link longer than 2000 (a zip hosted elsewhere makes a short one)`,
    `WARNING: the link is ${n} characters, too long for a QR code (at most ${QR_MAX_BYTES}): a short link (short: true) has one`,
  ]);
  assert.ok(t.text.startsWith(`${t.data.warnings.join('\n')}\nThe link of 'qr2' (${n} characters`) && !t.text.includes('QR code: qr'), t.text);
});

test('#8533 regression: project_link refuses a schematic\'s symbol\'s entity (s_fdc of its FDC), no module of the design, as Share Project… no longer offers it; the schematic itself opens in Try it', async () => {
  await ok('new_project', { name: 'fdc', start: 'circuit' });
  // (a schematic of the bench whose FDC is wired to its ports: its HDL, made in memory, holds s and s_fdc)
  const sch = { version: 7, name: 's', lang: 'vhdl', sheet: { w: 1700, h: 1100 }, labels: [],
    symbols: [{ id: 'S1', type: 'fdc', x: 300, y: 200, rot: 0, mirror: false, name: 'FF', params: { width: 1, init: '0', qn: false, bits: false } }],
    wires: [[300, 210, 260], [300, 230, 260], [300, 250, 260], [390, 210, 430]].map(([x, y, x2], i) => ({ id: `W${i + 1}`, points: [{ x, y }, { x: x2, y }] })),
    ports: [['d', 'in', 260, 210], ['c', 'in', 260, 230], ['clr', 'in', 260, 250], ['q', 'out', 430, 210]].map(([name, dir, x, y], i) => ({ id: `P${i + 1}`, name, dir, width: 1, x, y })) };
  await ok('write_file', { project: 'fdc', path: 'src/s.sch.json', text: JSON.stringify(sch, null, 2) });
  await fails('link', { action: 'make', project: 'fdc', view: 'try', top: 's_fdc' }, 'the design has no module \'s_fdc\'');
  await fails('link', { action: 'make', project: 'fdc', top: 's_fdc' }, 'the design has no module \'s_fdc\'');
  const r = await ok('link', { action: 'make', project: 'fdc', view: 'try', top: 's', base: 'http://localhost:3000/' });
  assert.match(r.data.link, /^http:\/\/localhost:3000\/#design=[A-Za-z0-9_-]+&top=s&view=try$/);
  assert.doesNotMatch(r.text, /WARNING/);
});

// #9937: `then` run once as the file `rel` of a project is about to be read (another program's change meanwhile)
function onRead(t, rel, then) {
  const open = fsp.open;
  let done = false;
  t.mock.method(fsp, 'open', (file, ...a) => { if (!done && String(file).endsWith(path.normalize(rel))) { done = true; then(); } return open.call(fsp, file, ...a); });
}

test('#9937 project_link: a file moved while the project is read is in the link, at its new place; one that cannot be read said', async t => {
  await P.createProject({ name: 'moving' });
  for (const f of ['aa/one', 'src/two', 'zz/three']) await P.writeFile('moving', `${f}.vhd`, `-- ${f}\n`);
  const at = f => path.join(P.projectDir('moving'), f);
  onRead(t, 'src/two.vhd', () => fs.renameSync(at('zz/three.vhd'), at('aa/three.vhd')));
  const { data: { link } } = await ok('link', { action: 'make', project: 'moving' });
  await ok('link', { action: 'open', link, name: 'moved' });
  const all = await files('moved');
  assert.deepEqual([all['aa/one.vhd'], all['aa/three.vhd'], all['src/two.vhd'], all['zz/three.vhd']], ['-- aa/one\n', '-- zz/three\n', '-- src/two\n', undefined]);
  if (process.platform === 'win32' || process.getuid?.() === 0) return;   // (no file mode refuses this user)
  fs.chmodSync(at('src/two.vhd'), 0);
  try { await fails('link', { action: 'make', project: 'moving' }, 'src/two.vhd: could not be read (EACCES)'); } finally { fs.chmodSync(at('src/two.vhd'), 0o644); }
});
