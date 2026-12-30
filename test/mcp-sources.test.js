// The MCP server's tools of a project's sources (#2674, server/mcp-sources.js): unset_top, remove_from_project and
// add_to_project, rename_file, delete_file and delete_project, on the examples (traffic: an FSM and a truth table
// linked to their HDL files; gates: a schematic); every result's text, Check Syntax's after each change (no warnings,
// or its error), the tops a removal leaves, and the errors.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-sources-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true); assert.equal(r.text, `${name}: ${message}`); };
const files = async name => (await P.readProject(name)).files.map(f => f.path).sort();
const drawingLink = (name, f) => JSON.parse(fs.readFileSync(path.join(P.projectDir(name), f), 'utf8')).generatedFile;

test('unset_top: the top module, the test bench; nothing to unset', async () => {
  await ok('new_project_from_example', { name: 'u', example: 'traffic-fpga' });
  assert.equal((await ok('unset_top', { project: 'u', simulation: true })).text, 'Top-level simulation module \'tb_traffic\' unset: the project has no test bench (set_top makes one).');
  assert.equal((await ok('unset_top', { project: 'u', simulation: true })).text, 'The project \'u\' has no test bench: nothing to unset.');
  const r = await ok('unset_top', { project: 'u' });
  assert.equal(r.text, 'Top-level module \'top\' unset: the project has no top module (set_top makes one).');
  assert.deepEqual([r.data.top, r.data.simTop], [null, null]);
  assert.equal((await ok('unset_top', { project: 'u' })).text, 'The project \'u\' has no top module: nothing to unset.');
});

test('remove_from_project / add_to_project: a drawing with its HDL file, Check Syntax\'s error, then back', async () => {
  await ok('new_project_from_example', { name: 'r', example: 'traffic-fpga' });
  assert.equal((await ok('check_syntax', { project: 'r' })).text, 'Process "Check Syntax" of <top> completed successfully (43 signals, 32 processes).');
  const r = await ok('remove_from_project', { project: 'r', path: 'basys2/src/lamps.bool.json' });
  assert.equal(r.text, 'Removed basys2/src/lamps.bool.json and its HDL file basys2/src/lamps.vhd from the project (the files are kept in the project folder).');
  assert.deepEqual(r.data.removed, ['basys2/src/lamps.bool.json', 'basys2/src/lamps.vhd']);
  assert.ok(fs.existsSync(path.join(P.projectDir('r'), 'basys2/src/lamps.vhd')));
  assert.ok(!(await files('r')).includes('basys2/src/lamps.vhd'));
  assert.deepEqual((await P.readProject('r')).excluded, ['basys2/src/lamps.bool.json']);
  assert.equal((await ok('check_syntax', { project: 'r' })).text, 'ERROR:HDLCompiler - "basys2/src/top.vhd" Line 106: module/entity \'lamps\' not found (instance \'u_lamps\')\nProcess "Check Syntax" of <top> failed (1 error(s), 0 warning(s)).');
  await fails('remove_from_project', { project: 'r', path: 'basys2/src/lamps.bool.json' }, '\'basys2/src/lamps.bool.json\' is not in the project (add_to_project brings it back)');
  // back: the drawing, its HDL file with it (#7530)
  assert.equal((await ok('add_to_project', { project: 'r', path: 'basys2/src/lamps.bool.json' })).text, 'basys2/src/lamps.bool.json and its HDL file basys2/src/lamps.vhd added to the project.');
  assert.equal((await ok('add_to_project', { project: 'r', path: 'basys2/src/lamps.vhd' })).text, 'basys2/src/lamps.vhd is in the project already.');
  assert.deepEqual((await P.readProject('r')).excluded, []);
  assert.equal((await ok('check_syntax', { project: 'r' })).text, 'Process "Check Syntax" of <top> completed successfully (43 signals, 32 processes).');
  // the drawing alone (with_hdl false): its HDL file stays
  assert.equal((await ok('remove_from_project', { project: 'r', path: 'basys2/src/lamps.bool.json', with_hdl: false })).text, 'Removed basys2/src/lamps.bool.json from the project (the file is kept in the project folder).');
  assert.ok((await files('r')).includes('basys2/src/lamps.vhd'));
});

