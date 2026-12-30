// #11753 by the MCP server and the local server: a device whose program, set as its top, is gone from its folder (deleted or
// renamed outside Silinx): its Build, Build All, Simulate Bench and Try it refuse it by its name, and its earlier
// .hex, still there, is neither run nor written over. Set again, it builds. (Program: test/system-program-server.test.js, with stand-ins of the boards.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-set-program-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { call, ok } = mcpTools(handle);

const HEX = 'uno/build/regs.hex';
const WHY = `its program 'regs' is not in its folder uno/ (its firmware is ${HEX}): put it back, or set another program as its top`;

test('#11753 the program set as the top gone from the folder: every flow says it, and the earlier .hex stays as it is', async () => {
  const project = 'regs-avr';
  await ok('new_project_from_example', { example: project, name: project });
  await ok('try_it', { project, bench: true, time_ns: 1e6, controls: [] });
  const hex = await P.readFile(project, HEX), dir = P.projectDir(project);
  // (outside Silinx: renamed on the disk, another program beside it)
  fs.renameSync(path.join(dir, 'uno/regs.asm'), path.join(dir, 'uno/other.asm'));

  const build = await call('run_process', { project, process: 'build', node: 'uno' });
  const all = await call('run_process', { project, process: 'build' });
  const sim = await call('simulate', { project });
  const tried = await call('try_it', { project, bench: true, time_ns: 1e6, controls: [] });
  for (const [what, r] of Object.entries({ build, all, sim, tried })) {
    assert.ok(r.text.includes(WHY), `${what}: ${r.text}`);
    assert.doesNotMatch(r.text, /other\.asm|uno: uno:/, what);
    assert.equal(r.isError, true, what);
  }
  assert.equal(await P.readFile(project, HEX), hex);

  // (another program set as its top: built, its own firmware)
  await ok('set_top', { project, top: 'uno/other.asm', node: 'uno' });
  const again = await ok('try_it', { project, bench: true, time_ns: 1e6, controls: [] });
  assert.match(again.text, /Building uno's firmware first \(no uno\/build\/other\.hex yet\)/);
});
