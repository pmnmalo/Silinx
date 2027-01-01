// UI: New Project asks the project's mode first (#5041, #5754: web/js/project-start-step.js, core/project-start.js), three cards
// with a drawing each: Circuit (the design and simulation project, #3780, #3891; no FPGA or HDL in its card, #5133), Board (the
// default: an FPGA project) or System (#4702:
// test/ui/system-new-project.test.js); with no FPGA, no example to start from. A project with no
// FPGA made there shows nothing of an FPGA it could use: no synthesis, implementation or bitstream process or toolbar
// button, no board, device or constraints; Implement's task and the flow's menu items there but every item disabled (#8129:
// nothing limited by how a project was started); its HDL shown as any project's (#7892). In English and in Portuguese,
// no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';
import { addTopDrawing } from './top-doc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const L = {
  en: { next: 'Next >', back: '< Back', finish: 'Finish', cancel: 'Cancel', file: 'File', item: 'New Project…', circuit: /\n {2}Start with: {3}Circuit\n {2}Circuit Type: Digital$/ },
  pt: { next: 'Seguinte >', back: '< Anterior', finish: 'Concluir', cancel: 'Cancelar', file: 'Ficheiro', item: 'Novo Projeto…', circuit: /\n {2}Começar com: {5}Circuito\n {2}Tipo: {12}Digital$/ },
};
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR/.test(l));
const h3 = page => page.eval(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent);
// (the name's fields shown: the page's first grid, the device's follow it, #6143)
const shownLabels = page => page.eval(() => [...document.querySelector('.dlg-overlay .form-grid').querySelectorAll(':scope > label')].filter(l => l.style.display !== 'none').map(l => l.textContent));
// the kind page: its heading, its hint, its cards (name, words, a reason it cannot be chosen: none since #4702; chosen, disabled), its steps
const kindPage = page => page.eval(() => ({
  title: document.querySelector('.dlg-overlay .wiz-main h3').textContent,
  hint: document.querySelector('.dlg-overlay .wiz-main .hint').textContent,
  cards: [...document.querySelectorAll('.dlg-overlay .kind-card')].map(c => [c.dataset.start, !!c.querySelector('.kind-art svg path, .kind-art svg rect'), c.querySelector('.kind-name').textContent,
    c.querySelector('.kind-about').textContent, c.querySelector('.kind-not-yet')?.textContent ?? null, c.querySelector('input').checked, c.querySelector('input').disabled]),
  steps: [...document.querySelectorAll('.dlg-overlay .wiz-side .step')].map(s => s.textContent),
}));
// Digital Logic's card says nothing of FPGA or HDL (#5133: its students need not know what an FPGA is)
// Start from's options offered (not hidden; the page's first select, the device's after it, #6143)
const startFrom = page => page.eval(() => [...document.querySelector('.dlg-overlay .wiz-main select').options].filter(o => !o.hidden && !o.disabled).map(o => o.value));
const designCardText = page => page.eval(() => document.querySelector('.dlg-overlay .kind-card[data-start=circuit]').textContent);
const openWizard = async (page, l) => {
  await page.menu(l.file, l.item).catch(() => page.menu(l.file, L.en.item));
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project\'s kind' });
};

// (the three starts, #5754, #7925 A3: Circuit, Single device, Multi-device, each its start, its drawing)
const EN_CARDS = [
  ['circuit', true, 'Circuit', 'No device at start: a breadboard and its supply on its bench. A digital circuit (gates, flip-flops, chips, schematics, truth tables, state machines) or an analog one (resistors, capacitors, comparators, instruments), drawn and simulated.', null, false, false],
  ['single', true, 'Single device', 'One device at start: an FPGA, an evaluation board, a processor or a processor board, with its flow, its Try it and its programming.', null, true, false],
  ['multi', true, 'Multi-device', 'Several devices at start, linked on one bench (UART, SPI, Pmods): FPGA boards and microcontrollers, cabled, simulated as one.', null, false, false],
];
const PT_CARDS = [
  ['circuit', true, 'Circuito', 'Nenhum dispositivo ao início: uma placa de ensaio e a sua alimentação na bancada. Um circuito digital (portas, flip-flops, integrados, esquemáticos, tabelas de verdade, máquinas de estados) ou analógico (resistências, condensadores, comparadores, instrumentos), desenhado e simulado.', null, false, false],
  ['single', true, 'Dispositivo único', 'Um dispositivo ao início: uma FPGA, uma placa de avaliação, um processador ou uma placa de processador, com o seu fluxo, o seu emulador e a sua programação.', null, true, false],
  ['multi', true, 'Multidispositivo', 'Vários dispositivos ao início, ligados numa bancada (UART, SPI, Pmods): placas FPGA e microcontroladores, ligados por cabos, simulados como um todo.', null, false, false],
];

