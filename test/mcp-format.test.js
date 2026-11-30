// The MCP server's format_file (#6536, server/mcp-format.js): a sketch formatted as the editor's Format Document
// (core/format-source.js), written, its lines changed counted; again: formatted already, nothing written; the
// indentation given (tab); a drawing and a build's output refused; a missing file refused.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-format-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const read = async (project, path) => (await ok('read_file', { project, path })).text;

test('#6536 format_file: a sketch formatted and written; again, formatted already; a tab indentation; refusals', async () => {
  await ok('tool_sets', { enable: ['files'] });
  await ok('new_project_from_example', { name: 'fmt', example: 'uart-avr' });
  await ok('write_file', { project: 'fmt', path: 'uno/m.ino', text: 'void setup() {\npinMode(13, OUTPUT);   \n}\n\nvoid loop() {\n    }\n' });
  const r = await ok('format_file', { project: 'fmt', file: 'uno/m.ino' });
  assert.equal(r.text, 'uno/m.ino formatted (arduino): 2 line(s) changed.');
  assert.deepEqual(r.data, { project: 'fmt', file: 'uno/m.ino', language: 'arduino', changed: true, lines: 2 });
  assert.match(await read('fmt', 'uno/m.ino'), /^void setup\(\) \{\n  pinMode\(13, OUTPUT\);\n\}\n\nvoid loop\(\) \{\n\}\n/);
  const again = await ok('format_file', { project: 'fmt', file: 'uno/m.ino' });
  assert.equal(again.text, 'uno/m.ino is formatted already (arduino).');
  assert.equal(again.data.changed, false);
  await ok('format_file', { project: 'fmt', file: 'uno/m.ino', indent: 'tab' });
  assert.match(await read('fmt', 'uno/m.ino'), /\n\tpinMode/);
  // (an assembly's: its node's processor's language)
  await ok('write_file', { project: 'fmt', path: 'uno/a.asm', text: 'reset:\nldi r16, 1\n' });
  assert.equal((await ok('format_file', { project: 'fmt', file: 'uno/a.asm' })).data.language, 'asm-avr');
  for (const f of ['uart_avr.sys.json', 'silinx.json', 'build/x.txt']) {
    const x = await call('format_file', { project: 'fmt', file: f });
    assert.equal(x.isError, true, f);
    assert.match(x.text, /is not a source to format/);
  }
  const m = await call('format_file', { project: 'fmt', file: 'uno/none.ino' });
  assert.deepEqual([m.isError, /no file 'uno\/none\.ino' in the project 'fmt'/.test(m.text)], [true, true]);
});
