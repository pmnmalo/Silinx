// One command of the local server on a scratch workspace, its process stopped (SIGKILL, as a crash or a power cut) just
// before the change of the disk number STOP_AT (0: never): test/server-stopped.test.js's (#11260). It prints
// 'done <the changes made>', or the command's error.
import { stopBefore } from './stop.mjs';
import '../../git-env.js';   // (its git clone is the test's own, #10549)

const [, , command, at] = process.argv, stop = stopBefore(at);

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
stop.arm();
try { await COMMANDS[command](); stop.disarm(); console.log(`done ${stop.count()}`); } catch (e) { console.log(`error ${e.message}`); }
process.exit(0);
