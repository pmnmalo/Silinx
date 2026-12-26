// @silinx/xc16 (#7812): Silinx's crt0 assembled by the package's own assembler (build.sh's last step, before the
// manifest), for each device: dist/sysroot/silinx/silinx-crt0.s to silinx-crt0.o in its libraries' folder (targets.mjs).
//   usage: node assemble.mjs <dist folder>
import fs from 'node:fs';
import path from 'node:path';
import { createXc16 } from '../src/index.js';
import { TARGETS } from './targets.mjs';

const dist = path.resolve(process.argv[2]);
// (the files the assembler reads given by hand: the manifest is not written yet)
const xc16 = await createXc16({ read: (p) => fs.readFileSync(path.join(dist, p)), files: ['xc16/bin/c30_device.info'] });
const src = fs.readFileSync(path.join(dist, 'sysroot/silinx/silinx-crt0.s'));
for (const t of TARGETS) {
  const r = await xc16.run('as', [...t.as, ...t.crt0, '-o', 'silinx-crt0.o', 'silinx-crt0.s'], { 'silinx-crt0.s': src });
  if (r.code !== 0 || !r.work['silinx-crt0.o']) { console.error(r.log); process.exit(1); }
  fs.mkdirSync(path.join(dist, t.lib), { recursive: true });
  fs.writeFileSync(path.join(dist, t.lib, 'silinx-crt0.o'), r.work['silinx-crt0.o']);
  console.log(`${t.name}: silinx-crt0.o`, r.work['silinx-crt0.o'].length, 'bytes');
}
