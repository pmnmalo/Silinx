// @silinx/xc16's oracle (#11063): the start-up code XC16's builds (build/oracle*.json) are linked with, oracle-crt0.s, Silinx's
// own as it was when they were recorded. The package's (gen-runtime.mjs) changes after that (#11034), and with it every .hex: a
// comparison with XC16's links this one in its place, so that it is of the compiler, the assembler and the linker. What the
// package's own does: test/xc16-crt0.test.js. A new recording (oracle.sh) may start from the package's: written over oracle-crt0.s.
import fs from 'node:fs';
import path from 'node:path';
import { createXc16 } from '../src/index.js';
import { TARGETS } from './targets.mjs';

/** The toolchain of a dist/ folder, a PIC24's program linked with the oracle's start-up code. */
export async function oracleXc16(dist) {
  const read = (p) => fs.readFileSync(path.join(dist, p)), src = fs.readFileSync(path.join(import.meta.dirname, 'oracle-crt0.s'));
  const t = TARGETS.find((d) => d.name === '24FJ1024GB610'), obj = `${t.lib}/silinx-crt0.o`;
  const r = await (await createXc16({ read })).run('as', [...t.as, '-o', 'silinx-crt0.o', 'silinx-crt0.s'], { 'silinx-crt0.s': src });
  if (r.code !== 0 || r.log) throw new Error(`oracle-crt0.s: ${r.log}`);
  return createXc16({ read: (p) => (p === obj ? r.work['silinx-crt0.o'] : read(p)) });
}
