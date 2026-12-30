// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A single device's project of before moved into its device's folder as it opens (#7013, roadmap #6906's phase 3,
// server/bench-migrate.js): its version kept first, once; its files, constraints and drawings' links in basys2/, its
// bench's part named basys2; the opening's line (GET /projects/:p's `moved`) once; the MCP's tools on it as before, no
// warnings; a multi-device project, a processor board's and a circuit left as they are; a project of format 5 laid out at
// its root (made where the device folders were off before #7925) moved too.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, startApp } from './server-helpers.js';

let tmp, srv;
before(async () => {
  tmp = await scratchEnv('silinx-device-folder-open-');
  srv = await startApp();
});
after(async () => { await srv?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const V = await import('../server/versions.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
// an example copied into the workspace as it is, not opened yet (its files at its root), as a project of the user's (its
// trust recorded: a project from outside is never migrated, the user's to open as it is)
async function copyExample(example, name, { trust = true } = {}) {
  fs.cpSync(path.join(import.meta.dirname, '..', 'examples', example), P.projectDir(name), { recursive: true });
  const pj = JSON.parse(fs.readFileSync(path.join(P.projectDir(name), 'silinx.json'), 'utf8'));
  fs.writeFileSync(path.join(P.projectDir(name), 'silinx.json'), JSON.stringify({ ...pj, name }, null, 2));
  if (trust) await P.trustProject(name);
}
const reasons = async (name) => (await V.serverVersions(P).list(name)).map((v) => v.reason);

test('#7013 a single device\'s project opened: its files into basys2/, its version kept first, said once', async () => {
  await copyExample('traffic-fpga', 'Tr');
  assert.ok(fs.existsSync(path.join(P.projectDir('Tr'), 'src/traffic.fsm.json')));
  const r = await srv.call('GET', '/projects/Tr');
  assert.equal(r.status, 200);
  assert.equal(r.body.moved, 'Project "Tr": its files moved into its device\'s folder, basys2/ (constraints, sim, src), its version before kept.');
  assert.equal(r.body.constraints, 'basys2/constraints/top.ucf');
  assert.ok(r.body.files.every((f) => /^basys2\/(src|sim)\//.test(f.path)), r.body.files.map((f) => f.path).join(', '));
  assert.ok(r.body.fileTree.includes('basys2/src/traffic.fsm.json') && !r.body.fileTree.some((f) => /^(src|sim|constraints)\//.test(f)));
  // (its drawing's link to its HDL file's new path; its bench's device named by its folder)
  assert.equal(JSON.parse(await P.readFile('Tr', 'basys2/src/traffic.fsm.json')).generatedFile, 'basys2/src/traffic.vhd');
  assert.deepEqual(JSON.parse(await P.readFile('Tr', 'bench.circ.json')).parts.filter((p) => p.type === 'fpga-basys2').map((p) => p.label), ['basys2']);
  assert.deepEqual(await reasons('Tr'), ['before-migrate'], 'its version kept first, once (its bench and its folder together)');
  // (opened again: nothing more moved, no line, no other version)
  const again = await srv.call('GET', '/projects/Tr');
  assert.equal(again.body.moved, undefined);
  assert.deepEqual(await reasons('Tr'), ['before-migrate']);
  // (the MCP's tools on it: Check Syntax and the implementation with no warnings)
  const c = await ok('check_syntax', { project: 'Tr' });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  const i = await ok('run_process', { project: 'Tr', process: 'implement' });
  assert.deepEqual([i.data.errors, i.data.warnings], [[], []]);
  assert.match(i.text, /Parsing VHDL file "basys2\/src\/traffic\.vhd"/);
});

test('#7013 the MCP\'s first tool on a project of before moves it too; a project with a bench already: its version kept', async () => {
  await copyExample('blinky-fpga', 'Bl');
  await ok('project_info', { project: 'Bl' });
  assert.equal((await P.readProject('Bl')).constraints, 'basys2/constraints/top.ucf');
  assert.deepEqual(await reasons('Bl'), ['before-migrate']);
  // (a project with its bench already, its files at its root, of format 5, as one made where the device folders were off
  // before #7925: moved too, its version kept)
  await copyExample('gates-fpga', 'Ga');
  const { missingBench } = await import('../core/project-bench.js');
  const json = JSON.parse(fs.readFileSync(path.join(P.projectDir('Ga'), 'silinx.json'), 'utf8'));
  fs.writeFileSync(path.join(P.projectDir('Ga'), 'bench.circ.json'), missingBench(json, await P.fileTree('Ga')).text);
  fs.writeFileSync(path.join(P.projectDir('Ga'), 'silinx.json'), JSON.stringify({ ...json, version: 5 }, null, 2));
  const r = await srv.call('GET', '/projects/Ga');
  assert.equal(r.body.constraints, 'basys2/constraints/gates.ucf');
  assert.match(r.body.moved, /^Project "Ga": its files moved into its device's folder, basys2\/ \(constraints, sim, src\)/);
  assert.deepEqual(await reasons('Ga'), ['before-migrate'], 'its version kept');
  assert.equal((await srv.call('GET', '/projects/Ga')).body.moved, undefined, 'said once');
});

test('#7013 left as they are: a multi-device project, a processor board\'s, a circuit, one not trusted', async () => {
  for (const [example, name] of [['uart-fpga-esp32', 'Mu'], ['blinky-arduino', 'Ar'], ['blinky-circuit', 'Ci']]) {
    await copyExample(example, name);
    // (an example's bench in bench/, format 3's: moved to the root alone, said, #7426)
    const tree = await P.fileTree(name), before = tree.filter((f) => f !== 'bench/bench.circ.json');
    const r = await srv.call('GET', `/projects/${name}`);
    assert.equal(r.status, 200);
    assert.equal(r.body.moved, tree.includes('bench/bench.circ.json') ? `Project "${name}": its bench moved to its root, bench.circ.json (bench/bench.circ.json before), its version before kept.` : undefined, name);
    assert.deepEqual(before.filter((f) => !r.body.fileTree.includes(f)), [], `${name}: no file moved`);
  }
  // (a project from outside, not trusted: the user's to open as it is)
  await copyExample('clock-fpga', 'Cl', { trust: false });
  const cl = await srv.call('GET', '/projects/Cl');
  assert.equal(cl.body.trusted, false);
  assert.equal(cl.body.moved, undefined);
  assert.equal(cl.body.constraints, 'constraints/digital_clock.ucf');
});

test('#7013 a new single device\'s project: its constraints, folders and bench\'s part in its device\'s folder; its new sources there', async () => {
  await ok('new_project', { name: 'Nw', board: 'basys2' });
  const pj = await P.readProject('Nw');
  assert.equal(pj.constraints, 'basys2/constraints/top.ucf');
  for (const d of ['basys2/src', 'basys2/sim', 'basys2/constraints']) assert.ok(fs.statSync(path.join(P.projectDir('Nw'), d)).isDirectory(), d);
  assert.ok(!fs.existsSync(path.join(P.projectDir('Nw'), 'src')), 'no src/ at its root');
  assert.deepEqual(JSON.parse(await P.readFile('Nw', 'bench.circ.json')).parts.map((p) => [p.type, p.label]), [['fpga-basys2', 'basys2']]);
  await ok('new_source', { project: 'Nw', type: 'module', name: 'top', language: 'vhdl' });
  assert.ok((await P.fileTree('Nw')).includes('basys2/src/top.vhd'));
  await ok('set_top', { project: 'Nw', top: 'top' });
  const c = await ok('check_syntax', { project: 'Nw' });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  // (opened: nothing to move, no version)
  assert.equal((await srv.call('GET', '/projects/Nw')).body.moved, undefined);
  assert.deepEqual(await reasons('Nw'), []);
  // (a circuit's: at its root as ever)
  await ok('new_project', { name: 'Cc', start: 'circuit' });
  assert.ok(!(await P.fileTree('Cc')).some((f) => f.includes('/src/')) && fs.existsSync(path.join(P.projectDir('Cc'), 'src')));
});

test('#7013 a project made from an FPGA example: in its device\'s folder at once, no version kept; another board\'s, a chip\'s', async () => {
  await ok('new_project_from_example', { example: 'traffic-fpga', name: 'ExT' });
  const pj = await P.readProject('ExT');
  assert.equal(pj.constraints, 'basys2/constraints/top.ucf');   // (named after its top, #8302)
  assert.ok(pj.files.every((f) => /^basys2\/(src|sim)\//.test(f.path)), pj.files.map((f) => f.path).join(', '));
  assert.ok(!(await P.fileTree('ExT')).some((f) => /^(src|sim|constraints)\//.test(f)));
  assert.equal(JSON.parse(await P.readFile('ExT', 'basys2/src/traffic.fsm.json')).generatedFile, 'basys2/src/traffic.vhd');
  assert.deepEqual(JSON.parse(await P.readFile('ExT', 'bench.circ.json')).parts.map((p) => [p.type, p.label]), [['fpga-basys2', 'basys2']]);
  assert.deepEqual(await reasons('ExT'), [], 'a new project: no version of before');
  // (opened: nothing more to move)
  assert.equal((await srv.call('GET', '/projects/ExT')).body.moved, undefined);
  const c = await ok('check_syntax', { project: 'ExT' });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  // (another board: its folder; no board: its chip's part's)
  await ok('new_project_from_example', { example: 'gates-fpga', name: 'ExN', board: 'nexys2' });
  assert.equal((await P.readProject('ExN')).constraints, 'nexys2/constraints/gates.ucf');
  await ok('new_project_from_example', { example: 'gates-fpga', name: 'ExC', board: 'none' });
  assert.equal((await P.readProject('ExC')).constraints, 'xc3s250e/constraints/gates.ucf');
  assert.deepEqual(JSON.parse(await P.readFile('ExC', 'bench.circ.json')).parts.filter((p) => /^chip:/.test(p.type)).map((p) => p.label), ['xc3s250e']);
  // (a Circuit example's, a processor board's: as they are)
  await ok('new_project_from_example', { example: 'traffic-circuit', name: 'ExCi', start: 'circuit' });
  assert.ok((await P.fileTree('ExCi')).includes('src/traffic.fsm.json'));
});

test('#7297 a new project with no board: in its default chip\'s folder, xc3s250e/, not device/; opened again, not moved', async () => {
  const made = await ok('new_project', { name: 'Nb' });
  assert.deepEqual(made.data?.warnings ?? [], []);
  assert.equal((await P.readProject('Nb')).constraints, 'xc3s250e/constraints/top.ucf');
  assert.ok(!fs.existsSync(path.join(P.projectDir('Nb'), 'device')));
  const r = await srv.call('GET', '/projects/Nb');
  assert.equal(r.status, 200);
  assert.equal(r.body.moved, undefined, 'not moved again as it opens');
  assert.deepEqual(await reasons('Nb'), []);
  await ok('write_file', { project: 'Nb', path: 'xc3s250e/src/b.vhd', text: 'entity b is end;\narchitecture r of b is begin end;\n' });
  assert.equal((await srv.call('GET', '/projects/Nb')).body.moved, undefined);
  assert.ok(fs.existsSync(path.join(P.projectDir('Nb'), 'xc3s250e/src/b.vhd')));
});

// #7331: a single device's sources its list does not name (a test design's src/gcd.c, its list empty) moved with the rest
test('#7331 a project made from a test design whose list names no source: its src/gcd.c and its constraints in its device\'s folder', async () => {
  await P.createProject({ name: 'Gcd', template: 'gcd' });
  const pj = await P.readProject('Gcd'), tree = await P.fileTree('Gcd');
  assert.equal(pj.constraints, 'xc3s250e/constraints/gcd.ucf');   // (named after its top, #8302)
  assert.ok(tree.includes('xc3s250e/src/gcd.c') && !tree.some((f) => f.startsWith('src/')), tree.join(', '));
  // (opened: not moved again, nothing said)
  const r = await srv.call('GET', '/projects/Gcd');
  assert.equal(r.body.moved, undefined);
});

// #7386: a stray file written at the root src/ of a project of format 3 already in its device's folder: it opens, the file
// moved in; one of format 4 (#7426): its root src/ the bench's, left there
test('#7386 a project in basys2/ with a file written at the root src/ after: it opens, the file moved into basys2/src/ (format 3), left at the root (format 4)', async () => {
  for (const [name, version] of [['Stray', 3], ['Stray4', 4]]) {
    await P.createProject({ name, template: 'blinky-fpga' });
    await P.writeFile(name, 'src/mine.vhd', '-- mine\n');
    // (its silinx.json as format 3 stored it)
    if (version === 3) {
      const j = path.join(P.projectDir(name), 'silinx.json');
      fs.writeFileSync(j, JSON.stringify({ ...JSON.parse(fs.readFileSync(j, 'utf8')), version }, null, 2));
    }
    const r = await srv.call('GET', `/projects/${name}`);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const tree = await P.fileTree(name);
    if (version === 3) assert.ok(tree.includes('basys2/src/mine.vhd') && !tree.some((f) => f.startsWith('src/')), tree.join(', '));
    else assert.ok(tree.includes('src/mine.vhd') && !tree.includes('basys2/src/mine.vhd'), tree.join(', '));
    assert.ok(tree.includes('basys2/src/top.vhd'), 'the folder kept');
  }
});

test('#11712 a lone device\'s folder renamed, its bench not: the device named by its folder, nothing moved, said once, in Portuguese too', async () => {
  const line = (n) => `Project "${n}": its device basys2 named main, as the folder that has its files, its version before kept.`;
  // (its rename stopped after its folder's; its folder renamed outside Silinx, its description still with the old name)
  for (const [n, rename] of [['Stop', async (x) => P.renameFile(x, 'basys2', 'main')], ['Out', async (x) => fs.renameSync(path.join(P.projectDir(x), 'basys2'), path.join(P.projectDir(x), 'main'))]]) {
    await P.createProject({ name: n, template: 'traffic-fpga' });
    const was = (await P.fileTree(n)).filter((f) => f.startsWith('basys2/')), texts = Object.fromEntries(await Promise.all(was.map(async (f) => [f, await P.readFile(n, f)]))), before = await P.readProject(n);
    await rename(n);
    const r = await srv.call('GET', `/projects/${n}`);
    assert.equal(r.body.moved, line(n));
    assert.deepEqual(r.body.fileTree.filter((f) => f.includes('/')).sort(), was.map((f) => f.replace('basys2/', 'main/')).sort(), n);
    assert.deepEqual([r.body.top, r.body.constraints, r.body.files.map((f) => f.path).sort()], [before.top, 'main/constraints/top.ucf', before.files.map((f) => f.path.replace('basys2/', 'main/')).sort()], n);
    const part = JSON.parse(await P.readFile(n, 'bench.circ.json')).parts.find((p) => p.type === 'fpga-basys2');
    assert.deepEqual([part.label, JSON.stringify(part).includes('basys2/')], ['main', false], n);
    for (const f of was) {
      const now = await P.readFile(n, f.replace('basys2/', 'main/'));
      if (/\.(fsm|bool)\.json$/.test(f)) assert.equal(JSON.parse(now).generatedFile, JSON.parse(texts[f]).generatedFile.replace('basys2/', 'main/'), f); else assert.equal(now, texts[f], f);
    }
    assert.deepEqual((await reasons(n)).filter((x) => x === 'before-migrate'), ['before-migrate']);
    assert.equal((await srv.call('GET', `/projects/${n}`)).body.moved, undefined);
    const c = await ok('check_syntax', { project: n });
    assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  }
});

test('#11712 folderRenamed: only the folder that has the device\'s constraints file, the one of its name empty', async () => {
  const { folderRenamed } = await import('../core/device-folder.js'), B = 'bench.circ.json';
  const part = { id: 'F1', type: 'fpga-basys2', label: 'basys2', constraints: 'basys2/constraints/top.ucf' }, texts = { [B]: JSON.stringify({ parts: [part] }) }, files = ['main/constraints/top.ucf', 'main/src/top.v', B];
  const named = (p, f, pj = {}) => folderRenamed({ files: [], ...pj }, p, f, texts)?.named ?? null;
  assert.deepEqual(named(part, files), { from: 'basys2', to: 'main' });
  assert.deepEqual(named({ ...part, constraints: undefined }, files, { constraints: 'main/constraints/top.ucf' }), { from: 'basys2', to: 'main' });
  for (const [why, p, f] of [['a file left in its folder', part, [...files, 'BASYS2/src/a.v']], ['no constraints file there', part, ['main/src/top.v', B]], ['two folders with one', part, [...files, 'other/constraints/top.ucf']],
    ['the Library\'s', part, ['lib/constraints/top.ucf', B]], ['no name', { ...part, label: '' }, files], ['a folder in another', part, ['a/main/constraints/top.ucf', B]], ['at the root', part, ['constraints/top.ucf', B]]]) assert.equal(named(p, f), null, why);
});

test('#11712 in the browser edition; a write refused: left as it was, said', async () => {
  const { browserStore, projectOps } = await import('../web/js/project-store.js');
  const { memStorage } = await import('./fixtures/mem-storage.js');
  const kept = memStorage(), store = browserStore(() => kept), ops = projectOps(() => store, {});
  await P.createProject({ name: 'Br', template: 'traffic-fpga' });
  await P.renameFile('Br', 'basys2', 'main');
  const { id, fileTree, trusted, modified, onBench, ...pj } = await P.readProject('Br');   // eslint-disable-line no-unused-vars
  await ops.create({ name: 'Br' });
  const texts = {};
  for (const f of await P.fileTree('Br')) { texts[f] = await P.readFile('Br', f); await ops.writeFile('Br', f, texts[f]); }
  await ops.saveProject('Br', { ...await ops.project('Br', { asIs: true }), files: pj.files, constraints: pj.constraints, top: pj.top });
  // (the bench's as it was: a save writes a lone device's paths on its part)
  await ops.writeFile('Br', 'bench.circ.json', texts['bench.circ.json']);
  let room = false;   // (none for that file's first write)
  const full = projectOps(() => ({ ...store, writeFile: async (n, f, ...x) => { if (f === 'main/src/traffic.fsm.json' && !room) { room = true; throw new Error('no room'); } return store.writeFile(n, f, ...x); } }), {});
  assert.equal((await full.project('Br')).moved, 'ERROR: Project "Br": its device basys2 not named main, as the folder that has its files (no room): left as they were, its version before kept.');
  for (const f of Object.keys(texts)) assert.equal(await ops.readFile('Br', f), texts[f], f);
  const r = await ops.project('Br');
  assert.equal(r.moved, 'Project "Br": its device basys2 named main, as the folder that has its files, its version before kept.');
  assert.deepEqual([JSON.parse(await ops.readFile('Br', 'bench.circ.json')).parts.map((p) => p.label), r.fileTree.some((f) => f.startsWith('basys2/'))], [['main'], false]);
});
