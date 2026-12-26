// The tests' helpers written once (#10944): the MCP's tools called by test/mcp-tools.js, the console read by
// test/ui/console-helpers.js. The copies of before go as their files are touched: their number, by form, may only fall
// (lower the limit then), so a new test file takes the helper.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
// a copy, whatever its names' and arrows' spacing: the function that calls a tool by name, the console's lines read whole
const FORMS = {
  'a tool called by name: mcpTools(handle) of test/mcp-tools.js': {
    limit: 388, own: 'test/mcp-tools.js',
    copy: /\b(?:function|const) \w+\b[^\n]*(?:\n[^\n]*)?method: 'tools\/call', params: \{ name, arguments: args \}/g,
  },
  'the console\'s lines: consoleLines or problems of test/ui/console-helpers.js': {
    limit: 182, own: 'test/ui/console-helpers.js',
    copy: /^const \w+ = (?:async )?\(?page\)? => page\.eval\(\(\) => \[\.\.\.document\.querySelectorAll\('#console-log \.ln'\)\]\.map\(\(?(\w+)\)? => \1\.textContent(?:\.trim\(\))?\)/gm,
  },
};
const copies = (text, { copy }) => [...text.matchAll(copy)].length;

test('no new copy of a helper of the tests: the MCP\'s tools, the console', () => {
  const files = [...new Set(execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'test'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n'))]
    .filter(f => /\.m?js$/.test(f) && f !== 'test/helper-copies.test.js' && fs.existsSync(ROOT + f));
  assert.ok(files.length > 1000, `${files.length} files`);
  const texts = files.map(f => [f, fs.readFileSync(ROOT + f, 'utf8')]);
  for (const [what, form] of Object.entries(FORMS)) {
    const at = texts.filter(([f, t]) => f !== form.own && copies(t, form));
    const n = at.reduce((s, [, t]) => s + copies(t, form), 0);
    assert.ok(n <= form.limit, `${what}, not a copy of its lines (${n}, ${form.limit} at most)`);
  }
});

test('what a copy is, in the forms the tests have, and what is none', () => {
  const [tool, lines] = Object.values(FORMS);
  const one = (s, form) => assert.equal(copies(s, form), 1, s), none = (s, form) => assert.equal(copies(s, form), 0, s);
  one('async function call(name, args = {}) {\n  const r = (await handle({ jsonrpc: \'2.0\', id: ++id, method: \'tools/call\', params: { name, arguments: args } })).result;', tool);
  one('const run = async (name, args) => (await handle({ jsonrpc: \'2.0\', id: 1, method: \'tools/call\', params: { name, arguments: args } })).result;', tool);
  none('const { call, ok } = mcpTools(handle);', tool);
  none('  const r = await handle({ jsonrpc: \'2.0\', id: 1, method: \'tools/call\', params: { name: \'read_file\', arguments: { project: \'p\' } } });', tool);
  one('const lines = (page) => page.eval(() => [...document.querySelectorAll(\'#console-log .ln\')].map((l) => l.textContent));', lines);
  one('const log = page => page.eval(() => [...document.querySelectorAll(\'#console-log .ln\')].map(x => x.textContent.trim()).filter(Boolean));', lines);
  none('import { consoleLines as lines } from \'./console-helpers.js\';', lines);
  none('  const n = await page.eval(() => document.querySelectorAll(\'#console-log .ln\').length);', lines);
});
