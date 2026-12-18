// A device with no board, on its bench as its own chip (#6840, core/circuit-parts.js chipPart): its package's form and
// pins (a QFP's numbered round its four sides, a BGA's ball grid, a CP132's centre and an FG320's corners empty); a Board
// project with no board made with it on its bench, checked with no warning; Change Mode taking it off and placing it;
// the MCP's circuit_parts and check_drawing. #6974: a drawing's part type that names no package (too long a name, too many
// pins) no chip, read in a time that grows with its length.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chipPart, chipType, packageForm, bgaRow, partDef, partEntry } from '../core/circuit-parts.js';
import { missingBench, benchWithBoard, fpgaBenchPart } from '../core/project-bench.js';
import { partRefusal } from '../core/mode-parts.js';
import { checkCircuit } from '../core/circuit-check.js';
import { normalizeCircuit } from '../core/circuit.js';
import { newProjectJson } from '../core/project-defaults.js';
import { partInfo } from '../core/circuit-part-info.js';
import { scratchEnv } from './server-helpers.js';
import { PARTS } from '../core/devices.js';
import { PACKAGE_BALLS } from '../core/package-balls.js';
import { readPackageFile, readVirtexFile, ballGrid, absentText, ballsTable } from '../scripts/gen-package-io-xc7.mjs';
import { PACKAGE_BALLS_PINOUTS } from '../core/package-balls-pinouts.js';
import { PACKAGE_IO_ECP5 } from '../core/package-io-ecp5.js';
import { PACKAGE_IO_ICE40 } from '../core/package-io-ice40.js';
import { PACKAGE_IO_INTEL } from '../core/package-io-intel.js';
import { readPinout, readIce40Pinout, padRows } from '../scripts/gen-package-balls-pinouts.mjs';

let tmp, P, handle;
before(async () => { tmp = await scratchEnv('silinx-circuit-chip-'); P = await import('../server/projects.js'); ({ handle } = await import('../server/mcp.js')); });
after(() => tmp && fs.rm(tmp, { recursive: true, force: true }));
let rpc = 0;
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };

const PQ208 = { family: 'spartan3e', part: 'xc3s250e', package: 'pq208', speed: '-4' };
// a package whose pins Silinx knows not (#8212: Xilinx publishes no package file of it; the PQ208 one until then)
const FF676 = { family: 'virtex4', part: 'xc4vlx15', package: 'ff676', speed: '-10' };
const at = (d, name) => { const q = d.pins.find((x) => x.name === name); return q ? [q.dx, q.dy] : null; };

test('a package\'s form and pins\' count by its name; a BGA\'s rows lettered without I, O, Q, S, X, Z', () => {
  assert.deepEqual([packageForm('pq208'), packageForm('TQ144'), packageForm('tqg144'), packageForm('sg48')], [{ form: 'qfp', count: 208 }, { form: 'qfp', count: 144 }, { form: 'qfp', count: 144 }, { form: 'qfp', count: 48 }]);
  assert.deepEqual([packageForm('cp132'), packageForm('fg320'), packageForm('csg324'), packageForm('ftg256')], [{ form: 'bga', count: 132 }, { form: 'bga', count: 320 }, { form: 'bga', count: 324 }, { form: 'bga', count: 256 }]);
  assert.deepEqual([packageForm('xyz'), packageForm('pq'), chipPart('xc3s250e', 'zz9')], [null, null, null]);
  assert.equal(Array.from({ length: 22 }, (_, i) => bgaRow(i)).join(' '), 'A B C D E F G H J K L M N P R T U V W Y AA AB');
  assert.equal(chipType('XC3S250E', 'PQ208'), 'chip:xc3s250e-pq208');
  // (a part's name with hyphens, #6838's regression: its package the last hyphen's)
  assert.deepEqual([partDef('chip:lcmxo2-1200ze-tg100')?.title, partDef('chip:lfe5u-25f-cabga381')?.title], ['LCMXO2-1200ZE TG100', 'LFE5U-25F CABGA381']);
});

test('a QFP: its pins round its four sides, pin 1 at its left side\'s top, counter-clockwise; Xilinx\'s P1…, another\'s 1…', () => {
  const d = chipPart('xc3s250e', 'pq208');
  assert.deepEqual([d.type, d.title, d.kind, d.maker, d.form, d.count, d.pins.length], ['chip:xc3s250e-pq208', 'XC3S250E PQ208', 'chip', 'XILINX', 'qfp', 208, 208]);
  // (52 a side: the left side's top P1, its bottom P52; the bottom's left P53; the right's bottom P105; the top's right P157)
  assert.deepEqual([at(d, 'P1'), at(d, 'P52'), at(d, 'P53'), at(d, 'P104'), at(d, 'P105'), at(d, 'P157'), at(d, 'P208')], [[0, 1], [0, 52], [1, 53], [52, 53], [53, 52], [52, 0], [1, 0]]);
  assert.equal(new Set(d.pins.map((q) => `${q.dx},${q.dy}`)).size, 208);
  assert.deepEqual(d.size, { x0: 0, y0: 0, x1: 53, y1: 53 });
  const ice = chipPart('ice40up5k', 'sg48');
  assert.deepEqual([ice.maker, ice.pins[0].name, ice.pins.at(-1).name], ['LATTICE', '1', '48']);
});

