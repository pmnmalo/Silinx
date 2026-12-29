// One command of the local server on a scratch workspace, its process stopped (SIGKILL, as a crash or a power cut) just
// before the change of the disk number STOP_AT (0: never): test/server-stopped.test.js's (#11260). It prints
// 'done <the changes made>', or the command's error.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
import '../../git-env.js';   // (its git clone is the test's own, #10549)

const [, , command, at] = process.argv;
const root = path.dirname(process.env.SILINX_WORKSPACE);
let armed = false, changes = 0;
const change = p => {
  if (!armed || typeof p !== 'string' || !path.resolve(p).startsWith(root)) return;
  if (++changes === Number(at)) { process.kill(process.pid, 'SIGKILL'); for (;;); }
};
for (const f of ['writeFile', 'rename', 'mkdir', 'rm', 'unlink', 'rmdir']) {
  const was = fsp[f];
  fsp[f] = async (...a) => { change(a[0]); return was.apply(fsp, a); };
}
const open = fsp.open;
fsp.open = async (p, flags = 'r', ...rest) => { if (typeof flags === 'number' || /[wa+]/.test(flags)) change(p); return open.call(fsp, p, flags, ...rest); };
syncBuiltinESMExports();

const P = await import('../../../server/projects.js');
const V = await import('../../../server/versions.js');
const Git = await import('../../../server/git.js');
Git.GIT_TESTING.localRemotes = true;
const COMMANDS = {
  write: () => P.writeFile('A', process.env.STOP_FILE, '-- another text\n'),
  save: async () => P.writeProject('A', { ...await P.readProject('A'), simTop: 'another_tb' }),
  version: () => V.saveVersion(P, 'A', { name: 'second' }),
  restore: () => V.restoreServerVersion(P, 'A', Number(process.env.STOP_VERSION)),
  deleteProject: () => P.deleteProject('A'),
  clone: () => Git.gitClone({ url: process.env.STOP_REMOTE, name: 'Cloned' }),
};
armed = true;
try { await COMMANDS[command](); armed = false; console.log(`done ${changes}`); } catch (e) { console.log(`error ${e.message}`); }
process.exit(0);
