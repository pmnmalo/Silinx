// UI (#2730): the ASM chart editor as the other editors (docs/UI-GUIDELINES.md): no hint on the canvas, its states and
// encoding in its status line (#2763), none in its toolbar, its Encoding a choice of the ⋮ menu (#4055), the Machine section in its Properties (not
// folded; alone when nothing is selected, no "Selection" help, #2739), its problems in the console's Errors and Warnings
// (a click selecting the box) and Validate's lines in the Console (its Errors tab in front, #2803), none in the editor; Portuguese. Both interfaces.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newModel } from '../../core/asm.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const D = '.doc:not([hidden]) .asm-editor';
// the new chart's states, and LOST: no exit (an error), unreachable (a warning)
const chart = () => {
  const m = newModel('ctl', 'vhdl');
  m.nodes.push({ id: 'sx', type: 'state', name: 'LOST', x: 700, y: 400, actions: [] });
  return JSON.stringify(m, null, 2);
};
const ERR = "State 'LOST' has no exit (next state path)", WARN = "State 'LOST' is unreachable from the initial state";
const tab = (page, id) => page.eval((i) => [...document.querySelectorAll(`#${i} .diag`)].map((r) => r.textContent), id);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));

uiTest('#2730 the ASM editor: no hint, its states in its status line (#2763), its Encoding in the ⋮ menu (#4055), its problems in the console; Portuguese', E, async (page) => {
  await page.setViewport(1600, 800);   // (the toolbar on one line)
  await makeProject(env, { name: 'AsmChrome', files: { 'xc3s250e/src/ctl.asm.json': chart() } });
  await page.openProject('AsmChrome');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/ctl.asm.json'));
  await page.waitFor((d) => document.querySelector(`${d} .asm-info`)?.textContent, [D], { what: 'the editor' });
  const look = await page.eval((d) => {
    const el = document.querySelector(d), tb = el.querySelector('.asm-toolbar');
    return {
      gone: ['.asm-hint', '.asm-status', '.asm-problems', '.asm-prob', '.asm-left', '.asm-toolbar .asm-info'].filter((s) => el.querySelector(s)),
      status: [...el.querySelectorAll(':scope > .doc-status .ds-f')].map((f) => f.textContent),
      last: el.lastElementChild.className,
      // (the encoding no longer in the toolbar: a choice of its ⋮ menu, its title then its options, ✓ on the chart's, #4055)
      inToolbar: !!tb.querySelector('select, .asm-encoding, .asm-tb-label'),
      encoding: [...el.querySelector('.tb-more-menu').children].filter((e) => e.matches('.tb-menu-title, .tb-menu-check')).slice(-5)
        .map((e) => (e.classList.contains('tb-menu-title') ? e.textContent : `${e.getAttribute('aria-checked') === 'true' ? '✓ ' : ''}${e.lastChild.textContent}`)),
      // (nothing selected: the machine's settings only, in a section that does not fold, #2739)
      side: [el.querySelector('.asm-side .asm-cap').textContent, [...el.querySelectorAll('.asm-side h3')].filter((x) => x.getClientRects().length).map((x) => x.textContent),
        !!el.querySelector('.asm-side .asm-machine .asm-field'), el.querySelectorAll('.asm-side details, .asm-side summary, .asm-legend').length],
      zoom: el.querySelector('.asm-toolbar .asm-zoom')?.textContent,
    };
  }, D);
  assert.deepEqual(look, { gone: [], status: ['4 states', 'Encoding: Binary'], last: 'doc-status', inToolbar: false, encoding: ['Encoding', '✓ Binary', 'Gray', 'One-hot', 'Enum / auto'], side: ['Properties', ['Machine'], true, 0], zoom: look.zoom });
  assert.match(look.zoom, /^\d+%$/);
  // Gray picked in the ⋮ menu: the status line says it and the ✓ moves; Undo takes Binary back and its ✓ (#4055)
  const pick = async (value) => { await page.click(`${D} .tb-more-btn`); await page.click(`${D} .tb-more-menu [data-value="${value}"]`); };
  const checked = () => page.eval((d) => [...document.querySelectorAll(`${d} .tb-more-menu [data-value][aria-checked="true"]`)].map((e) => e.dataset.value), D);
  const encStatus = () => page.eval((d) => [...document.querySelectorAll(`${d} > .doc-status .ds-f`)].at(-1).textContent, D);
  await pick('gray');
  await page.waitFor((d) => [...document.querySelectorAll(`${d} > .doc-status .ds-f`)].at(-1).textContent === 'Encoding: Gray', [D], { what: 'Gray' });
  assert.deepEqual(await checked(), ['gray']);
  await page.eval(() => window.Silinx.active.asmEditor.undo());
  await page.waitFor((d) => [...document.querySelectorAll(`${d} > .doc-status .ds-f`)].at(-1).textContent === 'Encoding: Binary', [D], { what: 'Binary again' });
  assert.deepEqual([await checked(), await encStatus()], [['binary'], 'Encoding: Binary']);
  // its problems in the console's tabs, not in its lines (until Validate)
  await page.waitFor(() => document.querySelectorAll('#console-warnings .diag').length, [], { what: 'the warnings' });
  assert.deepEqual(await tab(page, 'console-errors'), [`ERROR:ASM - "xc3s250e/src/ctl.asm.json": ${ERR}`]);
  assert.deepEqual(await tab(page, 'console-warnings'), [`WARNING:ASM - "xc3s250e/src/ctl.asm.json": ${WARN}`]);
  assert.deepEqual((await lines(page)).filter((t) => /LOST/.test(t)), []);
  // Validate: its lines in the Console, under Design
  await page.click(`${D} .asm-btn`, { text: 'Validate' });
  const said = (await lines(page)).filter((t) => t.trim()).slice(-4);
  assert.deepEqual(said, ['Started : "Validate" of ctl.asm.json.', `ERROR: ${ERR}`, `WARNING: ${WARN}`, 'Process "Validate" failed']);
  assert.equal(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].find((l) => /^Started : "Validate"/.test(l.textContent.trim())).dataset.src), 'check');
  // (its errors: the Errors tab in front, not the Console, #2803)
  await page.waitFor(() => document.querySelector('#console-tabs .tab.active').dataset.page === 'errors', [], { what: 'the Errors tab in front' });
  // a click on a line, and on a row of the Warnings tab: LOST selected
  await page.click('#console-tabs .tab[data-page=console]');
  const selected = () => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .asm-node.sel')].map((g) => g.dataset.node));
  await page.click('#console-log .ln.mc-link', { text: `WARNING: ${WARN}` });
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .asm-node.sel'), [], { what: 'the box selected' });
  assert.deepEqual(await selected(), ['sx']);
  // (a box selected: its properties above the machine's)
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .asm-side h3`)].filter((x) => x.getClientRects().length).map((x) => x.textContent), D), ['State', 'Machine']);
  await page.eval(() => { const ed = window.Silinx.active.asmEditor; ed.setModel(ed.getModel()); });   // (nothing selected)
  assert.deepEqual(await selected(), []);
  await page.eval(async () => (await import('/js/console.js')).showConsolePage('warnings'));
  // (the row shown, and clicked again if the click was lost: the re-check after setModel may draw the tab's rows anew
  // under the click on a slow runner, #4470)
  await page.waitFor(() => document.querySelector('#console-warnings .diag')?.getClientRects().length, [], { what: 'the warning shown' });
  for (let i = 1; ; i++) {
    await page.click('#console-warnings .diag');
    try { await page.waitFor(() => document.querySelector('.doc:not([hidden]) .asm-node.sel'), [], { what: 'the box selected again', timeout: 4000 }); break; } catch (e) { if (i === 3) throw e; }
  }
  assert.deepEqual(await selected(), ['sx']);
  // fixed: its problems gone from the tabs; closed: none left
  await page.eval(() => window.Silinx.active.asmEditor.deleteSelection());
  await page.waitFor(() => !document.querySelectorAll('#console-errors .diag').length && !document.querySelectorAll('#console-warnings .diag').length, [], { what: 'no problems' });
  assert.equal(await page.eval((d) => document.querySelector(`${d} .asm-info`).textContent, D), '3 states');
  await page.eval(() => window.Silinx.active.asmEditor.undo());
  await page.waitFor(() => document.querySelectorAll('#console-warnings .diag').length === 1, [], { what: 'LOST back' });
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('asm:xc3s250e/src/ctl.asm.json'), { force: true }));
  await page.waitFor(() => !document.querySelectorAll('#console-warnings .diag').length, [], { what: 'closed: no problems' });

  // in Portuguese, opened again
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/ctl.asm.json'));
  await page.waitFor((d) => document.querySelector(`${d} .asm-info`)?.textContent, [D], { what: 'the editor again' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => document.querySelector(`${d} .asm-info`).textContent === '4 estados', [D], { what: 'Portuguese' });
  assert.equal(await page.eval((d) => [...document.querySelectorAll(`${d} .tb-more-menu .tb-menu-title`)].at(-1).textContent, D), 'Codificação');
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .doc-status .ds-f`)].map((f) => f.textContent), D), ['4 estados', 'Codificação: Binária']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });
