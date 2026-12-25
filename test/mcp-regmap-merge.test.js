// Register maps merged by their registers through every way a merge happens (#10555, core/regmap-merge.js): the MCP's
// Merge Contribution… (contribution), done three times and undone, a conflict chosen, a map with no free address left; its
// git's pull and merge (Merge Branch…) through the system's git, against a local bare repository; the browser edition's
// pull through GitHub's API (core/git-rest.js, a stand-in); an Undo in a project shared live. The register moved is said in
// the result, in Portuguese in the console, and its HDL file is made again from the merged map.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { scratchEnv, ROOT } from './server-helpers.js';
import { gitAuthor } from './git-env.js';
import { fakeGitHub } from './fake-github.mjs';
import { githubClient } from '../core/github-api.js';
import { restGit } from '../core/git-rest.js';
import { movedLines } from '../core/git-messages.js';
import { viewHdl } from '../core/view-hdl.js';
import { mergeStep } from '../core/history-merge.js';
import { checkRegmap, readRegmap, writeRegmap } from '../core/regmap.js';
import { CONSOLE_PT_PATTERNS } from '../web/js/i18n-console.js';

const tmp = fs.realpathSync(await scratchEnv('silinx-mcp-regmap-merge-')), ws = process.env.SILINX_WORKSPACE;
process.env.SILINX_MCP_FOLDER = path.join(tmp, 'exchange');
fs.mkdirSync(process.env.SILINX_MCP_FOLDER);
const G = await import('../server/git.js');
const P = await import('../server/projects.js');
const { exportProjectZip, importProjectEntries } = await import('../server/project-zip.js');
const { gateZip } = await import('../core/import-gate.js');
const { NODE_CODEC } = await import('../server/impl-routes.js');
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const reg = (name, addr, more = {}) => ({ name, addr, width: 32, access: 'rw', reset: 0, ...more });
const mapOf = f => readRegmap(fs.readFileSync(f, 'utf8')).regmap;
const edit = (f, fn) => { const m = mapOf(f); fn(m); fs.writeFileSync(f, writeRegmap(m)); };
const at = m => Object.fromEntries(m.registers.map(r => [r.name, r.addr]));
const MAP = 'zybo/cnt_regs.regs.json', HDL = 'zybo/cnt_regs.vhd';
const said = (p, name, from, to) => `${p}: ${name}: ${from} → ${to}: its address was taken here; a program that uses it by its number has to follow.`;
const warnings = t => t.split('\n').filter(l => l.startsWith('WARNING'));
after(() => { G.GIT_TESTING.localRemotes = false; fs.rmSync(tmp, { recursive: true, force: true }); });