// (#5720: several sources at once, as a selection of the Design pane; the files deleted too, into the .trash)
test('remove_from_project of several files (paths): each checked first, a drawing with its HDL file; delete: the files into the .trash', async () => {
  await ok('new_project_from_example', { name: 'mkeep', example: 'traffic-fpga' });
  const dir = P.projectDir('mkeep'), there = f => fs.existsSync(path.join(dir, f));
  // one path wrong: nothing removed
  await fails('remove_from_project', { project: 'mkeep', paths: ['basys2/src/lamps.bool.json', 'basys2/src/nope.vhd'] }, 'no file \'basys2/src/nope.vhd\' in the project \'mkeep\'');
  await fails('remove_from_project', { project: 'mkeep', path: 'basys2/src/top.vhd', paths: ['basys2/src/top.vhd'] }, 'path or paths, not both');
  await fails('remove_from_project', { project: 'mkeep', paths: [] }, 'paths: the files\' paths in the project (project_info)');
  assert.ok((await files('mkeep')).includes('basys2/src/lamps.vhd'));
  // kept in the folder: the drawing with its HDL file (named too: once), a plain HDL file
  const k = await ok('remove_from_project', { project: 'mkeep', paths: ['basys2/src/lamps.bool.json', 'basys2/src/lamps.vhd', 'basys2/src/top.vhd'] });
  assert.equal(k.text, ['WARNING: The top-level module \'top\' is no longer in the project: set the top module (set_top).',
    'Removed basys2/src/lamps.bool.json and its HDL file basys2/src/lamps.vhd from the project (the files are kept in the project folder).',
    'Removed basys2/src/top.vhd from the project (the file is kept in the project folder).'].join('\n'));
  assert.deepEqual([k.data.removed, k.data.deleted, k.data.trashed], [['basys2/src/lamps.bool.json', 'basys2/src/lamps.vhd', 'basys2/src/top.vhd'], [], undefined]);
  assert.ok(['basys2/src/lamps.bool.json', 'basys2/src/lamps.vhd', 'basys2/src/top.vhd'].every(there));
  assert.deepEqual((await P.readProject('mkeep')).excluded, ['basys2/src/lamps.bool.json']);
  // deleted: the state diagram with its HDL file, and a constraints file; out of the folder, into the .trash
  await ok('new_project_from_example', { name: 'mdel', example: 'traffic-fpga' });
  const pj = await P.readProject('mdel');
  const fsm = (await P.fileTree('mdel')).find(f => /\.fsm\.json$/.test(f)), fsmHdl = drawingLink('mdel', fsm);
  const d = await ok('remove_from_project', { project: 'mdel', paths: [fsm, pj.constraints], delete: true });
  assert.equal(d.text, [`Removed ${fsm} and its HDL file ${fsmHdl} from the project and deleted them (moved to the workspace's .trash folder).`,
    `Removed ${pj.constraints} from the project and deleted it (moved to the workspace's .trash folder).`].join('\n'));
  assert.deepEqual([d.data.removed, d.data.deleted], [[fsm, fsmHdl, pj.constraints], [fsm, fsmHdl, pj.constraints]]);
  assert.equal(d.data.trashed.length, 3);
  for (const t of d.data.trashed) assert.ok(fs.existsSync(path.join(P.workspaceDir(), t)), t);
  const dir2 = P.projectDir('mdel');
  assert.ok(![fsm, fsmHdl, pj.constraints].some(f => fs.existsSync(path.join(dir2, f))));
  const after2 = await P.readProject('mdel');
  assert.ok(!after2.files.some(f => f.path === fsmHdl));
  assert.deepEqual([after2.excluded || [], after2.constraints || null], [[], null]);
  assert.ok(!(await P.fileTree('mdel')).includes(fsm));
});

test('remove_from_project: the top\'s file, the tops it leaves (none, or the one root of the view)', async () => {
  await ok('new_project_from_example', { name: 'g', example: 'gates-fpga' });
  const r = await ok('remove_from_project', { project: 'g', path: 'basys2/src/gates.sch.json' });
  assert.equal(r.text, 'INFO: The top-level module \'gates\' is no longer in the project, nor any other module.\nRemoved basys2/src/gates.sch.json and its HDL file basys2/src/gates.vhd from the project (the files are kept in the project folder).');
  assert.deepEqual([r.data.top, r.data.simTop], [null, 'tb_gates']);
  // several roots left: a warning, no top
  await ok('new_project_from_example', { name: 't2', example: 'traffic-fpga' });
  const s = await ok('remove_from_project', { project: 't2', path: 'basys2/src/top.vhd' });
  assert.equal(s.text, 'WARNING: The top-level module \'top\' is no longer in the project: set the top module (set_top).\nRemoved basys2/src/top.vhd from the project (the file is kept in the project folder).');
  assert.equal(s.data.top, null);
  // one root left: the top
  await ok('new_project', { name: 'one' });
  await ok('write_file', { project: 'one', path: 'basys2/src/a.vhd', text: 'entity a is end;\narchitecture r of a is begin end;\n' });
  await ok('write_file', { project: 'one', path: 'basys2/src/b.vhd', text: 'entity b is end;\narchitecture r of b is begin end;\n' });
  await ok('set_top', { project: 'one', top: 'a' });
  const o = await ok('remove_from_project', { project: 'one', path: 'basys2/src/a.vhd' });
  assert.equal(o.text, 'INFO: The top-level module \'a\' is no longer in the project: the top is now \'b\' (another one: set_top).\nRemoved basys2/src/a.vhd from the project (the file is kept in the project folder).');
  assert.equal((await P.readProject('one')).top, 'b');
});