test('a BGA: its ball grid from above, a CP132\'s centre empty, an FG320\'s centre\'s four, a CSG324 full', () => {
  const cp = chipPart('xc3s250e', 'cp132');
  assert.deepEqual([cp.form, cp.grid, cp.count], ['bga', 14, 132]);
  assert.deepEqual([at(cp, 'A1'), at(cp, 'C3'), at(cp, 'P14')], [[0, 0], [2, 2], [13, 13]]);
  assert.deepEqual([at(cp, 'D4'), at(cp, 'L11'), at(cp, 'D3')], [null, null, [2, 3]]);   // (its middle 8 by 8 empty)
  assert.ok(!cp.pins.some((q) => /^[IOQSXZ]/.test(q.name)));
  // (an FG320's four places with no ball its centre's, J9 to K10, as Xilinx's pinout tables give them: its corners
  // until #8212; the Nexys2's)
  const fg = chipPart('xc3s500e', 'fg320');
  assert.deepEqual([fg.grid, fg.count, at(fg, 'A1'), at(fg, 'V18'), at(fg, 'J9'), at(fg, 'K10'), at(fg, 'H8'), at(fg, 'L11')], [18, 320, [0, 0], [17, 17], null, null, [7, 7], [10, 10]]);
  const csg = chipPart('xc6slx16', 'csg324');
  assert.deepEqual([csg.grid, csg.count, at(csg, 'A1'), at(csg, 'V18')], [18, 324, [0, 0], [17, 17]]);
  // (partDef makes it from its type, once)
  assert.equal(partDef('chip:xc3s250e-cp132'), partDef('chip:xc3s250e-cp132'));
  assert.deepEqual(partEntry(partDef('chip:xc3s250e-cp132')).pins.slice(0, 2).map((q) => [q.n, q.name, q.dir]), [[1, 'A1', 'nc'], [2, 'A2', 'nc']]);
  assert.equal(partInfo('chip:xc3s250e-cp132').about, 'The XILINX XC3S250E in its CP132 package (its ball grid seen from above): a device with no board on its bench; Try it runs its top on it, its pins those its constraints place, wired to the circuit around it.');
});

test('a single device project with a device and no board: its bench its chip, checked with no warning; a board\'s project its board', () => {
  const pj = { ...newProjectJson('d', { device: PQ208 }), board: null };
  const b = missingBench(pj, []);
  assert.deepEqual(JSON.parse(b.text).parts, [{ id: 'U1', type: 'chip:xc3s250e-pq208', x: 0, y: 0, label: 'fpga' }]);
  assert.deepEqual(checkCircuit(normalizeCircuit(JSON.parse(b.text)), undefined, { path: b.path }), []);
  assert.equal(fpgaBenchPart('basys2', PQ208).type, 'fpga-basys2');
  assert.equal(fpgaBenchPart(null, { ...PQ208, package: 'zz9' }), null);   // (a package not known: none)
  // (as a board: on the bench alone; no mode refuses it there, #6906, the bench deciding what the project is)
  assert.equal(partRefusal('chip:xc3s250e-pq208'), null);
  assert.equal(partRefusal('fpga-basys2', JSON.parse(b.text), 'bench.circ.json'), null);
  assert.match(partRefusal('chip:xc3s250e-pq208', null, 'fpga/src/x.circ.json'), /^XC3S250E PQ208: only the project's bench/);
  // (Change Mode: off the bench going down to Circuit; placed on it going up with a device and no board)
  const up = JSON.parse(benchWithBoard(missingBench(newProjectJson('c', { start: 'circuit' }), []).text, null, PQ208)).parts.map((p) => [p.id, p.type]);
  assert.deepEqual(up.at(-1), ['U1', 'chip:xc3s250e-pq208']);
});

test('the MCP: circuit_parts gives a chip by its type; a project with no board, its bench\'s chip checked with no warning', async () => {
  const one = await call('circuit_parts', { type: 'chip:xc3s250e-vq100' });
  assert.equal(one.isError, false, one.text);
  assert.match(one.text, /^chip:xc3s250e-vq100: XC3S250E VQ100; pins 1 P1 nc, 2 P2 nc, /);
  assert.match(one.text, /^The XILINX XC3S250E in its VQ100 package \(its pins on its four sides\): a device with no board on its bench; Try it runs its top on it, its pins those its constraints place, wired to the circuit around it\.$/m);
  await P.createProject({ name: 'NoBoard', device: PQ208, board: null });
  assert.deepEqual(JSON.parse(await P.readFile('NoBoard', 'bench.circ.json')).parts.map((p) => p.type), ['chip:xc3s250e-pq208']);
  const c = await call('check_drawing', { project: 'NoBoard', file: 'bench.circ.json' });
  assert.equal(c.isError, false, c.text);
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
});

test('#6898 New Project from an example with no board: its bench the chip and the parts its top needs, wired, checked clean; its top active high; the MCP\'s board none the same', async () => {
  await P.createProject({ name: 'ChipBlinky', template: 'blinky-fpga', board: null });
  const bench = JSON.parse(await P.readFile('ChipBlinky', 'bench.circ.json'));
  const kinds = {};
  for (const p of bench.parts) kinds[p.type] = (kinds[p.type] ?? 0) + 1;
  assert.deepEqual(kinds, { 'chip:xc3s250e-cp132': 1, supply: 2, clock: 1, 'logic-switch': 4, button: 2, 'pull-down': 2, led: 8, 'seg7-ca': 4 });
  assert.equal(bench.wires.length, 63);
  assert.match(await P.readFile('ChipBlinky', 'xc3s250e/src/top.vhd'), /BTN_LOW : boolean := false;[\s\S]*SW_LOW  : boolean := false;[\s\S]*AN_LOW  : boolean := false \);/);
  const c = await call('check_drawing', { project: 'ChipBlinky', file: 'bench.circ.json' });
  assert.deepEqual([c.isError, c.data.errors, c.data.warnings], [false, [], []]);
  // (a board's: its board alone, as before)
  await P.createProject({ name: 'BoardBlinky', template: 'blinky-fpga' });
  assert.deepEqual(JSON.parse(await P.readFile('BoardBlinky', 'bench.circ.json')).parts.map((p) => p.type), ['fpga-basys2']);
  // the MCP: board none, the example's device (its chip named by its device's folder, #7013)
  const r = await call('new_project_from_example', { name: 'ChipGates', example: 'gates-fpga', board: 'none' });
  assert.equal(r.isError, false, r.text);
  assert.match(r.text, /^Project 'ChipGates' made from the example gates-fpga: top gates, no board \(xc3s250ecp132-4\)\. Its bench bench\.circ\.json: the XC3S250E CP132 and around it 6 part\(s\) on its ports, as a board would give them\./);
  assert.deepEqual(JSON.parse(await P.readFile('ChipGates', 'bench.circ.json')).parts.map((p) => [p.type, p.label ?? null]),
    [['chip:xc3s250e-cp132', 'xc3s250e'], ...[0, 1, 2, 3].map((i) => ['logic-switch', `sw[${i}]`]), ['supply', null], ['led', 'led[0]'], ['led', 'led[1]']]);
  const v = await call('new_project_from_example', { name: 'ChipGates2', example: 'gates-fpga', board: 'none', variant: '250' });
  assert.deepEqual([v.isError, v.text], [true, 'new_project_from_example: board none: no board, so no variant']);
});

