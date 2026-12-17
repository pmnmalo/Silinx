// The MCP server's simulate runs a SystemVerilog test bench with strings (#8782): its printed lines in the result, no
// warning, the same function as the interface's Simulate.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

const TB = `module tb;
  integer errors = 0;
  string name = "counter", line;
  initial begin
    line = $sformatf("%s: %0d errors", name, errors);
    if (errors == 0) line = {line, " (passed)"};
    $display("%s %0d", line.toupper(), line.len());
  end
endmodule
`;

before(async () => {
  tmp = await scratchEnv('silinx-mcp-sv-string-');
  await ok('new_project', { name: 's' });
  await ok('write_file', { project: 's', path: 'sim/tb.sv', text: TB });
  await ok('set_top', { project: 's', sim_top: 'tb' });
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test("simulate prints a test bench's strings, with no warning", async () => {
  const r = await ok('simulate', { project: 's', time_ns: 10, signals: ['errors'] });
  assert.deepEqual(r.data.log.map(l => `${l.kind} ${l.line}: ${l.text}`), ['print 4: COUNTER: 0 ERRORS (PASSED) 26']);
  assert.deepEqual(r.data.warnings, []);
  assert.equal(r.text.split('\n')[0], '[0.000 ns] COUNTER: 0 ERRORS (PASSED) 26');
});
