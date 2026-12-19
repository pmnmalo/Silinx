// UI: Program (iMPACT, web/js/impact.js; the Tasks interface's Program task, web/js/tasks-prog.js and
// web/css/tasks.css): the programming panel uses the whole width available in every interface (#1023); Program FPGA
// with no programming file, or one older than the sources, asks whether to implement the design first and programs
// it once it is built, No programming nothing (#1024); every operation of the PROM shown at once, no More… (#1025).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { UI_INTERFACES } from './interface.js';   // (each interface the app has: the Silinx one alone since #6331)

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
// the Tasks interface is a development build's only, for now (#838)
const DEV = { commit: 'abc1234', date: '2026-10-21 12:00' };

// the page in an interface (kept, as View ▸ Interface keeps it), booted again
async function useInterface(page, ui) {
  await page.eval((u) => localStorage.setItem('silinx.ui', u), ui);
  await page.reload();
  await page.booted({ startup: true });
}
// no warnings: the page's console, the Warnings tab
async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
}

// #1023: the programming panel as wide as its document, the chain and Program FPGA too, at a desktop's and a
// laptop's width; in every interface (the Tasks one's was 920 px at most)
uiTest('#1023 Program: the panel uses the whole width available, in every interface', E, async (page) => {
  await makeProject(env, { name: 'ProgWide', template: 'gates-fpga' });
  const W = () => page.eval(() => {
    const doc = document.querySelector('#workspace > .doc:not([hidden])'), p = doc.querySelector(':scope > .page-doc > .page');
    const w = (e) => Math.round(e.getBoundingClientRect().width), cs = getComputedStyle(p);
    // (its content's width: without its vertical scroll bar, where it has one)
    const inner = p.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), full = (s) => Math.abs(w(p.querySelector(s)) - inner) <= 1;
    return { doc: w(doc), page: w(p), chain: full('.impact-chain'), fpga: full('.imp-fpga') };
  });
  // (the Silinx interface: iMPACT in Implement, arranged there, #1172)
  for (const ui of UI_INTERFACES) {
    await useInterface(page, ui);
    await page.openProject('ProgWide');
    await page.eval(() => window.SilinxApp.openImpact());
    if (ui === 'silinx') await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .task-prog-settings'), [], { what: 'iMPACT arranged' });
    else await page.waitFor(() => document.querySelector('#workspace > .doc:not([hidden]) .impact-chain'), [], { what: 'iMPACT' });
    for (const [w, h] of [[1920, 1080], [1366, 768]]) {
      await page.setViewport(w, h);
      await page.waitFor((vw) => innerWidth === vw, [w], { what: `${w} px` });
      const r = await W();
      assert.ok(r.doc > w * 0.6, `${ui} at ${w}: the document ${r.doc} px wide`);
      assert.deepEqual(r, { doc: r.doc, page: r.doc, chain: true, fpga: true }, `${ui} at ${w}`);
    }
  }
  await noWarnings(page);
}, { build: DEV, timeout: 120000 });

// the programmer stood in for (no board nor its tools on the test's computer): the files Program FPGA sends, in
// window.__programmed, its job ended at once
async function standInProgrammer(page) {
  await page.eval(async () => {
    const { api } = await import('/js/api.js');
    const job = api.job;
    window.__programmed = [];
    api.program = async (b) => { window.__programmed.push(b.bitfile); return { job: 'program-stand-in' }; };
    api.job = (id, since) => (id === 'program-stand-in' ? Promise.resolve({ status: 'ok', lines: ['(the programmer)'] }) : job(id, since));
  });
}
const PROGRAM_FPGA = '#workspace > .doc:not([hidden]) .imp-fpga .btn.primary';
// the question's title, lines and buttons (null: none)
const question = (page) => page.eval(() => {
  const d = document.querySelector('.dlg-overlay');
  return d && [d.querySelector('.dlg-title span').textContent, ...[...d.querySelectorAll('.msg-text > div')].map((l) => l.textContent),
    ...[...d.querySelectorAll('.dlg-buttons .btn')].map((b) => b.textContent)];
});
const programmed = (page) => page.eval(() => window.__programmed);