// #8049 (Pedro: "Make the default pin assignment on packages Silinx knows"): an example with no board on another package
// whose pins Silinx knows (the XC6SLX9 TQG144's, its device description's): its pins chosen among the package's free I/O
// pins, written to its constraints (the device's format), its bench wired, said; from the MCP (board none, part, package,
// speed) as from the server; its arguments checked
test('#8049 an example with no board on a package Silinx knows: its pins chosen, written, wired, said', async () => {
  const r = await call('new_project_from_example', { name: 'ChipGatesTq', example: 'gates-fpga', board: 'none', part: 'xc6slx9', package: 'tqg144', speed: '-2' });
  assert.equal(r.isError, false, r.text);
  assert.match(r.text, /^Project 'ChipGatesTq' made from the example gates-fpga: top gates, no board \(xc6slx9tqg144-2\)\. Its bench bench\.circ\.json: the XC6SLX9 TQG144 and around it 6 part\(s\) on its ports, as a board would give them; its pins chosen by Silinx among the XC6SLX9 TQG144's free I\/O pins \(the example's are its own board's device's\), written to its constraints: change them in I\/O Pin Planning\./);
  const pj = await P.readProject('ChipGatesTq');
  assert.deepEqual(pj.device, { family: 'spartan6', part: 'xc6slx9', package: 'tqg144', speed: '-2' });
  const ucf = await P.readFile('ChipGatesTq', pj.constraints);
  assert.deepEqual([...ucf.matchAll(/^NET "([^"]+)"\s+LOC = "([^"]+)"/gm)].map((m) => `${m[1]}=${m[2]}`), ['led<0>=P7', 'led<1>=P8', 'sw<0>=P1', 'sw<1>=P2', 'sw<2>=P5', 'sw<3>=P6']);
  const c = await call('check_drawing', { project: 'ChipGatesTq', file: 'bench.circ.json' });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  // (check_constraints: every pin the package's, none twice)
  const k = await call('check_constraints', { project: 'ChipGatesTq' });
  assert.equal(k.isError, false, k.text);
  // (its speed by default a plain grade; the arguments checked)
  assert.equal((await call('new_project_from_example', { name: 'ChipGatesTq2', example: 'gates-fpga', board: 'none', part: 'xc6slx9', package: 'tqg144' })).isError, false);
  assert.equal((await P.readProject('ChipGatesTq2')).device.speed, '-2');
  for (const [args, text] of [
    [{ board: 'basys2', part: 'xc6slx9' }, 'new_project_from_example: part, package and speed: with board none (a board\'s device is its own)'],
    [{ board: 'none', part: 'xc9zz' }, 'new_project_from_example: part: unknown device \'xc9zz\' (list_devices)'],
    [{ board: 'none', part: 'xc6slx9', package: 'fg320' }, 'new_project_from_example: package: the xc6slx9 has no package \'fg320\': cpg196, tqg144, csg225, ftg256, csg324'],
    [{ board: 'none', part: 'xc6slx9', package: 'tqg144', speed: '-7' }, 'new_project_from_example: speed: the xc6slx9 has no speed grade \'-7\': -1L, -2, -3, -3N'],
  ]) assert.deepEqual(await call('new_project_from_example', { name: 'ChipBad', example: 'gates-fpga', ...args }).then((x) => [x.isError, x.text]), [true, text]);
});

