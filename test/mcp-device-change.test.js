// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP's change_device (#7604, server/mcp-device-change.js, core/device-change.js), as the interface's Change…: a
// multi-device project's FPGA (uart-fpga-pico's Basys2) another board, its interface, cable and constraints following
// (the Basys 3: the same connector, its constraints XDC; the ULX3S: no Pmod, its interface and cable removed, a warning);
// a single device's (gates-fpga's Basys2 a Nexys2): its board, device and folder as Design Properties sets them, its
// constraints the example's own Nexys2 target's pins (scripts/example-project.mjs exampleUcf, the independent reference),
// Check Syntax and Check Constraints with no warnings; a version kept first; the refusals.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { exampleUcf } from './examples-lib.mjs';
import { readPins } from '../core/constraints-format.js';
import { BOARD_PARTS } from '../core/circuit-boards.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-device-change-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const bench = async (name) => JSON.parse(await P.readFile(name, 'bench.circ.json'));
const locOf = (board, pin) => BOARD_PARTS.find((d) => d.board === board).pins.find((q) => q.name === pin).loc.toUpperCase();
const locs = (device, text) => Object.fromEntries(Object.entries(readPins(device, text).assignments).map(([k, v]) => [k, v.loc]));

test('#7604 change_device: a multi-device project\'s FPGA on another board, its interface, cable and constraints following; a version kept first', async () => {
  await ok('new_project_from_example', { example: 'uart-fpga-pico', name: 'Md' });
  const r = await ok('change_device', { project: 'Md', device: 'fpga', board: 'basys3' });
  assert.equal(r.text, ['fpga: its Digilent Basys2 the Digilent Basys 3 now, where it was',
    'fpga: fpga/uart.xdc written for the Digilent Basys 3: 23 I/O(s) on the pins of the same names, 1 by Auto-assign from Board',
    'fpga: fpga/uart.ucf kept, no longer its constraints file',
    "fpga/uart.vhd: CLK_HZ = 100_000_000, the Digilent Basys 3's clock and inputs (the defaults of its generics)."].join('\n'));   // (#9804)
  const { untrusted, ...data } = r.data;
  assert.ok(untrusted, 'the project\'s own text marked');
  assert.deepEqual(data, { project: 'Md', device: 'fpga', board: 'basys3', constraints: 'fpga/uart.xdc', warnings: [] });
  const m = await bench('Md'), f = m.parts.find((p) => p.label === 'fpga');
  assert.equal(f.type, 'fpga-basys3');
  assert.equal(f.variant, undefined);
  assert.equal(f.constraints, 'fpga/uart.xdc');
  assert.deepEqual(m.cables, [{ id: 'serial', a: 'pico.UART0', b: 'fpga.uart' }]);
  const pins = locs({ family: 'artix7', part: 'xc7a35t', package: 'cpg236', speed: '-1' }, await P.readFile('Md', 'fpga/uart.xdc'));
  assert.equal(pins.tx, locOf('basys3', 'JA2'));
  assert.equal(pins.rx, locOf('basys3', 'JA3'));
  // (its bench checked: no warning of its interface's pins)
  const c = await ok('check_drawing', { project: 'Md', file: 'bench.circ.json' });
  assert.doesNotMatch(c.text, /WARNING: .*(no port of its module|JA2|JA3)/);
  // (a version kept before it)
  const v = await ok('versions', { project: 'Md', action: 'list' });
  assert.match(v.text, /before Change… a device/);
});

test('#7604 change_device: a board with no Pmod, its interface and its cable removed, said as a warning', async () => {
  await ok('new_project_from_example', { example: 'uart-fpga-pico', name: 'Mu' });
  const r = await ok('change_device', { project: 'Mu', device: 'fpga', board: 'ulx3s' });
  assert.deepEqual(r.data.warnings, ['WARNING: fpga: its uart removed, no connector of the Radiona ULX3S has its pins, and its cable serial']);
  assert.match(r.text, /^fpga: its Digilent Basys2 the Radiona ULX3S \(85f\) now, where it was\nWARNING: fpga: its uart removed/);
  const m = await bench('Mu');
  assert.deepEqual(m.cables, []);
  assert.deepEqual(m.parts.find((p) => p.label === 'fpga').interfaces, []);
});

