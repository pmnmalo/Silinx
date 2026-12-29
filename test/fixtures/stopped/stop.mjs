// The process of a command of the local server ended just before its change of the disk number `at` (0: never), as a crash
// ends it: the child's side of the stops' tests (server-stopped, change-note and project-made-aside.test.js; what the parent
// reads of it: test/stopped-helpers.js). Imported before the server's modules, whose file calls are the ones counted.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { syncBuiltinESMExports } from 'node:module';

/** The changes made under the workspace's parent folder counted, once arm() is called -> { arm, disarm, count }. */
export function stopBefore(at) {
  // (the folder's real name too: Windows's short one, macOS's /var)
  const root = path.dirname(process.env.SILINX_WORKSPACE), roots = [root, fs.realpathSync.native(root)].map(r => path.resolve(r));
  let armed = false, n = 0;
  const change = p => {
    if (!armed || typeof p !== 'string' || !roots.some(r => path.resolve(p).startsWith(r)) || ++n !== Number(at)) return;
    fs.writeSync(1, 'stopping');   // (Windows says no signal of a process that ends itself)
    process.kill(process.pid, 'SIGKILL');
    for (;;);
  };
  for (const f of ['writeFile', 'rename', 'mkdir', 'rm', 'unlink', 'rmdir']) { const was = fsp[f]; fsp[f] = async (...a) => { change(a[0]); return was.apply(fsp, a); }; }
  const open = fsp.open;
  fsp.open = async (p, flags = 'r', ...rest) => { if (typeof flags === 'number' || /[wa+]/.test(flags)) change(p); return open.call(fsp, p, flags, ...rest); };
  syncBuiltinESMExports();
  return { arm: () => { armed = true; }, disarm: () => { armed = false; }, count: () => n };
}