// what of an FPGA the interface shows of the open project (none in a project with no FPGA; its HDL shown, #7892): the
// Design pane's badges, the Files tab's constraints, the menus' items (live: those enabled), the toolbar's buttons, the process tree, the
// tasks, the status line
const FLOW = /synthe|sintet|implement|programming file|ficheiro de programa|bitstream|translate|place ?& ?route|configure target|impact|i\/o pin|pinos de e\/s|constraints|restrições|board emulator|emulador|fpga view|vista da fpga|timing|temporiza/i;
const fpgaShown = page => page.eval((src) => {
  const re = new RegExp(src, 'i');
  const S = window.SilinxApp.S;
  const visible = el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const all = S.menus.filter(m => ['Process', 'Tools', 'View', 'Processo', 'Ferramentas', 'Ver'].includes(m.label) || ['Process', 'Tools', 'View'].includes(m.id))
    .flatMap(m => m.items().filter(x => x && x !== '-'));
  const items = all.map(x => x.label), on = (x) => !(typeof x.disabled === 'function' ? x.disabled() : x.disabled);
  return {
    badges: [...document.querySelectorAll('#hier .badge')].map(b => b.textContent).filter(t => re.test(t)),
    files: [...document.querySelectorAll('#files-page tr[data-file]')].map(r => r.dataset.file).filter(f => /\.(ucf|xdc)$/.test(f)),
    menus: items.filter(t => re.test(t)),
    live: all.filter(x => re.test(x.label) && on(x)).map(x => x.label),
    toolbar: [...document.querySelectorAll('#toolbar :is(.tb-btn, .m-step)')].filter(visible).map(b => b.title || b.textContent).filter(t => re.test(t)),
    procs: [...document.querySelectorAll('#procs .row .lbl')].filter(visible).map(e => e.textContent).filter(t => re.test(t)),
    tasks: [...document.querySelectorAll('.task-btn')].filter(visible).map(b => b.textContent.trim()).filter(t => re.test(t)),
    device: (() => { const d = S.project?.device; return d ? [...document.querySelectorAll('#hier .row')].map((e) => `${e.querySelector('.lbl')?.textContent ?? ''} ${e.querySelector('.meta')?.textContent ?? ''}`.trim()).find((t) => t.includes(d.part)) ?? '' : ''; })(),   // (the Design pane's device row: no status bar, #6413; its board's name, the device its meta, #6895)
  };
}, FLOW.source);
// (a project with no FPGA: Implement's task and the flow's menu items shown, every item disabled with the reason, #8129)
const FLOW_ITEMS = ['Implement Top Module', 'I/O Pin Planning', 'iMPACT (Configure Target Device)', 'Implemented Design (FPGA View)'];
const NOTHING = { badges: [], files: [], menus: FLOW_ITEMS, live: [], toolbar: [], procs: [], tasks: ['Implement'], device: '' };
const NOTHING_PT = { ...NOTHING, tasks: ['Implementar'] };