test('#7604 change_device: a single device\'s board, its device, folder and constraints as its own target\'s; no warnings', async () => {
  await ok('new_project_from_example', { example: 'gates-fpga', name: 'Sd' });
  const r = await ok('change_device', { project: 'Sd', board: 'nexys2' });
  assert.equal(r.text, ['basys2: its Digilent Basys2 the Digilent Nexys2 (500) now, where it was',
    'Its device\'s folder basys2/ renamed nexys2/ with its board.',
    'Device set to xc3s500e-4-fg320 (board nexys2); synthesis tool its device\'s default.',
    'nexys2: nexys2/constraints/gates.ucf written for the Digilent Nexys2: 6 I/O(s) on the pins of the same names, 0 by Auto-assign from Board'].join('\n'));
  const pj = await P.readProject('Sd');
  assert.equal(pj.board, 'nexys2');
  assert.equal(pj.constraints, 'nexys2/constraints/gates.ucf');
  assert.deepEqual((await bench('Sd')).parts.map((p) => [p.type, p.label]), [['fpga-nexys2', 'nexys2']]);
  // (its pins: those of the example's own Nexys2 target)
  const want = exampleUcf('gates-fpga', { board: 'nexys2' });
  assert.deepEqual(locs(pj.device, await P.readFile('Sd', pj.constraints)), locs(want.device, want.text));
  for (const [tool, args] of [['check_syntax', { project: 'Sd' }], ['check_constraints', { project: 'Sd' }]]) {
    const c = await ok(tool, args);
    assert.doesNotMatch(c.text, /WARNING|ERROR/, `${tool}: ${c.text}`);
  }
});