test('#6898 an example with no board on another package: its parts placed, not wired (their pins not the package\'s), each said', async () => {
  await P.createProject({ name: 'ChipGatesPq', template: 'gates-fpga', board: null, device: FF676 });
  const bench = JSON.parse(await P.readFile('ChipGatesPq', 'bench.circ.json'));
  assert.equal(bench.parts[0].type, 'chip:xc4vlx15-ff676');
  assert.deepEqual(bench.wires.map((w) => w.color), ['black', 'black']);
  assert.equal((await import('../core/chip-bench.js')).chipBenchLine(bench), 'its bench bench.circ.json: the XC4VLX15 FF676 and around it 6 part(s) on its ports, as a board would give them; not wired, its constraints placing them on no pin of the XC4VLX15 FF676 (an example\'s pins are its own board\'s device\'s): sw[0], sw[1], sw[2], sw[3], led[0], led[1]; place them in I/O Pin Planning, then wire them to the chip\'s pins');
  // (Check Circuit: the switches joining nothing; the LEDs on GND)
  const c = await call('check_drawing', { project: 'ChipGatesPq', file: 'bench.circ.json' });
  assert.deepEqual([c.data.errors, c.data.warnings.map((w) => w.message)], [[], [1, 2, 3, 4].map((i) => `S${i} (Logic switch) joins nothing`)]);
});

test('#6901 every device\'s package has its chip: the Spartan-7\'s, the Zynq\'s, the Virtex\'s, the large 7-series\', ECP5 TQFP144, GateMate, iCE40 SWG16TR, Intel\'s by its size', () => {
  // (every pair of the device database: its chip, its pins' count its name's number, but Intel's sized ones and those
  // whose balls Silinx knows, #8123, #8153, #8159: their own, their places with no ball by row, A1,6 G1-26; a QN84's pads)
  const absentCount = (t) => t.split(' ').filter(Boolean).flatMap((w) => w.replace(/^[A-Z]+/, '').split(',')).reduce((n, c) => { const [a, b = a] = c.split('-').map(Number); return n + b - a + 1; }, 0);
  const SIZED = { f17: 256, f23: 484, f29: 780, f31: 896, u23: 672 }, none = [];
  for (const p of PARTS) {
    for (const pkg of Object.keys(p.packages || {})) {
      const d = partDef(chipType(p.part, pkg)), own = PACKAGE_BALLS[`${p.part}-${pkg}`] ?? PACKAGE_BALLS_PINOUTS[`${p.part}-${pkg}`];
      if (!d) { none.push(`${p.part} ${pkg}`); continue; }
      assert.equal(d.pins.length, own?.pads ? own.pads.split(' ').reduce((a, n) => a + Number(n), 0) : own ? own.grid * (own.rows ?? own.grid) - absentCount(own.absent) : SIZED[pkg] ?? Number(/(\d+)[a-z]*$/.exec(pkg)[1]), `${p.part} ${pkg}`);
      assert.equal(new Set(d.pins.map((q) => q.name)).size, d.pins.length, `${p.part} ${pkg}: its pins' names`);
    }
  }
  assert.deepEqual(none, []);
  // (their forms and grids: a full grid where the count is a square; Intel's F17 16 by 16; the U23 its own)
  const g = (part, pkg) => { const d = partDef(chipType(part, pkg)); return [d.form, d.grid ?? null, d.count]; };
  assert.deepEqual(g('xc7s6', 'cpga196'), ['bga', 14, 196]);
  assert.deepEqual(g('xc7s25', 'csga225'), ['bga', 15, 225]);
  assert.deepEqual(g('xc7s50', 'fgga484'), ['bga', 22, 484]);
  assert.deepEqual(g('xc7z020', 'clg400'), ['bga', 20, 400]);
  assert.deepEqual(g('xc7a200t', 'ffg1156'), ['bga', 34, 1156]);
  assert.deepEqual(g('lfe5u-25f', 'tqfp144'), ['qfp', null, 144]);
  assert.deepEqual(g('ccgm1a1', 'fbga324'), ['bga', 18, 324]);
  assert.deepEqual(g('ice40lp1k', 'swg16tr'), ['bga', 4, 16]);
  assert.deepEqual(g('ep4ce22', 'f17'), ['bga', 16, 256]);
  assert.deepEqual(g('5cseba6', 'u23'), ['bga', 28, 672]);   // (by Intel's pin-out file, #8159: 28 by 28, its centre's ring and corners empty)
  assert.deepEqual([at(partDef(chipType('5cseba6', 'u23')), 'PIN_A1'), at(partDef(chipType('5cseba6', 'u23')), 'PIN_A2')], [null, [1, 0]]);
  assert.deepEqual([partDef('chip:xc7s6-cpga196').title, partDef('chip:ice40lp1k-swg16tr').title, partDef('chip:ep4ce22-f17').maker], ['XC7S6 CPGA196', 'ICE40LP1K SWG16TR', 'INTEL']);
  // (still none: a name with no count, one not a package's)
  assert.deepEqual([packageForm('xyz'), packageForm('zz9'), packageForm('tq146')], [null, null, null]);
});

test('#6974 a part type that names no package: too long a name, too many pins or none, no chip; read in linear time', () => {
  for (const pkg of ['fg99999', 'fg4097', 'tq0', `a${'0'.repeat(24)}`, `fg${'9'.repeat(30)}`]) {
    assert.equal(packageForm(pkg), null, pkg);
    assert.equal(partDef(chipType('xc3s250e', pkg)), null, pkg);
  }
  assert.deepEqual(packageForm('fg4096'), { form: 'bga', count: 4096 });
  // (a name of a million characters, digits but its last: read at once, not in a time its square)
  const t = Date.now();
  for (const s of [`a${'0'.repeat(1e6)}!`, `chip:xc-a${'0'.repeat(1e6)}`]) (s.startsWith('chip:') ? partDef(s) : packageForm(s));
  assert.ok(Date.now() - t < 1000, `${Date.now() - t} ms`);
});

