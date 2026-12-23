// The Raspberry Pi Pico's examples' tests (#5874), shared by test/processor-examples-pico.test.js and
// test/processor-examples-pico-stopwatch.test.js (#6991: each file within a test file's 15 minutes): the MCP server's calls,
// a project made from an example, the Pico and its shield emulated.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratchEnv, ROOT } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { PROCESSOR_EXAMPLES } from '../core/examples.js';
import { exampleSystem } from './example-system.mjs';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-processor-examples-pico-'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
export const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
export const lines = t => t.split('\n').filter(l => l && !/^\[End of untrusted/.test(l));
export const EX = name => path.join(ROOT, 'examples', name);
export const PICO = PROCESSOR_EXAMPLES.rp2040;
// (its System file: its shield's or its bench's, #6477)
export const sysName = n => exampleSystem(n).file;
async function madeBy(create, example) {
  const name = `${example.replace(/-/g, '_')}_${++id}`;
  await create({ name, example });
  return { name, sys: sysName(example) };
}
// the Pico and its shield emulated to `ms`, [control, at ms, on (default true)] each: the LEDs lit, the LCD's rows; no
// warning nor error
async function emulated(tryIt, p, ms, controls = []) {
  const s = await tryIt({ project: p.name, bench: p.sys, time_ns: ms * 1e6, controls: controls.map(([control, at, on = true]) => ({ node: 'bench', control, on, at_ns: at * 1e6 })) });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
  const b = s.data.boards.bench;
  return [Object.entries(b.leds).filter(([, v]) => v === 'on').map(([k]) => k), b.lcds.LCD1.lines];
}
// a button pressed at `at` (ms) and let go 100 ms later
export const press = (b, at) => [[b, at], [b, at + 100, false]];
/** made and emulate by the MCP server's tools, their calls the test file's (create, tryIt), so that a change to a tool
 *  chooses it (scripts/related-tests.mjs, #8675, #10022). */
export const picoRuns = ({ create, tryIt }) => ({ made: example => madeBy(create, example), emulate: (...a) => emulated(tryIt, ...a) });
