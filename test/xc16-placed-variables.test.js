// The variables of a C program of XC16's placed by address() or space(eds) (#11044's Try it, #11074), whose sections have made-up
// names, and its constants, seen by the data memory's addresses from 0x8000 (a PIC24's among its RAM's last 2 KB): Try it's and
// the debugger's globals are the first, never the second. On a PIC24 and on a dsPIC33 (its package: NO_DSPIC33).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_DSPIC33 } from './xc16-example-build.mjs';
import { XC16_DEVICES } from '../core/xc16-compile.js';
import { openXc16Steps, runOpenXc16Steps } from '../core/xc16-open-build.js';
import { xc16Chip } from '../core/xc16-chip.js';
import { pic24CDebug } from '../core/pic24-c-debug.js';
import { pic24Globals } from '../core/try-c-pic24.js';
import { serverXc16 } from '../server/xc16-open.js';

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

async function globals(board, more = '') {
  const lines = [], { mcpu } = XC16_DEVICES[board], chip = await xc16Chip(board);
  const r = await runOpenXc16Steps(await serverXc16(), openXc16Steps({ id: 'x', mcpu, units: ['src/m.c'] }), { 'src/m.c': C + more }, { log: (l) => lines.push(l) });
  assert.deepEqual([r.code, lines], [0, []]);
  const elf = r.out['out/x.elf'], hex = r.out['out/x.hex'], program = chip.parse(typeof hex === 'string' ? hex : new TextDecoder().decode(hex)).program;
  const own = (l) => l.filter((g) => !g.name.startsWith('_')).map((g) => [g.name, g.addr]).sort();
  return [own(pic24Globals(elf, chip.ram)), own(pic24CDebug(elf, program, { 'src/m.c': 'x/m.c' }, chip.ram).data)];
}

test('#11074 a PIC24\'s variables placed by address() are its globals; its constants, at 0x8000 and up, are not', { timeout: 300000 }, async () => {
  const want = [['count', 0x800], ['near_end', 0x2100], ['there', 0x2000]];
  assert.deepEqual(await globals('explorer-1632'), [want, want]);
});

test('#11044 a dsPIC33\'s too, one in its extended data space with them', { timeout: 300000, skip: NO_DSPIC33 }, async () => {
  const [a, b] = await globals('explorer-1632-dspic33', '__eds__ int large[2] __attribute__((eds, space(eds)));\nvoid keep(void) { large[1] = 1; }\n');
  assert.deepEqual([a.map(([n]) => n), b], [['count', 'large', 'near_end', 'there'], a]);
  assert.ok(a.find(([n]) => n === 'large')[1] >= 0x8000);
});