// #1024: no programming file: asked, in every interface, No programming nothing; in Portuguese; Yes implements the
// design, then programs it; a file up to date programs at once; one older than the sources is asked about again
uiTest('#1024 Program FPGA with no programming file, or an old one: implement first (Yes), or nothing (No); in Portuguese', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'ProgImpl', template: 'gates-fpga' });
  const ask = ['Program FPGA', "There is no programming file of 'gates' yet.", 'Implement the design first? When it ends without errors, the FPGA is programmed.', 'Yes', 'No'];
  for (const ui of UI_INTERFACES) {
    await useInterface(page, ui);
    await page.openProject('ProgImpl');
    await page.eval(() => window.SilinxApp.openImpact());
    await page.waitFor((s) => !!document.querySelector(s), [PROGRAM_FPGA], { what: 'Program FPGA' });
    await standInProgrammer(page);
    // the file's state is not a line of the page (it was the Tasks interface's)
    assert.doesNotMatch(await page.eval(() => document.querySelector('#workspace > .doc:not([hidden])').innerText), /No programming file yet|Up to date with the sources/, ui);
    await page.click(PROGRAM_FPGA);
    await page.waitDialog('Program FPGA');
    assert.deepEqual(await question(page), ask, ui);
    await page.dialogButton('No');
    await page.waitNoDialog();
    assert.deepEqual(await programmed(page), [], ui);
    assert.doesNotMatch(await page.consoleText(), /Programming FPGA|Started : "Generate Programming File"/, ui);
  }
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.click(PROGRAM_FPGA);
  await page.waitDialog('Programar FPGA');
  assert.deepEqual(await question(page), ['Programar FPGA', "Ainda não há ficheiro de programação de 'gates'.",
    'Implementar o projeto primeiro? Quando terminar sem erros, a FPGA é programada.', 'Sim', 'Não']);
  await page.dialogButton('Não');
  await page.waitNoDialog();
  assert.deepEqual(await programmed(page), []);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // Yes: Generate Programming File, then the FPGA programmed with its file
  await page.click(PROGRAM_FPGA);
  await page.waitDialog('Program FPGA');
  await page.dialogButton('Yes');
  await page.waitConsole(/'1': Programmed successfully\./, { timeout: 120000 });
  assert.deepEqual(await programmed(page), ['build/gates.bit']);
  const log = await page.consoleText();
  const built = log.indexOf('Process "Generate Programming File" completed successfully\n');
  assert.ok(built > 0 && built < log.indexOf('Programming FPGA (SRAM)...'), log.slice(-2000));
  // up to date: programmed at once (iMPACT brought to the front again after the implementation)
  await page.eval(() => window.SilinxApp.openImpact());
  await page.waitFor((s) => !!document.querySelector(s), [PROGRAM_FPGA], { what: 'Program FPGA' });
  await page.click(PROGRAM_FPGA);
  await page.waitFor(() => window.__programmed.length === 2, [], { what: 'programmed again' });
  assert.equal(await question(page), null);
  // #1084: built, but the file is gone (the browser edition after a reload; here, removed from build/): asked again, why
  await fsp.rename(path.join(env.server.workspace, 'ProgImpl', 'build/gates.bit'), path.join(env.server.workspace, 'ProgImpl', 'build/gates.bit.away'));
  await page.click(PROGRAM_FPGA);
  await page.waitDialog('Program FPGA');
  assert.deepEqual(await question(page), ['Program FPGA', "The programming file of 'gates' is not in the project's build folder any more.", ...ask.slice(2)]);
  await page.dialogButton('No');
  await page.waitNoDialog();
  assert.equal((await programmed(page)).length, 2);
  await fsp.rename(path.join(env.server.workspace, 'ProgImpl', 'build/gates.bit.away'), path.join(env.server.workspace, 'ProgImpl', 'build/gates.bit'));
  // the sources changed (the constraints): older than the sources, asked; No
  await page.eval(() => window.SilinxApp.openFile('basys2/constraints/gates.ucf'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/constraints/gates.ucf' && !!window.Silinx.active.editor, [], { what: 'the constraints' });
  await page.eval(async () => { const ed = window.Silinx.active.editor; ed.setCursor({ line: 0, ch: 0 }); ed.replaceSelection('# changed\n'); await window.SilinxApp.saveAll(); });
  await page.waitFor(() => window.Silinx.status.bitgen === 'stale', [], { what: 'out of date' });
  await page.eval(() => window.SilinxApp.openImpact());
  await page.click(PROGRAM_FPGA);
  await page.waitDialog('Program FPGA');
  assert.deepEqual(await question(page), ['Program FPGA', "The programming file of 'gates' is older than the sources.", ...ask.slice(2)]);
  await page.dialogButton('No');
  await page.waitNoDialog();
  assert.equal((await programmed(page)).length, 2);
  await noWarnings(page);
  await env.server.api('PUT', '/api/toolchain', { mode: 'local' });
}, { build: DEV, timeout: 240000 });

