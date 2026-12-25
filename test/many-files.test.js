// A project of many files (#9842): readSources, and the MCP's project_info and Check Syntax, list each folder once in a
// call, open each file once and resolve a fixed number of paths for each. Counts, not times: a file more costs the same
// whatever the project holds. What each file's own checks refuse, the spelling on the disk and a file changed between two
// calls are as with one file read on its own.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { sameNameIn } from '../core/fold-name.js';

let tmp, ws;
const P = await import('../server/projects.js');
const { handle } = await import('../server/mcp.js');
const call = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.ok(!r.isError, r.content[0].text);
  return r.structuredContent;
};
before(async () => { tmp = fs.realpathSync(await scratchEnv('silinx-many-files-')); ws = process.env.SILINX_WORKSPACE; });
after(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

const vhd = i => `library ieee;\nuse ieee.std_logic_1164.all;\nentity m${i} is port (a, b : in std_logic; y : out std_logic); end;\n`
  + `architecture r of m${i} is begin y <= a and b; end;\n`;
const SRC = 'basys2/src/many';

// the project `name`, gates-fpga (schematics among its sources) with n files more in the folders dirs
async function project(name, n, dirs = ['']) {
  await P.createProject({ name, template: 'gates-fpga' });
  const files = Array.from({ length: n }, (_, i) => ({ path: `${SRC}/${dirs[i % dirs.length]}m${i}.vhd`, lang: 'vhdl', role: 'design' }));
  for (const [i, f] of files.entries()) {
    const full = path.join(ws, name, f.path);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, vhd(i));
  }
  await P.updateProject(name, p => { p.files.push(...files); });
  return files.map(f => f.path);
}

// what `fn` asks of the disk: files opened under the folder of many, folders listed, names read, paths resolved
async function counted(fn) {
  const n = { opened: 0, listed: 0, names: 0, resolved: 0 }, { open, readdir } = fsp, { realpathSync } = fs, { native } = realpathSync;
  fsp.open = (f, ...a) => { if (/[\\/]many[\\/]/.test(String(f))) n.opened++; return open(f, ...a); };
  fsp.readdir = async (...a) => { n.listed++; const l = await readdir(...a); n.names += l.length; return l; };
  fs.realpathSync = Object.assign((...a) => { n.resolved++; return realpathSync(...a); }, { native: (...a) => { n.resolved++; return native(...a); } });
  try { await fn(); } finally { Object.assign(fsp, { open, readdir }); fs.realpathSync = realpathSync; }
  return n;
}

const CALLS = { readSources: name => P.readSources(name), project_info: name => call('project_info', { project: name }), check_syntax: name => call('check_syntax', { project: name }) };

test('#9842 a file more in a folder: opened once, its folder listed no more, five paths resolved', async () => {
  await project('Few', 10);
  await project('Many', 50);
  for (const [what, fn] of Object.entries(CALLS)) {
    await fn('Few');   // (what the first call alone reads: the trust's records, the modules)
    const few = await counted(() => fn('Few')), many = await counted(() => fn('Many'));
    assert.deepEqual([few.opened, many.opened], [10, 50], `${what}: each file opened once`);
    assert.equal(many.listed, few.listed, `${what}: the folders listed do not grow with their files`);
    // (each listing of the folder reads its names once: they grow with the files, not with their square)
    assert.equal((many.names - few.names) % 40, 0, what);
    assert.ok(many.names - few.names <= 40 * many.listed, `${what}: ${many.names - few.names} names more`);
    // (the name and the spelled name inside the project, the hidden check's two, the file once open)
    assert.equal((many.resolved - few.resolved) / 40, 5, `${what}: paths resolved for each file`);
  }
});

test('#10596 a source removed, deleted, the tops set: each source opened once for the two views', async () => {
  const files = await project('Once', 12);
  const opened = async (tool, args) => (await counted(() => call(tool, { project: 'Once', ...args }))).opened;
  await opened('delete_file', { path: files[11] });   // (the first keeps the project's first version, whole)
  // (each of those left twice: the version kept before the tool, which reads the one it takes away too, then the views)
  assert.equal(await opened('delete_file', { path: files[10] }), 11 + 10, 'delete_file');
  assert.equal(await opened('remove_from_project', { path: files[9] }), 10 + 9, 'remove_from_project');
  const one = await opened('set_top', { top: 'm1' });
  assert.equal(await opened('set_top', { top: 'm2', sim_top: 'm3' }), one, 'set_top: a test bench too, no file more');
});

test('#9842 the files in folders: each folder listed a fixed number of times', async () => {
  const dirs = k => Array.from({ length: k }, (_, i) => `d${i}/`);
  await project('Two', 40, dirs(2));
  await project('Two2', 80, dirs(2));
  await project('Eight', 40, dirs(8));
  for (const [what, fn] of Object.entries(CALLS)) {
    const two = await counted(() => fn('Two')), more = await counted(() => fn('Two2')), eight = await counted(() => fn('Eight'));
    assert.equal(more.listed, two.listed, `${what}: as many listings with twice the files`);
    assert.equal((eight.listed - two.listed) % 6, 0, what);
    if (what === 'readSources') assert.equal(eight.listed - two.listed, 6, 'each folder once');
    assert.equal(eight.resolved, two.resolved, what);
  }
});

