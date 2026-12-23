// The MCP server's Optimization Maximum (#9522, #2674: what the interface's Process Properties does): set_process_properties's
// optimization maximum on an iCE40, ECP5 or Gowin, kept when another property changes, dropped by another Optimization,
// refused on another family; run_process implement then tries more seeds than Speed's ten, no warning but Fast's.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-maximum-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle, TOOLS } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true); assert.equal(r.text, `${name}: ${message}`); };

test('set_process_properties optimization maximum: saved over Speed\'s properties, kept, dropped; refused on a Spartan-3E', async () => {
  assert.ok(TOOLS.find(x => x.name === 'set_process_properties').inputSchema.properties.optimization.enum.includes('maximum'));
  for (const [name, board] of [['i', 'icebreaker'], ['e', 'ulx3s'], ['g', 'tangnano9k']]) {
    await ok('new_project_from_example', { name, example: 'blinky-fpga', board });
    const r = await ok('set_process_properties', { project: name, optimization: 'maximum' });
    assert.equal(r.text, `${name}: Optimization maximum, FPGA start-up clock jtag.`);
    assert.deepEqual((await P.readProject(name)).impl, { optMode: 'Speed', optLevel: 2, startupClk: 'JtagClk', maximum: true });
  }
  assert.equal((await ok('set_process_properties', { project: 'i', startup_clock: 'cclk' })).data.optimization, 'maximum');
  assert.equal((await ok('set_process_properties', { project: 'i', optimization: 'speed' })).data.optimization, 'speed');
  assert.equal((await P.readProject('i')).impl.maximum, undefined);
  await ok('new_project_from_example', { name: 'b2', example: 'blinky-fpga' });
  await fails('set_process_properties', { project: 'b2', optimization: 'maximum' }, 'optimization maximum: the project\'s device (xc3s250ecp132-4) is not an iCE40, an ECP5 or a Gowin');
});

test('run_process implement at Maximum: blinky on the iCEBreaker, more seeds than Speed, the best kept, no warning but the LEDs with no pin', { timeout: 600000 }, async () => {
  await ok('set_process_properties', { project: 'i', optimization: 'maximum' });
  const r = await ok('run_process', { project: 'i', process: 'implement', log_lines: 400 });
  assert.equal(r.data.ok, true);
  assert.deepEqual(r.data.errors, []);
  // (the board's five LEDs for blinky's eight, the same at every Optimization: the kept seed's warnings once)
  assert.deepEqual(r.data.warnings, [...[5, 6, 7].map(i => `WARNING:Place - the port led[${i}] has no pin (set_io in the PCF): nextpnr places it anywhere.`),
    ...[7, 6, 5].map(i => `WARNING:Place - IO 'led[${i}]' is unconstrained in PCF and will be automatically placed`)]);
  assert.ok(r.data.log.some(l => /with seeds 1 to 40, for 2 minutes at most, the best kept \(Optimization Maximum\)\.$/.test(l)), r.data.log.join('\n'));
  const { par } = JSON.parse(fs.readFileSync(`${await P.projectDir('i')}/build/open/report.json`, 'utf8'));
  assert.ok(par.seeds.length > 10 && par.seeds.length <= 40, String(par.seeds.length));
  assert.equal(par.seeds.find(s => s.kept).fmaxMHz, Math.max(...par.seeds.map(s => s.fmaxMHz)));
});
