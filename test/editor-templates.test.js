// The HDL editor's Language Templates and a module's instantiation template without the editor (#6063, part of #5093:
// web/js/editor-templates.js, moved out of web/js/editor.js so that the page loads CodeMirror when a text file is first
// opened): the same names as web/js/editor.js gives, and the templates as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as templates from '../web/js/editor-templates.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('#6063 web/js/editor.js re-exports the templates, the module imports no editor', () => {
  assert.deepEqual(Object.keys(templates).sort(), ['SNIPPETS', 'instTemplate', 'snippetsFor']);
  const editor = fs.readFileSync(path.join(ROOT, 'web/js/editor.js'), 'utf8');
  assert.match(editor, /^export \{ SNIPPETS, snippetsFor, instTemplate \} from '\.\/editor-templates\.js';$/m);
  const text = fs.readFileSync(path.join(ROOT, 'web/js/editor-templates.js'), 'utf8');
  assert.deepEqual(text.match(/from '[^']+'/g), ["from './c-templates.js'"]);
});

test('#6063 a source\'s Language Templates: VHDL, Verilog, C, none', () => {
  assert.equal(templates.snippetsFor('vhdl', 'a.vhd'), templates.SNIPPETS.vhdl);
  assert.equal(templates.snippetsFor('verilog', 'a.v'), templates.SNIPPETS.verilog);
  assert.deepEqual([templates.SNIPPETS.vhdl.length, templates.SNIPPETS.verilog.length], [19, 16]);
  assert.deepEqual(templates.SNIPPETS.vhdl[0], { name: 'entity', text: 'entity ${name} is\n  port (\n    clk : in  std_logic;\n    rst : in  std_logic;\n    $0\n  );\nend ${name};\n' });
  assert.ok(templates.snippetsFor('c', 'top.c').length > 0);
  assert.equal(templates.snippetsFor('ucf', 'a.ucf'), null);
  assert.equal(templates.snippetsFor('text', 'notes.txt'), null);
});

test('#6063 a module\'s instantiation template: VHDL and Verilog, with and without generics', () => {
  const m = { name: 'cnt', portList: [{ name: 'clk' }, { name: 'q' }], paramList: ['N'] };
  assert.equal(templates.instTemplate(m, 'vhdl'), 'u_cnt : entity work.cnt\n  generic map (\n    N => N\n  )\n  port map (\n    clk      => clk,\n    q        => q\n  );');
  assert.equal(templates.instTemplate(m, 'verilog'), 'cnt #(\n  .N(N)\n) u_cnt (\n  .clk     (clk),\n  .q       (q)\n);');
  assert.equal(templates.instTemplate({ name: 'x' }, 'verilog'), 'x u_x (\n\n);');
});