// #1025: the PROM selected in the chain: Program PROM and every other operation shown at once, no More…, in every
// interface; in Portuguese
uiTest('#1025 Program PROM: every operation shown, no More…; in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ProgProm', template: 'gates-fpga' });
  const prom = () => page.eval(() => {
    const p = document.querySelector('#workspace > .doc:not([hidden]) .page'), vis = (e) => e.getClientRects().length > 0;
    return { buttons: [...p.querySelectorAll('.prom-box .btn')].filter(vis).map((b) => b.textContent),
      more: [...p.querySelectorAll('.btn')].filter((b) => vis(b) && /^(More…|Mais…)$/.test(b.textContent)).length };
  });
  for (const ui of UI_INTERFACES) {
    await useInterface(page, ui);
    await page.openProject('ProgProm');
    await page.eval(() => window.SilinxApp.openImpact());
    await page.waitFor(() => !!document.querySelector('#workspace > .doc:not([hidden]) .impact-chain .impact-dev'), [], { what: 'iMPACT' });
    // the FPGA selected: no PROM operation
    assert.deepEqual(await prom(), { buttons: [], more: 0 }, ui);
    // the PROM (the Basys2's XCF02S)
    await page.click('#workspace > .doc:not([hidden]) .impact-chain .impact-dev', { text: 'XCF02S' });
    await page.waitFor(() => !document.querySelector('#workspace > .doc:not([hidden]) .prom-box').hidden, [], { what: 'the PROM selected' });
    assert.deepEqual(await prom(), { buttons: ['Program PROM', 'Verify', 'Erase', 'Back up PROM', 'Reload FPGA from PROM'], more: 0 }, ui);
  }
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#workspace > .doc:not([hidden]) .prom-box .btn')?.textContent === 'Programar PROM', [], { what: 'Portuguese' });
  assert.deepEqual(await prom(), { buttons: ['Programar PROM', 'Verificar', 'Apagar', 'Copiar PROM', 'Recarregar FPGA a partir da PROM'], more: 0 });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await noWarnings(page);
}, { build: DEV, timeout: 120000 });

// #4683: a Zynq-7000 board's chain (the Zybo Z7's): TDI, the ARM DAP (bypass), the PL's FPGA, selected, its .bit; in every
// interface
uiTest('#4683 Program: the Zybo Z7\'s chain, the ARM DAP in bypass and the FPGA (its PL) selected with its .bit', E, async (page) => {
  await makeProject(env, { name: 'ProgZybo', template: 'gates-fpga', board: 'zybo-z7', device: { family: 'zynq', part: 'xc7z020', package: 'clg400', speed: '-1' } });
  const chain = () => page.eval(() => [...document.querySelectorAll('#workspace > .doc:not([hidden]) .impact-chain .impact-dev')]
    .map((d) => [d.querySelector('.chipbox').textContent, d.children[1].textContent, d.children[2].textContent, d.classList.contains('sel')]));
  for (const ui of UI_INTERFACES) {
    await useInterface(page, ui);
    await page.openProject('ProgZybo');
    await page.eval(() => window.SilinxApp.openImpact());
    await page.waitFor(() => !!document.querySelector('#workspace > .doc:not([hidden]) .impact-chain .impact-dev'), [], { what: 'iMPACT' });
    assert.deepEqual(await chain(), [['ARM_DAP', 'bypass', 'ARM DAP · position 1', false], ['XC7Z020/XC7Z010', 'gates.bit', 'FPGA · position 2', true]], ui);
  }
  await noWarnings(page);
}, { build: DEV, timeout: 120000 });

