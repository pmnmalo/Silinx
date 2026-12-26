// @silinx/xc16 (#5938): Silinx's libpic30, XC16's library of the device's helpers as far as Silinx has them (the delays:
// build/libpic30/, the dsPIC33E's in 33E/), assembled by the package's own as and ar: libpic30.a in each device's folder, linked as XC16's
// driver links its own (-lpic30), and <libpic30.h> in dist/sysroot/silinx/include/. Silinx's own code (MIT, as the runtime).
//   usage: node libpic30.mjs <dist folder>
import fs from 'node:fs';
import path from 'node:path';
import { createXc16 } from '../src/index.js';
import { TARGETS } from './targets.mjs';

const HERE = path.join(path.dirname(new URL(import.meta.url).pathname), 'libpic30');
const dist = path.resolve(process.argv[2]);
const xc16 = await createXc16({ read: (p) => fs.readFileSync(path.join(dist, p)), files: ['xc16/bin/c30_device.info'] });
for (const t of TARGETS) {
  const objects = {}, dir = t.family === '24F' ? HERE : path.join(HERE, t.family);
  for (const s of fs.readdirSync(dir).filter((f) => f.endsWith('.s')).sort()) {
    const obj = s.replace(/\.s$/, '.o');
    const r = await xc16.run('as', [...t.as, '-o', obj, s], { [s]: fs.readFileSync(path.join(dir, s)) });
    if (r.code !== 0 || !r.work[obj]) { console.error(`${s}:\n${r.log}`); process.exit(1); }
    objects[obj] = r.work[obj];
  }
  const ar = await xc16.run('ar', ['-mdfp=/xc16', 'rcs', 'libpic30.a', ...Object.keys(objects)], objects);
  if (ar.code !== 0 || !ar.work['libpic30.a']) { console.error(ar.log); process.exit(1); }
  fs.mkdirSync(path.join(dist, t.lib), { recursive: true });
  fs.writeFileSync(path.join(dist, t.lib, 'libpic30.a'), ar.work['libpic30.a']);
  console.log(`${t.name}: libpic30.a: ${Object.keys(objects).length} objects, ${ar.work['libpic30.a'].length} bytes`);
}
fs.copyFileSync(path.join(HERE, 'libpic30.h'), path.join(dist, 'sysroot/silinx/include/libpic30.h'));
