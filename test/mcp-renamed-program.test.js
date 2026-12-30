// #11753 by the MCP server: the only program of a microcontroller renamed by rename_file, then built and tried with nothing else done:
// the renamed one, its own firmware; an earlier .hex of the new name, or the last build's under the old one, is never taken for it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-renamed-program-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { ok } = mcpTools(handle);
const project = 'regs-avr', uno = async () => JSON.parse(await P.readFile(project, 'bench.circ.json')).parts.find((p) => p.label === 'uno').firmware;

test('#11753 the only program of a device renamed: its build and its run are the renamed one\'s, an old .hex of either name never taken', async () => {
  await ok('new_project_from_example', { example: project, name: project });
  await ok('try_it', { project, bench: true, time_ns: 1e6, controls: [] });
  const hex = await P.readFile(project, 'uno/build/regs.hex');
  // (what another program of that name left)
  await P.writeFile(project, 'uno/build/prog.hex', ':00000001FF\n');
  await ok('rename_file', { project, from: 'uno/regs.asm', to: 'uno/prog.asm' });
  assert.equal(await uno(), 'uno/build/prog.hex');
  const run = await ok('try_it', { project, bench: true, time_ns: 1e6, controls: [] });
  assert.match(run.text, /Building uno's firmware first \(uno\/prog\.asm is new since its last build\)/);
  assert.equal(await P.readFile(project, 'uno/build/prog.hex'), hex, 'the same program, built again');
  // (again, by its Build)
  await ok('rename_file', { project, from: 'uno/prog.asm', to: 'uno/last.asm' });
  await ok('run_process', { project, process: 'build', node: 'uno' });
  assert.deepEqual([await uno(), await P.readFile(project, 'uno/build/last.hex')], ['uno/build/last.hex', hex]);
});
