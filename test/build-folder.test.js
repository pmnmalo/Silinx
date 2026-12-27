// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A build's folder is a folder of the project (server/build-folder.js): a link at build/, build/nodes/ or a device's own
// is refused before anything is emptied, its message saying what to do; what the link names is as it was. For an FPGA
// device, the processors' builds, a single device, a Zynq's.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv, waitJob } from './server-helpers.js';
import { linkedFolderMessage } from '../core/build-folder.js';

const tmp = fs.realpathSync(await scratchEnv('silinx-build-folder-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { call } = mcpTools(handle);
const P = await import('../server/projects.js');
const jobs = await import('../server/jobs.js');
const { startNodeImplementation } = await import('../server/bench-implement.js');
const { generateBuild } = await import('../server/ise-build.js');
const { buildFolder } = await import('../server/build-folder.js');
const skip = process.platform === 'win32' && 'symbolic links need a privilege on Windows';

let n = 0;
/** A folder of the test's own, a file in each of `subs`; every file in it, by its path. */
function place(...subs) {
  const at = path.join(tmp, `place${++n}`);
  for (const s of subs) { fs.mkdirSync(path.join(at, s), { recursive: true }); fs.writeFileSync(path.join(at, s, 'kept.txt'), s); }
  return at;
}
const files = at => fs.readdirSync(at, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(at, path.join(e.parentPath, e.name)).split(path.sep).join('/')).sort();
/** The project's `at` made a link to `to`. */
function link(name, at, to) {
  const f = path.join(P.projectDir(name), at);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.rmSync(f, { recursive: true, force: true });
  fs.symlinkSync(to, f);
}
async function project(template = 'uart-avr') {
  const name = `p${++n}`;
  await P.createProject({ name, template });
  return name;
}

test('an FPGA device: its build refused through a link, and what the link names untouched', { skip }, async () => {
  const build = async name => waitJob(jobs, (await startNodeImplementation(name, { node: 'fpga', steps: ['synthesize'] })).id, { timeoutMs: 120000 });
  for (const [at, sub] of [['build', 'nodes/fpga'], ['build/nodes', 'fpga'], ['build/nodes/fpga', 'src']]) {
    const name = await project(), to = place(sub, 'other'), was = files(to);
    link(name, at, to);
    const j = await build(name);
    assert.equal(j.status, 'error');
    assert.deepEqual(j.lines.filter(l => /WARNING|ERROR/.test(l)), [`ERROR: fpga: ${linkedFolderMessage(at)}`, 'ERROR: the device(s) fpga failed']);
    assert.deepEqual(files(to), was, at);
    assert.equal(fs.lstatSync(path.join(P.projectDir(name), at)).isSymbolicLink(), true);
  }
  // (a link to the project's own folder: the device's sources as they were)
  const name = await project(), own = path.join(P.projectDir(name), 'fpga'), was = files(own);
  link(name, 'build/nodes', '..');
  assert.equal((await build(name)).status, 'error');
  assert.deepEqual(files(own), was);
  // (the link removed, as the message says: built)
  fs.unlinkSync(path.join(P.projectDir(name), 'build', 'nodes'));
  const j = await build(name);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
});

test('a processor\'s build: refused the same, out of the project and inside it', { skip }, async () => {
  for (const inside of [false, true]) {
    const name = await project(), to = inside ? P.projectDir(name) : place('uno/firmware');
    if (inside) { fs.mkdirSync(path.join(to, 'uno', 'firmware')); fs.writeFileSync(path.join(to, 'uno', 'firmware', 'kept.txt'), 'x'); }
    link(name, 'build/nodes', inside ? '..' : to);
    const r = await call('run_process', { project: name, process: 'build', node: 'uno' });
    // (out of the project: refused as its last build's record is read, before)
    assert.ok(r.text.includes(inside ? linkedFolderMessage('build/nodes') : 'path escapes project'), r.text);
    assert.equal(r.isError, true);
    assert.ok(fs.existsSync(path.join(to, 'uno', 'firmware', 'kept.txt')));
  }
});

test('a single device\'s build/ linked to another folder of its project: refused, that folder as it was', { skip }, async () => {
  const name = await project('gates-fpga'), root = P.projectDir(name);
  fs.mkdirSync(path.join(root, 'notes', 'src'), { recursive: true });
  fs.writeFileSync(path.join(root, 'notes', 'src', 'kept.txt'), 'x');
  link(name, 'build', 'notes');
  await assert.rejects(generateBuild(await P.readProject(name), root), { status: 400, message: linkedFolderMessage('build') });
  assert.equal(fs.existsSync(path.join(root, 'notes', 'src', 'kept.txt')), true);
});

test('the folder given: there or not yet, no part of it a link, none out of the project', { skip }, async () => {
  const name = await project(), root = P.projectDir(name);
  assert.equal(await buildFolder(name, 'build/nodes/uno/ps/run'), path.join(root, 'build', 'nodes', 'uno', 'ps', 'run'));
  fs.mkdirSync(path.join(root, 'build', 'nodes', 'uno'), { recursive: true });
  assert.equal(await buildFolder(name, 'build/nodes/uno'), path.join(root, 'build', 'nodes', 'uno'));
  await assert.rejects(buildFolder(name, 'build/../../x'), { status: 400 });
  link(name, 'build/nodes/uno/ps', place('run'));
  for (const f of ['build/nodes/uno/ps', 'build/nodes/uno/ps/run']) await assert.rejects(buildFolder(name, f), { status: 400, message: linkedFolderMessage('build/nodes/uno/ps') });
});

test('a folder whose name differs in case alone, where the disk takes both for one: given, not refused', async (t) => {
  const name = await project(), root = P.projectDir(name);
  fs.mkdirSync(path.join(root, 'build', 'nodes', 'Uno'), { recursive: true });
  if (!fs.existsSync(path.join(root, 'build', 'nodes', 'uno'))) return t.skip('this disk tells the cases apart');
  assert.equal(await buildFolder(name, 'build/nodes/uno/firmware'), path.join(root, 'build', 'nodes', 'uno', 'firmware'));
});

test('every folder that a build empties is asked for by it', () => {
  const dir = path.join(import.meta.dirname, '..', 'server');
  for (const f of ['avr-compile', 'xc16-compile', 'xc16-try', 'zynq-ps-compile', 'zynq-ps-run', 'pynq-overlay', 'lone-zynq', 'bench-implement', 'stm32-device-build']) {
    const text = fs.readFileSync(path.join(dir, `${f}.js`), 'utf8'), lines = text.split('\n');
    lines.forEach((l, i) => {
      if (!/fs\.rm\(.*recursive: true|emptyBuildFolder\(root\)|compileStm32\(\{ gcc/.test(l)) return;
      assert.match(lines.slice(Math.max(0, i - 2), i + 1).join('\n'), /await buildFolder\(name, /, `server/${f}.js:${i + 1}`);
    });
  }
});

test('the message in Portuguese', async () => {
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
  const { lateDictionaries, t } = await import('../web/js/i18n.js');
  await lateDictionaries;
  assert.equal(t(linkedFolderMessage('build/nodes')), "'build/nodes' é uma ligação, não uma pasta do projeto: remova a ligação e compile de novo");
});
