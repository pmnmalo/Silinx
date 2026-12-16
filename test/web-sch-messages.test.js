// The Schematic editor's messages (#8599, docs/UI-GUIDELINES.md: every message the console's, never over the canvas):
// its flash (web/js/sch-ui.js) hands each to the host's onMessage with its level, writes nothing into the editor; no
// module of the editor draws a message box (.se-hint) any more; its refusals are errors, a move that changed the
// connections a warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mountSchUi } from '../web/js/sch-ui.js';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('flash hands the message to onMessage with its level (info by default)', () => {
  const said = [];
  const { flash } = mountSchUi({ onMessage: (text, level) => said.push([text, level]) });
  flash("Invalid net name 'a b'", 'error');
  flash('Connections changed by this move', 'warn');
  flash('Rearrange Wires: 1 wire drawn again');
  assert.deepEqual(said, [["Invalid net name 'a b'", 'error'], ['Connections changed by this move', 'warn'], ['Rearrange Wires: 1 wire drawn again', 'info']]);
});

test('flash with no onMessage (a view no console reads) says nothing and does not throw', () => {
  const { flash } = mountSchUi({});
  assert.doesNotThrow(() => flash('Building the circuit\'s model…'));
});

test('no message box over the canvas: no .se-hint in the editor\'s modules nor its styles', () => {
  const files = fs.readdirSync(new URL('../web/js/', import.meta.url)).filter((f) => /^sch-.*\.js$/.test(f)).map((f) => `web/js/${f}`);
  for (const f of [...files, 'web/css/sch-editor.css', 'web/css/silinx.css']) assert.doesNotMatch(read(f), /se-hint/, f);
});

test('each message\'s level: the refusals errors, a move that changed the connections a warning', () => {
  const levels = (f) => [...read(f).matchAll(/flash\(([^;]*?)(?:, '(error|warn)')?\)(?:, 0\))?;/g)].map((m) => [m[1].slice(0, 40), m[2] || 'info']);
  const of = (f, start) => levels(f).find(([t]) => t.startsWith(start))?.[1];
  assert.equal(of('web/js/sch-tools.js', "`Invalid net name"), 'error');
  assert.equal(of('web/js/sch-tools.js', "`${reservedError(pn.base)}"), 'error');
  assert.equal(of('web/js/sch-tools.js', "`An I/O marker named"), 'error');
  assert.equal(of('web/js/sch-tools.js', "'There is already an I/O marker"), 'error');
  assert.equal(of('web/js/sch-tools.js', "'Click on a wire"), 'info');
  assert.equal(of('web/js/sch-props.js', '`${r}: choose another name.`'), 'error');
  assert.equal(of('web/js/sch-move.js', "'Connections changed"), 'warn');
  assert.equal(of('web/js/sch-mouse.js', "'Connections changed"), 'warn');
  assert.equal(of('web/js/sch-junction.js', 'CONNECTIONS_CHANGED'), 'warn');
  assert.match(read('web/js/sch-editor.js'), /function shortNote\(what, pair\) \{ flash\(shortText\(what, pair\), 'error'\); \}/);
});
