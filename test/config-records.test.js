// #10617 The records of the configuration folder (server/config-records.js: the projects trusted, the back-ups, the boards'
// serial numbers): two processes changing one file at once keep both's changes, no lock nor temporary file left; the
// module's rules (nothing written by a change that changes nothing, the file its owner's only, a change that throws leaves
// the file and the next ones run, a held lock said by the file's name); a file that is damaged or cannot be read.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { scratchEnv, ROOT, POSIX_ONLY } from './server-helpers.js';

let C, T, B, D, L;
const dir = () => process.env.SILINX_CONFIG_DIR;
const json = (f) => JSON.parse(fs.readFileSync(path.join(dir(), f), 'utf8'));
before(async () => {
  await scratchEnv('silinx-config-records-');
  C = await import('../server/config-records.js');
  T = await import('../server/trust-store.js');
  B = await import('../server/backup-store.js');
  D = await import('../server/board-serials.js');
  L = await import('../server/project-lock.js');
});

// one record in each of the three files, n times, by this process or by another
const N = 20;
const CHANGES = `for (let i = 0; i < ${N}; i++) {
  await T.record('/silinx-none/' + who + i, null);
  await B.record('/silinx-none/' + who + i, 'export');
  await D.setLocalSerial({}, who + i, 'fpga', 'S' + i);
}`;
const run = new (Object.getPrototypeOf(async () => {}).constructor)('who', 'T', 'B', 'D', CHANGES);
const other = (who) => new Promise((resolve, reject) => {
  const url = (f) => JSON.stringify(new URL(`server/${f}`, `file://${ROOT}/`).href);
  const code = `const who = ${JSON.stringify(who)}; const T = await import(${url('trust-store.js')}), B = await import(${url('backup-store.js')}), D = await import(${url('board-serials.js')}); ${CHANGES}`;
  const c = spawn(process.execPath, ['--input-type=module', '-e', code], { env: process.env, stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  c.stderr.on('data', (x) => { err += x; });
  c.on('exit', (n) => (n === 0 ? resolve() : reject(new Error(err))));
});

test('#10617 three processes recording at once keep every record, in the three files; nothing left behind', async () => {
  await Promise.all([other('a'), other('b'), run('c', T, B, D)]);
  const all = 'abc'.split('').flatMap((w) => Array.from({ length: N }, (_, i) => `${w}${i}`)).sort();
  const last = (p) => path.basename(p);
  assert.deepEqual(json('trusted-projects.json').projects.map((r) => last(r.dir)).sort(), all);
  assert.deepEqual(Object.keys(json('backups.json').projects).map(last).sort(), all);
  assert.deepEqual(Object.keys(json('board-serials.json').projects).map((k) => k.replace(/^name:/, '')).sort(), all);
  assert.deepEqual(fs.readdirSync(dir()).filter((f) => f.endsWith('.tmp')), []);
  assert.deepEqual(fs.readdirSync(L.locksDir(dir())), []);
});

test('#10617 a change that changes nothing writes nothing; one that throws leaves the file, and the next runs', async () => {
  const r = C.configRecords('one.json', C.recordsByProject), file = path.join(dir(), 'one.json');
  await r.change(() => {});
  assert.equal(fs.existsSync(file), false);
  await r.change((s) => { s.projects.x = 1; });
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const bad = r.change((s) => { s.projects.y = 1; throw new Error('no'); }), next = r.change((s) => { s.projects.z = 1; });
  await assert.rejects(bad, /^Error: no$/);
  await next;
  assert.deepEqual(json('one.json'), { version: 1, projects: { x: 1, z: 1 } });
  assert.deepEqual(r.read().projects, { x: 1, z: 1 });
});

test('#10617 a lock held too long is said by the file\'s name, a project\'s as before', async () => {
  const held = (o) => L.withFileLock(dir(), 'one.json', () => L.withFileLock(dir(), 'one.json', () => {}, { wait: 60, ...o }));
  await assert.rejects(held({ what: 'Silinx\'s one.json' }), { message: 'Silinx\'s one.json is busy (another Silinx process holds it): try again', status: 503 });
  await assert.rejects(held({}), { message: 'the project \'one.json\' is busy (another Silinx process holds it): try again', status: 503 });
});

test('#10617 a damaged file: no back-up nor serial number known, nothing trusted', () => {
  for (const f of ['backups.json', 'board-serials.json', 'trusted-projects.json']) fs.writeFileSync(path.join(dir(), f), '{"projects": [');
  assert.equal(B.backupOfDir('/silinx-none/a0'), null);
  assert.deepEqual(D.localSerials({}, 'a0'), {});
  assert.deepEqual([T.hasRecords(), T.isRecorded('/silinx-none/a0')], [true, false]);
});

test('#10617 a file that cannot be read: no back-up nor serial number known; the trusted projects\' refused, never taken for none', { skip: POSIX_ONLY || process.getuid?.() === 0 }, () => {
  for (const f of ['backups.json', 'board-serials.json', 'trusted-projects.json']) fs.chmodSync(path.join(dir(), f), 0);
  assert.equal(B.backupOfDir('/silinx-none/a0'), null);
  assert.deepEqual(D.localSerials({}, 'a0'), {});
  assert.throws(() => T.hasRecords(), { code: 'EACCES' });
});
