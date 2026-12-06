// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP's circuit_parts on a schematic's palette blocks (#7488; #7052 listed them): traffic-circuit's counter block
// (crossing_cnt, its HDL Silinx's, made for CNT2) and its composition's levels (INC2, HA) none of the project's module
// parts; the project's own modules as before, the Parts panel's Project modules.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-composition-parts-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

test('#7488 circuit_parts: no palette block nor its levels among the project\'s module parts', async () => {
  await ok('new_project_from_example', { example: 'traffic-circuit', name: 'T', start: 'circuit' });
  const r = await ok('circuit_parts', { project: 'T' });
  assert.deepEqual(r.data.parts.filter((p) => /^module:/.test(p.type)).map((p) => p.title), ['crossing', 'lamps', 'traffic']);
  for (const t of ['module:crossing_cnt', 'module:inc2', 'module:ha']) assert.ok(!r.text.split('\n').some((l) => l.startsWith(`${t}:`)), t);
});
