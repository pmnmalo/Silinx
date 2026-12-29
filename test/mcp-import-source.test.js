// The MCP server's Import Source / Add Copy of Source / Import Test Bench (#3546, server/mcp-transfer.js import_source),
// as the interface's dialog (core/import-source.js): files of the exchange folder copied into a project (src/, sim/,
// constraints/), their association, the constraints file, a drawing's HDL made, the import gate's warnings and
// refusals, a drawing or a module named with a reserved word, a file the project has already, and the errors (a file
// outside the exchange folder, or one Import Source does not take).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled, noteN, NOTE as noteOf } from './mcp-label.js';


let tmp;
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-import-source-'));
  fs.mkdirSync(path.join(tmp, 'exchange'));
  process.env.SILINX_MCP_FOLDER = path.join(tmp, 'exchange');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, note: noteN(r.content[1]?.text), data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true); assert.equal(r.text, `${name}: ${message}`); };
const put = (f, text) => { fs.mkdirSync(path.dirname(path.join(tmp, 'exchange', f)), { recursive: true }); fs.writeFileSync(path.join(tmp, 'exchange', f), text); };
const NOTE = noteOf('the names of the files copied');
const roles = async name => Object.fromEntries((await P.readProject(name)).files.map(f => [f.path, f.role]));

const INV = 'library ieee; use ieee.std_logic_1164.all;\nentity inv is port (a : in std_logic; y : out std_logic); end inv;\narchitecture rtl of inv is begin y <= not a; end rtl;\n';
const TB = 'library ieee; use ieee.std_logic_1164.all;\nentity tb_inv is end tb_inv;\narchitecture sim of tb_inv is\n  signal a, y : std_logic := \'0\';\nbegin\n  uut: entity work.inv port map (a => a, y => y);\n  a <= \'1\' after 10 ns;\nend sim;\n';

test('import_source: a source, a constraints file (the project\'s, it had none) and a memory file; Check Syntax with no warnings', async () => {
  await ok('new_project', { name: 'p', board: 'basys2' });
  put('inv.vhd', INV); put('pins.ucf', 'NET "a" LOC = "P11" ;\nNET "y" LOC = "M5" ;\n'); put('rom.mem', '00\nff\n');
  const r = await ok('import_source', { project: 'p', files: ['inv.vhd', 'pins.ucf', '<exchange folder>/rom.mem'] });
  assert.equal(r.text, 'Added 3 source file(s).');
  assert.equal(r.note, NOTE);
  assert.deepEqual(r.data, { project: 'p', added: [{ path: 'basys2/src/inv.vhd', role: 'design' }, { path: 'basys2/constraints/pins.ucf', role: null }, { path: 'basys2/src/rom.mem', role: null }], refused: [], constraints: 'basys2/constraints/pins.ucf',
    untrusted: { content: 'the names of the files copied', nonce: 'N', note: NOTE } });
  assert.equal(await P.readFile('p', 'basys2/src/inv.vhd'), INV);
  await ok('set_top', { project: 'p', top: 'inv' });
  assert.equal((await ok('check_syntax', { project: 'p' })).text, 'Process "Check Syntax" of <inv> completed successfully (2 signals, 1 process).');
});

