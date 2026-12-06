// UI (#2692): the constraints' checks are Implementation's: a UCF's Check Syntax (its editor's button) and the Check
// Constraints process write their lines to the Implementation console, not to Design's (a module's Check Syntax
// stays Design's); with the filter on Design (picked, or the Design task's), the filter turns to Implementation. Both interfaces; the warnings asserted.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = 'module top(input sw, output led);\n  assign led = sw;\nendmodule\n';
const UCF = 'NET "led" LOC = "M5" ;\n';
const WARN = 'WARNING:ConstraintSystem - "basys2/constraints/top.ucf" Line 1: 1 port bit(s) of \'top\' have no LOC: sw';

// the Console's lines from the last `header` on: [source, text] (the blank ones left out)
const linesFrom = (page, header) => page.eval((hd) => {
  const ls = [...document.querySelectorAll('#console-log .ln')];
  let i = ls.length - 1;
  while (i >= 0 && !ls[i].textContent.includes(hd)) i--;
  return ls.slice(i).filter((l) => l.textContent.trim()).map((l) => [l.dataset.src, l.textContent.trim()]);
}, header);
const pressed = (page) => page.eval(() => [...document.querySelectorAll('#mc-filters .filt[aria-pressed="true"]')].map((b) => b.dataset.src));

uiTest('#2692 a UCF\'s Check Syntax and Check Constraints: their lines in the Implementation console, not Design\'s', E, async (page) => {
  await makeProject(env, { name: 'UcfCon', top: 'top', board: 'basys2', constraints: 'basys2/constraints/top.ucf',
    files: { 'basys2/src/top.v': TOP, 'basys2/constraints/top.ucf': UCF } });
  await page.openProject('UcfCon');
  await page.showMessages();
  // a module's Check Syntax: Design's
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.v'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/top.v' && window.Silinx.active.editor);
  await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Check Syntax' });
  await page.waitConsole(/Process "Check Syntax" completed successfully(?! with)/);
  assert.deepEqual([...new Set((await linesFrom(page, 'Started : "Check Syntax"')).map(([s]) => s))], ['check']);
  // the UCF's Check Syntax, the filter on Design: its lines Implementation's, the filter turned to Implementation
  await page.click('#mc-filters .filt[data-src="check"]');
  await page.eval(() => window.SilinxApp.openFile('basys2/constraints/top.ucf'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/constraints/top.ucf' && window.Silinx.active.editor);
  await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Check Syntax' });
  await page.waitConsole(/Process "Check Constraints" completed successfully with 1 warning\(s\)/);
  const expected = [
    ['impl', 'Started : "Check Constraints" of basys2/constraints/top.ucf.'],
    ['impl', WARN],
    ['impl', 'Process "Check Constraints" completed successfully with 1 warning(s)'],
  ];
  assert.deepEqual(await linesFrom(page, 'Started : "Check Constraints"'), expected);
  assert.deepEqual(await pressed(page), ['impl']);
  assert.equal(await page.eval(() => [...document.querySelectorAll('#console-log .ln.mc-off')].filter((l) => /Check Constraints|ConstraintSystem/.test(l.textContent)).length), 0);
  // I/O Pin Planning's Check (Check Constraints, the tree's process before #5642): the same
  await page.click('#mc-filters .filt[data-src="check"]');
  await page.treeRow('#hier', 'top');
  await page.treeRow('#procs', 'I/O Pin Planning', { dbl: true, exact: true });
  await page.waitFor(() => window.Silinx.active?.id === 'pins' && document.querySelector('.doc:not([hidden]) .pp-check'), [], { what: 'I/O Pin Planning' });
  await page.click('.doc:not([hidden]) .pp-check');
  await page.waitFor(() => window.__console().split('Started : "Check Constraints"').length === 3, [], { what: 'Check Constraints run again' });
  await page.waitConsole(/(Process "Check Constraints" completed successfully with 1 warning\(s\)[^]*){2}/);
  assert.deepEqual(await linesFrom(page, 'Started : "Check Constraints"'), expected);
  assert.deepEqual(await pressed(page), ['impl']);
  assert.equal(await page.eval(() => [...document.querySelectorAll('#console-log .ln.mc-off')].filter((l) => /Check Constraints|ConstraintSystem/.test(l.textContent)).length), 0);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});