test('rename_file: a file and a folder, the project\'s files, the drawings\' links, Check Syntax as before', async () => {
  await ok('new_project_from_example', { name: 'n', example: 'traffic-fpga' });
  // (a path typed outside the device's folder: in it, #7409)
  const r = await ok('rename_file', { project: 'n', from: 'basys2/src/lamps.vhd', to: 'hdl/lamps.vhd' });
  assert.equal(r.text, 'Rename: basys2/src/lamps.vhd → basys2/hdl/lamps.vhd (the link of basys2/src/lamps.bool.json updated).');
  assert.equal(drawingLink('n', 'basys2/src/lamps.bool.json'), 'basys2/hdl/lamps.vhd');
  const f = await ok('rename_file', { project: 'n', from: 'basys2/src', to: 'basys2/rtl' });
  assert.equal(f.text, 'Rename: basys2/src → basys2/rtl (the link of basys2/rtl/traffic.fsm.json updated).');
  assert.equal(drawingLink('n', 'basys2/rtl/traffic.fsm.json'), 'basys2/rtl/traffic.vhd');
  assert.deepEqual(await files('n'), ['basys2/hdl/lamps.vhd', 'basys2/rtl/sevenseg.v', 'basys2/rtl/timer.vhd', 'basys2/rtl/top.vhd', 'basys2/rtl/traffic.vhd', 'basys2/sim/tb_traffic.vhd']);
  assert.equal((await ok('check_syntax', { project: 'n' })).text, 'Process "Check Syntax" of <top> completed successfully (43 signals, 32 processes).');
  // the constraints file follows
  await ok('rename_file', { project: 'n', from: 'basys2/constraints/top.ucf', to: 'basys2/constraints/basys2.ucf' });   // (top.ucf: named after its top, #8302)
  assert.equal((await P.readProject('n')).constraints, 'basys2/constraints/basys2.ucf');
  assert.equal((await ok('rename_file', { project: 'n', from: 'basys2/rtl/top.vhd', to: './basys2/rtl/top.vhd' })).text, 'basys2/rtl/top.vhd: the same path, nothing renamed.');
  assert.equal((await ok('rename_file', { project: 'n', from: 'basys2/rtl/top.vhd', to: './rtl/top.vhd' })).text, 'basys2/rtl/top.vhd: the same path, nothing renamed.');
  await fails('rename_file', { project: 'n', from: 'basys2/rtl/top.vhd', to: 'rtl/timer.vhd' }, '\'basys2/rtl/timer.vhd\' already exists');
  await fails('rename_file', { project: 'n', from: 'basys2/rtl/none.vhd', to: 'rtl/x.vhd' }, 'file \'basys2/rtl/none.vhd\' not found');
  await fails('rename_file', { project: 'n', from: 'basys2/rtl', to: 'basys2/rtl/inner' }, 'cannot move \'basys2/rtl\' into itself');
  // (#11715: a folder, and a file, that a drawing links to: one noted change, refused in the same words as one that none does)
  await fails('rename_file', { project: 'n', from: 'basys2/rtl', to: 'basys2/.rtl' }, "'basys2/.rtl': not renamed: hidden file or folder ('.rtl')");
  await fails('rename_file', { project: 'n', from: 'basys2/hdl/lamps.vhd', to: 'basys2/rtl/timer.vhd' }, "'basys2/rtl/timer.vhd' already exists");
  await fails('rename_file', { project: 'n', from: 'basys2/hdl/lamps.vhd', to: 'basys2/.hdl/lamps.vhd' }, "'basys2/.hdl/lamps.vhd': not renamed: hidden file or folder ('.hdl')");
  await fails('rename_file', { project: 'n', from: 'silinx.json', to: 'x.json' }, 'silinx.json is the project\'s description');
  await fails('rename_file', { project: 'n', from: 'basys2/rtl/top.vhd', to: '../top.vhd' }, "'../top.vhd': invalid path: path leaves the project ('..')");
  await fails('rename_file', { project: 'n', from: 'basys2/rtl/top.vhd', to: 'build/top.vhd' }, 'build/ is written by Silinx itself');
  await fails('rename_file', { project: 'n', from: 'basys2/rtl/top.vhd', to: '.hidden/top.vhd' }, '\'basys2/.hidden/top.vhd\': not renamed: hidden file or folder (\'.hidden\')');   // (the import gate's message, as Rename's, #2973)
});

// #3537: a file system error as the HTTP API answers it: the project's path and a plain message, no absolute path
test('write_file / rename_file / delete_file: a path onto a folder or through a file, by its path in the project (#3537)', async () => {
  await ok('new_project_from_example', { name: 'fse', example: 'gates-fpga' });
  await fails('write_file', { project: 'fse', path: 'basys2/src', text: 'x' }, '\'basys2/src\' is a folder, not a file');
  await fails('write_file', { project: 'fse', path: 'basys2/src/gates.vhd/b.v', text: 'module b; endmodule\n' }, '\'basys2/src/gates.vhd\' is a file, not a folder');
  await fails('rename_file', { project: 'fse', from: 'basys2/sim/tb_gates.vhd', to: 'basys2/src/gates.vhd/tb.vhd' }, '\'basys2/src/gates.vhd\' is a file, not a folder');
  await fails('delete_file', { project: 'fse', path: 'basys2/src/none.vhd' }, 'no file or folder \'basys2/src/none.vhd\' in the project \'fse\'');
  assert.deepEqual(await files('fse'), ['basys2/sim/tb_gates.vhd', 'basys2/src/gates.vhd']);
  const tree = await P.fileTree('fse');
  assert.ok(tree.includes('basys2/sim/tb_gates.vhd') && tree.includes('basys2/src/gates.vhd'));
  // P.deleteFile itself: nothing at the path is nothing to do, unless it must exist (the route's, the MCP's)
  assert.deepEqual(await P.deleteFile('fse', 'basys2/src/none.vhd'), { trashed: null });
  await assert.rejects(P.deleteFile('fse', 'basys2/src/none.vhd', { mustExist: true }), { status: 404, message: 'no file or folder \'basys2/src/none.vhd\' in the project \'fse\'' });
});

