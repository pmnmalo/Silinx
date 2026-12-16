// UI (#1430): Find in Project, from the toolbar (and Ctrl+Shift+F): every source of the project searched (HDL,
// constraints, test benches, the drawings' texts), its results by file, one opening its place; Replace (one, all) in
// the text sources, not in an HDL generated from a drawing; Edit ▸ Undo puts them back (#8602); options; Portuguese. No
// warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DOC = '.doc:not([hidden]) .fp';

// (its counts in its status line, #8602: none for no search or an invalid one)
const results = (page) => page.eval((d) => ({
  status: document.querySelector(d).parentElement.querySelector(':scope > .doc-status .fp-count')?.textContent ?? '',
  files: [...document.querySelectorAll(`${d} .fp-file .fp-path`)].map((e) => e.textContent),
}), DOC);
const search = async (page, text, opts = {}) => {
  // (the searches done counted: this one ended when the count goes up, its results and status line written, #8585, #8602)
  const n = await page.eval((d, t, o) => {
    for (const [k, v] of Object.entries({ case: false, word: false, regex: false, ...o })) document.querySelector(`${d} .fp-${k}`).checked = v;
    const was = +document.querySelector(`${d}`).dataset.searches;
    const f = document.querySelector(`${d} .fp-find`); f.value = t; f.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    return was;
  }, DOC, text, opts);
  await page.waitFor((d, k) => +document.querySelector(d).dataset.searches > k, [DOC, n], { what: 'the results' });
  await page.eval(() => new Promise((r) => setTimeout(r, 300)));
  return results(page);
};

