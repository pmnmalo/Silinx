// The MCP server's try_it on a register map (#8654, #2674): a map of the bench (a Circuit project's: no HDL file, #8645)
// tried by its transactions, as its editor's Try it panel steps them (core/regmap-try.js): each its accesses, its bytes
// on the bus, its strobes, the module's outputs; its warnings (an address no register has, a read only register written);
// its refusals (no transactions, a drawing's cycles, a wrong transaction, a map in error).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { normalizeRegmap, writeRegmap } from '../core/regmap.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-try-regmap-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const refused = async (args, text) => { const r = await call('try_it', { project: 'bm', ...args }); assert.deepEqual([r.isError, r.text], [true, `try_it: ${text}`]); };

// duty (rw, reset 5), count (ro, 12 bits), go (wo, its strobe), mode (rw, 3 bits)
const MAP = (bus) => normalizeRegmap({ name: 'pwm_regs', bus, registers: [
  { name: 'duty', addr: 0, width: 8, access: 'rw', reset: 5 }, { name: 'count', addr: 1, width: 12, access: 'ro' },
  { name: 'go', addr: 3, width: 1, access: 'wo', strobe: true }, { name: 'mode', addr: 4, width: 3, access: 'rw' }] });
const FILE = 'src/pwm_regs.regs.json';

test('#8654 MCP try_it: a register map of the bench stepped by its transactions (SPI, I²C), its warnings, its refusals', async () => {
  await ok('new_project', { name: 'bm', start: 'circuit' });
  await ok('write_file', { project: 'bm', path: FILE, text: writeRegmap(MAP('spi')) });
  assert.ok(!fs.existsSync(`${tmp}/ws/bm/src/pwm_regs.vhd`), 'a bench map: no HDL file (#8645)');
  const TX = [{ op: 'write', reg: 'duty', value: 0xa5 }, { op: 'write', reg: 'go', value: 1 }, { op: 'set', reg: 'count', value: 0x123 },
    { op: 'read', reg: 'duty', count: 3 }, { op: 'write', addr: 5, bytes: [1] }, { op: 'write', reg: 'count', bytes: [9] }];
  const r = await ok('try_it', { project: 'bm', file: FILE, transactions: TX });
  assert.deepEqual(r.text.split('\n'), [
    'pwm_regs.regs.json on SPI from its reset (outputs duty=5 go=0 mode=0 go_wr=0), 6 transaction(s):',
    'transaction 0: write duty = 0xa5; SPI: MOSI 0x00 0xa5; outputs duty=165 go=0 mode=0 go_wr=0',
    'transaction 1: write go = 0x01; SPI: MOSI 0x03 0x01; go_wr pulsed; outputs duty=165 go=1 mode=0 go_wr=1',
    'transaction 2: set count = 0x0123 (its input); outputs duty=165 go=1 mode=0 go_wr=0',
    'transaction 3: read duty → 0xa5, read count → 0x0123; SPI: MOSI 0x80 0x00 0x00 0x00; MISO -- 0xa5 0x23 0x01; outputs duty=165 go=1 mode=0 go_wr=0',
    'WARNING: pwm_regs: a write at the address 0x05, no register\'s',
    'transaction 4: write at the address 0x05, no register\'s; SPI: MOSI 0x05 0x01; outputs duty=165 go=1 mode=0 go_wr=0',
    'WARNING: pwm_regs: count is read only: its byte written is not kept',
    'transaction 5: write count = 0x0009 (partial); SPI: MOSI 0x01 0x09; outputs duty=165 go=1 mode=0 go_wr=0']);
  assert.deepEqual(r.data.warnings, ['pwm_regs: a write at the address 0x05, no register\'s', 'pwm_regs: count is read only: its byte written is not kept']);
  assert.deepEqual([r.data.kind, r.data.bus, r.data.values], ['regmap', 'spi', { duty: 0xa5, count: 0x123, go: 1, mode: 0 }]);
  assert.deepEqual(r.data.transactions[3].bytes, [0xa5, 0x23, 0x01]);
  // on I²C at its address
  await ok('write_file', { project: 'bm', path: FILE, text: writeRegmap({ ...MAP('i2c'), address: 0x21 }) });
  const i = await ok('try_it', { project: 'bm', file: FILE, transactions: [{ op: 'write', reg: 'mode', value: 6 }, { op: 'read', reg: 'mode' }] });
  assert.deepEqual(i.text.split('\n'), ['pwm_regs.regs.json on I²C from its reset (outputs duty=5 go=0 mode=0 go_wr=0), 2 transaction(s):',
    'transaction 0: write mode = 0x06; I²C: START 0x42 0x04 0x06 STOP; outputs duty=5 go=0 mode=6 go_wr=0',
    'transaction 1: read mode → 0x06; I²C: START 0x42 0x04 START 0x43 ← 0x06 STOP; outputs duty=5 go=0 mode=6 go_wr=0']);
  assert.deepEqual(i.data.warnings, []);
  // refused
  await refused({ file: FILE }, 'transactions: a register map\'s, one object each, e.g. [{ "op": "write", "reg": "duty", "value": 165 }, { "op": "read", "reg": "count" }]');
  await refused({ file: FILE, cycles: [{}] }, 'cycles: not a register map\'s (its transactions)');
  await refused({ file: FILE, transactions: [{ op: 'write', reg: 'mode', value: 8 }] }, 'transaction 0: mode: \'8\' does not fit its 3 bit(s)');
  await refused({ file: FILE, transactions: [{ op: 'read', reg: 'speed' }] }, 'transaction 0: no register \'speed\' (the registers: duty, count, go, mode)');
  await refused({ file: FILE, transactions: [{ op: 'set', reg: 'duty', value: 1 }] }, 'transaction 0: set: duty is rw, the program\'s to write: set takes an ro register, an input of the module');
  await refused({ file: FILE, transactions: [{ op: 'poke' }] }, 'transaction 0: a transaction is a write, a read or a set: { op: \'write\' | \'read\' | \'set\', reg, … }');
  await refused({ file: FILE, routine: 'x', transactions: [{ op: 'read', reg: 'duty' }] }, 'routine: not a drawing\'s');
  await ok('write_file', { project: 'bm', path: 'src/fsm1.fsm.json', text: JSON.stringify({ format: 'silinx-fsm', version: 1, name: 'fsm1', states: [], transitions: [] }) });
  await refused({ file: 'src/fsm1.fsm.json', transactions: [{ op: 'read', reg: 'duty' }] }, 'transactions: a register map\'s (.regs.json); a drawing takes cycles');
  // a map in error: said, as the panel says it
  await ok('write_file', { project: 'bm', path: FILE, text: writeRegmap({ ...MAP('spi'), registers: [...MAP('spi').registers, { name: 'speed', addr: 0, width: 8 }] }) });
  await refused({ file: FILE, transactions: [{ op: 'read', reg: 'duty' }] }, 'The register map cannot be tried: correct its errors first\nERROR: speed and duty both at address 0');
});