test('Merge Contribution…: rui\'s register at ana\'s address moved to the next free one and said, its HDL made again; twice more, it stays; undone', async () => {
  await P.createProject({ name: 'teacher', template: 'regs-zynq' });
  // (its HDL file, which the example has not: its map's made in memory)
  edit(path.join(ws, 'teacher', MAP), m => { m.generatedFile = HDL; });
  fs.writeFileSync(path.join(ws, 'teacher', HDL), viewHdl(MAP, fs.readFileSync(path.join(ws, 'teacher', MAP), 'utf8'), { linked: () => false }).text);
  const pj = path.join(ws, 'teacher', 'silinx.json'), json = JSON.parse(fs.readFileSync(pj, 'utf8'));
  json.files.push({ path: HDL, lang: 'vhdl', role: 'design' });
  fs.writeFileSync(pj, JSON.stringify(json, null, 2));
  await importProjectEntries(P, 'rui', await gateZip((await exportProjectZip(P, 'teacher', 'silinx', { copy: true })).zip, NODE_CODEC), m => new Error(m));
  const f = path.join(ws, 'teacher', MAP), theirs = path.join(ws, 'rui', MAP), give = async () => fs.writeFileSync(path.join(tmp, 'exchange', 'rui.zip'), (await exportProjectZip(P, 'rui', 'silinx', { copy: true })).zip);
  const old = at(mapOf(f));
  edit(f, m => m.registers.push(reg('ana', 0x10)));
  edit(theirs, m => m.registers.push(reg('rui', 0x10)));
  await give();
  const args = { action: 'merge', project: 'teacher', from: 'rui.zip' }, line = `WARNING: Merge Contribution: ${said(MAP, 'rui', '0x10', '0x14')}`;
  const p = await ok('contribution', { ...args, action: 'preview' });
  assert.deepEqual([p.data.left, p.data.files.find(x => x.path === MAP).state], [[], 'merged']);
  const kept = fs.readFileSync(f, 'utf8');
  const r = await ok('contribution', args);
  assert.deepEqual(warnings(r.text), [line]);
  assert.deepEqual(r.data.moved, [{ path: MAP, name: 'rui', from: '0x10', to: '0x14' }]);
  assert.deepEqual([at(mapOf(f)), checkRegmap(mapOf(f))], [{ ...old, ana: 0x10, rui: 0x14 }, []]);
  assert.ok(r.data.regenerated.includes(HDL), JSON.stringify(r.data.regenerated));
  assert.match(fs.readFileSync(path.join(ws, 'teacher', HDL), 'utf8'), /\brui\b/);
  // undone, merged again, and a third time after rui went on working on the copy: rui stays where it is here
  await ok('contribution', { action: 'undo', project: 'teacher' });
  assert.equal(fs.readFileSync(f, 'utf8'), kept);
  await ok('contribution', args);
  const one = fs.readFileSync(f, 'utf8');
  await ok('contribution', args);
  assert.equal(fs.readFileSync(f, 'utf8'), one);
  edit(theirs, m => m.registers.push(reg('eva', 0x14)));
  await give();
  const third = await ok('contribution', args);
  assert.deepEqual(at(mapOf(f)), { ...old, ana: 0x10, rui: 0x14, eva: 0x18 });
  assert.deepEqual(warnings(third.text), [line, `WARNING: Merge Contribution: ${said(MAP, 'eva', '0x14', '0x18')}`]);
  // one register changed on both sides: asked, then as chosen
  const name = Object.keys(old)[0];
  edit(f, m => { m.registers[0].width = 7; });
  edit(theirs, m => { m.registers[0].width = 9; });
  await give();
  const c = await call('contribution', args);
  assert.deepEqual([c.isError, c.text], [true, `contribution: not every conflict is resolved: ${MAP} registers/${name}`]);
  await ok('contribution', { ...args, resolve: { [MAP]: { [`registers/${name}`]: 'theirs' } } });
  assert.equal(mapOf(f).registers[0].width, 9);
});

test('no free address left: the merge refused, nothing written', async () => {
  await P.createProject({ name: 'full', template: 'regs-zynq' });
  const f = path.join(ws, 'full', MAP), n = mapOf(f).registers.length;
  edit(f, m => { for (let i = n; i < 1023; i++) m.registers.push(reg(`r${i}`, 4 * i)); });
  await importProjectEntries(P, 'full-rui', await gateZip((await exportProjectZip(P, 'full', 'silinx', { copy: true })).zip, NODE_CODEC), m => new Error(m));
  edit(f, m => m.registers.push(reg('ana', 0xffc)));
  edit(path.join(ws, 'full-rui', MAP), m => m.registers.push(reg('rui', 0xffc)));
  fs.writeFileSync(path.join(tmp, 'exchange', 'full.zip'), (await exportProjectZip(P, 'full-rui', 'silinx', { copy: true })).zip);
  const before = fs.readFileSync(f, 'utf8');
  const r = await call('contribution', { action: 'merge', project: 'full', from: 'full.zip' });
  assert.deepEqual([r.isError, r.text], [true, `contribution: ${MAP}: the merge is not a valid drawing: rui: no free address left in the map for its 4 byte(s), and 0xffc is taken`]);
  assert.equal(fs.readFileSync(f, 'utf8'), before);
  assert.equal((await P.readProject('full')).trusted !== false, true, 'not made untrusted');
});