// #5080: the Basys2's chain as a real one scans (TDI, the XC3S250E, the XCF02S, TDO): the FPGA position 1, selected, its
// .bit; the PROM position 2; in every interface
uiTest('#5080 Program: the Basys2\'s chain, the FPGA at position 1 (selected, its .bit) and the XCF02S PROM at position 2', E, async (page) => {
  await makeProject(env, { name: 'ProgChain', template: 'gates-fpga' });
  const chain = () => page.eval(() => [...document.querySelectorAll('#workspace > .doc:not([hidden]) .impact-chain .impact-dev')]
    .map((d) => [d.querySelector('.chipbox').textContent, d.children[2].textContent, d.classList.contains('sel')]));
  for (const ui of UI_INTERFACES) {
    await useInterface(page, ui);
    await page.openProject('ProgChain');
    await page.eval(() => window.SilinxApp.openImpact());
    await page.waitFor(() => !!document.querySelector('#workspace > .doc:not([hidden]) .impact-chain .impact-dev'), [], { what: 'iMPACT' });
    const c = await chain();
    assert.deepEqual(c.map(([name, pos, sel]) => [name, pos.replace(/^.*· /, ''), sel]), [['XC3S100E/XC3S250E', 'position 1', true], ['XCF02S', 'position 2', false]], `${ui}: ${JSON.stringify(c)}`);
  }
  await noWarnings(page);
}, { build: DEV, timeout: 120000 });

// #3711: on a board whose maker's tool writes its flash over its USB (the Mimas V2), the panel's note says that first:
// the tool, build/<top>_prom.bin and its command; a Basys2's note has no such line; in every interface
uiTest('#3711 Program: on the Mimas V2, the note says how to program its flash with MimasV2Config and the .bin', E, async (page) => {
  await makeProject(env, { name: 'ProgMimas', template: 'gates-fpga', board: 'mimas-v2', device: { family: 'spartan6', part: 'xc6slx9', package: 'csg324', speed: '-2' } });
  await makeProject(env, { name: 'ProgBasys', template: 'gates-fpga' });
  const note = () => page.eval(() => document.querySelector('#workspace > .doc:not([hidden]) .note-box')?.textContent || '');
  for (const ui of UI_INTERFACES) {
    await useInterface(page, ui);
    await page.openProject('ProgMimas');
    await page.eval(() => window.SilinxApp.openImpact());
    await page.waitFor(() => /Board default programmer/.test(document.querySelector('#workspace > .doc:not([hidden]) .note-box')?.textContent || ''), [], { what: 'iMPACT' });
    assert.equal((await note()).split('\n')[0], 'Numato Mimas V2: program its flash over its USB with MimasV2Config (Numato) and build/gates_prom.bin (StartUpClk Cclk, the flash\'s bitstream): python -m MimasV2.Config <SERIAL_PORT> build/gates_prom.bin (https://github.com/numato/samplecode/tree/master/FPGA/MimasV2/tools/configuration/python).', ui);
    await page.openProject('ProgBasys');
    await page.eval(() => window.SilinxApp.openImpact());
    await page.waitFor(() => /Board default programmer: djtgcfg/.test(document.querySelector('#workspace > .doc:not([hidden]) .note-box')?.textContent || ''), [], { what: 'the Basys2\'s iMPACT' });
    assert.doesNotMatch(await note(), /program its flash over its USB/, ui);
  }
  await noWarnings(page);
}, { build: DEV, timeout: 120000 });

