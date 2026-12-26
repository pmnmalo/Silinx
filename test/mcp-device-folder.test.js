// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A single device's files in its own folder (#7013, roadmap #6906's phase 3): blinky-fpga moved into basys2/
// (core/device-folder.js singleDeviceLayout) checks, simulates and builds with no warnings; the MCP's new sources, test
// benches, constraints, imported files and Verify's counterexample bench go into the device's folder; a project of before
// laid out at its root moved into it by the MCP's first tool, its new files there too (#7925: one layout).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { singleDeviceLayout } from '../core/device-folder.js';


let tmp;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-device-folder-');
  fs.mkdirSync(path.join(tmp, 'exchange'));
  process.env.SILINX_MCP_FOLDER = path.join(tmp, 'exchange');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

// an example's project, its files in its device's folder (#7200: new_project_from_example gives that layout, its bench made
// as it opens): its folder, the one of its constraints; nothing left for the layout (core/device-folder.js) to move
async function movedExample(example, name) {
  await ok('new_project_from_example', { example, name });
  await ok('project_info', { project: name });
  const files = await P.fileTree(name);
  const texts = Object.fromEntries(await Promise.all(files.filter((f) => f.endsWith('.json')).map(async (f) => [f, await P.readFile(name, f)])));
  const pj = await P.readProject(name), r = singleDeviceLayout(pj, files, texts);
  assert.equal(r, null, 'already in its folder: nothing to move');
  return { folder: pj.constraints.split('/')[0] };
}
// a project of before laid out at its root (made where the device folders were off before #7925): the example's files copied
// as they are, its bench made as its opening made it, format 5
async function flatExample(example, name) {
  const dir = P.projectDir(name), { missingBench } = await import('../core/project-bench.js');
  fs.cpSync(path.join(import.meta.dirname, '..', 'examples', example), dir, { recursive: true });
  const json = { ...JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')), name, version: 5 };
  fs.writeFileSync(path.join(dir, 'bench.circ.json'), missingBench(json, await P.fileTree(name)).text);
  fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify(json, null, 2));
  await P.trustProject(name);
}

