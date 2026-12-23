// What the interface does, the MCP server does too (#2674, #7729): core/mcp-parity-context.js's table of the context menus
// (the Design pane's rows, the bench's parts) and of a device's Properties fields names only the server's tools, each entry a
// list of tools or one reason (core/mcp-parity.js's); each Properties field a node setting edit_circuit sets
// (core/bench-node.js NODE_FIELDS; its name, `label`, by set; its interfaces by the interface operation).
// test/ui/mcp-parity-context.test.js walks them on the examples.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONTEXT_PARITY, PROPERTY_PARITY } from '../core/mcp-parity-context.js';
import { VIEW } from '../core/mcp-parity.js';
import { NODE_FIELDS } from '../core/bench-node.js';
import { simulateSettingsOf } from '../core/bench-alone.js';
import { TOOLS } from '../server/mcp.js';

// (a family's tool named with its action, 'git status', #5520: the action one of the tool's; as test/mcp-parity.test.js)
const known = (n) => { const [name, action] = n.split(' '); const t = TOOLS.find((x) => x.name === name); return !!t && (action === undefined ? !t.actions : !!t.actions && Object.hasOwn(t.actions, action)); };
const toolsOf = (e) => (Array.isArray(e) ? e : e?.tools || []);

test('#7729 every tool the context menus\' table names is one of the server\'s; every entry tools or one reason', () => {
  for (const [path, e] of Object.entries(CONTEXT_PARITY)) {
    assert.match(path, /^(Row > (Project|Device|PS|Module|File|uc) |Part )> \S/, path);
    if (Array.isArray(e)) assert.ok(e.length, path);
    else {
      assert.equal(['view', 'editor', 'exception'].filter((k) => e[k]).length, 1, `${path}: one reason`);
      assert.deepEqual(Object.keys(e).filter((k) => !['view', 'editor', 'exception', 'tools'].includes(k)), [], path);
    }
    for (const t of toolsOf(e)) assert.ok(known(t), `${path}: no tool ${t}`);
  }
  // (the project model's actions, each its own tool: the audit's, #7720)
  assert.deepEqual(CONTEXT_PARITY['Row > Device > Change…'], ['change_device']);
  assert.deepEqual(CONTEXT_PARITY['Part > Change…'], ['change_device']);
  assert.deepEqual(CONTEXT_PARITY['Row > Module > Move to > *'], ['move_module']);
  // (a part turned and mirrored: edit_circuit's rotate and mirror, #8629)
  for (const a of ['Rotate', 'Rotate Left', 'Mirror Horizontal', 'Mirror Vertical']) assert.deepEqual(CONTEXT_PARITY[`Part > ${a}`], ['edit_circuit'], a);
  // (#8115: a device's constraints file's row, #8069: I/O Pin Planning and its check)
  assert.deepEqual(CONTEXT_PARITY['Row > uc > Open in I/O Pin Planning'], ['pin_planning']);
  assert.deepEqual(CONTEXT_PARITY['Row > uc > Check Syntax'], ['check_constraints']);
  assert.deepEqual(CONTEXT_PARITY['Row > Module > Move to Library'], ['move_to_library']);
  assert.deepEqual(CONTEXT_PARITY['Row > Module > Remove'], ['remove_from_project']);
  assert.deepEqual(CONTEXT_PARITY['Row > Module > Eject'], ['eject']);
  assert.deepEqual(CONTEXT_PARITY['Row > Project > Close Project'], { view: VIEW });
});

test('#7729 every Properties field of a device is a node setting edit_circuit sets, or one of the Simulation Properties', () => {
  const settings = new Set(Object.values(NODE_FIELDS).flat());
  const ops = TOOLS.find((t) => t.name === 'edit_circuit').inputSchema.properties.operations.items.properties.op.enum;
  for (const [label, e] of Object.entries(PROPERTY_PARITY)) {
    for (const t of e.tools) assert.ok(known(t), `${label}: no tool ${t}`);
    if (e.simulation) { assert.ok(e.simulation in simulateSettingsOf({}, { nodes: [] }) && e.tools.includes('set_process_properties'), label); continue; }   // (the Simulation Properties', #9248)
    assert.ok(e.tools.includes('edit_circuit'), label);
    // (its name: set's label, renameNode; its interfaces: the interface operation; else one of NODE_FIELDS')
    if (e.setting === 'label') assert.ok(ops.includes('set'), label);
    else if (e.setting === 'interfaces') assert.ok(ops.includes('interface'), label);
    else assert.ok(settings.has(e.setting), `${label}: ${e.setting} is no node setting (${[...settings].join(', ')})`);
  }
  // (a device's language, #7192: its default by set_device_languages too)
  assert.deepEqual(PROPERTY_PARITY['HDL language'], { setting: 'lang', tools: ['edit_circuit', 'set_device_languages'] });
});
