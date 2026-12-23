// The MCP's simulate of a bench whose Pico is still booting when the run ends (#8606, #2674: Simulate Bench's line): the
// example uart-fpga-pico at Simulate Bench's 100 ms by default sends no byte, its Pico's CircuitPython booting for about
// 270 ms, and says so (its line, `starting`); run 400 ms, as the line says, the Pico's "Hello from the Pico!" goes to the
// FPGA and comes back echoed, nothing said. The firmware's files from the tests' shared folder (SILINX_RP2040_CACHE).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { benchLines } from './mcp-fidelity.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-bench-starting-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const STARTING = 'pico was still starting when the run ended at 100 ms (its CircuitPython firmware boots in about 270 ms): run it for 400 ms or more';
const text = t => t.bytes.map(b => String.fromCharCode(b.byte)).join('');

test('#8606 regression: simulate uart-fpga-pico for 100 ms by default: no byte, its Pico still starting, said; for 400 ms its bytes, nothing said', { timeout: 300000 }, async () => {
  await ok('new_project_from_example', { name: 'u', example: 'uart-fpga-pico' });
  const s = await ok('simulate', { project: 'u' });
  assert.deepEqual(benchLines(s.text), ['Simulate Bench: 100 ms simulated.', 'serial_pico (pico.GP0 → fpga.rx, 9600 8N1): 0 byte(s)', 'serial_fpga (fpga.tx → pico.GP1, 9600 8N1): 0 byte(s)',
    'terminal pico.repl: ""', STARTING, 'The waves: build/uart_fpga_pico.vcd.']);
  assert.deepEqual([s.data.time, s.data.starting, s.data.warnings, s.data.errors], ['100 ms', [{ node: 'pico', firmware: 'CircuitPython', boot_ms: 266 }], [], []]);
  const l = await ok('simulate', { project: 'u', time_ns: 400e6 });
  assert.deepEqual([l.data.time, l.data.starting, l.data.warnings, l.data.errors], ['400 ms', undefined, [], []]);
  assert.ok(!l.text.includes('still starting'), l.text);
  // (the Pico's line to the FPGA, the FPGA's echo after a stray byte of the Pico's GP0 set up during its boot, #8606)
  assert.deepEqual(l.data.traffic.map(t => [t.wire, text(t)]), [['serial_pico', 'Hello from the Pico!\r\n'], ['serial_fpga', '\xfcHello from the Pico!\r\n']]);
  assert.equal(l.data.terminals['pico.repl'], 'code.py output:\r\necho: Hello from the Pico!\r\n');
});