test('#6876 an Intel device with no board: its chip by the package its part names (5CEBA4F23C7: F23, an FBGA-484, 22 by 22), its balls named as Quartus names them', async () => {
  const d = partDef(chipType('5ceba4', 'f23'));
  assert.deepEqual([d.form, d.grid, d.count, d.maker, d.title, d.packageName], ['bga', 22, 484, 'INTEL', '5CEBA4 F23', 'FBGA-484']);
  // (its balls PIN_A1… as a QSF's PIN_A8, rows lettered without I, O, Q, S, X, Z: the DE0-CV's own pins on its grid)
  assert.deepEqual([d.pins[0].name, d.pins[21].name, d.pins[22].name, d.pins.at(-1).name], ['PIN_A1', 'PIN_A22', 'PIN_B1', 'PIN_AB22']);
  assert.deepEqual([at(d, 'PIN_A8'), at(d, 'PIN_U21'), at(d, 'A8')], [[7, 0], [20, 16], null]);
  const de0cv = (await import('../core/boards.js')).BOARDS.find((b) => b.id === 'de0-cv'), balls = de0cv.resources.flatMap((r) => r.pins);
  assert.ok(balls.length > 50);
  for (const pin of balls) assert.ok(at(d, pin), `the DE0-CV's ${pin} a ball of the F23`);
  // (the MAX 10's F484 the same grid, an F17 16 by 16; a Xilinx BGA's balls still A1…)
  assert.deepEqual([partDef(chipType('10m50da', 'f484')).packageName, partDef(chipType('10m50da', 'f484')).grid, partDef(chipType('ep4ce22', 'f17')).packageName], ['FBGA-484', 22, 'FBGA-256']);
  assert.equal(partDef(chipType('xc3s250e', 'cp132')).pins[0].name, 'A1');
  assert.equal(partDef(chipType('xc3s250e', 'cp132')).packageName, undefined);
  // (Part info: its package's kind; a Xilinx one's as it was)
  assert.equal(partInfo('chip:5ceba4-f23').about, 'The INTEL 5CEBA4 in its F23 package (FBGA-484, its ball grid seen from above): a device with no board on its bench; Try it runs its top on it, its pins those its constraints place, wired to the circuit around it.');
  assert.equal(partInfo('chip:xc3s250e-cp132').about, 'The XILINX XC3S250E in its CP132 package (its ball grid seen from above): a device with no board on its bench; Try it runs its top on it, its pins those its constraints place, wired to the circuit around it.');
  // (a project with the device and no board: its bench its chip)
  assert.equal(fpgaBenchPart(null, { family: 'cyclone5', part: '5ceba4', package: 'f23', speed: 'c7' })?.type, 'chip:5ceba4-f23');
});

// #8123 (and #8077): the XC7A35T CPG236 was drawn as a 16 by 16 grid of 236 balls, rows A–R, its Basys 3's clock ball W5
// not among them; a package whose balls Silinx knows (Xilinx's package files, core/package-balls.js) is drawn with its
// own: the CPG236 a 19 by 19 grid, rows A–W, depopulated, its 238 balls
test('#8123 a 7-series package drawn with its own balls: the CPG236 19 by 19, rows A–W, depopulated, W5 drawn; every 7-series and Zynq package known', () => {
  const d = chipPart('xc7a35t', 'cpg236');
  assert.deepEqual([d.form, d.grid, d.count, d.size], ['bga', 19, 238, { x0: -1, y0: -1, x1: 19, y1: 19 }]);
  assert.deepEqual([at(d, 'A1'), at(d, 'W5'), at(d, 'W19'), at(d, 'U12')], [[0, 0], [4, 18], [18, 18], [11, 16]]);
  assert.deepEqual([at(d, 'D4'), at(d, 'E5'), at(d, 'Y1'), at(d, 'H8')], [null, null, null, [7, 7]]);   // (its depopulated places, its centre's balls; no row Y)
  // (the Basys 3's and the Cmod A7's balls all drawn)
  const balls = new Set(d.pins.map((q) => q.name));
  for (const b of ['W5', 'U16', 'V17', 'U2', 'W7', 'L17', 'A18', 'B18', 'J1']) assert.ok(balls.has(b), b);
  // (the 7-series and Zynq packages its count draws not right only, #8159: the CPG236's, the CLG485 and SBG485 485 by their
  // names, their 484 balls a full 22 by 22; the others by their count, a CSG324 18 by 18, an FFG1156 34 by 34)
  assert.deepEqual(Object.keys(PACKAGE_BALLS).filter((k) => /^xc7/.test(k)).sort(), ['xc7a15t-cpg236', 'xc7a35t-cpg236', 'xc7z012s-clg485', 'xc7z015-clg485', 'xc7z030-sbg485']);
  assert.deepEqual([chipPart('xc7a100t', 'csg324').grid, chipPart('xc7a100t', 'csg324').count, chipPart('xc7a200t', 'ffg1156').grid], [18, 324, 34]);
  assert.deepEqual([chipPart('xc7z015', 'clg485').grid, chipPart('xc7z015', 'clg485').count], [22, 484]);
  // (another family's still by its count)
  assert.deepEqual([chipPart('xc3s250e', 'cp132').grid, chipPart('xc3s250e', 'cp132').count], [14, 132]);
});