test('import_source: Import Test Bench (association sim) to basys2/sim/; Implementation only; a file the project has, replaced only with replace', async () => {
  put('tb_inv.vhd', TB);
  assert.equal((await ok('import_source', { project: 'p', files: ['tb_inv.vhd'], association: 'sim' })).text, 'Added 1 source file(s).');
  assert.equal((await roles('p'))['basys2/sim/tb_inv.vhd'], 'sim');
  await ok('set_top', { project: 'p', top: 'inv', sim_top: 'tb_inv' });
  assert.equal((await ok('check_syntax', { project: 'p', simulation: true })).text, 'Process "Check Syntax" of <tb_inv> completed successfully (2 signals, 2 processes).');
  // already there: left as it is, a warning
  const again = await call('import_source', { project: 'p', files: ['inv.vhd'], association: 'impl' });
  assert.equal(again.isError, true);
  assert.equal(again.text, 'WARNING: basys2/src/inv.vhd already exists in the project: not replaced with the copy of inv.vhd (replace: true replaces it).\nNo source file added.');
  assert.deepEqual(again.data.refused, [{ path: 'basys2/src/inv.vhd', message: 'basys2/src/inv.vhd already exists in the project: not replaced with the copy of inv.vhd (replace: true replaces it).' }]);
  assert.equal((await roles('p'))['basys2/src/inv.vhd'], 'design');
  put('inv.vhd', INV.replace('not a', 'a'));
  assert.equal((await ok('import_source', { project: 'p', files: ['inv.vhd'], association: 'impl', replace: true })).text, 'Added 1 source file(s).');
  assert.equal(await P.readFile('p', 'basys2/src/inv.vhd'), INV.replace('not a', 'a'));
  assert.equal((await roles('p'))['basys2/src/inv.vhd'], 'impl');
  // a second constraints file: the project's own kept
  put('more.ucf', 'NET "a" LOC = "L3" ;\n');
  // (pins.ucf, named after no module, its top inv's since set_top, #8302)
  assert.equal((await ok('import_source', { project: 'p', files: ['more.ucf'] })).data.constraints, 'basys2/constraints/inv.ucf');
});

test('import_source: a drawing, its HDL made; the gate\'s refusal and warning; a drawing and a module named with a reserved word', async () => {
  const sch = fs.readFileSync(path.join(import.meta.dirname, '..', 'examples', 'gates-fpga', 'src', 'gates.sch.json'), 'utf8');
  const { generatedFile, ...drawing } = JSON.parse(sch);   // (a drawing from elsewhere: no HDL file of its own yet)
  assert.equal(generatedFile, 'src/gates.vhd');
  put('gates.sch.json', JSON.stringify(drawing));
  put('bin.vhd', 'entity b is end b;\0\n');
  put('latin.vhd', Buffer.from('-- caf\xe9\nentity latin is end latin;\n', 'latin1'));
  put('and.fsm.json', '{"name":"and"}');
  put('reg.vhd', 'entity reg is end reg;\narchitecture a of reg is begin end a;\n');
  const r = await ok('import_source', { project: 'p', files: ['gates.sch.json', 'bin.vhd', 'latin.vhd', 'and.fsm.json', 'reg.vhd'] });
  assert.equal(r.text, [
    'WARNING: basys2/src/bin.vhd: not imported: binary content (a NUL byte) in a text file',
    'WARNING: basys2/src/latin.vhd: not valid UTF-8: read as Latin-1, its accents kept',
    'ERROR: and.fsm.json: \'and\' is a reserved word of VHDL and Verilog: rename the module in the file first.',
    'basys2/src/gates.vhd generated from basys2/src/gates.sch.json',
    'Added 3 source file(s).',
    'WARNING:Silinx - "basys2/src/reg.vhd" Line 1: The module name \'reg\' is a reserved word of Verilog: rename it (Rename in the Design pane), or its HDL may not compile.'].join('\n'));
  assert.deepEqual(r.data.added.map(a => a.path), ['basys2/src/gates.sch.json', 'basys2/src/latin.vhd', 'basys2/src/reg.vhd']);
  assert.deepEqual(r.data.refused.map(a => a.path), ['basys2/src/bin.vhd', 'basys2/src/and.fsm.json']);
  assert.equal(await P.readFile('p', 'basys2/src/latin.vhd'), '-- caf\xe9\nentity latin is end latin;\n', 'its accents, #9361');
  assert.ok((await P.fileTree('p')).includes('basys2/src/gates.vhd'));
  assert.ok(!(await P.fileTree('p')).includes('basys2/src/bin.vhd'));
});