const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
let bare;
before(() => {
  fs.writeFileSync(path.join(process.env.SILINX_CONFIG_DIR, 'config.json'), JSON.stringify({ mcp: { remotes: ['local/*'] } }));
  gitAuthor(tmp, { HOME: tmp });
  G.GIT_TESTING.localRemotes = true;
  bare = path.join(tmp, 'regs.git');
  fs.mkdirSync(bare);
  sh(bare, 'init', '--quiet', '--bare');
  sh(bare, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  const seed = path.join(tmp, 'seed');
  fs.cpSync(path.join(ROOT, 'examples', 'regs-zynq'), seed, { recursive: true });
  sh(seed, 'init', '--quiet');
  sh(seed, 'add', '-A');
  sh(seed, 'commit', '--quiet', '-m', 'Starter');
  sh(seed, 'push', '--quiet', bare, 'HEAD:main');
});

test('git pull and Merge Branch…: the register moved, said, committed; the next pull says and moves nothing', async () => {
  const { data: { project } } = await ok('git', { action: 'clone', url: bare, name: 'pulled' });
  const dir = path.join(ws, project), f = path.join(dir, MAP), other = path.join(tmp, 'other'), old = at(mapOf(f));
  sh(tmp, 'clone', '--quiet', bare, other);
  const push = (fn, branch = 'main') => { edit(path.join(other, MAP), fn); sh(other, 'commit', '--quiet', '-am', 'Theirs'); sh(other, 'push', '--quiet', 'origin', `HEAD:${branch}`); };
  push(m => m.registers.push(reg('rui', 0x10)));
  edit(f, m => m.registers.push(reg('ana', 0x10)));
  await ok('git', { action: 'commit', project, message: 'Ana' });
  const r = await ok('git', { action: 'pull', project });
  assert.deepEqual(warnings(r.text), [`WARNING: ${said(MAP, 'rui', '0x10', '0x14')}`]);
  assert.deepEqual([r.data.moved, r.data.resolved], [[{ path: MAP, name: 'rui', from: '0x10', to: '0x14' }], [MAP]]);
  assert.deepEqual(at(mapOf(f)), { ...old, ana: 0x10, rui: 0x14 });
  assert.equal(sh(dir, 'show', `HEAD:${MAP}`), fs.readFileSync(f, 'utf8'));
  assert.equal(sh(dir, 'status', '--porcelain', '--', 'zybo'), '');
  // (rui's reset changed there meanwhile: taken, at its address here)
  push(m => { m.registers.at(-1).reset = 5; });
  const again = await ok('git', { action: 'pull', project });
  assert.deepEqual([warnings(again.text), again.data.moved], [[], undefined]);
  assert.deepEqual([at(mapOf(f)), mapOf(f).registers.find(x => x.name === 'rui').reset], [{ ...old, ana: 0x10, rui: 0x14 }, 5]);
  // another branch's register at an address used here since
  sh(other, 'switch', '--quiet', '-c', 'eva');
  push(m => m.registers.push(reg('eva', 0x14)), 'eva');
  await ok('git', { action: 'pull', project });
  await ok('git', { action: 'branch', project });   // (the branches read)
  const b = await ok('git', { action: 'merge', project, branch: 'eva' });
  assert.deepEqual(warnings(b.text), [`WARNING: ${said(MAP, 'eva', '0x14', '0x18')}`]);
  assert.deepEqual(at(mapOf(f)), { ...old, ana: 0x10, rui: 0x14, eva: 0x18 });
});

test('the browser edition\'s pull through GitHub\'s API: the same; no free address left: nothing pulled', async () => {
  const gh = fakeGitHub(), files = new Map(), meta = new Map(), example = p => fs.readFileSync(path.join(ROOT, 'examples', 'regs-zynq', p), 'utf8');
  gh.seed('pmalo/regs', { 'silinx.json': example('silinx.json'), [MAP]: example(MAP) });
  const made = [];
  const git = restGit({ client: githubClient({ fetch: gh.fetch, token: () => gh.token }),
    projects: { exists: async n => files.has(n), files: async n => ({ ...files.get(n) }), create: async (n, x) => { files.set(n, { ...x }); }, write: async (n, p, t) => { files.get(n)[p] = t; },
      remove: async (n, p) => { delete files.get(n)[p]; }, regenerate: async (n, p) => { made.push(p); } },
    meta: { get: async n => meta.get(n) ?? null, set: async (n, m) => { meta.set(n, structuredClone(m)); } } });
  await git.clone({ url: 'https://github.com/pmalo/regs', name: 'regs' });
  const base = readRegmap(example(MAP)).regmap, w = (...r) => writeRegmap({ ...base, registers: [...base.registers, ...r] });
  files.get('regs')[MAP] = w(reg('ana', 0x10));
  gh.commitFiles('pmalo/regs', { [MAP]: w(reg('rui', 0x10)) });
  const r = await git.pull('regs');
  assert.deepEqual([r.moved, made], [[{ path: MAP, name: 'rui', from: '0x10', to: '0x14' }], [MAP]]);
  assert.equal(files.get('regs')[MAP], w(reg('ana', 0x10), reg('rui', 0x14)));
  const all = []; for (let a = 0x18; a < 0x1000; a += 4) all.push(reg(`r${a}`, a));
  const mine = files.get('regs')[MAP] = w(reg('ana', 0x10), reg('rui', 0x14), ...all);
  gh.commitFiles('pmalo/regs', { [MAP]: w(reg('rui', 0x10), reg('eva', 0x14)) });
  await assert.rejects(git.pull('regs'), { message: `git pull: ${MAP}: the resolution is not a valid drawing: eva: no free address left in the map for its 4 byte(s), and 0x14 is taken: nothing was pulled` });
  assert.equal(files.get('regs')[MAP], mine);
});

test('an Undo in a project shared live: a register put back where another one is now is an overlap, nothing undone', async () => {
  const pj = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', 'regs-zynq', 'silinx.json'), 'utf8')), base = mapOf(path.join(ROOT, 'examples', 'regs-zynq', MAP));
  const w = (...r) => writeRegmap({ ...base, registers: [...base.registers, ...r] });
  const step = { label: 'Remove', files: [{ path: MAP, before: w(reg('go', 0x10)), after: w() }], settings: null };
  const r = await mergeStep(step, 'before', { json: pj, files: { [MAP]: w(reg('ana', 0x10)) } });
  assert.deepEqual([r.write, r.conflicts], [{}, [{ path: MAP, id: 'registers/go' }]]);
  assert.deepEqual((await mergeStep(step, 'before', { json: pj, files: { [MAP]: w(reg('ana', 0x14)) } })).write, { [MAP]: w(reg('ana', 0x14), reg('go', 0x10)) });
});

test('in Portuguese: the register moved (the console keeps the WARNING tag), a map with no free address left', () => {
  const pt = s => { for (const [re, to] of CONSOLE_PT_PATTERNS) if (re.test(s)) return s.replace(re, to); return null; };
  const moved = [{ path: MAP, name: 'rui', from: '0x10', to: '0x14' }];
  const text = what => movedLines(moved, what)[0].replace(/^WARNING: /, '');
  assert.equal(pt(text('')), `${MAP}: rui: 0x10 → 0x14: o seu endereço já estava ocupado aqui; um programa que o use pelo número tem de o acompanhar.`);
  assert.equal(pt(text('Merge Contribution: ')), `Juntar Contribuição: ${MAP}: rui: 0x10 → 0x14: o seu endereço já estava ocupado aqui; um programa que o use pelo número tem de o acompanhar.`);
  assert.equal(pt(`Merge Contribution: ${MAP}: the merge is not a valid drawing: rui: no free address left in the map for its 4 byte(s), and 0xffc is taken`),
    `Juntar Contribuição: ${MAP}: a junção não é um desenho válido: rui: não há no mapa nenhum endereço livre para os seus 4 byte(s), e 0xffc está ocupado`);
  assert.deepEqual([movedLines(undefined), movedLines([])], [[], []]);
});