test('delete_file: a drawing\'s HDL file (the drawing\'s HDL made from it then), a folder; delete_project', async () => {
  await ok('new_project_from_example', { name: 'd', example: 'gates-fpga' });
  const r = await ok('delete_file', { project: 'd', path: 'basys2/src/gates.vhd' });
  assert.equal(r.text, `basys2/src/gates.vhd deleted (moved to the workspace's .trash folder: ${r.data.trashed}).`);
  assert.match(r.data.trashed, /^\.trash\/d-\d+\/basys2\/src\/gates\.vhd$/);   // (#3364: into the workspace's .trash)
  assert.ok(fs.existsSync(path.join(P.workspaceDir(), r.data.trashed)));
  assert.ok(!fs.existsSync(path.join(P.projectDir('d'), 'basys2/src/gates.vhd')));
  assert.deepEqual(await files('d'), ['basys2/sim/tb_gates.vhd']);
  // the schematic is a module by itself again (#231): the top stays, Check Syntax as before
  assert.equal(r.data.top, 'gates');
  assert.equal((await ok('check_syntax', { project: 'd' })).text, 'Process "Check Syntax" of <gates> completed successfully (22 signals, 21 processes).');
  const f = await ok('delete_file', { project: 'd', path: 'basys2/src' });
  assert.equal(f.text, `INFO: The top-level module 'gates' is no longer in the project, nor any other module.\nbasys2/src deleted (a folder: 1 file(s); moved to the workspace's .trash folder: ${f.data.trashed}).`);
  await fails('delete_file', { project: 'd', path: 'basys2/src' }, 'no file or folder \'basys2/src\' in the project \'d\'');
  await fails('delete_file', { project: 'd', path: 'silinx.json' }, 'silinx.json is the project\'s description');
  await fails('delete_file', { project: 'd', path: '.' }, "'.': invalid path: the project's folder, not a file's path");
  // the project: into the workspace's .trash
  assert.equal((await ok('delete_project', { project: 'd' })).text, 'Project \'d\' deleted (moved to the workspace\'s .trash folder).');
  assert.ok(!fs.existsSync(P.projectDir('d')));
  assert.ok(fs.readdirSync(path.join(P.workspaceDir(), '.trash')).some(n => /^d-\d+$/.test(n)));
  await fails('delete_project', { project: 'd' }, 'no project \'d\' in the workspace');
});

test('delete_project: several projects (#5785), every one checked before any is deleted; a process running, a share refused', async () => {
  for (const n of ['m1', 'm2', 'm3']) await P.createProject({ name: n });
  // (a missing one among them: none deleted)
  await fails('delete_project', { projects: ['m1', 'none'] }, 'no project \'none\' in the workspace');
  assert.ok(fs.existsSync(P.projectDir('m1')));
  // (one whose process runs: none deleted, the interface's message)
  const { createJob } = await import('../server/jobs.js');
  let end;
  const job = createJob('implement', () => new Promise(r => { end = r; }), { meta: { project: 'm2' } });
  await fails('delete_project', { projects: ['m1', 'm2'] }, '\'m2\' is not deleted while a process of it runs: stop it (or wait for it to finish) first');
  end();
  while (job.status === 'running') await new Promise(r => setTimeout(r, 5));
  assert.ok(fs.existsSync(P.projectDir('m1')));
  await fails('delete_project', { project: 'm1', projects: ['m2'] }, 'project or projects, not both');
  await fails('delete_project', { projects: [] }, 'project or projects: the projects to delete (list_projects)');
  await fails('delete_project', {}, 'project or projects: the projects to delete (list_projects)');
  // (each once, in its order: a line each)
  const r = await ok('delete_project', { projects: ['m3', 'm1', 'M1'] });
  assert.equal(r.text, 'Project \'m3\' deleted (moved to the workspace\'s .trash folder).\nProject \'m1\' deleted (moved to the workspace\'s .trash folder).');
  assert.deepEqual(r.data, { projects: ['m3', 'm1'], deleted: true });
  assert.ok(!fs.existsSync(P.projectDir('m1')) && !fs.existsSync(P.projectDir('m3')) && fs.existsSync(P.projectDir('m2')));
  assert.deepEqual((await ok('delete_project', { project: 'm2' })).data, { projects: ['m2'], deleted: true, project: 'm2' });
});