// #5764: a drawing imported with its generatedFile, that file not in the project: its HDL file made, said
test('#5764 import_source and write_file: a drawing whose generatedFile does not exist yet gets its HDL file, said', async () => {
  await ok('new_project', { name: 'lost', board: 'basys2' });
  const asm = fs.readFileSync(path.join(import.meta.dirname, '..', 'examples', 'blinky-fpga', 'src', 'speed_ctrl.asm.json'), 'utf8');
  assert.equal(JSON.parse(asm).generatedFile, 'src/speed_ctrl.vhd');
  put('speed_ctrl.asm.json', asm);
  const r = await ok('import_source', { project: 'lost', files: ['speed_ctrl.asm.json'] });
  assert.equal(r.text, ['basys2/src/speed_ctrl.vhd generated from basys2/src/speed_ctrl.asm.json (its HDL file src/speed_ctrl.vhd is no longer in the project folder)', 'Added 1 source file(s).'].join('\n'));
  assert.equal(fs.readFileSync(path.join(P.projectDir('lost'), 'basys2/src/speed_ctrl.vhd'), 'utf8'), fs.readFileSync(path.join(import.meta.dirname, '..', 'examples', 'blinky-fpga', 'src', 'speed_ctrl.vhd'), 'utf8'));
  assert.equal((await roles('lost'))['basys2/src/speed_ctrl.vhd'], 'design');
  // write_file the same: a state machine written with a generatedFile no file is
  const w = await ok('write_file', { project: 'lost', path: 'basys2/src/ctrl.asm.json', text: asm.replace(/"speed_ctrl"/g, '"ctrl"').replace('src/speed_ctrl.vhd', 'basys2/src/control.vhd') });
  assert.deepEqual(w.text.split('\n').slice(1), ['basys2/src/ctrl.vhd generated from basys2/src/ctrl.asm.json (its HDL file basys2/src/control.vhd is no longer in the project folder)']);
  assert.deepEqual(w.data.hdl, { file: 'basys2/src/ctrl.vhd', written: true, removed: null, stale: null });
  assert.equal(JSON.parse(fs.readFileSync(path.join(P.projectDir('lost'), 'basys2/src/ctrl.asm.json'), 'utf8')).generatedFile, 'basys2/src/ctrl.vhd');
  // Check Syntax of both: no warnings
  for (const top of ['speed_ctrl', 'ctrl']) assert.match((await ok('check_syntax', { project: 'lost', top })).text, /^Process "Check Syntax" of <\w+> completed successfully \([^)]*\)\.$/);
});

test('import_source: its errors (outside the exchange folder, no such file, a file it does not take, none given)', async () => {
  put('x.exe', 'MZ');
  fs.writeFileSync(path.join(tmp, 'outside.vhd'), INV);
  await fails('import_source', { project: 'p', files: ['../outside.vhd'] }, 'files: \'../outside.vhd\' is outside the exchange folder (SILINX_MCP_FOLDER sets another)');
  await fails('import_source', { project: 'p', files: ['nothere.vhd'] }, 'files: no file \'<exchange folder>/nothere.vhd\'');
  await fails('import_source', { project: 'p', files: ['x.exe'] }, 'files: x.exe: not a file of an FPGA (.v, .sv, .vh, .vhd, .vhdl, .ucf, .mem, .hex, .c, .cpp, .h, .hpp, .json)');
  await fails('import_source', { project: 'p', files: [] }, 'files: the files to copy, in the exchange folder');
  await fails('import_source', { project: 'p', files: ['inv.vhd'], association: 'all' }, 'association: one of design, impl, sim');   // (the arguments' central check, #3535)
  await fails('import_source', { project: 'nothere', files: ['inv.vhd'] }, 'no project \'nothere\' in the workspace');
  // (one file refused: none copied)
  await fails('import_source', { project: 'p', files: ['tb_inv.vhd', 'x.exe'] }, 'files: x.exe: not a file of an FPGA (.v, .sv, .vh, .vhd, .vhdl, .ucf, .mem, .hex, .c, .cpp, .h, .hpp, .json)');   // (a Basys2's: its UCF, #6096)
});