uiTest('#1430 Find in Project: every source searched, a result opens its place; Replace one and all, Undo; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'FindPj', template: 'blinky-fpga' });
  await page.openProject('FindPj');
  await page.click('#toolbar .tb-btn[title^="Find in Project"]');
  await page.waitFor(() => window.Silinx.active?.id === 'find', [], { what: 'Find in Project' });
  // every source: the constraints, the test bench, the HDL, the drawing (its texts) and the HDL generated from it
  let r = await search(page, 'clk');
  assert.ok(r.files.includes('basys2/constraints/top.ucf') && r.files.includes('basys2/sim/tb_top.vhd') && r.files.includes('basys2/src/top.vhd'), r.files.join());
  assert.match(r.status, /^\d+ result\(s\) in \d+ file\(s\)$/);
  r = await search(page, 'speed_ctrl');
  assert.ok(r.files.includes('basys2/src/speed_ctrl.asm.json'), `the drawing: ${r.files.join()}`);
  assert.equal(await page.eval((d) => [...document.querySelectorAll(`${d} .fp-file`)].find((e) => e.dataset.path === 'basys2/src/speed_ctrl.vhd')?.querySelector('.fp-note')?.textContent.trim(), DOC), 'generated from its drawing: replace in the drawing');
  // the options: case, whole word, a regular expression; an error said
  assert.equal((await search(page, 'U_KNIGHT', { case: true })).status, 'No results');
  assert.notEqual((await search(page, 'U_KNIGHT')).status, 'No results', 'found without the case');
  assert.equal((await search(page, 'clk', { word: true })).files.includes('basys2/src/top.vhd'), true);
  // (the error in the console, never in the document, #8602)
  assert.deepEqual(await search(page, '(', { regex: true }), { status: '', files: [] });
  assert.match(await page.consoleText(), /ERROR: Invalid regular expression: /);
  // a result opens its file at its line
  await search(page, 'u_knight', { word: true });
  await page.click(`${DOC} .fp-file[data-path="basys2/src/top.vhd"] ~ .fp-hit, ${DOC} .fp-group:has(.fp-file[data-path="basys2/src/top.vhd"]) .fp-hit`);
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/top.vhd', [], { what: 'the file opened' });
  // Replace All: in the text sources; Edit ▸ Undo puts them back (a command of the project's history, #8602)
  await page.eval(() => window.SilinxApp.findDoc('find') && window.SilinxApp.openDoc({ id: 'find' }));
  const top0 = await readWs(env, 'FindPj', 'basys2/src/top.vhd');
  await search(page, 'u_knight', { word: true });
  await page.eval((d) => { document.querySelector(`${d} .fp-replace`).value = 'u_kitt'; }, DOC);
  await page.click(`${DOC} [data-act=replace-all]`);
  await page.waitFor(async () => /u_kitt/.test(await (await fetch('/api/projects/FindPj/file?path=basys2%2Fsrc%2Ftop.vhd')).text()), [], { what: 'replaced', timeout: 15000 });
  assert.equal(await readWs(env, 'FindPj', 'basys2/src/top.vhd'), top0.replace(/\bu_knight\b/g, 'u_kitt'));
  await page.waitFor((d) => document.querySelector(d).parentElement.querySelector(':scope > .doc-status .fp-count')?.textContent === 'No results', [DOC], { what: 'none left' });
  await page.menu('Edit', 'Undo Replace in Project');
  await page.waitFor(async (t) => (await (await fetch('/api/projects/FindPj/file?path=basys2%2Fsrc%2Ftop.vhd')).text()) === t, [top0], { what: 'undone', timeout: 15000 });
  // (the project's Undo opens again the files it wrote, as every one: Find in Project brought back)
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/top.vhd', [], { what: 'top.vhd opened again' });
  // (its editor holding the text put back, the history settled: a search before searched the replaced text, and Replace
  // then found the file changed since and only searched again, #8630)
  await page.waitFor(async (t) => window.SilinxApp.findDoc('file:basys2/src/top.vhd')?.editor?.getValue() === t
    && (await import('/js/app.js')).history.settled(), [top0], { what: 'the Undo in top.vhd\'s editor' });
  await page.eval(() => window.SilinxApp.openDoc({ id: 'find' }));
  await page.waitFor(() => window.Silinx.active?.id === 'find', [], { what: 'Find in Project in front' });
  // one result replaced: only it
  r = await search(page, 'u_knight', { word: true });
  const n = await page.eval((d) => document.querySelectorAll(`${d} .fp-hit`).length, DOC);
  await page.eval((d) => { document.querySelector(`${d} .fp-replace`).value = 'u_kitt'; }, DOC);
  const done = await page.eval((d) => +document.querySelector(d).dataset.searches, DOC);
  await page.click(`${DOC} .fp-hit .fp-one`);
  // (its search after it ended: the results then counted)
  await page.waitFor((d, k) => +document.querySelector(d).dataset.searches > k, [DOC, done], { what: 'searched again', timeout: 30000 });
  assert.equal(await page.eval((d) => document.querySelectorAll(`${d} .fp-hit`).length, DOC), n - 1, 'one replaced');
  assert.ok(!(await page.consoleText()).includes('The file changed since the search'));
  assert.equal((await readWs(env, 'FindPj', 'basys2/src/top.vhd')).split('u_kitt').length - 1, 1);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => document.querySelector(`${d} .fp-row label`)?.textContent === 'Procurar:', [DOC], { what: 'Portuguese' });
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .fp-row label, ${d} .fp-row .btn`)].map((e) => e.textContent.trim()), DOC),
    ['Procurar:', 'Procurar', 'Substituir por:', 'Substituir Tudo', 'Maiúsculas e minúsculas', 'Palavra inteira', 'Expressão regular']);
  assert.equal((await results(page)).status, 'Sem resultados', 'the one replaced: none left');
  assert.match((await search(page, 'clk')).status, /^\d+ resultado\(s\) em \d+ ficheiro\(s\)$/, 'Portuguese results');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});

uiTest('#1430 Find in Project: Ctrl+Shift+F opens it', E, async (page) => {
  await makeProject(env, { name: 'FindKey', template: 'blinky-fpga' });
  await page.openProject('FindKey');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.waitFor(() => window.Silinx.active?.editor, [], { what: 'the editor' });
  await page.eval(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F', ctrlKey: true, shiftKey: true, bubbles: true })));
  await page.waitFor(() => window.Silinx.active?.id === 'find', [], { what: 'Find in Project' });
});

uiTest('#5911 Find in Project: a register map, an AVR\'s assembly and an XDC searched too; a result in the assembly opens it', E, async (page) => {
  await makeProject(env, { name: 'FindRegs', template: 'regs-avr', files: { 'extra/top.xdc': 'set_property PACKAGE_PIN W5 [get_ports duty_clk]\n' } });
  await page.openProject('FindRegs');
  await page.click('#toolbar .tb-btn[title^="Find in Project"]');
  await page.waitFor(() => window.Silinx.active?.id === 'find', [], { what: 'Find in Project' });
  const r = await search(page, 'duty');
  for (const f of ['fpga/pwm_regs.regs.json', 'uno/regs.asm', 'extra/top.xdc']) assert.ok(r.files.includes(f), `${f}: ${r.files.join()}`);
  // (the assembly's result opens its file)
  await page.click(`${DOC} .fp-group:has(.fp-file[data-path="uno/regs.asm"]) .fp-hit`);
  await page.waitFor(() => window.Silinx.active?.id === 'file:uno/regs.asm', [], { what: 'the assembly opened' });
  assert.deepEqual(await page.eval(() => window.SilinxApp.S.diags.filter((d) => d.severity === 'warning' || d.severity === 'error').map((d) => d.message)), []);
});

// #8602: Find in Project as every document (docs/UI-GUIDELINES.md): no title (the tab's), no Undo Replace (Edit ▸ Undo's),
// its counts in its status line, its last line, an invalid regular expression said in the console; in Portuguese
uiTest('#8602 Find in Project: no title, no Undo button, its counts in its status line, its errors in the console; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'FindLayout', template: 'gates-fpga' });
  await page.openProject('FindLayout');
  await page.click('#toolbar .tb-btn[title^="Find in Project"]');
  await page.waitFor(() => window.Silinx.active?.id === 'find', [], { what: 'Find in Project' });
  const look = () => page.eval((d) => {
    const fp = document.querySelector(d), doc = fp.parentElement;
    return { titles: fp.querySelectorAll('h1, h2, h3').length, undo: !!fp.querySelector('[data-act=undo]'), buttons: [...fp.querySelectorAll('.fp-row .btn')].map((b) => b.textContent),
      last: doc.lastElementChild.classList.contains('doc-status'), status: [...doc.querySelectorAll(':scope > .doc-status .ds-f')].map((f) => f.textContent),
      inline: [...fp.children].filter((c) => !c.matches('.fp-row, .fp-results')).map((c) => c.className) };
  }, DOC);
  assert.deepEqual(await look(), { titles: 0, undo: false, buttons: ['Find', 'Replace All'], last: true, status: [], inline: [] });
  const r = await search(page, 'and');
  assert.match(r.status, /^\d+ result\(s\) in \d+ file\(s\)$/);
  assert.deepEqual((await look()).status, [r.status]);
  assert.deepEqual(await search(page, '[', { regex: true }), { status: '', files: [] });
  assert.match(await page.consoleText(), /ERROR: Invalid regular expression: /);
  assert.doesNotMatch(await page.eval((d) => document.querySelector(d).parentElement.textContent, DOC), /Invalid regular expression/);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => document.documentElement.lang === 'pt');
    assert.equal((await search(page, 'zzz_none')).status, 'Sem resultados');
    assert.deepEqual(await look(), { titles: 0, undo: false, buttons: ['Procurar', 'Substituir Tudo'], last: true, status: ['Sem resultados'], inline: [] });
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
});
