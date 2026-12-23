// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The record of what a Zynq's PS program was compiled from (#4690), made by the local server's Compile PS Program (its compiler
// a stand-in) and checked by a run through the server's own reads: a source in UTF-8, one with a byte order mark and one in
// Latin-1 are the ones compiled; one character changed in each, refused.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig, ROOT } from './server-helpers.js';
import { psBuilt } from '../core/zynq-ps-compile.js';

const GCC = path.join(ROOT, 'test/fixtures/arm-gcc-stub/arm-none-eabi-gcc');
const WIN = process.platform === 'win32' ? 'the stand-in for arm-none-eabi-gcc is a script run by its #! line, not on Windows' : false;
let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-ps-src-'); await writeConfig({ mode: 'silinx', paths: { 'arm-none-eabi-gcc': GCC } }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function ok(name, args) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
}

test('#4690 a source in UTF-8, with a byte order mark, in Latin-1: the program compiled from it runs; one character changed, refused', { skip: WIN }, async () => {
  await ok('new_project_from_example', { name: 'src', example: 'uart-zynq' });
  await P.updateProject('src', (p) => ({ ...p, trusted: true }));   // (as the user would: a compiler of this computer runs)
  const main = 'zybo/ps/main.c', at = path.join(P.projectDir('src'), main);
  const text = `/* at\u00e9 */\n${fs.readFileSync(at, 'utf8').replace(/[^\x00-\x7f]/g, '-')}`, other = text.replace('\u00e9', '\u00ea');
  const node = { id: 'zybo', kind: 'fpga', board: 'zybo-z7', variant: '20', ps: main };
  // (a run's reads: server/mcp-bench-sim.js)
  const built = async () => psBuilt(node, await P.fileTree('src'), (p) => (/\.elf$/i.test(p) ? P.readFileBytes('src', p) : P.readFile('src', p)));
  for (const [what, bytes] of [['UTF-8', (t) => Buffer.from(t)], ['a mark', (t) => Buffer.from(`\ufeff${t}`)], ['Latin-1', (t) => Buffer.from(t, 'latin1')]]) {
    fs.writeFileSync(at, bytes(text));
    await ok('run_process', { project: 'src', process: 'ps', node: 'zybo' });
    const r = await built();
    assert.equal(r.error, undefined, what);
    assert.ok(r.data.length > 0);
    fs.writeFileSync(at, bytes(other));
    assert.deepEqual(await built(), { error: `zybo: its PS's compiled program is out of date (${main} changed): Compile PS Program, then run it again` }, what);
  }
});
