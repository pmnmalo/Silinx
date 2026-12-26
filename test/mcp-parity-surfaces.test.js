// What the interface does, the MCP server does too (#2674, #8616): core/mcp-parity-surfaces.js's table of the editors'
// toolbars and ⋮ menus, the Processes trees, the Parts panel and the Files page's menus names only the server's tools, each
// entry a list of tools or one reason (core/mcp-parity.js's, or `missing`: the open issue of its tool, until it is made).
// test/ui/mcp-parity-surfaces.test.js walks them on the examples.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SURFACE_PARITY } from '../core/mcp-parity-surfaces.js';
import { VIEW, EDITOR } from '../core/mcp-parity.js';
import { TOOLS } from '../server/mcp.js';

// (a family's tool named with its action, 'git status', #5520: the action one of the tool's; as test/mcp-parity.test.js)
const known = (n) => { const [name, action] = n.split(' '); const t = TOOLS.find((x) => x.name === name); return !!t && (action === undefined ? !t.actions : !!t.actions && Object.hasOwn(t.actions, action)); };
const toolsOf = (e) => (Array.isArray(e) ? e : e?.tools || []);
const REASONS = ['view', 'editor', 'exception', 'missing'];

test('#8616 every tool the surfaces\' table names is one of the server\'s; every entry tools or one reason', () => {
  for (const [path, e] of Object.entries(SURFACE_PARITY)) {
    assert.match(path, /^(ASM|FSM|Petri net|Truth table|Schematic|Text|Circuit|Part|ISim|Parts|Processes|Files|Register map|Symbol|Pin Planning|FPGA View) > \S/, path);
    if (Array.isArray(e)) assert.ok(e.length, path);
    else {
      assert.equal(REASONS.filter((k) => e[k]).length, 1, `${path}: one reason`);
      assert.deepEqual(Object.keys(e).filter((k) => ![...REASONS, 'tools'].includes(k)), [], path);
    }
    for (const t of toolsOf(e)) assert.ok(known(t), `${path}: no tool ${t}`);
  }
  assert.equal(SURFACE_PARITY['Processes > View RTL Schematic'].view, VIEW);
  assert.equal(SURFACE_PARITY['ASM > State'].editor, EDITOR);
  assert.deepEqual(SURFACE_PARITY['ISim > ⋮ > Save Wave Configuration…'], ['save_wave_config']);
  // (#8949: the right-click menus and the toolbars the walk reached later)
  assert.deepEqual(SURFACE_PARITY['Truth table > Menu > Rename Input…'], ['rename_signal']);
  assert.deepEqual(SURFACE_PARITY['Register map > Header'], ['related_view']);
  assert.deepEqual(SURFACE_PARITY['Pin Planning > Menu > Remove * from its pin'], ['pin_planning']);
  assert.deepEqual(SURFACE_PARITY['ISim > Menu > Run Regression'], ['regression']);
  assert.deepEqual(SURFACE_PARITY['Processes > Menu > Process Properties…'], ['set_process_properties']);
  assert.deepEqual(SURFACE_PARITY['Files > Add Copy to Project…'], ['import_source']);
  assert.deepEqual(toolsOf(SURFACE_PARITY['No > Such']), []);
  // (Arrange, an ASM chart's Encoding, Algebra from Module, #8614)
  assert.deepEqual(['ASM > ⋮ > Arrange', 'FSM > ⋮ > Arrange', 'ASM > ⋮ > Encoding > One-hot', 'Truth table > ⋮ > Algebra from Module…'].map((k) => SURFACE_PARITY[k]),
    [['set_fsm arrange'], ['set_fsm arrange'], ['set_fsm encoding'], ['set_output_logic']]);
  // (a state diagram's Coding Style, #8642)
  assert.deepEqual(['3 processes', '2 processes'].map((k) => SURFACE_PARITY[`FSM > ⋮ > Coding Style > ${k}`]), [['set_fsm style'], ['set_fsm style']]);
  // (View C Model, #8644)
  assert.deepEqual(SURFACE_PARITY['Processes > View C Model'], ['related_view']);
  // (a part package's Check and Try it, #8643)
  assert.deepEqual(['Check', 'Try it', 'Reset'].map((k) => SURFACE_PARITY[`Part > ${k}`]), [['check_drawing'], ['try_it'], ['try_it']]);
  // (the Petri net's Analysis and PNML, #8613)
  assert.deepEqual(['∑ Analysis', 'PNML ⇩', 'PNML ⇧'].map((k) => SURFACE_PARITY[`Petri net > ⋮ > ${k}`]), [['related_view'], ['pnml export'], ['pnml import']]);
});

test('#8966 Try it is no process: no Processes row of it (no process tree has one, #8444), its row\'s menu\'s try_it', () => {
  assert.equal(SURFACE_PARITY['Processes > Try it'], undefined);
  assert.deepEqual([SURFACE_PARITY['Processes > Row > Try it'], SURFACE_PARITY['Processes > Try it Properties…']], [['try_it'], ['set_process_properties']]);
});

test('#8616 no tool missing: the walk\'s own finds (#8642-#8644) all made', () => {
  assert.deepEqual(Object.entries(SURFACE_PARITY).filter(([, e]) => e.missing).map(([p]) => p), []);
});

test('#10605 the text editor\'s right-click menu: every item its source has is in the table, Rename Symbol… by rename_symbol', () => {
  const app = fs.readFileSync(new URL('../web/js/text-doc.js', import.meta.url), 'utf8'), at = app.indexOf("ed.view.dom.addEventListener('contextmenu'"), menu = app.slice(at, app.indexOf('longPressMenu(ed.view.dom', at));
  // (a submenu's items, a name each, as `*`; Open <the drawing>; the primitives' submenu, its own function)
  const labels = [...menu.matchAll(/\blabel: (?:'([^']+)'|`(Open) \$\{)(, submenu)?/g)].map((m) => (m[2] ? 'Open *' : m[1] + (m[3] ? ' > *' : '')));
  assert.ok(labels.length >= 20, labels.join(', '));
  assert.match(menu, /primTemplatesMenu\(/);
  assert.deepEqual([...labels, 'Device Primitives > *'].filter((l) => !SURFACE_PARITY[`Text > Menu > ${l}`]), []);
  assert.deepEqual(SURFACE_PARITY['Text > Menu > Rename Symbol…'], ['rename_symbol']);
});