test('a hidden file or folder of a project (.git, .env, .vscode) refused by every tool that takes a path (#3035); an ordinary file and a report of build/ read as before', async () => {
  await ok('new_project_from_example', { name: 'h', example: 'traffic-fpga' });
  const dir = P.projectDir('h');
  fs.mkdirSync(path.join(dir, '.git/hooks'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.git/config'), '[remote "origin"]\n\turl = https://token@example.com/r.git\n');
  fs.writeFileSync(path.join(dir, '.env'), 'KEY=1\n');
  fs.mkdirSync(path.join(dir, '.vscode'));
  fs.writeFileSync(path.join(dir, '.vscode/x.fsm.json'), fs.readFileSync(path.join(dir, 'basys2/src/traffic.fsm.json')));
  fs.writeFileSync(path.join(dir, '.git/x.c'), 'int f(int a) { return a; }\n');
  fs.symlinkSync('.git', path.join(dir, 'gitlink'), process.platform === 'win32' ? 'junction' : 'dir');   // (a link in the project to it)
  await fails('read_file', { project: 'h', path: 'basys2/src/../.git/config' }, "'basys2/src/../.git/config': invalid path: path leaves the project ('..')");   // (#3598)
  for (const p of ['.git/config', './.git/config', '.env', 'gitlink/config'])
    await fails('read_file', { project: 'h', path: p }, `'${p}': a hidden file or folder cannot be read`);
  await fails('write_file', { project: 'h', path: '.git/hooks/pre-commit', text: 'x' }, '\'.git/hooks/pre-commit\': a hidden file or folder cannot be written');
  await fails('write_file', { project: 'h', path: 'gitlink/hooks/pre-commit', text: 'x' }, '\'gitlink/hooks/pre-commit\': a hidden file or folder cannot be written');
  await fails('rename_file', { project: 'h', from: '.git', to: 'gitcopy' }, '\'.git\': a hidden file or folder cannot be renamed');
  await fails('rename_file', { project: 'h', from: '.git/config', to: 'config' }, '\'.git/config\': a hidden file or folder cannot be renamed');
  await fails('delete_file', { project: 'h', path: '.git' }, '\'.git\': a hidden file or folder cannot be deleted');
  await fails('delete_file', { project: 'h', path: '.git/config' }, '\'.git/config\': a hidden file or folder cannot be deleted');
  await fails('remove_from_project', { project: 'h', path: '.env' }, '\'.env\': a hidden file or folder cannot be removed');
  await fails('add_to_project', { project: 'h', path: '.git/x.vhd' }, '\'.git/x.vhd\': a hidden file or folder cannot be added');
  await fails('rename_module', { project: 'h', module: 'timer', to: 'tick', file: '.git/tick.vhd' }, '\'.git/tick.vhd\': a hidden file or folder cannot be renamed');
  // the tools that read a drawing or a source a path names
  await fails('check_drawing', { project: 'h', file: '.vscode/x.fsm.json' }, '\'.vscode/x.fsm.json\': a hidden file or folder cannot be read');
  await fails('try_it', { project: 'h', file: '.vscode/x.fsm.json', cycles: [{}] }, '\'.vscode/x.fsm.json\': a hidden file or folder cannot be read');
  await fails('related_view', { project: 'h', path: '.vscode/x.fsm.json', view: 'translation' }, '\'.vscode/x.fsm.json\': a hidden file or folder cannot be read');
  await fails('convert_drawing', { project: 'h', path: '.vscode/x.fsm.json', to: 'asm' }, '\'.vscode/x.fsm.json\': a hidden file or folder cannot be read');
  await fails('hls', { action: 'simulation', project: 'h', path: '.git/x.c' }, '\'.git/x.c\': a hidden file or folder cannot be read');
  // nothing renamed, deleted or written; the git folder as it was
  assert.deepEqual(fs.readdirSync(path.join(dir, '.git')).sort(), ['config', 'hooks', 'x.c']);
  assert.deepEqual(fs.readdirSync(path.join(dir, '.git/hooks')), []);
  assert.ok(!fs.existsSync(path.join(dir, 'gitcopy')));
  // an ordinary file, a report of build/, a drawing: read as before
  assert.equal((await ok('read_file', { project: 'h', path: 'basys2/src/timer.vhd' })).text, fs.readFileSync(path.join(dir, 'basys2/src/timer.vhd'), 'utf8'));
  fs.mkdirSync(path.join(dir, 'build/open'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'build/open/top_stat.txt'), 'Number of cells: 12\n');
  assert.equal((await ok('read_file', { project: 'h', path: 'build/open/top_stat.txt' })).text, 'Number of cells: 12\n');
  assert.equal((await ok('check_drawing', { project: 'h', file: 'basys2/src/traffic.fsm.json' })).isError, false);
  await fails('read_file', { project: 'h', path: 'basys2/src/none.vhd' }, 'no file \'basys2/src/none.vhd\' in the project \'h\'');
  await fails('check_drawing', { project: 'h', file: 'basys2/src/none.fsm.json' }, 'no drawing \'basys2/src/none.fsm.json\' in the project \'h\'');
});

test('rename_module: its references, the drawing it is made from, the top; the file following or kept; Check Syntax and the test bench after', async () => {
  await ok('new_project_from_example', { name: 'm', example: 'traffic-fpga' });
  const r = await ok('rename_module', { project: 'm', module: 'traffic', to: 'crossing' });
  assert.equal(r.text, 'Rename: module \'traffic\' renamed to \'crossing\' (3 file(s) updated); basys2/src/traffic.fsm.json → basys2/src/crossing.fsm.json; basys2/src/traffic.vhd → basys2/src/crossing.vhd.\nbasys2/src/crossing.vhd updated from basys2/src/crossing.fsm.json');
  assert.equal(drawingLink('m', 'basys2/src/crossing.fsm.json'), 'basys2/src/crossing.vhd');
  assert.match(fs.readFileSync(path.join(P.projectDir('m'), 'basys2/src/top.vhd'), 'utf8'), /entity work\.crossing|: crossing\b|component crossing/i);
  // the top: renamed with its module
  assert.equal((await ok('rename_module', { project: 'm', module: 'top', to: 'traffic_top' })).data.top, 'traffic_top');
  // the file kept, or given
  assert.equal((await ok('rename_module', { project: 'm', module: 'timer', to: 'tick', file: 'keep' })).text, 'Rename: module \'timer\' renamed to \'tick\' (2 file(s) updated).');
  assert.equal((await ok('rename_module', { project: 'm', module: 'lamps', to: 'lights', file: 'rtl/lights.vhd' })).text,
    'Rename: module \'lamps\' renamed to \'lights\' (3 file(s) updated); basys2/src/lamps.bool.json → basys2/src/lights.bool.json; basys2/src/lamps.vhd → rtl/lights.vhd.\nrtl/lights.vhd updated from basys2/src/lights.bool.json');
  assert.deepEqual(await files('m'), ['basys2/sim/tb_traffic.vhd', 'basys2/src/crossing.vhd', 'basys2/src/sevenseg.v', 'basys2/src/timer.vhd', 'basys2/src/traffic_top.vhd', 'rtl/lights.vhd']);
  assert.equal((await ok('check_syntax', { project: 'm', simulation: true })).text, 'Process "Check Syntax" of <tb_traffic> completed successfully (44 signals, 34 processes).');
  const s = await ok('simulate', { project: 'm', time_ns: 100000, signals: [] });
  assert.deepEqual([s.data.failed, s.data.log.map(l => l.text), s.data.warnings], [false, ['Simulation finished OK'], []]);
  // a schematic's module
  await ok('new_project_from_example', { name: 'mg', example: 'gates-fpga' });
  assert.equal((await ok('rename_module', { project: 'mg', module: 'gates', to: 'gate_set' })).text,
    'Rename: module \'gates\' renamed to \'gate_set\' (4 file(s) updated); basys2/src/gates.sch.json → basys2/src/gate_set.sch.json; basys2/constraints/gates.ucf → basys2/constraints/gate_set.ucf; basys2/src/gates.vhd → basys2/src/gate_set.vhd.\nbasys2/src/gate_set.vhd updated from basys2/src/gate_set.sch.json');
  assert.equal(JSON.parse(fs.readFileSync(path.join(P.projectDir('mg'), 'basys2/src/gate_set.sch.json'), 'utf8')).name, 'gate_set');
  // (the bench's device its top renamed with it, #7941)
  assert.equal(JSON.parse(fs.readFileSync(path.join(P.projectDir('mg'), 'bench.circ.json'), 'utf8')).parts.find((x) => x.module).module, 'gate_set');
  assert.equal((await ok('check_syntax', { project: 'mg', simulation: true })).text, 'Process "Check Syntax" of <tb_gates> completed successfully (22 signals, 22 processes).');
  // the dialog's refusals
  for (const [args, message] of [
    [{ module: 'nosuch', to: 'x' }, 'no module \'nosuch\' in the project\'s HDL files (a drawing with no HDL file: write_file its name)'],
    [{ module: 'tick', to: 'signal' }, '\'signal\' is a reserved word of VHDL: choose another name.'],
    [{ module: 'tick', to: 'logic' }, '\'logic\' is a reserved word of SystemVerilog: choose another name.'],
    [{ module: 'tick', to: 'crossing' }, 'A module named \'crossing\' already exists in basys2. Choose another name.'],
    [{ module: 'tick', to: '9x' }, 'The module name must start with a letter and contain only letters, digits and _.'],
    [{ module: 'tick', to: 'tock', file: 'basys2/src/sevenseg.v' }, 'basys2/src/sevenseg.v already exists.'],
  ]) await fails('rename_module', { project: 'm', ...args }, message);
});

// #2877: the top set on a module another one instantiates (b under a): set_top, project_info, Check Syntax and
// synthesis on b alone, as the Design pane's root; a again: as before. The one warning, the pins' (no board), either way.
test('set_top on an instantiated module (#2877): project_info, Check Syntax and synthesis on it; the former parent again', { timeout: 120000 }, async () => {
  await ok('new_project', { name: 'nested' });
  await ok('write_file', { project: 'nested', path: 'basys2/src/a.vhd', text: 'library ieee; use ieee.std_logic_1164.all;\nentity a is port (x : in std_logic; y : out std_logic); end a;\narchitecture r of a is begin u_b : entity work.b port map (x => x, y => y); end r;\n' });
  await ok('write_file', { project: 'nested', path: 'basys2/src/b.v', text: 'module b(input x, output y); assign y = ~x; endmodule\n' });
  const PINS = 'WARNING: 2 port bit(s) have no LOC constraint (x, y): Silinx assigns free I/O pins automatically - do NOT program real hardware with this bitstream';
  for (const top of ['b', 'a']) {
    assert.equal((await ok('set_top', { project: 'nested', top })).text, `nested: top ${top}, test bench (none).`);
    const info = await ok('project_info', { project: 'nested' });
    assert.equal(info.data.top, top);
    assert.match(info.text, new RegExp(`^nested: top ${top}, `));
    assert.equal((await ok('check_syntax', { project: 'nested' })).text, `Process "Check Syntax" of <${top}> completed successfully (2 signals, 1 process).`);
    const synth = await ok('run_process', { project: 'nested', process: 'synthesize', log_lines: 3 });
    assert.equal(synth.text.split('\n').pop(), `Process "synthesize" of <${top}> completed successfully with 1 warning(s) (Silinx toolchain).`);
    assert.deepEqual(synth.data.errors, []);
    assert.deepEqual(synth.data.warnings, [PINS]);
  }
});

test('#3536 write_file / rename_file: a path by another case is the project\'s own spelling (on every system)', async () => {
  await ok('new_project_from_example', { name: 'cs', example: 'traffic-fpga' });
  const t = 'entity extra is end;\narchitecture r of extra is begin end;\n';
  assert.equal((await ok('write_file', { project: 'cs', path: 'BASYS2/SRC/extra.vhd', text: t })).text, `Created basys2/src/extra.vhd (${t.length} characters), added to the project.`);
  assert.equal((await ok('read_file', { project: 'cs', path: 'Basys2/Src/Extra.VHD' })).text, t);
  assert.equal((await ok('rename_file', { project: 'cs', from: 'BASYS2/SRC/extra.vhd', to: 'BASYS2/SIM/Extra.vhd' })).text, 'Rename: basys2/src/extra.vhd → basys2/sim/Extra.vhd.');
  await fails('rename_file', { project: 'cs', from: 'basys2/sim/Extra.vhd', to: 'BASYS2/SRC/TOP.vhd' }, '\'basys2/src/TOP.vhd\' already exists');
  assert.equal((await ok('rename_file', { project: 'cs', from: 'BASYS2/SRC/LAMPS.VHD', to: 'basys2/src/Lamps.vhd' })).text, 'Rename: basys2/src/lamps.vhd → basys2/src/Lamps.vhd (the link of basys2/src/lamps.bool.json updated).');
  assert.equal(drawingLink('cs', 'basys2/src/lamps.bool.json'), 'basys2/src/Lamps.vhd');
  assert.ok((await files('cs')).includes('basys2/sim/Extra.vhd') && (await files('cs')).includes('basys2/src/Lamps.vhd'));
  assert.deepEqual((await P.fileTree('cs')).filter(f => /extra|lamps\.vhd/i.test(f)), ['basys2/sim/Extra.vhd', 'basys2/src/Lamps.vhd']);
  assert.equal((await ok('check_syntax', { project: 'cs' })).text, 'Process "Check Syntax" of <top> completed successfully (43 signals, 32 processes).');
});

test('rename_project: as Rename Project… (#4641): renamed, its files and checks as before; a clash, an invalid name, the same name, a project that is not there', async () => {
  await ok('new_project_from_example', { name: 'rn', example: 'gates-fpga' });
  await ok('new_project', { name: 'rn_other' });
  const before = await files('rn');
  const r = await ok('rename_project', { project: 'rn', to: 'rn2' });
  assert.equal(r.text, 'Project \'rn\' renamed to \'rn2\'.');
  assert.deepEqual(r.data, { project: 'rn2', renamed: 'rn' });
  assert.ok(!fs.existsSync(P.projectDir('rn')));
  assert.deepEqual(await files('rn2'), before);
  assert.equal((await ok('check_syntax', { project: 'rn2' })).text, 'Process "Check Syntax" of <gates> completed successfully (22 signals, 21 processes).');
  assert.ok((await ok('list_projects', {})).data.projects.some(p => p.name === 'rn2'));
  await fails('rename_project', { project: 'rn2', to: 'RN_OTHER' }, 'a project named \'rn_other\' already exists: choose another name');
  await fails('rename_project', { project: 'rn2', to: '1rn' }, 'invalid project name \'1rn\': a letter, then up to 63 letters, digits, - and _');
  await fails('rename_project', { project: 'rn2', to: 'rn2' }, '\'rn2\' is the project\'s name already');
  await fails('rename_project', { project: 'rn', to: 'rn3' }, 'no project \'rn\' in the workspace');
  // a change of case alone
  assert.equal((await ok('rename_project', { project: 'rn2', to: 'Rn2' })).text, 'Project \'rn2\' renamed to \'Rn2\'.');
});

// (#4733) Add to Project of a constraints file, any family's format, makes it the project's constraints when it has none
// (the .ucf alone did), as the interface's; Remove from Project leaves none
test('#4733 add_to_project: a constraints file of every format is the project\'s constraints when it has none', async () => {
  // (each on a board of its family: a device takes its own family's constraints file alone, #6096, #7863)
  const BOARDS = { ucf: 'basys2', pcf: 'icestick', lpf: 'colorlight-i5', cst: 'tangnano20k', ccf: 'gatemate-evb', xdc: 'basys3' };
  for (const f of ['ucf', 'pcf', 'lpf', 'cst', 'ccf', 'xdc']) {
    const name = `k${f}`;
    await ok('new_project', { name, board: BOARDS[f] });
    await P.updateProject(name, pj => ({ ...pj, constraints: '' }));
    await ok('write_file', { project: name, path: `pins.${f}`, text: '' });
    const a = await ok('add_to_project', { project: name, path: `pins.${f}` });
    assert.equal(a.text, `pins.${f} added to the project.`, f);
    assert.equal((await P.readProject(name)).constraints, `pins.${f}`, f);
    assert.equal((await ok('add_to_project', { project: name, path: `pins.${f}` })).text, `pins.${f} is in the project already.`, f);
    assert.equal((await ok('remove_from_project', { project: name, path: `pins.${f}` })).text, `Removed pins.${f} from the project (the file is kept in the project folder).`, f);
    // (none: '' as it was written, or null once on its bench's part, #7191)
    assert.deepEqual([(await P.readProject(name)).constraints || '', (await P.readProject(name)).excluded], ['', [`pins.${f}`]], f);
  }
});

// (#4733) a removal keeps an HLS top whose HDL cannot be made for now (#2995), as the interface's fixMissingTops does: the
// MCP's reset it, nothing declaring it in the HDL
test('#4733 remove_from_project keeps the top of a C source whose HDL cannot be made for now', async () => {
  const { MSUM_C, MSUM_V, MDESC, EXT } = await import('./hls-blackbox-ports-lib.mjs');
  await ok('new_project', { name: 'hlstop' });
  for (const [p, text] of [['basys2/src/msum.json', JSON.stringify(MDESC(), null, 2)], ['basys2/src/msum.cpp', MSUM_C], ['basys2/src/msum.v', MSUM_V], ['basys2/src/top.cpp', EXT], ['basys2/src/extra.vhd', 'entity extra is end;\narchitecture a of extra is begin end;\n']]) await ok('write_file', { project: 'hlstop', path: p, text });
  await ok('set_top', { project: 'hlstop', top: 'top' });
  // (the blackbox refused: top's HDL not made)
  await ok('write_file', { project: 'hlstop', path: 'basys2/src/msum.v', text: MSUM_V.split('m_q0').join('m_qq') });
  const r = await ok('remove_from_project', { project: 'hlstop', path: 'basys2/src/extra.vhd' });
  assert.equal(r.text, 'Removed basys2/src/extra.vhd from the project (the file is kept in the project folder).');
  assert.equal(r.data.top, 'top');
});

// (#4733) Set as Top's one rule, the interface's: a module with errors is set (check_syntax says them); a C source's module
// whose HDL cannot be made for now too; a name no source of the view declares refused, the interface's words
test('#4733 set_top: a module with errors set, an HLS module not made set, another name refused', async () => {
  await ok('new_project', { name: 'st' });
  await ok('write_file', { project: 'st', path: 'basys2/src/bad.vhd', text: 'entity bad is port (y : out bit); end;\narchitecture a of bad is begin y <= nope; end;\n' });
  assert.equal((await ok('set_top', { project: 'st', top: 'bad' })).text, 'st: top bad, test bench (none).');
  const c = await call('check_syntax', { project: 'st' });
  assert.deepEqual(c.data.errors.map(e => e.message), ['\'nope\' is not declared']);
  await fails('set_top', { project: 'st', top: 'nothere' }, 'no entity or module \'nothere\' in the project\'s design sources');
  await fails('set_top', { project: 'st', sim_top: 'nothere' }, 'no entity or module \'nothere\' in the project\'s simulation sources');
  // (the HLS project of the test above: its C module's HDL not made, still a top)
  await ok('set_top', { project: 'hlstop', top: 'msum' });
  assert.equal((await ok('set_top', { project: 'hlstop', top: 'top' })).data.top, 'top');
});

test('#7733 rename_file in a multi-device project: a device\'s file typed outside its folder in it; typed into lib/ as typed', async () => {
  await ok('new_project_from_example', { name: 'md7733', example: 'uart-avr' });
  const r = await ok('rename_file', { project: 'md7733', from: 'fpga/debounce.vhd', to: 'rtl/debounce.vhd' });
  assert.equal(r.text, 'Rename: fpga/debounce.vhd → fpga/rtl/debounce.vhd.');
  const tree = await P.fileTree('md7733');
  assert.ok(tree.includes('fpga/rtl/debounce.vhd') && !tree.includes('rtl/debounce.vhd'), tree.join(', '));
  assert.equal((await ok('rename_file', { project: 'md7733', from: 'fpga/sevenseg.vhd', to: 'lib/sevenseg.vhd' })).text, 'Rename: fpga/sevenseg.vhd → lib/sevenseg.vhd.');
});

test('#11755 rename_file into the folder of a device with no file yet: there, not in the folder it leaves', async () => {
  await P.createProject({ name: 'mv11755', start: 'multi' });
  const part = (id, label, x) => ({ id, type: 'fpga-basys2', x, y: 0, label });
  await P.writeFile('mv11755', 'bench.circ.json', JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts: [part('F1', 'fa', 0), part('F2', 'fb', 400)], wires: [] }));
  await P.writeFile('mv11755', 'fb/src/m.v', 'module m(input a, output y); assign y = a; endmodule\n');
  const r = await ok('rename_file', { project: 'mv11755', from: 'fb/src/m.v', to: 'fa/src/m.v' });
  assert.deepEqual((await P.fileTree('mv11755')).filter((f) => /m\.v$/.test(f)), ['fa/src/m.v'], r.text);
  assert.doesNotMatch(r.text, /WARNING|ERROR|fb\/fa/);
});
