// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project made aside, then moved into its place (#11405, server/new-project-dir.js madeAside): New Project, a zip's import and an
// ISE project's, the local server stopped (SIGKILL) before each change of the disk: the project whole or not there, its name
// free, its trust the one it would have; what the stop left goes to the .trash an hour later. The command alone sees the
// hidden folder.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { scratchEnv, POSIX_ONLY } from './server-helpers.js';

let tmp, P, D, zip;
before(async () => {
  tmp = await scratchEnv('silinx-made-aside-');
  P = await import('../server/projects.js');
  D = await import('../server/new-project-dir.js');
  await P.createProject({ name: 'From', template: 'gates-fpga' });
  const { exportProjectZip } = await import('../server/project-zip.js');
  zip = path.join(tmp, 'from.zip');
  fs.writeFileSync(zip, (await exportProjectZip(P, 'From', 'silinx')).zip);
  fs.writeFileSync(path.join(tmp, 'from-ise.zip'), (await exportProjectZip(P, 'From', 'xilinx')).zip);
});
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

// the command, its process ended just before its change of the disk number AT (0: never): 'done <changes>'
const CHILD = `
import fsp from 'node:fs/promises';
import path from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
const [server, command, at, zip] = process.argv.slice(1), root = path.dirname(process.env.SILINX_WORKSPACE);
let armed = false, n = 0;
const change = p => { if (armed && typeof p === 'string' && path.resolve(p).startsWith(root) && ++n === Number(at)) { process.kill(process.pid, 'SIGKILL'); for (;;); } };
for (const f of ['writeFile', 'rename', 'mkdir', 'rm', 'unlink', 'rmdir']) { const was = fsp[f]; fsp[f] = async (...a) => { change(a[0]); return was.apply(fsp, a); }; }
const open = fsp.open;
fsp.open = async (p, flags = 'r', ...rest) => { if (/[wa+]/.test(flags)) change(p); return open.call(fsp, p, flags, ...rest); };
syncBuiltinESMExports();
const P = await import(server + 'projects.js'), Z = await import(server + 'project-zip.js'), { NODE_CODEC } = await import(server + 'impl-routes.js');
const { gateZip } = await import(server + '../core/import-gate.js');
const gated = zip ? await gateZip(new Uint8Array(await fsp.readFile(zip)), NODE_CODEC) : null;
armed = true;
if (command === 'create') await P.createProject({ name: 'N', template: 'gates-fpga' });
else await Z.importProjectEntries(P, 'N', gated, m => new Error(m));
armed = false;
console.log('done ' + n);
process.exit(0);
`;
const SERVER = new URL('../server/', import.meta.url).href;
const run = (command, at, env, zipFile) => new Promise(done => {
  const e = { ...process.env, ...env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete e[k];
  execFile(process.execPath, ['--input-type=module', '-e', CHILD, SERVER, command, String(at), zipFile ?? ''], { env: e },
    (x, out, err) => done(x ? (x.signal === 'SIGKILL' ? 'stopped' : `failed ${err}`) : out.trim()));
});
// a workspace of its own
const place = name => { const at = path.join(tmp, name), env = { SILINX_WORKSPACE: path.join(at, 'ws'), SILINX_CONFIG_DIR: path.join(at, 'cfg') }; for (const d of Object.values(env)) fs.mkdirSync(d, { recursive: true }); return { at, env, ws: env.SILINX_WORKSPACE }; };
// the project's files (its id, made anew, left out)
const files = dir => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).map(String).sort().filter(f => fs.statSync(path.join(dir, f)).isFile()).map(f => {
  const text = fs.readFileSync(path.join(dir, f), 'latin1');
  return [f, path.basename(f) === 'silinx.json' ? text.replace(/"id": "[^"]*"/, '"id"') : text];
}));
const recorded = c => { try { return JSON.parse(fs.readFileSync(path.join(c.env.SILINX_CONFIG_DIR, 'trusted-projects.json'), 'utf8')).projects.length; } catch { return 0; } };

