// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The System example uart-two-fpga (#7431, the two scopes' phase F): two FPGA boards, a Basys2 sending (uart-avr's FPGA
// module: BTN0 sends "Hello from Silinx!") and a Nexys2 receiving (show: the bytes on its LEDs and display), joined by a
// UART cable; the modules both use, the UART receiver and the display, are the project's Library modules (lib/), each
// board listing them in its Modules, one file for both. Made with the MCP server: checked (no warning), simulated (the
// message received), each board built by the Silinx toolchain (no warning), the Library's files in each build.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { ROOT } from './examples-lib.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-two-fpga-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text.replace(/\n\[End of untrusted[\s\S]*$/, ''), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const EX = path.join(ROOT, 'examples', 'uart-two-fpga');

test('#7431 uart-two-fpga: its Library modules shared by its two boards, each listing them; the sender\'s module uart-avr\'s', () => {
  const bench = JSON.parse(fs.readFileSync(path.join(EX, 'bench', 'bench.circ.json'), 'utf8'));
  assert.deepEqual(bench.parts.map((p) => [p.label, p.type, p.module, p.modules]), [['sender', 'fpga-basys2', 'uart', ['uart_rx', 'sevenseg']], ['receiver', 'fpga-nexys2', 'show', ['uart_rx', 'sevenseg']]]);
  for (const f of ['uart_rx.vhd', 'sevenseg.vhd']) assert.equal(fs.readFileSync(path.join(EX, 'lib', f), 'utf8'), fs.readFileSync(path.join(ROOT, 'examples', 'uart-avr', 'fpga', f), 'utf8'), f);
  for (const f of ['uart.vhd', 'uart_tx.vhd', 'debounce.vhd']) assert.equal(fs.readFileSync(path.join(EX, 'sender', f), 'utf8'), fs.readFileSync(path.join(ROOT, 'examples', 'uart-avr', 'fpga', f), 'utf8'), f);
  // (no copy of a Library module in a board's folder)
  for (const d of ['sender', 'receiver']) assert.ok(!fs.readdirSync(path.join(EX, d)).some((f) => /^(uart_rx|sevenseg)\./.test(f)), d);
});

test('#7431 uart-two-fpga made with the MCP server: checked (no warning), simulated (BTN0: the message on the receiver), each board built (no warning), the Library\'s files in its build', { timeout: 1200000 }, async () => {
  await ok('new_project_from_example', { name: 'tw', example: 'uart-two-fpga' });
  const c = await ok('check_drawing', { project: 'tw', file: 'bench.circ.json' });
  assert.match(c.text, /^serial TX: sender tx \(pin A3\) → receiver rx \(pin L17\)$/m);
  assert.match(c.text, /^Process "Check Bench" of bench\.circ\.json completed successfully\.$/m);
  assert.doesNotMatch(c.text, /WARNING|ERROR/);
  const s = await ok('simulate', { project: 'tw', top: 'bench.circ.json', time_ns: 60e6, controls: [{ node: 'sender', control: 'BTN0', on: true, at_ns: 1e6 }] });
  assert.match(s.text, /^serial_sender \(sender\.tx → receiver\.rx, 9600 8N1\): 20 byte\(s\), the first at [\d.]+ µs: "Hello from Silinx!\\r\\n"$/m);
  assert.doesNotMatch(s.text, /WARNING|ERROR/);
  for (const node of ['sender', 'receiver']) {
    const b = await ok('run_process', { project: 'tw', process: 'bitstream', node, toolchain: 'silinx' });
    assert.match(b.text, new RegExp(`^Process "bitstream" of <node ${node}> completed successfully \\(Silinx toolchain\\)\\.$`, 'm'));
    assert.doesNotMatch(b.text, /WARNING|ERROR/, node);
    for (const f of ['uart_rx.vhd', 'sevenseg.vhd']) assert.ok(fs.existsSync(path.join(P.projectDir('tw'), 'build', 'nodes', node, 'lib', f)), `${node}: ${f}`);
  }
});
