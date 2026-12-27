// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A pull, a switch of branch or a merge that brings a device's new name (#11362): git writes the bench itself, so what is kept
// by a device's name, its board's serial number on this computer and its build, says its part of the bench too, and is the
// device's only when both agree. Two boards of one kind (stand-ins: no USB, nothing programmed), one renamed and the other
// given its name, or the two names exchanged: no device takes the other's board nor its build, each board is asked for
// again; back on the first branch each has its own. By the system's git, by GitHub's API, in the browser edition, with a file of before.
import { test, before, after } from 'node:test';
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';
import { gitAuthor } from './git-env.js';
import { fakeGitHub } from './fake-github.mjs';
import { memStorage } from './fixtures/mem-storage.js';
import { boardsFor, deviceParts, otherDevice, recordWithPart, storedBoard, withBoard, withBoardParts } from '../core/device-identity.js';
import { boardLines, matchBoards, withSerials } from '../core/bench-usb.js';
import { programSteps } from '../core/bench-program.js';
import { readBenchModel } from '../core/bench-doc.js';

const tmp = fs.realpathSync(await scratchEnv('silinx-pulled-rename-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
gitAuthor(tmp, { HOME: tmp });
const G = await import('../server/git.js'), GH = await import('../server/git-github.js');
G.GIT_TESTING.localRemotes = true;
const { handle } = await import('../server/mcp.js');
const { ok } = mcpTools(handle);
const P = await import('../server/projects.js');
const { setLocalSerial, withStoredBoards } = await import('../server/board-serials.js');
const { boardSerials } = await import('../server/board-identify.js');
const { projectSystemOf, readBuildPlan, takeBuildRecord } = await import('../server/bench-plan.js');

const BENCH = 'bench.circ.json', BOARD = 'fpga-icebreaker', OTHER = 'its last build is of another device, which had its name';
const USB = ['AAA', 'BBB'].map(serial => ({ vendor: '0403', product: '6010', serial, name: 'iCEBreaker V1.0e' }));
const said = 'USB 0403:6010, serial AAA (iCEBreaker V1.0e); USB 0403:6010, serial BBB (iCEBreaker V1.0e)';
const asks = id => `WARNING: ${id}: the bench's devices were renamed since its board was stored (connected: ${said}): identify it, or give its board's serial number again`;
const sh = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const match = (model, usb = USB) => { const m = matchBoards(model, usb); return { boards: Object.fromEntries(m.nodes.map(n => [n.id, n.device?.serial ?? null])), warnings: boardLines(m, usb).filter(l => /^WARNING/.test(l)) }; };
// the two devices named `a` and `b` in the bench's text, their parts' paths with them (the folders' files are the same)
const named = (text, ...names) => {
  const m = JSON.parse(text);
  let i = 0;
  m.parts = m.parts.map(p => { if (p.type !== BOARD) return p; const to = names[i++]; return { ...JSON.parse(JSON.stringify(p).replaceAll(`"${p.label}/`, `"${to}/`)), label: to }; });
  return `${JSON.stringify(m, null, 2)}\n`;
};
const CASES = { 'one takes the other\'s name': ['x', 'd1'], 'the names exchanged': ['d2', 'd1'] };

let seed;   // the project's folder, as a repository's first commit
before(async () => {
  await ok('new_project', { name: 'seed', start: 'multi' });
  await ok('edit_circuit', { project: 'seed', path: BENCH, operations: ['d1', 'd2'].map((label, i) => ({ op: 'add', type: BOARD, at: [i * 300, 0], label })) });
  for (const node of ['d1', 'd2', 'x']) await ok('write_file', { project: 'seed', path: `${node}/src/top.v`, text: 'module top(input a, output y);\n  assign y = a;\nendmodule\n' });
  for (const node of ['d1', 'd2']) {
    await ok('set_top', { project: 'seed', node, top: 'top' });
    await ok('pin_planning', { project: 'seed', node, pins: { a: '20', y: '11' } });
  }
  seed = P.projectDir('seed');
  fs.cpSync(path.join(seed, 'd1'), path.join(seed, 'x'), { recursive: true });
});
// a build of the device `id` of `name` as Silinx leaves one: its record and its bitstream
async function built(name, id) {
  const sys = await projectSystemOf(name), e = (await readBuildPlan(name)).nodes.find(n => n.id === id);
  assert.ok(e.image, JSON.stringify(e));
  const at = path.join(P.projectDir(name), 'build', 'nodes', id);
  fs.mkdirSync(path.join(at, 'build'), { recursive: true });
  fs.writeFileSync(path.join(P.projectDir(name), e.image), 'bits');
  fs.writeFileSync(path.join(at, 'built-from.json'), JSON.stringify(await takeBuildRecord(name, sys.model.nodes.find(n => n.id === id), e.sources)));
}
const states = async name => Object.fromEntries((await readBuildPlan(name)).nodes.map(n => [n.id, n.state]));
const boards = async name => match(await withStoredBoards((await projectSystemOf(name)).model, await P.readProject(name), name));

let n = 0;
for (const [what, [a, b]] of Object.entries(CASES)) for (const cmd of ['pull', 'switch', 'merge']) for (const old of [false, true]) {
  test(`${cmd}, ${what}${old ? ', the serial numbers and the builds kept before their parts were' : ''}: no other's board nor build`, { timeout: 120000 }, async () => {
    const name = `p${++n}`, bare = path.join(tmp, `${name}.git`), rui = path.join(tmp, `${name}-rui`);
    fs.cpSync(seed, rui, { recursive: true });
    fs.rmSync(path.join(rui, 'build'), { recursive: true, force: true });
    sh(rui, 'init', '-q', '-b', 'main');
    sh(rui, 'add', '-A');
    sh(rui, 'commit', '-qm', 'a');
    sh(tmp, 'clone', '-q', '--bare', rui, bare);
    sh(rui, 'remote', 'add', 'origin', bare);
    await G.gitClone({ url: bare, name });
    const pj = await P.readProject(name), parts = deviceParts(await P.readFile(name, BENCH));
    await setLocalSerial(pj, name, 'd1', 'AAA', old ? null : parts.d1);
    await setLocalSerial(pj, name, 'd2', 'BBB', old ? null : parts.d2);
    for (const id of ['d1', 'd2']) await built(name, id);
    if (old) {
      for (const id of ['d1', 'd2']) {
        const f = path.join(P.projectDir(name), 'build', 'nodes', id, 'built-from.json'), { part, ...r } = JSON.parse(fs.readFileSync(f, 'utf8'));
        assert.equal(part, parts[id]);
        fs.writeFileSync(f, JSON.stringify(r));
      }
    }
    assert.deepEqual(await boards(name), { boards: { d1: 'AAA', d2: 'BBB' }, warnings: [] });
    assert.deepEqual(await states(name), { d1: 'up to date', d2: 'up to date' });
    // (the other clone's rename, pushed)
    if (cmd !== 'pull') sh(rui, 'switch', '-qc', 'rui');
    fs.writeFileSync(path.join(rui, BENCH), named(fs.readFileSync(path.join(rui, BENCH), 'utf8'), a, b));
    sh(rui, 'commit', '-qam', 'renamed');
    sh(rui, 'push', '-q', 'origin', 'HEAD');
    const { gitSwitch, gitMerge } = await import('../server/git-branch.js');
    if (cmd === 'pull') await G.gitPull(name);
    else { sh(P.projectDir(name), 'fetch', '-q'); await (cmd === 'switch' ? gitSwitch : gitMerge)(name, 'rui'); }
    assert.deepEqual(Object.keys(deviceParts(await P.readFile(name, BENCH))), [a, b]);
    assert.deepEqual(await boards(name), { boards: { [a]: null, [b]: null }, warnings: [asks(a), asks(b)] });
    const plan = (await readBuildPlan(name)).nodes;
    assert.ok(plan.every(e => e.state === 'not built'), JSON.stringify(plan.map(e => [e.id, e.state, e.reason])));
    assert.equal(plan.find(e => e.id === b).reason, OTHER);
    // (its board given again, the other's the only one left is still not taken for its own)
    const now = deviceParts(await P.readFile(name, BENCH));
    await setLocalSerial(pj, name, b, 'BBB', now[b]);
    const one = await boards(name);
    assert.deepEqual([one.boards, one.warnings.length], [{ [a]: null, [b]: 'BBB' }, 1]);
    await setLocalSerial(pj, name, a, 'AAA', now[a]);
    assert.deepEqual(await boards(name), { boards: { [a]: 'AAA', [b]: 'BBB' }, warnings: [] });
  });
}

test('back on the first branch, each device has its own board and its build again', async () => {
  const { gitSwitch } = await import('../server/git-branch.js'), name = 'back', bare = path.join(tmp, 'p3.git');
  await G.gitClone({ url: bare, name });
  const pj = await P.readProject(name);
  await setLocalSerial(pj, name, 'd1', 'AAA');
  await setLocalSerial(pj, name, 'd2', null);
  for (const id of ['d1', 'd2']) await built(name, id);
  await gitSwitch(name, 'rui');
  assert.deepEqual(await boardSerials(name), { serials: {}, ask: ['x', 'd1'] });
  await gitSwitch(name, 'main');
  assert.deepEqual(await boardSerials(name), { serials: { d1: 'AAA', d2: null }, ask: [] });
  assert.deepEqual(await states(name), { d1: 'up to date', d2: 'up to date' });
});

test('through GitHub\'s API (SILINX_GIT=github): a pull', async () => {
  const gh = fakeGitHub(), files = {}, name = 'rest';
  for (const f of fs.readdirSync(seed, { recursive: true })) {
    if (!/^(build|\.)/.test(f) && fs.statSync(path.join(seed, f)).isFile()) files[f.split(path.sep).join('/')] = fs.readFileSync(path.join(seed, f), 'utf8');
  }
  gh.seed('pmalo/two', files);
  GH.GITHUB_TESTING.fetch = gh.fetch;
  try {
    await GH.gitClone({ url: 'https://github.com/pmalo/two', name });
    const pj = await P.readProject(name);
    await setLocalSerial(pj, name, 'd1', 'AAA');
    await setLocalSerial(pj, name, 'd2', 'BBB');
    for (const id of ['d1', 'd2']) await built(name, id);
    gh.commitFiles('pmalo/two', { [BENCH]: named(files[BENCH], 'd2', 'd1') }, { message: 'renamed' });
    await GH.gitPull(name);
    assert.deepEqual(await boards(name), { boards: { d2: null, d1: null }, warnings: [asks('d2'), asks('d1')] });
    assert.deepEqual(await states(name), { d2: 'not built', d1: 'not built' });
  } finally { GH.GITHUB_TESTING.fetch = null; }
});

test('the browser edition: a pull, a switch and a merge, two names exchanged', async () => {
  registerHooks({ resolve: (s, c, next) => (s === 'silinx-examples' ? { url: 'data:text/javascript,export default {}', shortCircuit: true }
    : next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c)) });
  const gh = fakeGitHub(), fetched = globalThis.fetch, files = {};
  for (const f of fs.readdirSync(seed, { recursive: true })) {
    if (!/^(build|\.)/.test(f) && fs.statSync(path.join(seed, f)).isFile()) files[f.split(path.sep).join('/')] = fs.readFileSync(path.join(seed, f), 'utf8');
  }
  globalThis.localStorage = memStorage();
  globalThis.sessionStorage = memStorage();
  globalThis.sessionStorage.setItem('silinx.github-token', gh.token);
  globalThis.fetch = gh.fetch;
  try {
    const { api } = await import('../web/js/api-local.js');
    for (const cmd of ['pull', 'switch', 'merge']) {
      const repo = `pmalo/${cmd}`;
      gh.seed(repo, files);
      await api.gitClone(`https://github.com/${repo}`, cmd);
      // (kept before #11362: no part)
      localStorage.setItem('silinx.boardSerials', JSON.stringify({ [cmd]: { d1: 'AAA', d2: 'BBB' } }));
      assert.deepEqual(await api.boardSerials(cmd), { serials: { d1: 'AAA', d2: 'BBB' }, ask: [] });
      const refs = gh.repos.get(repo).refs;
      if (cmd !== 'pull') refs.set('rui', refs.get('main'));
      gh.commitFiles(repo, { [BENCH]: named(files[BENCH], 'd2', 'd1') }, { branch: cmd === 'pull' ? 'main' : 'rui', message: 'renamed' });
      if (cmd === 'pull') await api.gitPull(cmd); else await (cmd === 'switch' ? api.gitSwitch : api.gitMerge)(cmd, 'rui');
      const now = await api.boardSerials(cmd);
      assert.deepEqual(now, { serials: {}, ask: ['d2', 'd1'] }, cmd);
      assert.deepEqual(match(withSerials(readBenchModel(await api.readFile(cmd, BENCH), { path: BENCH }).system, now.serials, now.ask)), { boards: { d2: null, d1: null }, warnings: [asks('d2'), asks('d1')] });
      await api.rememberBoard(cmd, 'd1', 'BBB');
      assert.deepEqual(await api.boardSerials(cmd), { serials: { d1: 'BBB' }, ask: ['d2'] });
    }
  } finally { globalThis.fetch = fetched; }
});

test('which board is whose: by name and part; a file of before as it was, unless a name of it is gone', () => {
  const parts = { d1: 'A', d2: 'B' };
  assert.deepEqual(boardsFor({ d1: storedBoard('S1', 'A'), d2: storedBoard(null, 'B') }, parts), { serials: { d1: 'S1', d2: null }, ask: [] });
  assert.deepEqual(boardsFor({ d1: 'S1' }, parts), { serials: { d1: 'S1' }, ask: [] });
  assert.deepEqual(boardsFor({ d1: 'S1', gone: 'S2' }, parts), { serials: {}, ask: ['d1', 'd2'] });
  assert.deepEqual(boardsFor({ d1: storedBoard('S1', 'A'), gone: storedBoard('S2', 'Z') }, parts), { serials: { d1: 'S1' }, ask: [] });
  assert.deepEqual(boardsFor({ gone: storedBoard('S2', 'B') }, parts), { serials: {}, ask: ['d2'] });
  assert.deepEqual(boardsFor({ d1: 'S1', bad: 3 }, {}), { serials: { d1: 'S1' }, ask: [] });
  // (d1 given to another part: the board of the part it was is still asked for, until that one has its own)
  const given = withBoard({ d1: storedBoard('S1', 'A') }, 'd1', ' S2 ', 'B');
  assert.deepEqual(boardsFor(given, { x: 'A', d1: 'B' }), { serials: { d1: 'S2' }, ask: ['x'] });
  assert.deepEqual(withBoard(given, 'x', 'S1', 'A'), { d1: { serial: 'S2', part: 'B' }, x: { serial: 'S1', part: 'A' } });
  assert.deepEqual(withBoard({ d1: 'S1' }, 'd1', null), { d1: null });
  assert.deepEqual(withBoardParts({ d1: 'S1', d2: null }, parts), { d1: { serial: 'S1', part: 'A' }, d2: { serial: null, part: 'B' } });
  assert.deepEqual(withBoardParts({ d1: 'S1', gone: 'S2' }, parts), { d1: 'S1', gone: 'S2' });
  assert.equal(otherDevice({ part: 'A' }, 'B'), OTHER);
  for (const [r, p] of [[{ part: 'A' }, 'A'], [{}, 'B'], [{ part: 'A' }, undefined], [null, 'A']]) assert.equal(otherDevice(r, p), null);
  assert.deepEqual([recordWithPart('{', 'A'), recordWithPart('{"sources":{},"part":"A"}', 'B'), JSON.parse(recordWithPart('{"sources":{}}', 'A'))], [null, null, { sources: {}, part: 'A' }]);
  for (const bad of ['', '{', '{}', null]) assert.deepEqual(deviceParts(bad), {});
});

test('a device whose board is asked for: never the only one connected, nor is it another\'s by default', () => {
  const sys = (...ask) => withSerials({ nodes: ['x', 'y'].map(id => ({ id, kind: 'fpga', board: 'icebreaker', usb: { serial: 'OLD' } })) }, { y: null }, ask), one = [USB[0]];
  const m = matchBoards(sys('x'), one), text = 'USB 0403:6010, serial AAA (iCEBreaker V1.0e)';
  assert.deepEqual(match(sys('x'), one), { boards: { x: null, y: null }, warnings: [
    `WARNING: x: the bench's devices were renamed since its board was stored (connected: ${text}): identify it, or give its board's serial number again`,
    `WARNING: y, x: one connected board could be any of them (${text}): give each its board's serial number`] });
  assert.deepEqual(m.nodes[0].candidates, one);
  const [s] = programSteps({ nodes: [{ id: 'x', kind: 'fpga', programmer: 'jtag', image: 'a.bin', state: 'up to date' }] }, m, one);
  assert.deepEqual([s.device, s.choose, s.candidates], [null, true, one]);
  assert.match(match(sys('x'), []).warnings[0], /^WARNING: x: no board connected for it \(/);
});

test('Download BOOT.bin, the browser edition\'s: the last compile of the device itself, never of another that had its name', async () => {
  const { lastBootImage } = await import('../web/js/api-local-ps.js');
  const bench = (a, b) => JSON.stringify({ format: 'silinx-circuit', version: 1, parts: [{ id: 'U1', type: 'fpga-zybo-z7', label: a }, { id: 'U2', type: 'fpga-zybo-z7', label: b }], wires: [] });
  const at = 'build/nodes/z1/ps/out/BOOT.bin', bytes = new Uint8Array([1, 2]);
  const last = (text, build) => lastBootImage('z1', { files: [BENCH], read: async () => text, buildFile: async (f) => build[f] });
  const built = (part) => ({ [at]: bytes, 'build/nodes/z1/ps/built-from.json': JSON.stringify({ sources: {}, ...(part ? { part } : {}) }) });
  const other = `Download BOOT.bin: ${at} is another device's, which had the name z1: compile the PS program again (Compile PS Program)`;
  assert.deepEqual(await last(bench('z1', 'z2'), built('U1')), { bytes });
  assert.deepEqual(await last(bench('z2', 'z1'), built('U1')), { error: other });
  assert.deepEqual(await last(bench('z2', 'z1'), { ...built('U1'), 'build/nodes/z1/ps/built-from.json': new TextEncoder().encode('{"part":"U1"}') }), { error: other });   // (a workspace folder's, its bytes)
  assert.deepEqual(await last(bench('z2', 'z1'), built(null)), { bytes });   // (one of before, that says no part)
  assert.deepEqual(await last(bench('z1', 'z2'), {}), { error: 'Download BOOT.bin: no boot image yet: compile the PS program first (Compile PS Program)' });
});

test('the messages in Portuguese', async () => {
  globalThis.localStorage.setItem('silinx.lang', 'pt');
  const { lateDictionaries, setLanguage, t } = await import('../web/js/i18n.js');
  await lateDictionaries;
  setLanguage?.('pt');
  await lateDictionaries;
  assert.equal(t(asks('d1').slice(9)), 'd1: os dispositivos da bancada mudaram de nome desde que a sua placa foi guardada (ligadas: USB 0403:6010, número de série AAA (iCEBreaker V1.0e); USB 0403:6010, número de série BBB (iCEBreaker V1.0e)): identifique-a, ou dê de novo o número de série da sua placa');
  const ps = "build/nodes/z1/ps/out/BOOT.bin is another device's, which had the name z1: compile the PS program again (Compile PS Program)";
  const pt = 'build/nodes/z1/ps/out/BOOT.bin é de outro dispositivo, que tinha o nome z1: compile de novo o programa do PS (Compilar o Programa do PS)';
  assert.deepEqual([t(ps), t(`Download BOOT.bin: ${ps}`)], [pt, `Transferir o BOOT.bin: ${pt}`]);
  assert.equal(t(OTHER), 'a sua última construção é de outro dispositivo, que tinha o seu nome');
});