// a project with no FPGA made through the kind page (`l`: its language's buttons), a state diagram its top (added after it)
async function makeNoFpga(page, name, l) {
  await openWizard(page, l);
  await page.click('.dlg-overlay .kind-card[data-start=circuit] input');
  await page.dialogButton(l.next);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.dialogButton(l.next);
  // (the summary says its mode, #5754)
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'the summary' });   // (after the name's check, #6143)
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent), l.circuit);   // (its last line: no Simulator since #6176)
  await page.dialogButton(l.finish);
  await page.waitNoDialog();
  // (an empty project of its mode, #5786: its top, a state diagram, added as New Source adds one)
  await page.waitFor((n) => window.Silinx.project?.name === n, [name], { what: `${name} open` });
  await addTopDrawing(env, page, name, 'fsm');
  await page.openProject(name);
  await page.waitFor((n) => window.Silinx.project?.name === n && window.Silinx.fileTree.includes('src/top.fsm.json') && document.querySelector('#hier .row.top-mod'),
    [name], { what: `${name} open, its state diagram` });
  const pj = await page.eval(() => window.Silinx.project);
  assert.deepEqual([pj.onBench, pj.board, pj.constraints, pj.top], [[], null, null, 'top']);   // (no device on its bench, #7925 A3)
}

uiTest('#5041 #5133 #4702 #5754 #5757 New Project: the mode first, three cards with a drawing each (Circuit, Board, System); Circuit: its examples alone; Back keeps it', E, async (page) => {
  await openWizard(page, L.en);
  assert.deepEqual(await kindPage(page), { title: 'Start with', hint: 'Choose what the project starts with.', cards: EN_CARDS,
    steps: ['Start with', 'Create New Project', 'Project Summary'] });   // (its settings the name's page's, #6143)
  assert.doesNotMatch(await designCardText(page), /FPGA|HDL/);
  // (System: chosen by its card, #4702; the FPGA chosen back)
  await page.click('.dlg-overlay .kind-card[data-start=multi]');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .kind-card input:checked').value), 'multi');
  await page.click('.dlg-overlay .kind-card[data-start=single]');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .kind-card input:checked').value), 'single');
  // FPGA (the default): Start from as before
  await page.dialogButton('Next >');
  assert.equal(await h3(page), 'Create New Project');
  assert.deepEqual(await shownLabels(page), ['Name:', 'Location:', 'Example:']);
  // back, Circuit: its examples alone to start from (#5757: the drawings-only ones); its kind kept going back and forth
  await page.dialogButton('< Back');
  await page.click('.dlg-overlay .kind-card[data-start=circuit] input');
  await page.dialogButton('Next >');
  assert.deepEqual(await shownLabels(page), ['Name:', 'Location:', 'Example:']);
  assert.deepEqual(await startFrom(page), ['empty', 'gates-circuit', 'breadboard-circuit', 'traffic-circuit', 'blinky-circuit', 'stopwatch-circuit', 'lock-circuit', 'isqrt-sim', 'reaction-chip']);   // (the digital Circuit examples, #5779, #7044, #12125; the simulation-only ones, #9116)
  await page.dialogButton('< Back');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .kind-card input:checked').value), 'circuit');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(await warnings(page), []);
});

// #9159: no build's channel, no feature held back: New Project's three cards and every Device Type (the processor boards')
// offered in every build, the page told no channel
uiTest('#9159 New Project in every build: the Multi-device card and every Device Type offered, no build\'s channel', E, async (page) => {
  assert.equal(await page.eval(() => 'SILINX_CHANNEL' in globalThis), false);
  await openWizard(page, L.en);
  const { BOARD_TYPES } = await import('../../core/processor-board.js');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .kind-card')].map(c => [c.dataset.start, c.querySelector('input').disabled, c.classList.contains('off'), !!c.querySelector('.kind-not-yet')])),
    [['circuit', false, false, false], ['single', false, false, false], ['multi', false, false, false]]);
  assert.deepEqual(await page.eval(() => [...document.querySelector('.dlg-overlay .board-type').options].map(o => o.value)), BOARD_TYPES.map(t => t.id));
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .board-type-row').style.display), '');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(await warnings(page), []);
});

