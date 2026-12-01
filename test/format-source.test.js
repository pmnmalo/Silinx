// Format Document (#6536, core/format-source.js): C reindented by its braces (a preprocessor's line at the margin, a block
// comment's lines and the braces in strings left alone), an assembly's labels at the margin and statements in, Python's
// tabs only, JSON written again; spaces at the ends removed, tabs (not a Makefile's) made spaces, CRLF kept; every
// example's C, assembly and Python: only spaces changed, the formatting done once (a second one changes nothing), the
// result still checked clean by its language's check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { formatSource } from '../core/format-source.js';
import { checkAsm } from '../core/asm-check.js';
import { checkPython } from '../core/py-check.js';

const ROOT = path.resolve(import.meta.dirname, '..');

test('C: reindented by its braces; the preprocessor at the margin; block comments and strings left alone', () => {
  const c = '#include <xc.h>\n  #define X 1\nint main(void) {\nint a = 0; \n      if (a) {\n  a++;\n}\n  /* a\n     block */\n  char *s = "{";\n  while (1) { }\n    }\n';
  assert.equal(formatSource(c, 'c'), '#include <xc.h>\n#define X 1\nint main(void) {\n  int a = 0;\n  if (a) {\n    a++;\n  }\n  /* a\n     block */\n  char *s = "{";\n  while (1) { }\n}\n');
  assert.equal(formatSource('void f() {\nint x;\n}\n', 'arduino', { indent: 4 }), 'void f() {\n    int x;\n}\n');
  assert.equal(formatSource('void f() {\nint x;\n}\n', 'cpp', { indent: 'tab' }), 'void f() {\n\tint x;\n}\n');
});

test('an assembly, Python, JSON, the others; CRLF; a missing last line end; an empty file', () => {
  assert.equal(formatSource('.include "x"\nreset:\nldi r16, 1\n    ; in\n; margin\nloop:   rjmp loop\n', 'asm-avr', { indent: 4 }),
    '    .include "x"\nreset:\n    ldi r16, 1\n    ; in\n; margin\nloop:   rjmp loop\n');
  assert.equal(formatSource('def f():\n\treturn 1   \n', 'python', { indent: 4 }), 'def f():\n    return 1\n');
  assert.equal(formatSource('{"a":[1,2]}', 'json'), '{\n  "a": [\n    1,\n    2\n  ]\n}\n');
  assert.equal(formatSource('{"a":', 'json'), '{"a":\n');   // (not JSON: its spaces only)
  assert.equal(formatSource('all:\n\techo x   \n', 'makefile'), 'all:\n\techo x\n');
  assert.equal(formatSource('set_io clk 35   \n', 'pcf'), 'set_io clk 35\n');
  assert.equal(formatSource('void f() {\r\nint x;\r\n}\r\n', 'c'), 'void f() {\r\n  int x;\r\n}\r\n');
  assert.equal(formatSource('x = 1', 'python'), 'x = 1\n');
  assert.equal(formatSource('', 'c'), '');
});

test('every example\'s C, assembly and Python: only spaces changed, once is enough, still checked clean', async () => {
  const found = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name).replaceAll('\\', '/'); if (e.isDirectory()) walk(p); else if (/\/(uno|pic|pico|esp32)\/[^/]+\.(ino|c|h|asm|s|py)$/.test(p)) found.push(p); } };
  walk(path.join(ROOT, 'examples'));
  assert.ok(found.length >= 25, String(found.length));
  const syntaxOf = (p) => (/\.py$/.test(p) ? 'python' : /\.(asm|s)$/.test(p) ? (/\/uno\//.test(p) ? 'asm-avr' : 'asm-pic24') : /\.ino$/.test(p) ? 'arduino' : 'c');
  for (const f of found) {
    const text = fs.readFileSync(f, 'utf8'), syntax = syntaxOf(f), indent = syntax === 'python' ? 4 : 2;
    const once = formatSource(text, syntax, { indent });
    assert.equal(once.replace(/\s/g, ''), text.replace(/\s/g, ''), `${f}: only spaces`);
    assert.equal(formatSource(once, syntax, { indent }), once, `${f}: once`);
    if (syntax.startsWith('asm')) assert.deepEqual(checkAsm(once, f, syntax === 'asm-avr' ? 'avr' : 'pic24'), [], f);
    if (syntax === 'python') assert.deepEqual(await checkPython(once, f), [], f);
  }
});
