// The MCP's circuit_parts and the bare chips (#7730, after #7658 and #7662): the Parts panel's Chips group, chip:<part>-
// <package>, listed in one line of the whole list (data.chips every one), found by `query` (a line each: its title, its pins'
// count) and described by `type` (a microcontroller's chip its pins, its tables loaded first).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { CHIP_TYPES } from '../core/chip-parts.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-parts-chips-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text.replace(/\n\[End of untrusted[\s\S]*$/, ''), data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

test('#7730 a microcontroller\'s chip by its type, first thing: its pins (its tables loaded), its board\'s', async () => {
  const r = await ok('circuit_parts', { type: 'chip:atmega328p-pdip28' });
  assert.equal(r.data.parts[0].pins.length, 28);
  assert.match(r.text.split('\n')[0], /^chip:atmega328p-pdip28: ATMEGA328P PDIP28; pins 1 PC6 nc, 2 PD0 board, 3 PD1 board/);
});

test('#7730 circuit_parts\' query finds the chips: the FPGAs\' by part, the microcontrollers\' by part or package', async () => {
  assert.equal((await ok('circuit_parts', { query: 'atmega328p' })).text, 'chip:atmega328p-pdip28: ATMEGA328P PDIP28; 28 pins');
  assert.equal((await ok('circuit_parts', { query: 'msp430 pdip20' })).text, 'chip:msp430g2553-pdip20: MSP430G2553 PDIP20; 20 pins');
  const fpga = await ok('circuit_parts', { query: 'xc3s250e' });
  assert.deepEqual(fpga.data.parts.map((p) => p.type), CHIP_TYPES.filter((t) => t.startsWith('chip:xc3s250e-')));
  assert.equal(fpga.text.split('\n')[0], 'chip:xc3s250e-vq100: XC3S250E VQ100; 100 pins');
  assert.equal((await ok('circuit_parts', { query: 'xc3s250e cp132' })).text, 'chip:xc3s250e-cp132: XC3S250E CP132; 132 pins');
  // (the other parts as before: no chip in a 7400's query)
  assert.ok((await ok('circuit_parts', { query: '7400' })).data.parts.every((p) => p.kind !== 'chip'));
});

test('#7730 circuit_parts\' whole list: the chips in one line, after the library\'s parts, every one in its data', async () => {
  const r = await ok('circuit_parts');
  assert.equal(r.text.split('\n').at(-1), `chip:<part>-<package>: the ${CHIP_TYPES.length} chips (the FPGAs', the microcontrollers'), found by query (xc3s250e, atmega328p), their pins by type`);
  assert.deepEqual(r.data.chips, CHIP_TYPES);
  assert.ok(r.data.parts.every((p) => p.kind !== 'chip'));
});
