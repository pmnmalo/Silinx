// The files a Verilog source includes (#10643): their number (MAX_INCLUDES) and their text (MAX_INCLUDE_TEXT,
// packages/silinx-hdl/src/util.js) are counted, as a file that includes itself more than once doubled them at each level:
// at each limit the source is accepted with no message, one past it refused with one error, in Portuguese too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { MAX_INCLUDES, MAX_INCLUDE_TEXT, includesMessage, includeTextMessage } from '../packages/silinx-hdl/src/util.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { hdlText } = await import('../web/js/i18n-hdl.js');

/** What the compilation and t's elaboration say, `severity: file:line: message`, warnings and all. */
function said(srcs) {
  const lib = compile(srcs), d = elaborate(lib, 't');
  return [...lib.errors, ...d.diags].map((e) => `${e.severity}: ${e.file}:${e.line}: ${e.message}`);
}
const lexed = (srcs) => compile(srcs).errors.map((e) => `${e.severity}: ${e.file}:${e.line}: ${e.message}`);
const header = (path, text) => ({ path, text, header: true });

test('a file that includes itself, once or more: one error', () => {
  for (const n of [1, 2, 3, 10]) {
    assert.deepEqual(lexed([{ path: 't.v', text: `${'`include "t.v"\n'.repeat(n)}module t; endmodule\n` }]), ['error: t.v:1: `include nested too deeply'], `${n} times`);
  }
});

test('the files included: at the limit none said, one more refused; headers that each include the next three times too', () => {
  const at = (n) => [{ path: 't.v', text: `${'`include "a.vh"\n'.repeat(n)}module t; endmodule\n` }, header('a.vh', '// a\n')];
  assert.deepEqual(said(at(MAX_INCLUDES)), []);
  assert.deepEqual(lexed(at(MAX_INCLUDES + 1)), [`error: t.v:${MAX_INCLUDES + 1}: ${includesMessage('a.vh')}`]);
  const chain = Array.from({ length: 15 }, (_, i) => header(`h${i}.vh`, i < 14 ? `\`include "h${i + 1}.vh"\n`.repeat(3) : '// end\n'));
  const r = lexed([{ path: 't.v', text: '`include "h0.vh"\nmodule t; endmodule\n' }, ...chain]);
  assert.equal(r.length, 1);
  assert.match(r[0], /more than 32768 files included$/);
});

test('the included files\' text: at the limit none said, past it refused', () => {
  const line = '// a line of 32 characters.....\n', a = header('a.vh', line.repeat(MAX_INCLUDE_TEXT / 16 / line.length));
  const at = (n) => [{ path: 't.v', text: `${'`include "a.vh"\n'.repeat(n)}module t; endmodule\n` }, a];
  assert.equal(a.text.length * 16, MAX_INCLUDE_TEXT);
  assert.deepEqual(said(at(16)), []);
  assert.deepEqual(lexed(at(17)), [`error: t.v:17: ${includeTextMessage('a.vh')}`]);
});

test('in Portuguese', () => {
  assert.equal(hdlText(includesMessage('a.vh')), "`include 'a.vh': mais de 32768 ficheiros incluídos");
  assert.equal(hdlText(includeTextMessage('a.vh')), "`include 'a.vh': os ficheiros incluídos excedem 16777216 caracteres");
});