// #7480: the EDGE Spartan 6's SPI flash, behind its FPGA in the chain: selected, Program Flash (verified unless unticked)
// asks first, then writes build/<top>_prom.bit through the server's PROM job (openFPGALoader's); in every interface; in
// Portuguese
uiTest('#7480 Program: the EDGE Spartan 6\'s SPI flash behind the FPGA, Program Flash asked then written; in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ProgEdge', template: 'gates-fpga', board: 'edge-spartan6', device: { family: 'spartan6', part: 'xc6slx9', package: 'tqg144', speed: '-2' } });
  const DOC = '#workspace > .doc:not([hidden])';
  const view = () => page.eval((d) => {
    const p = document.querySelector(`${d} > .page-doc > .page`), vis = (e) => e.getClientRects().length > 0;
    return { chain: [...p.querySelectorAll('.impact-chain .impact-dev')].map((e) => [...e.children].map((c) => c.textContent)),
      spi: [...p.querySelectorAll('.spi-box .btn, .spi-box label')].filter(vis).map((b) => b.textContent.trim()), prom: [...p.querySelectorAll('.prom-box .btn')].filter(vis).length,
      file: p.querySelector('.imp-settings input[type=text][style*="360"]')?.value };
  }, DOC);
  for (const ui of UI_INTERFACES) {
    await useInterface(page, ui);
    await page.openProject('ProgEdge');
    await page.eval(() => window.SilinxApp.openImpact());
    await page.waitFor((d) => !!document.querySelector(`${d} .impact-chain .impact-dev`), [DOC], { what: 'iMPACT' });
    let v = await view();
    // the FPGA selected (its .bit), then the flash behind it, not a JTAG device
    assert.deepEqual(v.chain, [['XC6SLX9', 'gates.bit', 'FPGA · position 1'], ['W25Q80DV', 'gates_prom.bit', 'SPI flash · behind the FPGA']], ui);
    assert.deepEqual([v.spi, v.prom, v.file], [[], 0, 'build/gates.bit'], ui);
    await page.click(`${DOC} .impact-chain .impact-dev`, { text: 'W25Q80DV' });
    await page.waitFor((d) => !document.querySelector(`${d} .spi-box`).hidden, [DOC], { what: 'the flash selected' });
    v = await view();
    assert.deepEqual([v.spi, v.prom, v.file], [['Verify after programming', 'Program Flash'], 0, 'build/gates_prom.bit'], ui);
    assert.ok(await page.eval((d) => document.querySelector(`${d} .imp-fpga`).hidden, DOC), ui);
  }
  // Program Flash: asked; No writes nothing, Yes the PROM job with the flash's file, verified
  await page.eval(async () => {
    const { api } = await import('/js/api.js');
    const job = api.job;
    window.__prom = [];
    api.prom = async (b) => { window.__prom.push(b); return { job: 'prom-stand-in' }; };
    api.job = (id, since) => (id === 'prom-stand-in' ? Promise.resolve({ status: 'ok', lines: ['(openFPGALoader)'] }) : job(id, since));
  });
  const ask = (pt) => (pt ? ['Programar Flash', 'Escrever build/gates_prom.bit na flash SPI W25Q80DV?\n\nA FPGA carrega então o projeto a partir dela sempre que é ligada.', 'Sim', 'Não']
    : ['Program Flash', 'Write build/gates_prom.bit into the W25Q80DV SPI flash?\n\nThe FPGA then loads the design from it at every power-up.', 'Yes', 'No']);
  const dlg = () => page.eval(() => { const d = document.querySelector('.dlg-overlay'); return d && [d.querySelector('.dlg-title span').textContent, d.querySelector('.msg-text').innerText.trim(), ...[...d.querySelectorAll('.dlg-buttons .btn')].map((b) => b.textContent)]; });
  await page.click(`${DOC} .spi-box .btn`, { text: 'Program Flash' });
  await page.waitDialog('Program Flash');
  assert.deepEqual(await dlg(), ask(false));
  await page.dialogButton('No');
  await page.waitNoDialog();
  assert.deepEqual(await page.eval(() => window.__prom), []);
  await page.click(`${DOC} .spi-box .btn`, { text: 'Program Flash' });
  await page.waitDialog('Program Flash');
  await page.dialogButton('Yes');
  await page.waitConsole(/W25Q80DV SPI flash programmed and verified\./);
  assert.deepEqual(await page.eval(() => window.__prom), [{ project: 'ProgEdge', board: 'edge-spartan6', op: 'program', bitfile: 'build/gates_prom.bit', verify: true }]);
  assert.match(await page.consoleText(), /Programming the W25Q80DV SPI flash\.\.\.\n/);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => document.querySelector(`${d} .spi-box .btn`)?.textContent === 'Programar Flash', [DOC], { what: 'Portuguese' });
  const v = await view();
  assert.deepEqual([v.chain[1][2], v.spi], ['Flash SPI · atrás da FPGA', ['Verificar após programar', 'Programar Flash']]);
  await page.click(`${DOC} .spi-box .btn`, { text: 'Programar Flash' });
  await page.waitDialog('Programar Flash');
  assert.deepEqual(await dlg(), ask(true));
  await page.dialogButton('Não');
  await page.waitNoDialog();
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await noWarnings(page);
}, { build: DEV, timeout: 120000 });