test('import_source and import_project: no hidden file or folder of the exchange folder, by its name or through a link', async () => {
  await ok('new_project', { name: 'h' });
  put('.private/key.json', '{"private_key":"k"}\n');
  put('.inv.vhd', INV);
  fs.symlinkSync(path.join(tmp, 'exchange', '.private'), path.join(tmp, 'exchange', 'visible'));
  await fails('import_source', { project: 'h', files: ['.private/key.json'] }, 'files: \'.private/key.json\' is a hidden file or folder (\'.private\'), which no tool reads nor writes');
  await fails('import_source', { project: 'h', files: ['.inv.vhd'] }, 'files: \'.inv.vhd\' is a hidden file or folder (\'.inv.vhd\'), which no tool reads nor writes');
  await fails('import_source', { project: 'h', files: ['visible/key.json'] }, 'files: \'visible/key.json\' is a hidden file or folder (\'.private\'), which no tool reads nor writes');
  await fails('import_project', { name: 'h2', from: '.private' }, 'from: \'.private\' is a hidden file or folder (\'.private\'), which no tool reads nor writes');
  assert.deepEqual((await P.fileTree('h')).filter(f => /key|inv/.test(f)), []);
  assert.equal(fs.existsSync(P.projectDir('h2')), false);
});

test('#5873 import_source in a System: each node its device\'s files, in its folder (node, else the first FPGA node); a node of none refused, nothing copied', async () => {
  await P.createProject({ name: 'sys', template: 'uart-avr' });
  put('morse.ino', 'void setup() {}\nvoid loop() {}\n'); put('inv.vhd', INV); put('main.py', 'print(1)\n'); put('pins.ucf', 'NET "a" LOC = "P11" ;\n');
  const uno = await ok('import_source', { project: 'sys', files: ['morse.ino'], node: 'uno' });
  assert.deepEqual(uno.data.added.map(a => a.path), ['uno/morse.ino']);
  const fpga = await ok('import_source', { project: 'sys', files: ['inv.vhd', 'pins.ucf'] });
  assert.deepEqual(fpga.data.added.map(a => a.path), ['fpga/src/inv.vhd', 'fpga/constraints/pins.ucf']);
  assert.equal((await P.readProject('sys')).constraints ?? null, null);   // (a node's constraints its own)
  await fails('import_source', { project: 'sys', files: ['inv.vhd'], node: 'uno' }, 'files: inv.vhd: not a file of an AVR (Arduino) (.ino, .c, .cc, .cpp, .cxx, .h, .hh, .hpp, .S, .asm, .hex, .json)');
  await fails('import_source', { project: 'sys', files: ['main.py'], node: 'fpga' }, 'files: main.py: not a file of an FPGA (.v, .sv, .vh, .vhd, .vhdl, .ucf, .mem, .hex, .c, .cpp, .h, .hpp, .json)');
  await fails('import_source', { project: 'sys', files: ['main.py'], node: 'nope' }, 'node: no device \'nope\' on the bench (uno, fpga, bench)');
  await fails('import_source', { project: 'p', files: ['inv.vhd'], node: 'fpga' }, 'node: no device \'fpga\' on the bench (basys2, bench)');
  assert.deepEqual((await P.fileTree('sys')).filter(f => /main\.py$|uno\/inv/.test(f)), []);
});

test('#6093 import_source on a PIC24 node: its C, headers, assembly (.s, .asm), .hex and drawings, in its folder; an Arduino sketch refused, nothing copied', async () => {
  await P.createProject({ name: 'psys', template: 'uart-fpga-pic24' });
  put('util.c', '#include <xc.h>\n'); put('io.h', '#define X 1\n'); put('lcd.s', '    .text\n'); put('old.asm', '    .text\n'); put('blink.ino', 'void setup() {}\nvoid loop() {}\n');
  const r = await ok('import_source', { project: 'psys', files: ['util.c', 'io.h', 'lcd.s', 'old.asm'], node: 'pic' });
  assert.deepEqual(r.data.added.map(a => a.path), ['pic/util.c', 'pic/io.h', 'pic/lcd.s', 'pic/old.asm']);
  await fails('import_source', { project: 'psys', files: ['blink.ino'], node: 'pic' }, 'files: blink.ino: not a file of a PIC24 (.c, .h, .s, .asm, .hex, .json)');
  assert.deepEqual((await P.fileTree('psys')).filter(f => /blink\.ino$/.test(f)), []);
});

