// @silinx/xc16 (#7810): the runtime's helpers, GCC's own (libgcc2.c, config/fp-bit.c: GPL-3.0 with the GCC Runtime
// Library Exception, so a program linked with them may be under any licence), which XC16's cc1 calls for what the PIC24
// does not do inline: 32-bit division and remainders, 64-bit integers' products, quotients, shifts and comparisons, float
// and long double arithmetic, comparisons and conversions, bit counts. Microchip's own (libpic30) are not in the GPL source.
// Built by the package's own cc1, as and ar (build.sh's step after crt0's, before the manifest), each function an object
// of its own, with Silinx's configuration for the PIC24 (build/libgcc/: pic30.h's type sizes; no gcc build tree needed)
// into libgcc.a in each device's folder (targets.mjs), which the driver links (-lgcc).
//   usage: node libgcc.mjs <dist folder> <XC_GCC/gcc folder of the source>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createXc16 } from '../src/index.js';
import { TARGETS } from './targets.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [dist, gcc] = process.argv.slice(2).map((p) => path.resolve(p));

// libgcc2.c's functions by its L_ names: a word of 2 bytes gives the 32-bit (si) helpers, one of 4 the 64-bit (di) ones
const WORD2 = ['divdi3', 'udivdi3', 'moddi3', 'umoddi3', 'clzdi2', 'ctzdi2', 'ffsdi2', 'popcountdi2', 'paritydi2', 'clz', 'popcount_tab'];
const WORD4 = ['muldi3', 'divdi3', 'udivdi3', 'moddi3', 'umoddi3', 'lshrdi3', 'ashldi3', 'ashrdi3', 'cmpdi2', 'ucmpdi2', 'negdi2',
  'clzdi2', 'ctzdi2', 'ffsdi2', 'popcountdi2', 'paritydi2', 'fixsfdi', 'fixunssfdi', 'floatdisf', 'floatundisf', 'fixdfdi', 'fixunsdfdi',
  'floatdidf', 'floatundidf', 'fixunssfsi', 'fixunsdfsi'];
// fp-bit.c's: float's (SFmode, FLOAT given) and long double's (DFmode)
const FP = ['pack', 'unpack', 'addsub', 'mul', 'div', 'fpcmp_parts', 'compare', 'eq', 'ne', 'gt', 'ge', 'lt', 'le', 'unord', 'si_to', 'usi_to', 'to_si',
  'negate', 'make', 'thenan'];
const fpName = (f, m) => (f.endsWith('_to') ? `${f}_${m}` : f.startsWith('to_') ? `${m}_${f}` : `${f}_${m}`);
const UNITS = [
  ...WORD2.map((f) => ({ src: 'src/cfg/libgcc2-pic24.c', name: f, defs: [`-DL_${f}`, '-DLIBGCC2_UNITS_PER_WORD=2'] })),
  ...WORD4.map((f) => ({ src: 'src/cfg/libgcc2-pic24.c', name: f, defs: [`-DL_${f}`, '-DLIBGCC2_UNITS_PER_WORD=4'] })),
  ...[...FP.map((f) => fpName(f, 'sf')), 'sf_to_df'].map((f) => ({ src: 'src/cfg/fp-bit-pic24.c', name: f, defs: [`-DL_${f}`, '-DFLOAT', '-DLIBGCC2_UNITS_PER_WORD=2'] })),
  ...[...FP.map((f) => fpName(f, 'df')), 'df_to_sf'].map((f) => ({ src: 'src/cfg/fp-bit-pic24.c', name: f, defs: [`-DL_${f}`, '-DLIBGCC2_UNITS_PER_WORD=2'] })),
];
// the source's files they include, and Silinx's
const GCC_FILES = ['gcc/libgcc2.c', 'gcc/libgcc2.h', 'gcc/longlong.h', 'gcc/coretypes.h', 'gcc/tsystem.h', 'gcc/config/fp-bit.c', 'gcc/config/fp-bit.h',
  'include/filenames.h'];
const work = {};
for (const f of GCC_FILES) work[`src/${f}`] = fs.readFileSync(path.join(gcc, f));
for (const f of fs.readdirSync(path.join(HERE, 'libgcc'))) work[`src/cfg/${f}`] = fs.readFileSync(path.join(HERE, 'libgcc', f));

// (the files the tools read given by hand: the manifest is not written yet)
const files = ['xc16/bin/c30_device.info', ...fs.readdirSync(path.join(dist, 'sysroot/include')).map((f) => `sysroot/include/${f}`)];
const xc16 = await createXc16({ read: (p) => fs.readFileSync(path.join(dist, p)), files });
const fail = (what, r) => { console.error(`${what}:\n${r.log}`); process.exit(1); };
for (const t of TARGETS) {
  const objects = {};
  for (const u of UNITS) {
    const obj = `${u.name}-${u.defs.at(-1).slice(-1)}.o`, s = `${u.name}.s`;
    const c = await xc16.run('cc1', ['-quiet', '-nostdinc', '-isystem', '/sysroot/include', '-Isrc/cfg', '-Isrc/gcc', '-Isrc/include', '-DIN_LIBGCC2',
      '-Dinhibit_libc', ...u.defs, u.src, ...t.cc1, '-O2', '-o', s], work);
    if (c.code !== 0 || !c.work[s]) fail(u.name, c);
    const a = await xc16.run('as', [...t.as, '-o', obj, s], { [s]: c.work[s] });
    if (a.code !== 0 || !a.work[obj]) fail(`${u.name} (as)`, a);
    objects[obj] = a.work[obj];
  }
  const names = Object.keys(objects).sort();
  const ar = await xc16.run('ar', ['-mdfp=/xc16', 'rcs', 'libgcc.a', ...names], objects);
  if (ar.code !== 0 || !ar.work['libgcc.a']) fail('ar', ar);
  fs.mkdirSync(path.join(dist, t.lib), { recursive: true });
  fs.writeFileSync(path.join(dist, t.lib, 'libgcc.a'), ar.work['libgcc.a']);
  console.log(`${t.name}: libgcc.a: ${names.length} objects, ${ar.work['libgcc.a'].length} bytes`);
}