test('#8123 a 7-series package file read: its balls, its HR / HP I/O pins (not a Zynq\'s PS_MIO), its clock-capable pins MRCC P first; its grid', () => {
  const head = 'Device/Package xc7z010clg400 10/25/2013\n\nPin  Pin Name  Memory Byte Group  Bank  VCCAUX Group  Super Logic Region  I/O Type  No-Connect\n';
  const rows = [['A1', 'GND', 'NA', 'NA', 'NA', 'NA', 'NA', 'NA'], ['B2', 'IO_L1N_T0_34', '0', '34', 'NA', 'NA', 'HR', 'NA'],
    ['A2', 'IO_L12N_T1_MRCC_34', '1', '34', 'NA', 'NA', 'HR', 'NA'], ['B1', 'IO_L12P_T1_MRCC_34', '1', '34', 'NA', 'NA', 'HR', 'NA'],
    ['C1', 'IO_L11P_T1_SRCC_35', '1', '35', 'NA', 'NA', 'HP', 'NA'], ['C2', 'PS_MIO0_500', 'NA', '500', 'NA', 'NA', 'MIO', 'NA'],
    ['C3', 'DONE_0', 'NA', '0', 'NA', 'NA', 'CONFIG', 'NA']];
  const r = readPackageFile(head + rows.map((x) => x.join('  ')).join('\n') + '\n\nTotal Number of Pins, 7\n');
  assert.deepEqual(r, { balls: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'C3'], io: ['A2', 'B1', 'B2', 'C1'], clock: ['B1', 'A2', 'C1'] });
  assert.deepEqual(ballGrid(r.balls), { grid: 3, absent: ['A3', 'B3'] });
  // (its rows not as many as its columns: a UWG30's 6 by 5, #8159; a row no JEDEC one refused)
  assert.deepEqual(ballGrid(['A1', 'A2', 'B1', 'B2', 'C2']), { grid: 2, rows: 3, absent: ['C1'] });
  assert.throws(() => ballGrid(['A1', 'I2']), /I2: no JEDEC row I/);
  assert.deepEqual(readPackageFile(''), { balls: [], io: [], clock: [] });
});

// #8212: a Virtex package was drawn by its count, a 20 by 20 grid with its corners empty for the SF363, whose centre (H8 to
// N13) has no ball and whose corners but A1 have; the FF323 with V18, an I/O ball, missing; now with its own balls,
// Xilinx's package files'
test('#8212 a Virtex package drawn with its own balls: the SF363\'s empty centre, the FF323\'s 324 balls; the packages its count draws right by it', () => {
  const d = chipPart('xc4vlx15', 'sf363');
  assert.deepEqual([d.form, d.grid, d.count], ['bga', 20, 363]);
  assert.deepEqual([at(d, 'A1'), at(d, 'A20'), at(d, 'Y1'), at(d, 'Y20'), at(d, 'H8'), at(d, 'N13'), at(d, 'G7'), at(d, 'P14')], [null, [19, 0], [0, 19], [19, 19], null, null, [6, 6], [13, 13]]);
  const t = chipPart('xc5vlx20t', 'ff323');
  assert.deepEqual([t.grid, t.count, at(t, 'V18'), at(t, 'A1')], [18, 324, [17, 17], [0, 0]]);
  // (the Virtex packages its count draws not right; the FF324, FF484, FF676 and FF784 full grids by their count)
  assert.deepEqual(Object.keys(PACKAGE_BALLS).filter((k) => /^xc[456]v/.test(k)).sort(), ['xc4vfx12-ff668', 'xc4vfx12-sf363', 'xc4vlx15-ff668', 'xc4vlx15-sf363', 'xc4vlx25-ff668',
    'xc4vlx25-sf363', 'xc4vsx25-ff668', 'xc5vfx30t-ff665', 'xc5vlx20t-ff323', 'xc5vlx30t-ff323', 'xc5vlx30t-ff665', 'xc5vlx50-ff1153', 'xc5vlx50t-ff1136', 'xc5vlx50t-ff665']);
  assert.deepEqual(PACKAGE_BALLS['xc4vlx25-ff668'], { grid: 26, absent: 'A1,26 J9,18 V9,18 AF1,26' });
  assert.deepEqual([chipPart('xc5vlx30', 'ff324').grid, chipPart('xc5vlx30', 'ff324').count, chipPart('xc6vlx75t', 'ff784').grid], [18, 324, 28]);
});

test('#8212 a Virtex package file read: a Virtex-4\'s (its pads\' and slices\' places first), a Virtex-5\'s and -6\'s; its I/O pins, its global clocks GC P first', () => {
  const v4 = ['Device/Package 4vlx15sf363        Generated Fri Jun 10 17:49:06 2005 ', '',
    'Package\t\tSlice X/Y   IO X/Y              Package Bank    I/O', 'Pad Name                                        Name', '-------',
    'CCLK_0\t\t-           CCLK_0\t\tE11\t-\tCCLK_0', 'NOPAD\t\t-           NC\t\t\tW15\t-\tNC',
    'PAD129\t\tX23Y111     IOB_X1Y111\t\tB12\t3\tIO_L1P_GC_CC_LC_3', 'PAD130\t\tX23Y110     IOB_X1Y110\t\tA11\t3\tIO_L1N_GC_CC_LC_3',
    'PAD145\t\tX23Y95      IOB_X1Y95\t\tF15\t1\tIO_L1P_D31_LC_1', 'GND\t\t-           GND\t\t\tA2\t-\tGND'].join('\n');
  assert.deepEqual(readVirtexFile(v4), { balls: ['A2', 'A11', 'B12', 'E11', 'F15', 'W15'], io: ['A11', 'B12', 'F15'], clock: ['B12', 'A11'] });
  const v5 = ['Device/Package 5vlx30ff324 Fri Jun  2 16:05:41 2006 ', '\t\t ', 'L10\t0\tDXP_0 ', 'A8\t3\tIO_L0P_CC_GC_3 ', 'A9\t3\tIO_L0N_CC_GC_3 ',
    'G13\t1\tIO_L8P_CC_A3_D19_1 ', 'U5\tNOPAD/UNCONNECTED\t ', 'C4\t13\tIO_L2N_GC_VRP_13 ', 'K3\tNA\tMGTAVCC_114 ', '\t\t ', 'Total Number of Pins generated, 7'].join('\n');
  assert.deepEqual(readVirtexFile(v5), { balls: ['A8', 'A9', 'C4', 'G13', 'K3', 'L10', 'U5'], io: ['A8', 'A9', 'C4', 'G13'], clock: ['A8', 'A9', 'C4'] });
  assert.deepEqual(readVirtexFile(''), { balls: [], io: [], clock: [] });
});