for (const [command, zipOf, trusted] of [['create', () => null, 1], ['import', () => zip, 0], ['import-ise', () => path.join(tmp, 'from-ise.zip'), 0]]) {
  test(`#11405 the server stopped at each change of the disk: ${command}: the project whole, or not there and its name free`, { skip: POSIX_ONLY, timeout: 300_000 }, async () => {
    const whole = place(`${command}-0`), n = Number(/^done (\d+)$/.exec(await run(command, 0, whole.env, zipOf()))?.[1]);
    assert.ok(n > 5, `${n} changes`);
    const want = files(path.join(whole.ws, 'N')), seen = new Set(), points = Array.from({ length: n }, (_, i) => i + 1);
    assert.deepEqual(fs.readdirSync(whole.ws).filter(f => f.startsWith('.new-')), []);
    assert.equal(recorded(whole), trusted);
    await Promise.all([0, 1, 2].map(async () => {
      for (let k; (k = points.shift());) {
        const c = place(`${command}-${k}`), what = `stopped before change ${k} of ${n}`;
        assert.equal(await run(command, k, c.env, zipOf()), 'stopped', what);
        const there = fs.existsSync(path.join(c.ws, 'N'));
        seen.add(there);
        if (there) { assert.deepEqual(files(path.join(c.ws, 'N')), want, what); assert.equal(recorded(c), trusted, what); }
        else if (k % 5 === 0 || k === n) {   // (made again, by another server)
          assert.match(await run(command, 0, c.env, zipOf()), /^done /, what);
          assert.deepEqual(files(path.join(c.ws, 'N')), want, what);
          assert.equal(recorded(c), trusted, what);
        }
        fs.rmSync(c.at, { recursive: true, force: true });
      }
    }));
    assert.ok(seen.has(false));
  });
}

test('#11405 what a stopped server left goes to the .trash an hour later: a new project\'s hidden folder, a clone\'s; one of now stays', async () => {
  const ws = process.env.SILINX_WORKSPACE, old = Date.now() - 2 * 60 * 60 * 1000;
  const all = [`.new-Old-${old}`, `.new-Now-${Date.now()}`, '.silinx-clone-123456789012', '.silinx-clone-0a1b2c3d4e5f'];
  for (const d of all) { fs.mkdirSync(path.join(ws, d)); fs.writeFileSync(path.join(ws, d, 'a.txt'), d); }
  fs.utimesSync(path.join(ws, all[2]), new Date(old), new Date(old));
  await P.emptyTrash();
  assert.deepEqual(all.map(d => fs.existsSync(path.join(ws, d))), [false, true, false, true]);
  const trash = fs.readdirSync(path.join(ws, '.trash'));
  assert.ok(trash.includes(`Old-${old}`) && trash.includes(`clone-123456789012x-${old}`), trash.join());
  assert.equal(fs.readFileSync(path.join(ws, '.trash', `Old-${old}`, 'a.txt'), 'utf8'), all[0]);
  for (const d of [all[1], all[3]]) fs.rmSync(path.join(ws, d), { recursive: true });
});

test('#11405 the hidden folder is the command\'s alone: another request has the project\'s place, and so has what it leaves running', async () => {
  const place = path.join(process.env.SILINX_WORKSPACE, 'Alone');
  let inside, go, later;
  const running = new Promise(r => { inside = r; }), wait = new Promise(r => { go = r; });
  const made = D.madeAside('Alone', async () => {
    later = wait.then(() => new Promise(r => setTimeout(() => r(P.projectDir('alone')), 50)));
    inside(P.projectDir('ALONE'));   // (its name in any case)
    await wait;
    fs.writeFileSync(path.join(P.projectDir('Alone'), 'a.txt'), 'x');
    return P.projectDir('From');
  });
  const at = await running;
  assert.match(path.basename(at), /^\.new-Alone-\d+$/);
  assert.equal(P.projectDir('Alone'), place);
  assert.equal(fs.existsSync(place), false);
  go();
  assert.equal(await made, path.join(process.env.SILINX_WORKSPACE, 'From'));
  assert.equal(fs.readFileSync(path.join(place, 'a.txt'), 'utf8'), 'x');
  assert.equal((await later).toLowerCase(), place.toLowerCase());
  assert.equal(fs.existsSync(at), false);
});