uiTest('#5041 a project with no FPGA made by New Project shows nothing of an FPGA: no badges, no flow, no board, no constraints', E, async (page) => {
  await makeNoFpga(page, 'NoFpga', L.en);
  assert.deepEqual(await fpgaShown(page), NOTHING);
  // (its drawing's rows: its kinds alone)
  assert.deepEqual(await page.eval(() => [...[...document.querySelectorAll('#hier .row')].find(r => r.querySelector('.lbl')?.textContent === 'top').querySelectorAll('.badge')].map(b => b.textContent)), ['FSM', 'Schematic']);   // (a module of the bench: no HDL file nor language badge, #8219)
  assert.deepEqual(await warnings(page), []);
  // (the same state diagram in a project with an FPGA: its HDL badge, its flow, its device shown, what the check looks for)
  // (in the board's folder, its HDL link with it, #7200: a root src/ is the bench's, #7426)
  await makeProject(env, { name: 'WithFpga', board: 'basys2', files: { 'basys2/src/traffic.fsm.json': fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8') }, top: 'traffic' });
  await page.openProject('WithFpga');
  await page.waitFor(() => window.Silinx.hdlToSch?.['basys2/src/traffic.vhd'] === 'basys2/src/traffic.fsm.json', [], { what: 'its HDL' });
  await page.waitFor(() => [...document.querySelectorAll('#hier .badge')].some(b => b.textContent === 'VHDL-93'), [], { what: 'its VHDL badge' });
  const fpga = await fpgaShown(page);
  assert.ok(fpga.menus.length && fpga.live.length && (fpga.procs.length || fpga.tasks.length) && fpga.device, JSON.stringify(fpga));
});

uiTest('#5041 #5133 #5754 in Portuguese: New Project\'s mode, its cards (Circuito, Placa, Sistema); a project with no FPGA shows nothing of an FPGA', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await openWizard(page, L.pt);
    assert.deepEqual(await kindPage(page), { title: 'Começar com', hint: 'Escolha com que começa o projeto.', cards: PT_CARDS,
      steps: ['Começar com', 'Criar Novo Projeto', 'Resumo do Projeto'] });
    assert.doesNotMatch(await designCardText(page), /FPGA|HDL/);
    await page.dialogButton(L.pt.cancel);
    await page.waitNoDialog();
    await makeNoFpga(page, 'SemFpga', L.pt);
    assert.deepEqual(await fpgaShown(page), NOTHING_PT);
    assert.deepEqual(await warnings(page), []);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});

uiTest('#5757 New Project: a Circuit project from the gates example, no board, no constraints, nothing of an FPGA shown', E, async (page) => {
  await openWizard(page, L.en);
  await page.click('.dlg-overlay .kind-card[data-start=circuit] input');
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'GatesC');
  await page.fill('.dlg-overlay .wiz-main select', 'gates-circuit');   // (gates-fpga an FPGA example only since #7044)
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'GatesC' && window.Silinx.active?.id?.endsWith('bench.circ.json') && [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent === 'GatesC'), [], { what: 'GatesC open on its bench, its row' });
  const pj = await page.eval(() => window.Silinx.project);
  // (its tasks drawn again once its design is read: a bench alone has no top module's row to wait for)
  await page.waitFor(() => document.querySelector('#task-procs-tab')?.getClientRects().length, [], { what: 'its tasks, the Implementation tab among them (#8129, #8388)' });
  // (a circuit of chips alone, #7044: its bench its top, no module)
  assert.deepEqual([pj.onBench, pj.board, pj.constraints, pj.top, pj.topSourceType], [[], null, null, '', undefined]);
  assert.deepEqual(await fpgaShown(page), NOTHING);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#9116 New Project ▸ Circuit ▸ isqrt-sim: no device, opened on its test bench, its two test benches; Simulate runs it, every bin hit, no warning', E, async (page) => {
  await openWizard(page, L.en);
  await page.click('.dlg-overlay .kind-card[data-start=circuit] input');
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'SimC');
  await page.fill('.dlg-overlay .wiz-main select', 'isqrt-sim');
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'SimC' && window.Silinx.active?.id?.endsWith('sim/tb_isqrt_cov.sv'), [], { what: 'SimC open on its test bench' });
  const pj = await page.eval(() => window.Silinx.project);
  assert.deepEqual([pj.onBench, pj.board, pj.constraints, pj.top, pj.simTop], [[], null, null, '', 'tb_isqrt_cov']);
  assert.deepEqual(await fpgaShown(page), NOTHING);
  await page.eval(() => window.SilinxApp.runSimulation('tb_isqrt_cov'));
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_isqrt_cov' && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { what: 'SSim ran', timeout: 120000 });
  // (its first microsecond, then to its $finish)
  await page.eval(() => window.SilinxApp.findDoc('isim:tb_isqrt_cov').view.runAll());
  await page.waitFor(() => !window.SilinxApp.findDoc('isim:tb_isqrt_cov').view.state.running, [], { what: 'Run All', timeout: 120000 });
  const lines = await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .isim-console .isim-ln')].map((d) => ({ text: d.textContent, cls: d.className })));
  assert.ok(lines.some((l) => /^\d+ calls, 0 wrong, coverage 100\.00%$/.test(l.text)), lines.map((l) => l.text).join('\n'));
  assert.deepEqual(lines.filter((l) => /k-(warning|error|failure)/.test(l.cls)).map((l) => l.text), [], 'no warning in SSim');
  assert.deepEqual(await warnings(page), []);
});