// #8124: the GateMate's FBGA324 drawn by its balls' grid names (A1…), its pins named by function (IO_SB_A8) by its tools and
// constraints: its I/O balls now named so, each where the package has it (Cologne Chip's pin lists), the others by their ball
test('#8124 the GateMate\'s FBGA324: its I/O balls named by function where the package has them, its others by their ball', () => {
  for (const part of ['ccgm1a1', 'ccgm1a2']) {
    const d = chipPart(part, 'fbga324');
    assert.deepEqual([d.form, d.grid, d.count], ['bga', 18, 324]);
    // (the evaluation board's clock, IO_SB_A8, at N14; IO_EB_B1 at F15; a ground ball, A1, by its ball)
    assert.deepEqual([at(d, 'IO_SB_A8'), at(d, 'IO_EB_B1'), at(d, 'A1'), at(d, 'N14'), at(d, 'IO_WA_B8')], [[13, 12], [14, 5], [0, 0], null, [3, 12]]);
    assert.equal(d.pins.filter((q) => /^IO_/.test(q.name)).length, 162);
    assert.equal(new Set(d.pins.map((q) => q.name)).size, 324);
  }
});

// #8153: the ECP5's BGAs were drawn by their ball count, some of their I/O balls missing (a CSFBGA285's A17, a CABGA381's
// Y2, the ULX3S's); each now drawn with its own balls, by Lattice's pinout files
test('#8153 an ECP5 BGA drawn with its own balls: the CSFBGA285 18 by 18, the CABGA381\'s Y2, the CABGA554\'s rows G and Y empty; every I/O pin a ball', () => {
  const d = chipPart('lfe5u-85f', 'csfbga285');
  assert.deepEqual([d.form, d.grid, d.count, d.size], ['bga', 18, 285, { x0: -1, y0: -1, x1: 18, y1: 18 }]);
  assert.deepEqual([at(d, 'A17'), at(d, 'B18'), at(d, 'A1'), at(d, 'A5')], [[16, 0], [17, 1], null, null]);
  const b381 = chipPart('lfe5u-25f', 'cabga381');
  assert.deepEqual([b381.grid, b381.count, at(b381, 'Y2'), at(b381, 'A1'), at(b381, 'R6')], [20, 381, [1, 19], null, null]);
  const b554 = chipPart('lfe5um5g-45f', 'cabga554');
  assert.deepEqual([b554.grid, b554.count, at(b554, 'G1'), at(b554, 'Y1'), at(b554, 'AF2'), at(b554, 'A25')], [26, 554, null, null, [1, 25], [24, 0]]);
  assert.deepEqual([chipPart('lfe5u-85f', 'cabga756').grid, chipPart('lfe5u-85f', 'cabga756').count], [32, 756]);
  assert.deepEqual([chipPart('lfe5u-12f', 'cabga256').grid, chipPart('lfe5u-12f', 'cabga256').count], [16, 256]);
  // (every ECP5 BGA of the device database known but the CABGA256, a full 16 by 16 its count draws right (#8159); each I/O
  // pin of Trellis's a ball drawn; the TQFP144 still a QFP)
  const bga = PARTS.filter((p) => p.family === 'ecp5').flatMap((p) => Object.keys(p.packages).filter((k) => k !== 'tqfp144').map((k) => `${p.part}-${k}`));
  assert.deepEqual(Object.keys(PACKAGE_BALLS_PINOUTS).filter((k) => /^lfe5/.test(k)).sort(), bga.filter((k) => !/cabga256$/.test(k)).sort());
  for (const k of bga) {
    const [part, pkg] = [k.slice(0, k.lastIndexOf('-')), k.slice(k.lastIndexOf('-') + 1)], names = new Set(chipPart(part, pkg).pins.map((q) => q.name));
    const lost = (PACKAGE_IO_ECP5[k]?.io.split(' ') ?? []).filter((x) => !names.has(x));
    assert.deepEqual(lost, [], k);
  }
  assert.equal(chipPart('lfe5u-25f', 'tqfp144').form, 'qfp');
});

test('#8153 a Lattice pinout file read: each package\'s balls, every pad\'s, its "-" none; a ball listed twice refused', () => {
  const text = '# Pin Out For ECP5U-25,,,\n,,,\nPAD,Pin/Ball Function,Bank,Dual Function,Differential,High Speed,DQS,CABGA381,CSFBGA285\r\n'
    + '1,PL2A,7,-,True_OF_PL2B,TRUE,LDQ8,A4,C12\r\n3,VSSIO7,-,-,-,-,-,-,-\r\n0,GND,-,-,-,-,-,A1,A1\r\n0,NC,-,-,-,-,-,-,B2\r\n';
  assert.deepEqual(readPinout(text), { cabga381: ['A4', 'A1'], csfbga285: ['C12', 'A1', 'B2'] });
  assert.throws(() => readPinout(text + '9,PL9A,7,-,-,-,-,A4,-\n'), /cabga381: a ball listed twice/);
  assert.throws(() => readPinout('# nothing'), /no PAD header/);
});