test('#6096 import_source on an FPGA: its family\'s constraints file only (a Zybo Z7\'s XDC, the project\'s), another refused with the interface\'s words; a System\'s FPGA node its board\'s', async () => {
  await ok('new_project', { name: 'zy', board: 'zybo-z7' });
  put('pins.ucf', 'NET "a" LOC = "P11" ;\n'); put('pins.xdc', 'set_property PACKAGE_PIN G15 [get_ports a]\nset_property IOSTANDARD LVCMOS33 [get_ports a]\n'); put('pins.pcf', 'set_io a 1\n');
  await fails('import_source', { project: 'zy', files: ['pins.ucf'] }, 'files: pins.ucf: not a file of an FPGA (.v, .sv, .vh, .vhd, .vhdl, .xdc, .mem, .hex, .c, .cpp, .h, .hpp, .json)');
  const r = await ok('import_source', { project: 'zy', files: ['pins.xdc'] });
  assert.deepEqual([r.data.added, r.data.constraints], [[{ path: 'zybo_z7/constraints/pins.xdc', role: null }], 'zybo_z7/constraints/pins.xdc']);
  assert.deepEqual((await P.fileTree('zy')).filter(f => /pins\.ucf/.test(f)), []);
  // (a System's FPGA node on a Basys2: its UCF; its iCE40's PCF refused)
  await P.createProject({ name: 'sys6096', template: 'uart-avr' });
  await fails('import_source', { project: 'sys6096', files: ['pins.pcf'], node: 'fpga' }, 'files: pins.pcf: not a file of an FPGA (.v, .sv, .vh, .vhd, .vhdl, .ucf, .mem, .hex, .c, .cpp, .h, .hpp, .json)');
  assert.deepEqual((await ok('import_source', { project: 'sys6096', files: ['pins.ucf'], node: 'fpga' })).data.added.map(a => a.path), ['fpga/constraints/pins.ucf']);
});

test('#6097 import_source on an FPGA: SystemVerilog with its Verilog header, an HLS function in C; Check Syntax with no warnings', async () => {
  await ok('new_project', { name: 'sv6097', board: 'basys2', language: 'verilog' });
  put('defs.vh', '`define W 4\n');
  put('top.sv', '`include "defs.vh"\nmodule top(input logic clk, input logic [`W-1:0] sw, output logic [`W-1:0] led);\n  always_ff @(posedge clk) led <= sw;\nendmodule\n');
  put('add.c', 'int add(int a, int b) { return a + b; }\n'); put('add.h', 'int add(int a, int b);\n');
  const r = await ok('import_source', { project: 'sv6097', files: ['defs.vh', 'top.sv', 'add.c', 'add.h'] });
  assert.deepEqual(r.data.added.map(a => a.path), ['basys2/src/defs.vh', 'basys2/src/top.sv', 'basys2/src/add.c', 'basys2/src/add.h']);
  await ok('set_top', { project: 'sv6097', top: 'top' });
  assert.equal((await ok('check_syntax', { project: 'sv6097' })).text, 'Process "Check Syntax" of <top> completed successfully (3 signals, 1 process).');   // (no warning)
});

