// #11753 by the MCP server: the starter, its device's top, deleted in Silinx (delete_file, of it or of its folder; remove_from_project
// with its files deleted) and another program written, before or after: the device has no program set, and its build takes the new
// one, as for a device that never had one set. Removed from the project with its file kept: still the top, still built, as before.
// (A sketch is found, not compiled here: its compiler is another package's.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';
import { nodeProgramOf } from '../core/device-program-build.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-program-deleted-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { ok } = mcpTools(handle);

const firmware = async (project) => JSON.parse(await P.readFile(project, 'bench.circ.json')).parts.find((p) => p.type === 'arduino-uno').firmware ?? null;
const UNSET = 'uno: its program uno/blink.asm is deleted: no program is set as its top now.';
const DELETE = {
  'delete_file, the file': (project) => ok('delete_file', { project, path: 'uno/blink.asm' }),
  'delete_file, its folder': (project) => ok('delete_file', { project, path: 'uno' }),
  'remove_from_project, deleted': (project) => ok('remove_from_project', { project, path: 'uno/blink.asm', files: 'delete' }),
};
let n = 0;
for (const [way, del] of Object.entries(DELETE)) {
  for (const [type, ext, text] of [['assembly', 'asm', 'loop: rjmp loop\n'], ['sketch', 'ino', null]]) {
    for (const first of ['deleted, then written', 'written, then deleted']) {
      if (way.endsWith('folder') && first.startsWith('written')) continue;   // (it would go with the folder)
      test(`#11753 ${way}; ${type === 'sketch' ? 'a sketch' : 'an .asm'} ${first}: the new program is built`, async () => {
        const project = `del${++n}`, file = `uno/lamp.${ext}`;
        await ok('new_project', { name: project, board: 'arduino-uno' });
        assert.equal(await firmware(project), 'uno/build/blink.hex');
        const write = async () => { await ok('new_source', { project, type, name: 'lamp' }); if (text) await ok('write_file', { project, path: file, text }); };
        if (first.startsWith('written')) await write();
        const r = await del(project);
        assert.deepEqual(r.text.split('\n').filter((l) => l === UNSET), [UNSET], r.text);
        assert.equal(await firmware(project), null);
        if (first.startsWith('deleted')) await write();
        assert.equal(nodeProgramOf({ id: 'uno', board: 'arduino-uno', firmware: await firmware(project) }, await P.fileTree(project)).prog.main, file);
        if (type === 'sketch') return;
        const b = await ok('run_process', { project, process: 'firmware', node: 'uno' });
        assert.deepEqual([b.data.errors, b.data.warnings], [[], []]);
        assert.ok(b.text.includes(`uno: its program ${file} for arduino-uno, by Silinx's AVR assembler.`), b.text);
      });
    }
  }
}

test('#11753 another file deleted, and the program removed from the project with its file kept: it is still the top, and built', async () => {
  const project = 'kept';
  await ok('new_project', { name: project, board: 'arduino-uno' });
  await ok('new_source', { project, type: 'assembly', name: 'lamp' });
  assert.doesNotMatch((await ok('delete_file', { project, path: 'uno/lamp.asm' })).text, /no program is set/);
  await ok('remove_from_project', { project, path: 'uno/blink.asm' });
  assert.equal(await firmware(project), 'uno/build/blink.hex');
  const b = await ok('run_process', { project, process: 'firmware', node: 'uno' });
  assert.ok(b.text.includes("uno: its program uno/blink.asm for arduino-uno, by Silinx's AVR assembler."), b.text);
});
