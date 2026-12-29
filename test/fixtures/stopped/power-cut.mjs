// One command of the local server on a scratch workspace, its process stopped (SIGKILL) just before the change of the disk
// number CUT_AT (0: never), with what a power cut makes of it told: each file flushed to the disk is written, by its number
// and time, in the file CUT_LOG; what the command wrote and is not there, the system may not have put on the disk yet.
// test/power-cut.test.js's. Prints 'done <the changes made>', or what the command `look` finds.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import '../../git-env.js';   // (its git clone is the test's own, #10549)

const [, , command, at, given] = process.argv;
const root = path.dirname(process.env.SILINX_WORKSPACE), roots = [root, fs.realpathSync.native(root)], log = process.env.CUT_LOG;
let armed = false, changes = 0;
const ours = p => typeof p === 'string' && roots.some(r => path.resolve(p).startsWith(r));
const change = p => { if (armed && ours(p) && ++changes === Number(at)) { process.kill(process.pid, 'SIGKILL'); for (;;); } };
const flushed = st => fs.appendFileSync(log, `${st.ino} ${st.mtimeNs}\n`);
const writeFile = fsp.writeFile, open = fsp.open;
for (const f of ['rename', 'mkdir', 'rm', 'unlink', 'rmdir', 'cp', 'copyFile']) { const was = fsp[f]; fsp[f] = async (...a) => { change(a[f === 'cp' || f === 'copyFile' ? 1 : 0]); return was.apply(fsp, a); }; }
fsp.writeFile = async (p, data, o) => { change(p); await writeFile.call(fsp, p, data, o); if (o?.flush && ours(p)) flushed(fs.statSync(p, { bigint: true })); };
fsp.open = async (p, flags = 'r', ...rest) => {
  if (typeof flags === 'number' || /[wa]/.test(flags)) change(p);   // ('r+', to flush it: no change)
  const fh = await open.call(fsp, p, flags, ...rest), sync = fh.sync;
  if (ours(p)) fh.sync = async () => { await sync.call(fh); flushed(await fh.stat({ bigint: true })); };
  return fh;
};
syncBuiltinESMExports();

const server = new URL('../../../server/', import.meta.url).href;
const P = await import(`${server}projects.js`), V = await import(`${server}versions.js`), Git = await import(`${server}git.js`);
Git.GIT_TESTING.localRemotes = true;
const T = await import(`${server}toolchain.js`), L = await import(`${server}part-library.js`);
const first = async () => (await P.readProject('A')).files[0].path;
const zip = command.startsWith('import') ? await (await import('../../../core/import-gate.js')).gateZip(new Uint8Array(fs.readFileSync(given)), (await import(`${server}impl-routes.js`)).NODE_CODEC) : null;
const COMMANDS = {
  create: () => P.createProject({ name: 'N', template: 'gates-fpga' }),
  import: async () => (await import(`${server}project-zip.js`)).importProjectEntries(P, 'N', zip, m => new Error(m)),
  clone: () => Git.gitClone({ url: given, name: 'N' }),
  write: async () => P.writeFile('A', await first(), '-- another text\n'),
  save: async () => P.writeProject('A', { ...await P.readProject('A'), simTop: 'another_tb' }),
  version: () => V.saveVersion(P, 'A', { name: 'second' }),
  restore: () => V.restoreServerVersion(P, 'A', Number(given)),
  file: async () => { const f = await first(); await P.renameFile('A', f, f.replace(/[^/]+$/, 'moved.vhd')); },
  remove: async () => P.deleteFile('A', await first(), { trash: true }),
  add: () => P.writeFile('A', 'src/more/new.vhd', 'entity n is end;\n'),
  project: () => P.renameProject('A', 'B'),
  deleteProject: () => P.deleteProject('A'),
  settings: () => T.saveConfig({ docker: { image: 'after' } }),
  part: () => L.libraryStore().write('mine', '{"after":1}'),
  look: async () => {
    const { migrateOnOpen } = await import(`${server}bench-migrate.js`), out = {};
    for (const { name, damaged } of await P.listProjects()) {
      if (damaged) { out[name] = `damaged: ${damaged}`; continue; }
      await migrateOnOpen(P, name);
      const pj = await P.readProject(name), sources = await P.readSources(name);
      const list = await V.serverVersions(P).list(name).catch(e => `versions: ${e.message}`);
      out[name] = { trusted: pj.trusted !== false, missing: sources.filter(s => s.missing).map(s => s.path), empty: sources.filter(s => !s.missing && !s.text).map(s => s.path), texts: createHash('sha256').update(JSON.stringify(sources.map(s => [s.path, s.text]))).digest('hex').slice(0, 8), versions: Array.isArray(list) ? list.length : list, warning: await V.versionsWarning(P, name) };
      await P.writeFile(name, 'after.txt', 'x');
    }
    console.log(JSON.stringify({ projects: out, image: (await T.loadConfig()).docker.image, part: (await L.libraryStore().list()).map(p => p.text).join() }));
  },
};
armed = command !== 'look';
try { await COMMANDS[command](); armed = false; if (command !== 'look') console.log(`done ${changes}`); } catch (e) { console.log(`error ${e.message}`); }
process.exit(0);
