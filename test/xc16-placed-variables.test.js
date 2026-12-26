// The variables of a PIC24's C program placed by address() (#11074), whose sections have made-up names, and its constants, seen by
// the data memory's addresses from 0x8000, among its RAM's last 2 KB: Try it's and the debugger's globals are the first, never
// the second.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './xc16-example-build.mjs';   // (the package kept in the tests' shared folder)
import { XC16_DEVICES } from '../core/xc16-compile.js';
import { openXc16Steps, runOpenXc16Steps } from '../core/xc16-open-build.js';
import { pic24CDebug } from '../core/pic24-c-debug.js';
import { pic24Globals } from '../core/try-c-pic24.js';
import { serverXc16 } from '../server/xc16-open.js';
import { parseHex } from '../packages/silinx-pic24/src/hex.js';

const C = `#include <xc.h>
#pragma config JTAGEN = OFF
int count = 3;
int there __attribute__((address(0x2000))) = 5;
int near_end __attribute__((address(0x2100)));
const int table[2] = { 1, 2 };
const int fixed __attribute__((space(psv), address(0x4000))) = 7;
int main(void) {
    for (;;) { near_end = table[count & 1] + fixed; count += there; }
}
`;

test('#11074 a PIC24\'s variables placed by address() are its globals; its constants, at 0x8000 and up, are not', { timeout: 300000 }, async () => {
  const lines = [], { mcpu } = XC16_DEVICES['explorer-1632'];
  const r = await runOpenXc16Steps(await serverXc16(), openXc16Steps({ id: 'x', mcpu, units: ['src/m.c'] }), { 'src/m.c': C }, { log: (l) => lines.push(l) });
  assert.deepEqual([r.code, lines], [0, []]);
  const elf = r.out['out/x.elf'], hex = r.out['out/x.hex'], { program } = parseHex(typeof hex === 'string' ? hex : new TextDecoder().decode(hex));
  const own = (l) => l.filter((g) => !g.name.startsWith('_')).map((g) => [g.name, g.addr]).sort();
  const want = [['count', 0x800], ['near_end', 0x2100], ['there', 0x2000]];
  assert.deepEqual([own(pic24Globals(elf)), own(pic24CDebug(elf, program, { 'src/m.c': 'x/m.c' }).data)], [want, want]);
});