test('#7604 change_device: none for a board, a device on its own chip; its language alone; a single device\'s language, its drawings\' HDL made again', async () => {
  await ok('new_project_from_example', { example: 'uart-fpga-pico', name: 'Mc' });
  const r = await ok('change_device', { project: 'Mc', device: 'fpga', board: 'none', part: 'xc3s500e', package: 'fg320', speed: '-4' });
  assert.equal(r.text, ['fpga: its Digilent Basys2 the XC3S500E FG320 now, where it was', 'WARNING: fpga: its uart removed, no connector of the XC3S500E FG320 has its pins, and its cable serial',
    // (another package, whose pins Silinx knows: its pins chosen by Silinx, #8078)
    'fpga: fpga/uart.ucf written for the XC3S500E FG320: 24 I/O(s) on pins chosen by Silinx among its free I/O pins (its pins of before another package\'s); change them in I/O Pin Planning'].join('\n'));
  assert.match(await P.readFile('Mc', 'fpga/uart.ucf'), /^# Pins chosen by Silinx for top 'uart' on the XC3S500E FG320 with no board/);
  assert.equal((await bench('Mc')).parts.find((p) => p.label === 'fpga').type, 'chip:xc3s500e-fg320');
  // (its language alone: Verilog, on the same chip)
  const l = await ok('change_device', { project: 'Mc', device: 'fpga', preferred_language: 'verilog' });
  assert.equal(l.text, 'fpga: its language Verilog now');
  assert.deepEqual([(await bench('Mc')).parts.find((p) => p.label === 'fpga').lang, (await bench('Mc')).parts.find((p) => p.label === 'fpga').vhdlStandard], ['verilog', undefined]);
  // (a single device's: its project's language, its drawing's HDL made again in it)
  await ok('new_project_from_example', { example: 'gates-fpga', name: 'Sl' });
  const s = await ok('change_device', { project: 'Sl', board: 'nexys2', preferred_language: 'verilog' });
  assert.match(s.text, /^basys2: its Digilent Basys2 the Digilent Nexys2 \(500\) now, where it was\n/);
  assert.match(s.text, /\nPreferred Language: Verilog \(1 drawing\(s\) now in it, their HDL made again in it\)\.\n/);
  assert.equal(s.data.warnings.length, 0, s.text);
  assert.ok((await P.fileTree('Sl')).includes('nexys2/src/gates.v'), (await P.fileTree('Sl')).join(', '));
  assert.equal((await P.readProject('Sl')).preferredLanguage, 'verilog');
});

test('#7604 change_device: its refusals', async () => {
  await ok('new_project_from_example', { example: 'uart-fpga-pico', name: 'Mr' });
  const no = async (args, msg) => { const r = await call('change_device', { project: 'Mr', ...args }); assert.equal(r.isError, true, r.text); assert.match(r.text, msg); };
  await no({ device: 'zz', board: 'nexys2' }, /no device 'zz' on the bench \(pico, fpga\)/);
  await no({ device: 'fpga', board: 'pico' }, /'pico' is no FPGA board \(list_devices\)/);
  await no({ device: 'fpga', board: 'basys2' }, /fpga is a Digilent Basys2 \(250\) in VHDL-2008 already|fpga is a Digilent Basys2 \(250\) in VHDL-93 already/);
  await no({ device: 'fpga', board: 'nexys2', variant: '500', part: 'xc3s1200e' }, /the Digilent Nexys2 has no XC3S1200E|has no variant/);
  await no({ device: 'fpga', board: 'nexys2', package: 'fg320' }, /give a board or a device \(part, package, speed\), not both/);
  await no({ device: 'fpga' }, /give board \(or none, then part and package\), or preferred_language/);
  await no({ device: 'fpga', board: 'none', part: 'xc3s500e', package: 'zz99' }, /no FPGA XC3S500E in a ZZ99 package to place on the bench/);
  await ok('new_project_from_example', { example: 'uart-two-fpga', name: 'Two' });
  const r = await call('change_device', { project: 'Two', board: 'nexys2' });
  assert.equal(r.isError, true);
  assert.match(r.text, /device: the bench has \d devices \(.+\): name one/);
  // (the bench unchanged by a refusal)
  assert.equal((await bench('Mr')).parts.find((p) => p.label === 'fpga').type, 'fpga-basys2');
});

test('#7604 change_device: a processor board, another of its type; its name, folder and cable following; a single device project\'s board too', async () => {
  await ok('new_project_from_example', { example: 'uart-avr', name: 'Pa' });
  const r = await ok('change_device', { project: 'Pa', device: 'uno', board: 'arduino-nano' });
  assert.equal(r.text, ['uno: its Arduino Uno the Arduino Nano now, where it was', 'folder uno/ renamed nano/', 'nano: its program nano/build/hello.hex kept'].join('\n'));
  assert.deepEqual([r.data.device, r.data.board, r.data.warnings], ['nano', 'arduino-nano', []]);
  const m = await bench('Pa');
  assert.deepEqual(m.parts.find((p) => p.label === 'nano').type, 'arduino-nano');
  assert.deepEqual(m.cables, [{ id: 'serial', a: 'nano.Serial', b: 'fpga.uart', shifter: true }]);
  assert.ok((await P.fileTree('Pa')).includes('nano/hello.asm'));
  // (its bench checked: no new warning)
  assert.doesNotMatch((await ok('check_drawing', { project: 'Pa', file: 'bench.circ.json' })).text, /ERROR/);
  // (a single device project: its silinx.json's board the new one, its folder renamed)
  await ok('new_project_from_example', { example: 'blinky-arduino', name: 'Pb' });
  const s = await ok('change_device', { project: 'Pb', board: 'arduino-nano' });
  assert.match(s.text, /^uno: its Arduino Uno the Arduino Nano now, where it was\n/);
  assert.equal((await P.readProject('Pb')).board, 'arduino-nano');
  assert.ok((await P.fileTree('Pb')).includes('nano/blinky.ino'), (await P.fileTree('Pb')).join(', '));
  assert.match((await ok('project_info', { project: 'Pb' })).text, /one device on its bench, the Arduino Nano/);
  // (a MicroPython program on another type: its pins said)
  await ok('new_project_from_example', { example: 'blinky-pico', name: 'Pc' });
  const e = await ok('change_device', { project: 'Pc', board: 'esp32-devkitc' });
  assert.ok(e.data.warnings.includes('WARNING: pico: its program\'s pins are the Raspberry Pi Pico\'s: check them on the ESP32 DevKitC (ESP32)'), e.text);
  assert.equal((await P.readProject('Pc')).board, 'esp32-devkitc');
});

test('#7604 change_device: a processor board\'s refusals', async () => {
  await ok('new_project_from_example', { example: 'uart-fpga-pico', name: 'Pr' });
  const no = async (args, msg) => { const r = await call('change_device', { project: 'Pr', ...args }); assert.equal(r.isError, true, r.text); assert.match(r.text, msg); };
  await no({ device: 'pico', board: 'arduino-uno' }, /pico: its program in MicroPython does not run on the Arduino Uno/);
  await no({ device: 'pico', board: 'pico2', preferred_language: 'verilog' }, /preferred_language: an FPGA's; pico is a processor board \(board, runtime; none, part and package: its bare chip\)/);
  await no({ device: 'pico' }, /give board \(list_devices\), or runtime/);
  await no({ device: 'fpga', board: 'nexys2', runtime: 'micropython' }, /runtime: a processor board's; fpga is an FPGA/);
  await no({ board: 'nexys2' }, /device: the bench has 2 devices \(pico, fpga\): name one/);
  assert.equal((await bench('Pr')).parts.find((p) => p.label === 'pico').type, 'pico', 'the bench unchanged');
});

test('#7657 change_device to a device\'s own chip in a multi-device project: its node kept (its chip, its module, its folder), its tree\'s row; back to a board', async () => {
  await ok('new_project_from_example', { example: 'uart-fpga-pic24', name: 'Ch' });
  await ok('change_device', { project: 'Ch', device: 'fpga', board: 'none', part: 'xc3s250e', package: 'cp132', speed: '-4' });
  const node = async () => (await ok('project_info', { project: 'Ch' })).data.deviceDetails.find((n) => n.id === 'fpga');
  const n = await node();
  assert.deepEqual([n?.kind, n?.board, n?.chip, n?.module, n?.folder], ['fpga', null, 'xc3s250e-cp132', 'uart', 'fpga']);
  // (its modules under its row, as a board's)
  const tree = (await ok('project_info', { project: 'Ch' })).text;
  assert.match(tree, /\n {6}fpga\n {8}uart \(top\) \[I\/O Pins: fpga\/uart\.ucf\]\n/);   // (its pins, #8302)
  // (back to a board)
  const b = await ok('change_device', { project: 'Ch', device: 'fpga', board: 'basys2', variant: '250' });
  assert.match(b.text, /^fpga: its XC3S250E CP132 the Digilent Basys2 \(250\) now, where it was\n/);
  assert.deepEqual([(await node()).board, (await node()).chip], ['basys2', undefined]);
});

// #8078: Change… to a bare chip of another package, its pins chosen by Silinx as New Project chooses them (#8049): the
// Basys2's pins of gates-fpga are the CP132's, not the TQG144's; on the same package, or one whose pins Silinx knows not,
// kept, its pins to check, as before
test('#8078 change_device to a bare chip of another package: its pins chosen by Silinx; the same package, or one not known, kept', async () => {
  await ok('new_project_from_example', { example: 'gates-fpga', name: 'Gp' });
  const r = await ok('change_device', { project: 'Gp', board: 'none', part: 'xc6slx9', package: 'tqg144', speed: '-2' });
  assert.equal(r.text, ['basys2: its Digilent Basys2 the XC6SLX9 TQG144 now, where it was', 'Its device\'s folder basys2/ renamed xc6slx9/ with its device.',
    'Device set to xc6slx9-2-tqg144; synthesis tool its device\'s default.',
    'xc6slx9: xc6slx9/constraints/gates.ucf written for the XC6SLX9 TQG144: 6 I/O(s) on pins chosen by Silinx among its free I/O pins (its pins of before another package\'s); change them in I/O Pin Planning'].join('\n'));
  assert.deepEqual(r.data.warnings, []);
  const pj = await P.readProject('Gp'), text = await P.readFile('Gp', pj.constraints);
  assert.equal(pj.constraints, 'xc6slx9/constraints/gates.ucf');
  assert.match(text, /^# Pins chosen by Silinx for top 'gates' on the XC6SLX9 TQG144 with no board/);
  assert.deepEqual(locs(pj.device, text), { 'sw<0>': 'P1', 'sw<1>': 'P2', 'sw<2>': 'P5', 'sw<3>': 'P6', 'led<0>': 'P7', 'led<1>': 'P8' });
  // (its own package: the Basys2's XC3S250E CP132, its pins kept, to check)
  await ok('new_project_from_example', { example: 'gates-fpga', name: 'Gs' });
  const s = await ok('change_device', { project: 'Gs', board: 'none', part: 'xc3s250e', package: 'cp132', speed: '-4' });
  assert.deepEqual(s.data.warnings, ['WARNING: check the pin locations in xc3s250e/constraints/gates.ucf — they must exist on the CP132 package.']);
  assert.equal(locs({ family: 'spartan3e', part: 'xc3s250e', package: 'cp132' }, await P.readFile('Gs', 'xc3s250e/constraints/gates.ucf'))['sw<0>'], 'P11');
  // (the XC4VLX15 FF676, its pins UG075's, #11180: chosen, no pin to check; the family's own warning)
  await ok('new_project_from_example', { example: 'gates-fpga', name: 'Gq' });
  const q = await ok('change_device', { project: 'Gq', board: 'none', part: 'xc4vlx15', package: 'ff676', speed: '-10' });
  assert.deepEqual(q.data.warnings, ['WARNING: the Silinx toolchain does not implement the XC4VLX15 (Virtex-4), which only Xilinx ISE\'s XST did, and Silinx no longer runs it: a project on it is for design and simulation, with no implementation.']);
  assert.equal(locs({ family: 'virtex4', part: 'xc4vlx15', package: 'ff676' }, await P.readFile('Gq', 'xc4vlx15/constraints/gates.ucf'))['sw<0>'], 'A2');
  // (a multi-device project's FPGA from its own chip to a chip of another package: chosen again, its clock on a global
  // clock's pin of the TQG144)
  await ok('new_project_from_example', { example: 'uart-fpga-pic24', name: 'Gm' });
  await ok('change_device', { project: 'Gm', device: 'fpga', board: 'none', part: 'xc3s500e', package: 'fg320', speed: '-4' });
  const m = await ok('change_device', { project: 'Gm', device: 'fpga', board: 'none', part: 'xc6slx9', package: 'tqg144', speed: '-2' });
  assert.match(m.text, /\nfpga: fpga\/uart\.ucf written for the XC6SLX9 TQG144: 24 I\/O\(s\) on pins chosen by Silinx among its free I\/O pins/);
  assert.deepEqual(m.data.warnings, []);
  assert.equal(locs({ family: 'spartan6', part: 'xc6slx9', package: 'tqg144' }, await P.readFile('Gm', 'fpga/uart.ucf')).clk, 'P84');
});

test('#9804 change_device in a multi-device project: the top\'s clock and levels the new board\'s, said, and back; gates\' inverter with its switches', async () => {
  await ok('new_project_from_example', { example: 'uart-fpga-pico', name: 'Lv' });
  const uart = await P.readFile('Lv', 'fpga/uart.vhd'), generics = async () => Object.fromEntries([...(await P.readFile('Lv', 'fpga/uart.vhd')).matchAll(/\b(CLK_HZ|BTN_LOW)\s*:\s*\w+\s*:=\s*(\w+)/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(await generics(), { CLK_HZ: '50_000_000', BTN_LOW: 'false' });
  const r = await ok('change_device', { project: 'Lv', device: 'fpga', board: 'mimas-v2' });
  assert.equal(r.text.split('\n').at(-1), "fpga/uart.vhd: CLK_HZ = 100_000_000, BTN_LOW = true, the Numato Mimas V2's clock and inputs (the defaults of its generics).");
  assert.deepEqual(await generics(), { CLK_HZ: '100_000_000', BTN_LOW: 'true' });
  await ok('change_device', { project: 'Lv', device: 'fpga', board: 'basys2' });
  assert.equal(await P.readFile('Lv', 'fpga/uart.vhd'), uart);
  // (its language alone changed: its top as it is)
  assert.doesNotMatch((await ok('change_device', { project: 'Lv', device: 'fpga', preferred_language: 'verilog' })).text, /generics/);
  // (gates-fpga's drawing in the device's folder, its top)
  const EX = new URL('../examples/gates-fpga/', import.meta.url);
  await P.writeFile('Lv', 'fpga/gates.sch.json', fs.readFileSync(new URL('src/gates.sch.json', EX), 'utf8').replace('src/gates.vhd', 'fpga/gates.vhd'));
  await P.writeFile('Lv', 'fpga/gates.vhd', fs.readFileSync(new URL('src/gates.vhd', EX), 'utf8'));
  await P.writeFile('Lv', 'fpga/uart.ucf', '');
  const m = await bench('Lv');
  m.parts.find((p) => p.label === 'fpga').module = 'gates';
  await P.writeFile('Lv', 'bench.circ.json', JSON.stringify(m, null, 2));
  const g = await ok('change_device', { project: 'Lv', device: 'fpga', board: 'elbert-v2' });
  assert.match(g.text, /^fpga\/gates\.sch\.json: an inverter, inv_sw, after the switches, /m);
  assert.match(await P.readFile('Lv', 'fpga/gates.vhd'), /sw_on <= not sw;/);
});

test('#9804 change_device: a CLK_HZ the user wrote, overwritten or kept, said with a warning, in a project of several devices and of one', async () => {
  for (const [name, example, device, file, dir] of [['Hw1', 'uart-fpga-pico', 'fpga', 'uart.vhd', () => 'fpga'], ['Hw2', 'blinky-fpga', 'basys2', 'src/top.vhd', (b) => b]]) {
    await ok('new_project_from_example', { example, name });
    const edit = async (d, to) => { const f = `${d}/${file}`; await P.writeFile(name, f, (await P.readFile(name, f)).replace(/(CLK_HZ\s*:\s*integer\s*:=\s*)[\w*]+/, `$1${to}`)); };
    await edit(dir('basys2'), '25_000_000');
    const r = await ok('change_device', { project: name, device, board: 'nexys3' });
    const said = `WARNING: ${dir('nexys3')}/${file}: CLK_HZ was 25_000_000, not the Digilent Basys2's 50_000_000: it is now the Digilent Nexys3's, 100_000_000.`;
    // (a single device's top read before its folder was renamed: named where it is now)
    assert.ok(r.text.split('\n').includes(said), r.text);
    assert.ok(r.data.warnings.length >= 1);
    await edit(dir('nexys3'), '4*25_000_000');
    const k = await ok('change_device', { project: name, device: dir('nexys3'), board: 'nexys2' });
    assert.ok(k.text.split('\n').includes(`WARNING: ${dir('nexys2')}/${file}: CLK_HZ is 4*25_000_000, kept as written: the Digilent Nexys2's is 50_000_000.`), k.text);
    assert.match(await P.readFile(name, `${dir('nexys2')}/${file}`), /CLK_HZ\s*:\s*integer\s*:=\s*4\*25_000_000/);
  }
});

test('#11644 an FPGA alone changed for a chip with no speed grade said: the chip\'s default, as beside another device; one said kept; one it has not refused', async () => {
  for (const [p, more] of [['Sa', []], ['Sb', [{ op: 'add', type: 'arduino-uno', at: [900, 0], label: 'uno' }]]]) {
    await ok('new_project', { name: p, start: 'multi' });
    await ok('edit_circuit', { project: p, path: 'bench.circ.json', operations: [{ op: 'add', type: 'fpga-basys2', at: [0, 0], label: 'fpga' }, ...more] });
    const r = await ok('change_device', { project: p, device: 'fpga', board: 'none', part: 'xc3s500e', package: 'fg320' });
    assert.deepEqual(r.data.warnings, [], p);
    const { parts } = JSON.parse(await P.readFile(p, 'bench.circ.json'));
    assert.deepEqual([parts[0].type, parts[0].speed ?? '-4'], ['chip:xc3s500e-fg320', '-4'], p);
  }
  assert.equal((await P.readProject('Sa')).device.speed, '-4');
  await ok('change_device', { project: 'Sa', board: 'none', part: 'xc3s250e', package: 'cp132', speed: '-5' });
  assert.equal((await P.readProject('Sa')).device.speed, '-5');
  const bad = await call('change_device', { project: 'Sa', board: 'none', part: 'xc3s500e', package: 'fg320', speed: '-9' });
  assert.equal(bad.isError, true, bad.text);
});

test('#11829 change_device of a device alone on its own chip back to a board: its pins the board\'s, a new project\'s; each way its lines, no warnings', async () => {
  await ok('new_project_from_example', { example: 'traffic-fpga', name: 'Back' });
  const text = async (args) => (await ok('change_device', { project: 'Back', ...args })).text.split('\n[End of')[0];
  const chip = (from, folder) => [`${folder}: its ${from} the XC3S500E FG320 now, where it was`, `Its device's folder ${folder}/ renamed xc3s500e/ with its device.`, 'Device set to xc3s500e-4-fg320; synthesis tool its device\'s default.',
    'xc3s500e: xc3s500e/constraints/top.ucf written for the XC3S500E FG320: 24 I/O(s) on pins chosen by Silinx among its free I/O pins (its pins of before another package\'s); change them in I/O Pin Planning'].join('\n');
  assert.equal(await text({ board: 'none', part: 'xc3s500e', package: 'fg320' }), chip('Digilent Basys2', 'basys2'));
  for (const [board, title, device, now] of [['nexys2', 'Digilent Nexys2', 'xc3s500e-4-fg320', 'Digilent Nexys2 (500)'], ['basys2', 'Digilent Basys2', 'xc3s250e-4-cp132', 'Digilent Basys2 (250)']]) {
    assert.equal(await text({ board }), [`xc3s500e: its XC3S500E FG320 the ${now} now, where it was`, `Its device's folder xc3s500e/ renamed ${board}/ with its board.`, `Device set to ${device} (board ${board}); synthesis tool its device's default.`,
      `${board}: ${board}/constraints/top.ucf written for the ${title}: 0 I/O(s) on the pins of the same names, 24 by Auto-assign from Board`].join('\n'));
    const pj = await P.readProject('Back');
    await ok('new_project_from_example', { example: 'traffic-fpga', name: `New-${board}`, board });
    const made = await P.readProject(`New-${board}`);
    assert.deepEqual(locs(pj.device, await P.readFile('Back', pj.constraints)), locs(made.device, await P.readFile(`New-${board}`, made.constraints)), `${board}: a new project's pins`);
    if (board === 'nexys2') await text({ board: 'none', part: 'xc3s500e', package: 'fg320' });
  }
});