test('#6094 import_source on an Arduino: a sketch\'s .S, .cc, .cxx and .hh in its folder (what Compile Firmware compiles); a lower-case .s refused', async () => {
  await ok('new_project', { name: 'uno6094', board: 'arduino-uno' });
  put('fast.S', '#include <avr/io.h>\n.global fast_toggle\nfast_toggle:\n  sbi _SFR_IO_ADDR(PINB), 5\n  ret\n');
  put('m.cc', 'int m_cc() { return 1; }\n'); put('n.cxx', 'int n_cxx() { return 2; }\n'); put('n.hh', 'int n_cxx();\n'); put('slow.s', 'nop\n');
  const r = await ok('import_source', { project: 'uno6094', files: ['fast.S', 'm.cc', 'n.cxx', 'n.hh'] });
  assert.deepEqual(r.data.added.map(a => a.path), ['uno/fast.S', 'uno/m.cc', 'uno/n.cxx', 'uno/n.hh']);
  const { firmwareSources } = await import('../core/avr-compile.js');
  assert.deepEqual(firmwareSources(await P.fileTree('uno6094'), 'uno').filter(f => /fast|m\.cc|n\./.test(f)), ['uno/fast.S', 'uno/m.cc', 'uno/n.cxx', 'uno/n.hh']);
  await fails('import_source', { project: 'uno6094', files: ['slow.s'] }, 'files: slow.s: not a file of an AVR (Arduino) (.ino, .c, .cc, .cpp, .cxx, .h, .hh, .hpp, .S, .asm, .hex, .json)');
});

test('#6095 import_source on a Pico: CircuitPython\'s settings.toml and data files in its folder, its drive\'s', async () => {
  await ok('new_project', { name: 'pico6095', board: 'pico' });
  put('settings.toml', 'WIFI = "x"\n'); put('notes.txt', 'n\n'); put('table.csv', 'a,b\n');
  const r = await ok('import_source', { project: 'pico6095', files: ['settings.toml', 'notes.txt', 'table.csv'] });
  assert.deepEqual(r.data.added.map(a => a.path), ['pico/settings.toml', 'pico/notes.txt', 'pico/table.csv']);
});

test('#6112 import_source on an ESP32: its data files (.txt, .csv, .toml) in its folder, which its program reads on its file system; an HDL file refused', async () => {
  await ok('new_project', { name: 'esp6112', board: 'esp32-devkitc' });
  put('table.csv', 'a,b\n1,2\n'); put('notes.txt', 'n\n'); put('settings.toml', 'X = 1\n'); put('inv.vhd', INV);
  const r = await ok('import_source', { project: 'esp6112', files: ['table.csv', 'notes.txt', 'settings.toml'] });
  assert.deepEqual(r.data.added.map(a => a.path), ['esp32/table.csv', 'esp32/notes.txt', 'esp32/settings.toml']);
  await fails('import_source', { project: 'esp6112', files: ['inv.vhd'] }, 'files: inv.vhd: not a file of an ESP32 (.py, .toml, .txt, .csv, .json)');
  await ok('write_file', { project: 'esp6112', path: 'esp32/main.py', text: 'print(open("table.csv").read().splitlines()[1])\n' });
  const s = await ok('simulate', { project: 'esp6112', time_ns: 300e6 });
  assert.deepEqual([s.data.terminals, s.data.warnings, s.data.errors], [{ 'esp32.repl': '1,2\n' }, [], []]);
});

test('#7732 import_source: a copy declaring a Library module\'s name refused with its words, nothing added; another name copied', async () => {
  await ok('new_project', { name: 'lib7732', board: 'basys2' });
  await P.writeFile('lib7732', 'lib/inv.vhd', INV);
  put('dup/inv.vhd', INV);
  const r = await call('import_source', { project: 'lib7732', files: ['dup/inv.vhd'] });
  assert.equal(r.isError, true);
  const why = "inv.vhd: not imported: 'inv' is a Library module (lib/inv.vhd): a device's or the bench's module cannot have its name. Choose another name.";
  assert.equal(r.text, `ERROR: ${why}\nNo source file added.`);
  assert.deepEqual(r.data.refused, [{ path: 'basys2/src/inv.vhd', message: why }]);
  assert.ok(!(await P.fileTree('lib7732')).includes('basys2/src/inv.vhd'));
  put('inv2.vhd', INV.replaceAll('inv', 'inv2'));
  assert.equal((await ok('import_source', { project: 'lib7732', files: ['inv2.vhd'] })).text, 'Added 1 source file(s).');
});