// (#5779: a Circuit version of an example, made by New Project ▸ Circuit; in Portuguese its Start from's option)
async function circuitExample(page, name, l, example) {
  await openWizard(page, l);
  await page.click('.dlg-overlay .kind-card[data-start=circuit] input');
  await page.dialogButton(l.next);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.fill('.dlg-overlay .wiz-main select', example);
  await page.dialogButton(l.next);
  await page.dialogButton(l.finish);
  await page.waitNoDialog();
  await page.waitFor((n) => window.Silinx.project?.name === n && document.querySelector('#hier .row.top-mod'), [name], { what: `${name} open` });
}

uiTest('#5779 New Project ▸ Circuit ▸ traffic-circuit: a Circuit project, its drawings its rows, nothing of an FPGA shown, no warning', E, async (page) => {
  await circuitExample(page, 'CrossingC', L.en, 'traffic-circuit');
  const pj = await page.eval(() => window.Silinx.project);
  assert.deepEqual([pj.onBench, pj.board, pj.constraints, pj.top, pj.simTop || null, pj.files], [[], null, null, 'crossing', null, []]);   // (no HDL, no HDL test bench: #8219)
  // (its top a schematic, its controller a state diagram, its lamps a truth table, its timer the palette's counter)
  await page.waitFor(() => ['crossing', 'fsm : traffic', 'lights : lamps'].every(t => [...document.querySelectorAll('#hier .row .lbl')].some(e => e.textContent === t)), [], { what: 'its rows' });
  assert.deepEqual(await fpgaShown(page), NOTHING);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#5779 in Portuguese: New Project ▸ Circuito ▸ lock-circuit, its Start from\'s option translated; no warning', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await openWizard(page, L.pt);
    await page.click('.dlg-overlay .kind-card[data-start=circuit] input');
    await page.dialogButton(L.pt.next);
    assert.ok(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .wiz-main select option')].some(o => o.value === 'lock-circuit' && !o.hidden && /^Exemplo: lock-circuit$/.test(o.textContent))));
    await page.dialogButton(L.pt.cancel);
    await page.waitNoDialog();
    await circuitExample(page, 'CofreC', L.pt, 'lock-circuit');
    assert.equal(await page.eval(() => window.Silinx.project.top), 'safe');
    assert.deepEqual(await warnings(page), []);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});

// #12125: the Circuit card's own choice, Circuit Type, as the Single device card's Device Type
const typeRow = page => page.eval(() => {
  const r = document.querySelector('.dlg-overlay .kind-card[data-start=circuit] .circuit-type-row'), s = r.querySelector('select');
  return { shown: getComputedStyle(r).visibility === 'visible', label: r.firstChild.textContent, options: [...s.options].map(o => [o.value, o.textContent]), value: s.value };
});
const ANALOG = ['empty', 'rc-circuit', 'oscillator-circuit', 'debounce-circuit', 'pwm-circuit', 'ladder-circuit', 'nightlight-circuit'];
const benchParts = page => page.eval(async () => JSON.parse(await (await import('/js/api.js')).api.readFile(window.Silinx.project.name, 'bench.circ.json')).parts.map(p => p.type));

for (const lang of ['en', 'pt']) {
  const l = L[lang], W = lang === 'en' ? { label: 'Circuit Type:', options: [['digital', 'Digital'], ['analog', 'Analog']], summary: /\n {2}Start with: {3}Circuit\n {2}Circuit Type: Analog$/, loose: ['FG1 (Function generator) joins nothing', 'OSC1 (Oscilloscope) joins nothing'] }
    : { label: 'Tipo de Circuito:', options: [['digital', 'Digital'], ['analog', 'Analógico']], summary: /\n {2}Começar com: {5}Circuito\n {2}Tipo: {12}Analógico$/, loose: ['FG1 (Gerador de funções) não liga a nada', 'OSC1 (Osciloscópio) não liga a nada'] };
  uiTest(`#12125 New Project ▸ Circuit ▸ Analog (${lang}): the card's Circuit Type, shown while it is chosen, its size kept; each type its examples; an empty one opened on its bench with its instruments, the two warnings that they join nothing yet`, E, async (page) => {
    await page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), lang);
    try {
      await openWizard(page, l);
      const size = () => page.eval(() => { const r = document.querySelector('.dlg-overlay .kind-cards').getBoundingClientRect(); return [r.width, r.height]; }), before = await size();
      assert.deepEqual(await typeRow(page), { shown: false, label: W.label, options: W.options, value: 'digital' });   // (Single device chosen at first)
      await page.click('.dlg-overlay .kind-card[data-start=circuit] input');
      assert.equal((await typeRow(page)).shown, true);
      assert.equal(await page.eval(() => getComputedStyle(document.querySelector('.dlg-overlay .board-type-row')).visibility), 'hidden');
      assert.deepEqual(await size(), before);
      await page.fill('.dlg-overlay .circuit-type', 'analog');
      const dialog = () => page.eval(() => { const r = document.querySelector('.dlg-overlay .dlg').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }), first = await dialog();
      await page.dialogButton(l.next);
      assert.deepEqual(await dialog(), first, 'the window keeps its size, #6143');
      assert.deepEqual(await startFrom(page), ANALOG);
      // (an analog example chosen, then Digital: back to Empty, its name gone)
      await page.fill('.dlg-overlay .wiz-main select', 'rc-circuit');
      await page.dialogButton(l.back);
      await page.fill('.dlg-overlay .circuit-type', 'digital');
      await page.dialogButton(l.next);
      assert.ok(!(await startFrom(page)).some(n => ANALOG.slice(1).includes(n)));
      assert.deepEqual(await page.eval(() => [document.querySelector('.dlg-overlay .wiz-main select').value, document.querySelector('.dlg-overlay .wiz-main input[type=text]').value]), ['empty', '']);
      await page.dialogButton(l.back);
      await page.fill('.dlg-overlay .circuit-type', 'analog');
      await page.dialogButton(l.next);
      const name = `Analog_${lang}`;
      await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
      await page.dialogButton(l.next);
      await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'the summary' });
      assert.match(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent), W.summary);
      await page.dialogButton(l.finish);
      await page.waitNoDialog();
      await page.waitFor((n) => window.Silinx.project?.name === n && window.Silinx.active?.id?.endsWith('bench.circ.json'), [name], { what: `${name} open on its bench` });
      assert.deepEqual(await benchParts(page), ['supply', 'breadboard-full', 'function-generator', 'oscilloscope']);
      assert.equal(await page.eval(() => 'circuitType' in window.Silinx.project), false);
      // (the bench editor's check, in the Warnings tab as any: each instrument not wired yet, nothing else; none in the console)
      await page.waitFor(() => document.querySelectorAll('#console-warnings .diag').length >= 2, [], { what: 'its bench checked' });
      assert.deepEqual(await page.eval(() => ['errors', 'warnings'].map((k) => [...document.querySelectorAll(`#console-${k} .diag`)].map((r) => [...r.querySelectorAll(':scope > span:not(.hint-toggle)')].map((x) => x.textContent).join('').trim().replace(/^.*?": /, '')))), [[], W.loose]);
      assert.deepEqual(await warnings(page), []);
    } finally {
      await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
    }
  });
}