test('#7013 blinky-fpga in basys2/: Check Syntax, simulation, implementation and its bitstream, no warnings', async () => {
  const r = await movedExample('blinky-fpga', 'B');
  assert.equal(r.folder, 'basys2');
  const pj = await P.readProject('B');
  assert.equal(pj.constraints, 'basys2/constraints/top.ucf');
  assert.ok(pj.files.every((f) => /^basys2\/(src|sim)\//.test(f.path)), pj.files.map((f) => f.path).join(', '));
  for (const [tool, args] of [['check_syntax', {}], ['simulate', {}], ['run_process', { process: 'implement' }], ['run_process', { process: 'bitstream' }]]) {
    const b = await ok(tool, { project: 'B', ...args });
    assert.deepEqual(b.data.warnings ?? [], [], `${tool} ${args.process ?? ''}: no warnings`);
    assert.deepEqual(b.data.errors ?? [], [], `${tool} ${args.process ?? ''}: no errors`);
  }
  assert.ok(fs.existsSync(path.join(P.projectDir('B'), 'build', 'top.bit')), 'its bitstream');
  assert.match((await ok('run_process', { project: 'B', process: 'implement' })).text, /Parsing VHDL file "basys2\/src\/top\.vhd"/);
});

test('#7013 the MCP\'s new files in the device\'s folder: New Source, the wizards, Import Source, Verify\'s test bench', async () => {
  await movedExample('blinky-fpga', 'C');
  const added = async (tool, args, file) => {
    const r = await ok(tool, { project: 'C', ...args });
    assert.ok((await P.fileTree('C')).includes(file), `${tool}: ${file} (${r.text.split('\n')[0]})`);
    return r;
  };
  await added('new_source', { type: 'module', name: 'blink2', language: 'vhdl' }, 'basys2/src/blink2.vhd');
  await added('new_source', { type: 'fsm', name: 'ctl' }, 'basys2/src/ctl.fsm.json');
  await added('test_bench_wizard', { module: 'knight' }, 'basys2/sim/tb_knight.vhd');
  await added('clock_manager', { name: 'clkgen' }, 'basys2/src/clkgen.vhd');
  // (I/O Pin Planning, #5877: a project with no constraints file, its file made in the device's folder)
  await P.updateProject('C', (x) => ({ ...x, constraints: null }));
  fs.rmSync(path.join(P.projectDir('C'), 'basys2/constraints/top.ucf'));
  await added('pin_planning', { auto: true }, 'basys2/constraints/top.ucf');
  fs.writeFileSync(path.join(tmp, 'exchange', 'inv.vhd'), 'library ieee; use ieee.std_logic_1164.all;\nentity inv is port (a : in std_logic; y : out std_logic); end inv;\narchitecture rtl of inv is begin y <= not a; end rtl;\n');
  fs.writeFileSync(path.join(tmp, 'exchange', 'pins.ucf'), 'NET "led<0>" LOC = "M5";\n');
  const imp = await added('import_source', { files: ['inv.vhd', 'pins.ucf'] }, 'basys2/src/inv.vhd');
  assert.ok((await P.fileTree('C')).includes('basys2/constraints/pins.ucf'), imp.text);
  // (a location names one of the project's places, as New Source's list, #7592: lib the Library's; one typed outside the
  // device's folder in it, #7341; one in it as it is)
  await added('new_source', { type: 'module', name: 'here', location: 'lib' }, 'lib/here.vhd');
  await added('new_source', { type: 'module', name: 'there', language: 'vhdl', location: 'rtl' }, 'basys2/rtl/there.vhd');
  await added('new_source', { type: 'module', name: 'deep', language: 'vhdl', location: 'basys2/rtl/x' }, 'basys2/rtl/x/deep.vhd');
  // (Verify's counterexample bench: in its sim/)
  await ok('write_file', { project: 'C', path: 'basys2/src/cnt.vhd', text: CNT });
  await ok('write_file', { project: 'C', path: 'basys2/sim/cnt_ref.v', text: REF });
  await ok('set_top', { project: 'C', top: 'cnt' });
  const v = await ok('verify', { project: 'C', reference: 'cnt_ref' });
  assert.ok((await P.fileTree('C')).includes('basys2/sim/verify_cnt.vhd'), v.text);
  assert.ok(!(await P.fileTree('C')).some((f) => /^(src|sim|constraints)\//.test(f)), 'nothing at the root\'s src/, sim/, constraints/');
});

test('#7925 a project of before laid out at its root: moved into basys2/ by the MCP\'s first tool, its version kept; its new files there', async () => {
  await flatExample('blinky-fpga', 'D');
  await ok('new_source', { project: 'D', type: 'module', name: 'blink2', language: 'vhdl' });
  await ok('test_bench_wizard', { project: 'D', module: 'knight' });
  const tree = await P.fileTree('D');
  assert.ok(tree.includes('basys2/src/blink2.vhd') && tree.includes('basys2/sim/tb_knight.vhd') && tree.includes('basys2/src/top.vhd'), tree.join(', '));
  assert.ok(!tree.some((f) => /^(src|sim|constraints)\//.test(f)), tree.join(', '));
  const V = await import('../server/versions.js');
  // (one version kept, the project as it was before its first opening moved its files and wrote its description in format
  // 6, #7925 A3: no Change Mode plan writing it again)
  const vs = await V.serverVersions(P).list('D');
  assert.deepEqual(vs.map((v) => v.reason), ['before-migrate']);
  assert.ok((await V.diffServerVersion(P, 'D', vs[0].id)).version.changed.added.includes('src/top.vhd'), 'its files at its root then');
});

const CNT = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity cnt is port (clk, rst, en : in std_logic; q : out std_logic_vector(3 downto 0)); end cnt;
architecture rtl of cnt is
  signal c : unsigned(3 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then
      if rst = '1' then c <= (others => '0'); elsif en = '1' then c <= c + 1; end if;
    end if;
  end process;
  q <= std_logic_vector(c);
end rtl;
`;
const REF = `module cnt_ref (input clk, rst, en, output [3:0] q);
  reg [3:0] c = 0;
  assign q = c;
  always @(posedge clk) if (rst) c <= 0; else if (en) c <= (c == 9) ? 0 : c + 1;
endmodule
`;

// #7410 (the maintainer's decision, 2026-12-05): set_design_properties' new board renames its device's folder with it, its
// files, silinx.json's entries, its drawings' links and its bench's device; it checks, as before, with no warnings; a folder
// the user renamed keeps its name
test('#7410 set_design_properties: basys2/ renamed nexys2/ with its board, its links and bench following; one renamed by hand kept', async () => {
  await ok('new_project_from_example', { example: 'traffic-fpga', name: 'T7410' });
  await ok('project_info', { project: 'T7410' });
  const r = await ok('set_design_properties', { project: 'T7410', board: 'nexys2' });
  assert.ok(r.text.includes('Its device\'s folder basys2/ renamed nexys2/ with its board.'), r.text);
  const tree = await P.fileTree('T7410');
  assert.ok(!tree.some((f) => f.startsWith('basys2/')), tree.join(', '));
  assert.ok(tree.includes('nexys2/src/traffic.fsm.json') && tree.includes('nexys2/src/traffic.vhd'), tree.join(', '));
  const pj = await P.readProject('T7410');
  assert.equal(pj.board, 'nexys2');
  assert.match(pj.constraints, /^nexys2\/constraints\//);
  assert.ok(pj.files.every((f) => !f.path.startsWith('basys2/')), pj.files.map((f) => f.path).join(', '));
  assert.equal(JSON.parse(await P.readFile('T7410', 'nexys2/src/traffic.fsm.json')).generatedFile, 'nexys2/src/traffic.vhd');
  const dev = JSON.parse(await P.readFile('T7410', 'bench.circ.json')).parts.find((p) => /^fpga-/.test(p.type));
  assert.deepEqual([dev.type, dev.label], ['fpga-nexys2', 'nexys2']);
  const c = await ok('check_syntax', { project: 'T7410' });
  assert.deepEqual(c.data.warnings ?? [], [], c.text);
  // (a folder the user renamed: kept with the next board)
  await ok('rename_file', { project: 'T7410', from: 'nexys2', to: 'lab3' });
  const k = await ok('set_design_properties', { project: 'T7410', board: 'basys2' });
  assert.ok(!k.text.includes('Its device\'s folder'), k.text);
  assert.ok((await P.fileTree('T7410')).some((f) => f.startsWith('lab3/src/')));
});

// #7409: rename_file to a path outside the device's folder: the file in that folder, the message naming where it went
test('#7409 rename_file into another folder typed outside the device\'s folder: in it, the message its new path', async () => {
  const { folder } = await movedExample('blinky-fpga', 'R7409');
  const r = await ok('rename_file', { project: 'R7409', from: `${folder}/src/knight.vhd`, to: 'rtl/core/knight.vhd' });
  assert.equal(r.text, `Rename: ${folder}/src/knight.vhd → ${folder}/rtl/core/knight.vhd.`);
  assert.deepEqual([r.data.from, r.data.to], [`${folder}/src/knight.vhd`, `${folder}/rtl/core/knight.vhd`]);
  const tree = await P.fileTree('R7409');
  assert.ok(tree.includes(`${folder}/rtl/core/knight.vhd`) && !tree.includes('rtl/core/knight.vhd'), tree.join(', '));
  assert.ok((await P.readProject('R7409')).files.some((f) => f.path === `${folder}/rtl/core/knight.vhd`));
  // (the path as typed checked first, as the other file tools check it, then in the device's folder, #7556: the project's
  // folder, silinx.json by any spelling, a path leaving the project refused with their own messages, nothing renamed)
  for (const [to, message] of [['./', "'./': invalid path: the project's folder, not a file's path"], ['silinx.json', "silinx.json is the project's description"],
    ['\u017Filinx.json', "silinx.json is the project's description"], ['../x.vhd', "'../x.vhd': invalid path: path leaves the project ('..')"]]) {
    const r = await call('rename_file', { project: 'R7409', from: `${folder}/rtl/core/knight.vhd`, to });
    assert.deepEqual([r.isError, r.text], [true, `rename_file: ${message}`], to);
  }
  assert.ok((await P.fileTree('R7409')).includes(`${folder}/rtl/core/knight.vhd`));
  // (one typed in lib/, the shared scope: as typed, #7428)
  const l = await ok('rename_file', { project: 'R7409', from: `${folder}/src/sevenseg.v`, to: 'lib/sevenseg.v' });
  assert.equal(l.text, `Rename: ${folder}/src/sevenseg.v → lib/sevenseg.v.`);
  assert.ok((await P.fileTree('R7409')).includes('lib/sevenseg.v'));
  await ok('rename_file', { project: 'R7409', from: 'lib/sevenseg.v', to: `${folder}/src/sevenseg.v` });
  // (one typed in its folder, as typed; the project checking with no warnings)
  const k = await ok('rename_file', { project: 'R7409', from: `${folder}/rtl/core/knight.vhd`, to: `${folder}/src/knight.vhd` });
  assert.equal(k.text, `Rename: ${folder}/rtl/core/knight.vhd → ${folder}/src/knight.vhd.`);
  const c = await ok('check_syntax', { project: 'R7409' });
  assert.deepEqual(c.data.warnings ?? [], [], c.text);
});

// #7530: a drawing removed from the project and added back (add_to_project): its HDL file with it, in the device's folder
// and in lib/ (the Library's) alike; the project checking as before, no warnings
test('#7530 add_to_project of a drawing removed: its HDL file back with it, in the device\'s folder and in lib/', async () => {
  const { folder } = await movedExample('traffic-fpga', 'A7530');
  const listed = async () => (await P.readProject('A7530')).files.map((f) => f.path);
  const back = async (draw, hdl) => {
    await ok('remove_from_project', { project: 'A7530', path: draw, in_use: 'remove' });   // (lib/'s used: asked, #8231)
    assert.ok(!(await listed()).includes(hdl));
    const r = await ok('add_to_project', { project: 'A7530', path: draw });
    assert.equal(r.text, `${draw} and its HDL file ${hdl} added to the project.`);
    assert.equal(r.data.hdl, hdl);
    assert.ok((await listed()).includes(hdl), (await listed()).join(', '));
    assert.deepEqual((await P.readProject('A7530')).excluded ?? [], []);
    const c = await ok('check_syntax', { project: 'A7530' });
    assert.equal(c.text, 'Process "Check Syntax" of <top> completed successfully (43 signals, 32 processes).');
    assert.deepEqual(c.data.warnings ?? [], [], c.text);
  };
  await back(`${folder}/src/lamps.bool.json`, `${folder}/src/lamps.vhd`);
  await ok('move_to_library', { project: 'A7530', module: 'lamps' });
  await back('lib/lamps.bool.json', 'lib/lamps.vhd');
  // (its HDL file in the project already: the drawing alone, as before)
  await ok('remove_from_project', { project: 'A7530', path: 'lib/lamps.bool.json', in_use: 'remove' });
  await ok('add_to_project', { project: 'A7530', path: 'lib/lamps.vhd' });
  assert.equal((await ok('add_to_project', { project: 'A7530', path: 'lib/lamps.bool.json' })).text, 'lib/lamps.bool.json added to the project.');
});

// #7592: new_source's location names one of the project's places, as New Source's list of them: the bench's (the root's
// src/, sim/), the device's folder and its sub-folders, the Library's (lib/, lib/sim); no language asked: the place's
test('#7592 new_source: the location one of the project\'s places, the bench\'s, the device\'s, the Library\'s; the place\'s language', async () => {
  const { folder } = await movedExample('traffic-fpga', 'P7592');
  const made = async (args, file) => { const r = await ok('new_source', { project: 'P7592', ...args }); assert.ok((await P.fileTree('P7592')).includes(file), `${file}: ${r.text}`); return r; };
  await made({ type: 'module', name: 'glue', location: 'src' }, 'src/glue.vhd');
  await made({ type: 'test_bench', name: 'tb_glue', module: 'glue', location: 'sim' }, 'sim/tb_glue.vhd');
  await made({ type: 'boolean', name: 'common', location: 'lib' }, 'lib/common.bool.json');
  await made({ type: 'module', name: 'dev', location: `${folder}/src` }, `${folder}/src/dev.vhd`);
  await made({ type: 'module', name: 'sub', location: `${folder}/src/rtl` }, `${folder}/src/rtl/sub.vhd`);
  // (no language: the project's Preferred Language, its VHDL standard, #6147)
  assert.match(await P.readFile('P7592', `${folder}/src/dev.vhd`), /entity dev is/);
  // (the bench's and the Library's: no language of their own, a module its device's)
  const r = await call('new_source', { project: 'P7592', type: 'module', name: 'v', location: 'lib', language: 'verilog' });
  assert.deepEqual([r.isError, r.text], [true, 'new_source: language: a Library source has no language: a module takes its device\'s when it is part of one']);
  const c = await ok('check_syntax', { project: 'P7592' });
  assert.deepEqual(c.data.warnings ?? [], [], c.text);
});

// #7427 (the two scopes' phase B): the bench's own modules at the project's root, src/ and sim/: new_source's node bench, in
// a single device project as in a multi-device one; the device's sources in its folder as before
test('#7427 new_source node bench: the bench\'s module in src/, its test bench in sim/; the device\'s in its folder', async () => {
  await ok('new_project', { name: 'B7427', board: 'basys2' });
  await ok('project_info', { project: 'B7427' });
  // (no language for the bench's: a module takes its device's when it is part of one, #7483; the project's, VHDL, its file's)
  const no = await call('new_source', { project: 'B7427', type: 'fsm', name: 'ctl', language: 'verilog', node: 'bench' });
  assert.deepEqual([no.isError, no.text], [true, 'new_source: language: the bench\'s source has no language: a module takes its device\'s when it is part of one']);
  const nh = await call('new_source', { project: 'B7427', type: 'module', name: 'blink', language: 'vhdl', node: 'bench' });
  assert.equal(nh.isError, true, nh.text);
  const m = await ok('new_source', { project: 'B7427', type: 'module', name: 'blink', node: 'bench' });
  assert.match(m.text, /src\/blink\.vhd/);
  const tb = await ok('test_bench_wizard', { project: 'B7427', module: 'blink' });
  assert.ok(tb.text, tb.text);
  const d = await ok('new_source', { project: 'B7427', type: 'module', name: 'core', language: 'vhdl' });
  const tree = await P.fileTree('B7427');
  assert.ok(tree.includes('src/blink.vhd'), tree.join(', '));
  assert.ok(tree.includes('basys2/src/core.vhd'), d.text);
  assert.ok(tree.includes('sim/tb_blink.vhd'), tree.join(', '));   // (its test bench the bench's, at the root's sim/)
  assert.ok(!tree.includes('basys2/src/blink.vhd') && !tree.includes('basys2/sim/tb_blink.vhd'));
  // (#7484: its drawings and sub-circuits at the root too; constraints, IP and a microcontroller's program refused, said;
  // Silinx HLS's C the bench's, #8132)
  await ok('new_source', { project: 'B7427', type: 'fsm', name: 'ctl', node: 'bench' });
  await ok('new_source', { project: 'B7427', type: 'circuit', name: 'sub', node: 'bench' });
  const t2 = await P.fileTree('B7427');
  assert.ok(t2.includes('src/ctl.fsm.json') && t2.includes('src/sub.circ.json'), t2.join(', '));
  await ok('new_source', { project: 'B7427', type: 'c', name: 'xc', node: 'bench' });
  assert.ok((await P.fileTree('B7427')).includes('src/xc.c'));
  const NOTE = ': its drawings and HDL modules (virtual chips), Silinx HLS\'s C and C++, register maps, memory files, sub-circuits and test benches; constraints, IP and programs are a device\'s';
  for (const [type, label] of [['ps', 'PS Program (Zynq)'], ['sketch', 'Arduino Sketch']]) {
    const r = await call('new_source', { project: 'B7427', type, name: `x${type}`, node: 'bench' });
    assert.deepEqual([r.isError, r.text], [true, `new_source: ${label}: not a source of the bench${NOTE}`]);
  }
});

// #7529: a single device renamed by edit_circuit's set label on its part: its folder with it, its files, constraints and
// drawings' links following, the bench part's label and paths; a reserved name, a taken one and no name refused, nothing
// written; Check Syntax as before
test('#7529 edit_circuit renames a single device: its folder with it; refusals', async () => {
  await ok('new_project_from_example', { name: 'R7529', example: 'traffic-fpga' });
  const bench = JSON.parse(await P.readFile('R7529', 'bench.circ.json'));
  const dev = bench.parts.find((p) => p.label === 'basys2');
  const r = await ok('edit_circuit', { project: 'R7529', path: 'bench.circ.json', operations: [{ op: 'set', id: dev.id, label: 'crossing' }] });
  assert.match(r.text, /^The device basys2 renamed crossing, its folder with it\.$/m);
  const tree = await P.fileTree('R7529');
  assert.ok(tree.includes('crossing/src/traffic.fsm.json') && !tree.some((f) => f.startsWith('basys2/')), tree.join(', '));
  assert.equal((await P.readProject('R7529')).constraints, 'crossing/constraints/top.ucf');   // (named after its top, #8302)
  assert.equal(JSON.parse(await P.readFile('R7529', 'crossing/src/traffic.fsm.json')).generatedFile, 'crossing/src/traffic.vhd');
  const part = JSON.parse(await P.readFile('R7529', 'bench.circ.json')).parts.find((p) => p.id === dev.id);
  assert.equal(part.label, 'crossing');
  const s = await ok('check_syntax', { project: 'R7529' });
  assert.doesNotMatch(s.text, /ERROR|WARNING/, s.text);
  for (const [to, msg] of [['lib', 'lib is a reserved name of the project (its root\'s src, sim, lib, constraints, build, labs): name the device otherwise'],
    // (build/, Silinx's outputs, and labs/, New Source's guided labs: the root's too, though no build/ is there yet, #8610)
    ['build', 'build is a reserved name of the project (its root\'s src, sim, lib, constraints, build, labs): name the device otherwise'],
    ['Labs', 'labs is a reserved name of the project (its root\'s src, sim, lib, constraints, build, labs): name the device otherwise'],
    ['9x', '\'9x\' is no device\'s name: a letter, then letters, digits and _']]) {
    const x = await call('edit_circuit', { project: 'R7529', path: 'bench.circ.json', operations: [{ op: 'set', id: dev.id, label: to }] });
    assert.deepEqual([x.isError, x.text], [true, `edit_circuit: operation 0 (set): ${msg} (nothing written)`]);
  }
  await ok('write_file', { project: 'R7529', path: 'other/x.txt', text: 'x\n' });
  const t = await call('edit_circuit', { project: 'R7529', path: 'bench.circ.json', operations: [{ op: 'set', id: dev.id, label: 'other' }] });
  assert.deepEqual([t.isError, t.text], [true, 'edit_circuit: operation 0 (set): other/ exists already in the project: name the device otherwise (nothing written)']);
  assert.ok((await P.fileTree('R7529')).includes('crossing/src/traffic.fsm.json'), 'nothing moved');
});

test('#9254 edit_circuit renames a processor board alone: its folder and its program with it', async () => {
  await ok('new_project', { name: 'R9254', start: 'single', board: 'pico' });
  const r = await ok('edit_circuit', { project: 'R9254', path: 'bench.circ.json', operations: [{ op: 'set', id: 'RP1', label: 'blinker' }] });
  assert.match(r.text, /^RP1: its device pico renamed blinker\nfolder pico\/ renamed blinker\/$/m);
  assert.deepEqual((await P.fileTree('R9254')).filter((f) => !f.startsWith('build/')), ['bench.circ.json', 'blinker/main.py']);
  const part = JSON.parse(await P.readFile('R9254', 'bench.circ.json')).parts.find((p) => p.id === 'RP1');
  assert.deepEqual([part.label, part.firmware], ['blinker', 'blinker/main.py']);
});