test('#8153 the places with no ball written short: a row\'s columns together, its runs as ranges; the packages with the same balls listed once', () => {
  assert.equal(absentText(['A1', 'A6', 'A7', 'A12', 'G1', 'G2', 'G3', 'G4', 'AA5', 'AA6', 'AA9']), 'A1,6,7,12 G1-4 AA5,6,9');
  assert.equal(absentText([]), '');
  const t = ballsTable({ 'x-p1': { grid: 3, absent: ['A1', 'A2', 'A3'] }, 'y-p1': { grid: 3, absent: ['A1', 'A2', 'A3'] }, 'x-p2': { grid: 2, absent: [] } });
  assert.equal(t, "Object.fromEntries([\n  ['x-p1 y-p1', { grid: 3, absent: 'A1-3' }],\n  ['x-p2', { grid: 2, absent: '' }],\n].flatMap(([ks, balls]) => ks.split(' ').map((k) => [k, balls])))");
  // (read back as one place by one: the CPG236's centre, K9-11 among its ring)
  const d = chipPart('xc7a35t', 'cpg236');
  assert.deepEqual([at(d, 'K8'), at(d, 'K9'), at(d, 'K11'), at(d, 'K12'), at(d, 'G7')], [[7, 9], null, null, [11, 9], [6, 6]]);
});

// #8159: an iCE40's QN84 drawn as pins 1–84 where its pads are A1–A48 and B1–B36 (two rows), a CB132 by its count without
// 23 to 25 of its I/O balls, a UWG30 5 by 6 where it is 6 rows of 5; a Cyclone V SE's U23 26 by 26 where it is 28 by 28:
// each now drawn as Lattice's and Intel's pinout files give it, every I/O pin Silinx knows of it drawn
test('#8159 the iCE40\'s QN84 two rows of pads, its CB132 and UWG30 their own balls, the U23 28 by 28; every I/O pin drawn', () => {
  const q = chipPart('ice40lp1k', 'qn84');
  assert.deepEqual([q.form, q.count, q.size], ['qfp', 84, { x0: 0, y0: 0, x1: 13, y1: 13 }]);
  // (its outer row round its four sides, A1 at its left side's top, A48 at its top's left; its inner row a step inside,
  // B1 beside A1, B36 at its top's left; the inner pads no side, their signals under them)
  assert.deepEqual([at(q, 'A1'), at(q, 'A12'), at(q, 'A13'), at(q, 'A48'), at(q, 'B1'), at(q, 'B9'), at(q, 'B10'), at(q, 'B36'), at(q, '1')],
    [[0, 1], [0, 12], [1, 13], [1, 0], [1, 2], [1, 10], [2, 12], [3, 1], null]);
  assert.deepEqual([q.pins.find((x) => x.name === 'A1').side, q.pins.find((x) => x.name === 'B1').side], ['left', undefined]);
  assert.equal(new Set(q.pins.map((x) => `${x.dx},${x.dy}`)).size, 84);
  const u = chipPart('ice40up5k', 'uwg30');
  assert.deepEqual([u.grid, u.rows, u.count, u.size, at(u, 'F5'), at(u, 'A6')], [5, 6, 30, { x0: -1, y0: -1, x1: 5, y1: 6 }, [4, 5], null]);
  const c = chipPart('ice40hx1k', 'cb132');
  assert.deepEqual([c.grid, c.count, at(c, 'B2'), at(c, 'P14'), at(c, 'C3')], [14, 132, null, [13, 13], [2, 2]]);
  const v = chipPart('5cseba6', 'u23');
  assert.deepEqual([v.grid, v.count, at(v, 'PIN_AH28'), at(v, 'PIN_AH27'), at(v, 'PIN_F9')], [28, 672, null, [26, 27], null]);
  // (every iCE40's and Intel package's I/O pins among its chip's pins)
  for (const [k, io] of [...Object.entries(PACKAGE_IO_ICE40), ...Object.entries(PACKAGE_IO_INTEL)]) {
    const i = k.lastIndexOf('-'), names = new Set(chipPart(k.slice(0, i), k.slice(i + 1)).pins.map((x) => x.name));
    assert.deepEqual([...io.io.split(' '), ...(io.input ?? '').split(' ')].filter((x) => x && !names.has(x)), [], k);
  }
});

test('#8159 an iCE40 pinout sheet read: each package\'s balls by its column\'s name; a QFN\'s two rows of pads', () => {
  const rows = [['iCE40 Pinout LP1K'], ['Ball Function', 'Pin Type', 'Bank', '(SWG16)\n16-Ball WLCSP', '(QN84)\n84-Pin QFN', 'UWG30'],
    ['IOL_1A', 'DPIO', '3', '-', 'A1', 'E5'], ['IOL_1B', 'DPIO', '3', 'B3', 'B1', '-'], ['GND', 'GND', '-', 'A1', 'A2', 'F1']];
  assert.deepEqual(readIce40Pinout(rows), { swg16: ['B3', 'A1'], qn84: ['A1', 'B1', 'A2'], uwg30: ['E5', 'F1'] });
  assert.throws(() => readIce40Pinout([['x']]), /no Bank header/);
  const pads = [...Array.from({ length: 8 }, (_, i) => `A${i + 1}`), ...Array.from({ length: 4 }, (_, i) => `B${i + 1}`)];
  assert.deepEqual([padRows(pads), padRows(pads.slice(1)), padRows(['1', '2', '3', '4'])], [[8, 4], null, null]);
});