test('#9842 nothing kept between two calls: a file changed, added, renamed in its case or gone is seen', async () => {
  const [a, b] = await project('Seen', 3), at = f => path.join(ws, 'Seen', f);
  const text = async f => (await P.readSources('Seen')).find(s => s.path === f);
  assert.equal((await text(a)).text, vhd(0));
  fs.writeFileSync(at(a), vhd(7));
  assert.equal((await text(a)).text, vhd(7));
  // (project_info too: the module the file now holds)
  assert.ok((await call('project_info', { project: 'Seen' })).modules.some(m => m.name.toLowerCase() === 'm7'));
  fs.rmSync(at(a));
  assert.deepEqual(await text(a), { path: a, lang: 'vhdl', role: 'design', text: '', missing: true });
  fs.renameSync(at(b), at(`${SRC}/M1x.vhd`));
  assert.equal((await text(b)).missing, true);
  await P.updateProject('Seen', p => { p.files.find(f => f.path === b).path = `${SRC}/m1X.vhd`; });
  // (the spelling on the disk, on a case-sensitive file system too, #3536)
  assert.equal((await text(`${SRC}/m1X.vhd`)).text, vhd(1));
});

test('#9842 each file still checked on its own: a hidden one, a link out of the project, one swapped as it is opened', async (t) => {
  const [a, b, c] = await project('Checked', 3), dir = path.join(ws, 'Checked'), out = path.join(tmp, 'private');
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out, 'secret.vhd'), 'secret');
  fs.mkdirSync(path.join(dir, '.git'));
  fs.writeFileSync(path.join(dir, '.git/config.vhd'), 'secret');
  try {
    fs.symlinkSync(out, path.join(dir, SRC, 'away'), 'junction');
    fs.symlinkSync(path.join(dir, '.git'), path.join(dir, SRC, 'g'), 'junction');
    fs.symlinkSync(path.join(out, 'secret.vhd'), path.join(tmp, 'probe'));
  } catch { return t.skip('no symbolic links here'); }
  const bad = [`${SRC}/away/secret.vhd`, '.git/config.vhd', `${SRC}/g/config.vhd`, '../private/secret.vhd'];
  // (between good files, whose folders are listed already)
  await P.updateProject('Checked', p => { p.files = [a, ...bad, b, c].map(f => ({ path: f, lang: 'vhdl', role: 'design' })); });
  const read = async () => Object.fromEntries((await P.readSources('Checked')).map(s => [s.path, s.missing ? null : s.text]));
  const good = { [a]: vhd(0), [b]: vhd(1), [c]: vhd(2) };
  assert.deepEqual(await read(), { ...good, ...Object.fromEntries(bad.map(f => [f, null])) });
  // (b made a link out of the project once its path is checked, #4744)
  const { open } = fsp, full = path.join(dir, b);
  fsp.open = (f, ...args) => { if (f === full && !fs.lstatSync(full).isSymbolicLink()) { fs.rmSync(full); fs.symlinkSync(path.join(out, 'secret.vhd'), full); } return open(f, ...args); };
  try { assert.equal((await read())[b], null); } finally { fsp.open = open; }
});

test('#9842 sameNameIn: a Set of names as an array of them', () => {
  for (const [name, names] of [['src', ['SRC', 'src']], ['SRC', ['lib', 'src']], ['sim', ['src']], ['a', []]])
    assert.equal(sameNameIn(name, new Set(names)), sameNameIn(name, names), name);
});

// project_info's views, and Check Syntax's, share the sources readSources read once: none of them may write into one.
// Here every source readSources makes is frozen as it is made (its modules are strict: a write throws), and the answers
// are those with nothing frozen, on projects with drawings, in both VHDL standards and in Verilog.
test('#9842 the sources shared by the views are not written into', async () => {
  const { push } = Array.prototype;
  const frozen = async (fn) => {
    let n = 0;
    Array.prototype.push = function (...items) {
      for (const x of items) if (x && typeof x === 'object' && typeof x.text === 'string' && 'path' in x && 'lang' in x && 'role' in x) { Object.freeze(x); n++; }
      return push.apply(this, items);
    };
    try { return [await fn(), n]; } finally { Array.prototype.push = push; }
  };
  for (const [name, template, lang] of [['F93', 'traffic-fpga', null], ['F08', 'traffic-fpga', '2008'], ['FMix', 'gates-fpga', 'mixed']]) {
    await P.createProject({ name, template });
    const extra = `${SRC}/x_${name}.vhd`, v = `${SRC}/v_${name}.v`;
    fs.mkdirSync(path.join(ws, name, SRC), { recursive: true });
    fs.writeFileSync(path.join(ws, name, extra), vhd(1).replaceAll('m1', `x_${name}`));
    fs.writeFileSync(path.join(ws, name, v), `module v_${name}(input a, output y);\n  assign y = ~a;\nendmodule\n`);
    await P.updateProject(name, p => {
      p.files.push({ path: extra, lang: 'vhdl', role: 'design' }, { path: v, lang: 'verilog', role: 'design' });
      if (lang === '2008') p.vhdlStandard = '2008';
      if (lang === 'mixed') p.sourceLanguage = { ...p.sourceLanguage, [extra]: 'vhdl-2008' };
    });
    for (const [tool, args] of [['project_info', {}], ['check_syntax', {}], ['check_syntax', { simulation: true }]]) {
      // (the mark around the project's own text, random in each answer, left out)
      const ask = async () => JSON.parse(JSON.stringify(await call(tool, { project: name, ...args })).replace(/(untrusted content |"nonce":")[0-9a-f]{16}/g, '$1'));
      const [got, n] = await frozen(ask);   // (first: what a first reading writes, not one from a cache)
      assert.ok(n >= 3, `${name} ${tool}: ${n} sources frozen`);
      assert.deepEqual(got, await ask(), `${name} ${tool}`);
      if (tool === 'project_info') assert.ok(got.modules.some(m => m.name.toLowerCase() === `x_${name}`.toLowerCase()), 'its sources compiled');
      else assert.deepEqual([got.ok, got.errors], [true, []], `${name} ${tool}`);
    }
  }
});
