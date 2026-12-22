// What the interface does, the MCP server does too (#2674, #4751): core/mcp-parity.js's table of the menu bar's actions
// names only the server's tools, each entry a list of tools or a reason; Toolchain Settings an exception (the user's, as
// trusting a project, #2830) read by toolchain_info only, no tool writing the toolchain's settings; the reasons said in the
// MCP documentation. test/ui/mcp-parity.test.js walks the menus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MENU_PARITY, EXCEPTIONS, VIEW, EDITOR, toolsOf } from '../core/mcp-parity.js';
import { TOOLS } from '../server/mcp.js';

// (a family's tool named with its action, 'git status', #5520: the action one of the tool's)
const known = n => { const [name, action] = n.split(' '); const t = TOOLS.find(x => x.name === name); return !!t && (action === undefined ? !t.actions : !!t.actions && Object.hasOwn(t.actions, action)); };

test('#4751 every tool the table names is one of the server\'s; every entry tools or a reason', () => {
  for (const [path, e] of Object.entries(MENU_PARITY)) {
    assert.match(path, /^(File|Edit|View|Project|Process|Tools|Window|Help) > \S/, path);
    if (Array.isArray(e)) assert.ok(e.length, path);
    else {
      const reasons = ['view', 'editor', 'exception'].filter(k => e[k]);
      assert.equal(reasons.length, 1, `${path}: one reason`);
      assert.deepEqual(Object.keys(e).filter(k => !['view', 'editor', 'exception', 'tools'].includes(k)), [], path);
    }
    for (const t of toolsOf(path)) assert.ok(known(t), `${path}: no tool ${t}`);
  }
  assert.ok(Object.values(MENU_PARITY).some(e => e.view === VIEW) && Object.values(MENU_PARITY).some(e => e.editor === EDITOR));
  assert.deepEqual(toolsOf('No > Such'), []);
});

test('#4751 Toolchain Settings: an exception, its reason the user\'s settings (#2830); toolchain_info reads them, no tool writes them', () => {
  const e = MENU_PARITY['Tools > Toolchain Settings…'];
  assert.deepEqual(e, { exception: EXCEPTIONS.toolchain, tools: ['toolchain_info'] });
  assert.match(EXCEPTIONS.toolchain, /the user's, set in the interface only, as trusting a project is \(#2830\)/);
  const info = TOOLS.find(t => t.name === 'toolchain_info');
  assert.equal(info.annotations.readOnlyHint, true);
  assert.deepEqual(TOOLS.filter(t => /toolchain|programmer/i.test(t.name)).map(t => t.name), ['toolchain_info']);
  // (iMPACT's window: all of it)
  assert.deepEqual(toolsOf('Tools > iMPACT (Configure Target Device)'), ['program_board', 'program_prom', 'jtag_scan', 'bitstream_info']);
});

test('#4751 the MCP documentation lists the new tools and the exceptions (in English, the guide\'s one language since #6132)', () => {
  const doc = fs.readFileSync(new URL('../docs/user/en/ai-mcp.md', import.meta.url), 'utf8');
  for (const t of ['program_prom', 'jtag_scan', 'bitstream_info', 'toolchain_info']) assert.ok(doc.includes(`\`${t}\``), t);
  assert.match(doc, /#2830/);
  assert.match(doc, /Toolchain Settings/);
});

test('#8615 Edit ▸ Undo / Redo of a project command: an exception, the page\'s history; versions restore the assistant\'s way back', () => {
  for (const k of ['Undo', 'Redo']) assert.deepEqual(MENU_PARITY[`Edit > ${k} a Project Command`], { exception: EXCEPTIONS.history, tools: ['versions restore'] });
  assert.match(EXCEPTIONS.history, /web\/js\/history\.js/);
  // (the editor's own Undo / Redo stay the editor's)
  assert.deepEqual(MENU_PARITY['Edit > Undo'], { editor: EDITOR });
  assert.match(fs.readFileSync(new URL('../docs/user/en/ai-mcp.md', import.meta.url), 'utf8'), /\*Edit ▸ Undo\* \/ \*Redo\* of a project command[^]*#8615/);
});

test('#8960 the MCP documentation lists every exception of core/mcp-parity.js, and a new one must be added to it', () => {
  const doc = fs.readFileSync(new URL('../docs/user/en/ai-mcp.md', import.meta.url), 'utf8');
  const said = { toolchain: /Toolchain Settings/, identity: /Tell Us Who You Are/, feedback: /bug reports, feature requests, questions, feedback and security reports/,
    updates: /Check for Updates/, github: /signing in to GitHub/, history: /\*Edit ▸ Undo\* \/ \*Redo\*/, storage: /where the browser edition keeps its projects/ };
  assert.deepEqual(Object.keys(EXCEPTIONS).sort(), Object.keys(said).sort(), 'an exception the guide does not list yet');
  for (const [k, re] of Object.entries(said)) assert.match(doc, re, k);
  assert.match(doc, /Trust Project/);
});

test('#8960 CLAUDE.md names every exception of core/mcp-parity.js, as the guide does', () => {
  const rules = fs.readFileSync(new URL('../CLAUDE.md', import.meta.url), 'utf8').replace(/\s+/g, ' ');
  const said = { toolchain: /Toolchain Settings/, identity: /who the user is/, feedback: /the reports sent on GitHub/, updates: /the update check/,
    github: /signing in to GitHub/, history: /Undo \/ Redo of a project command/, storage: /where the browser edition keeps its projects/ };
  assert.deepEqual(Object.keys(EXCEPTIONS).sort(), Object.keys(said).sort(), 'an exception CLAUDE.md does not name yet');
  for (const [k, re] of Object.entries(said)) assert.match(rules, re, k);
  assert.match(rules, /trusting a project \(#2830\)/);
  assert.match(rules, /`core\/mcp-parity\.js` \(`EXCEPTIONS`\) and listed in `docs\/user\/en\/ai-mcp\.md`/);
  assert.doesNotMatch(rules, /Only what is the view alone stays out/);
});

test('#9447 the MCP documentation names every tool of the server', () => {
  const doc = fs.readFileSync(new URL('../docs/user/en/ai-mcp.md', import.meta.url), 'utf8');
  assert.deepEqual(TOOLS.map(t => t.name).filter(n => !doc.includes(`\`${n}\``)), []);
});
