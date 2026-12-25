// UI (#4702): a multi-device project made by New Project. The System card chosen: its Start from the System examples
// only (uart-avr), its settings page no board nor device but what stands for them; made from uart-avr, its bench opened
// at once (the Design pane's project row its bench, #6834, the uart module under it), then simulated by Simulate Bench (its own document, the
// System editor gone, #6678): the Arduino's "Hello from Arduino!" echoed by the FPGA in the link inspector. An empty one:
// its bench, its System's one node the bench (#6328). The FPGA kind's Start from has no System example; Project Properties of a multi-device project (#6808) says what stands for
// them. Portuguese; both interfaces; no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';
import fs from 'node:fs';
import path from 'node:path';
import { benchSaved } from './system-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const BENCH = 'bench.circ.json';
const NOTE = 'Several devices on its bench, each its own board: each FPGA with its pins, each microcontroller with its firmware; the project has no board of its own.';

const openWizard = async (page) => {
  await page.menu('File', 'New Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project\'s kind' });
};
// (Start from's options: the page's first select, the device's after it, #6143)
const startFrom = page => page.eval(() => [...document.querySelector('.dlg-overlay .wiz-main select').options].filter(o => !o.hidden).map(o => o.value));
// New Project ▸ System: its name, its Start from (`template`), Finish; its bench open
async function newSystemProject(page, name, template) {
  await openWizard(page);
  await page.click('.dlg-overlay .kind-card[data-start=multi] input');
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  assert.deepEqual(await startFrom(page), ['empty', 'uart-avr', 'spi-avr', 'i2c-avr', 'regs-avr', 'uart-fpga-pic24', 'adc-pmod', 'adc-xadc', 'uart-fpga-pico', 'uart-fpga-esp32', 'uart-fpga-microbit', 'uart-zynq', 'gpio-zynq', 'regs-zynq', 'irq-zynq', 'crc-zynq', 'uart-two-fpga']);
  await page.fill('.dlg-overlay .wiz-main select', template);
  // (its settings on the same page, after the name's grid, #6143)
  const settings = await page.eval(() => ({ note: document.querySelector('.dlg-overlay .system-note')?.textContent,
    fields: [...document.querySelectorAll('.dlg-overlay .form-grid')].slice(1).flatMap(g => [...g.querySelectorAll(':scope > label')]).filter(l => l.style.display !== 'none').map(l => l.textContent) }));
  assert.deepEqual(settings, { note: NOTE, fields: [] });
  await page.dialogButton('Next >');
  await page.waitFor(() => /Start with: {3}Multi-device/.test(document.querySelector('.dlg-overlay pre.code-box')?.textContent || ''), [], { what: 'the summary' });
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  // (its bench open, #6477: a multi-device project's System its bench's, edited in the Circuit editor, #6678)
  await page.waitFor(() => window.Silinx.active?.id === 'circ:bench.circ.json', [], { what: 'its bench open' });
}

uiTest('#4702 New Project ▸ System from uart-avr: its bench open, its Design rows (the project row its bench, #6633, #6834), Simulate Bench: the Arduino\'s hello echoed', E, async (page) => {
  await newSystemProject(page, 'CoNew', 'uart-avr');
  assert.ok(await page.eval(() => window.SilinxApp.S.project.onBench.length > 1), 'its bench\'s devices');   // (#7925 A3: what its bench holds)
  await page.waitFor(() => ['CoNew', 'uart'].every(n => [...document.querySelectorAll('#hier .row .lbl')].some(l => l.textContent.trim() === n)), [], { what: 'its Design rows' });
  // (its bench's file its tip, not on its row, #7593)
  assert.deepEqual(await page.eval(() => { const r = document.querySelector('#hier .row[data-key="project"]'); return [r.querySelector('.meta')?.textContent ?? null, r.title]; }), [null, 'bench.circ.json']);
  await page.eval((b) => import('/js/bench-sim-open.js').then((m) => { m.openSystemSimulation(b); }), BENCH);
  await page.waitFor((ed) => window.Silinx.active?.id === 'syssim:bench.circ.json' && document.querySelector(`${ed} .sys-run-for`), [ED], { what: 'the simulation view' });
  await page.click(`${ED} .sys-run-for`);
  await page.waitFor(() => { const s = window.Silinx.active.sim?.state(); return s && !s.running && s.now >= 100e9; }, [], { what: '100 ms run', timeout: 60000 });
  const s = await page.eval(() => window.Silinx.active.sim.state());
  const text = w => String.fromCharCode(...s.traffic.find(t => t.wire === w).bytes.map(b => b.byte));
  assert.deepEqual([text('serial_uno'), text('serial_fpga'), s.warnings, s.errors], ['Hello from Arduino!\r\n', 'Hello from Arduino!\r\n', [], []]);
  // Project Properties of a multi-device project (its name and mode out of Design Properties, #6808): its name and its mode
  // (#5440, #6182), what stands for its board said under them; the one dialog of every profile, its other fields hidden (#5443)
  await page.menu('Project', 'Project Properties…');
  await page.waitDialog('Project Properties');
  assert.deepEqual(await page.eval(() => [[...document.querySelectorAll('.dlg-overlay .form-grid > label')].filter((l) => l.style.display !== 'none').map((l) => l.textContent),
    [...document.querySelectorAll('.dlg-overlay .form-grid > .hint:not(.mode-about)')].map((d) => d.textContent).filter(Boolean)]), [['Name:'], [NOTE]]);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

uiTest('#4702 New Project ▸ System, empty: its bench (#6477), its one node (#6328); the FPGA kind has no System example; Portuguese', E, async (page) => {
  await newSystemProject(page, 'CoEmpty', 'empty');
  // (its one node the bench it starts on, #6328: its bench read back)
  const saved = await benchSaved(fs.readFileSync(path.join(env.server.workspace, 'CoEmpty', BENCH), 'utf8'));
  assert.deepEqual([saved.nodes.map((n) => n.kind), saved.links], [['circuit'], []]);
  // the FPGA kind's Start from: the examples but uart-avr
  await openWizard(page);
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Create New Project', [], { what: 'its first page' });
  const fpga = await startFrom(page);
  assert.ok(fpga.includes('uart-fpga') && !fpga.includes('uart-avr'), fpga.join(', '));
  await page.dialogButton('< Back');
  // in Portuguese: the System card and its settings (its name's page, #6143)
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.click('.dlg-overlay .kind-card[data-start=multi] input');
  await page.dialogButton('Seguinte >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main input[type=text]'), [], { what: 'its first page' });
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'CoPt');
  await page.waitFor(() => document.querySelector('.dlg-overlay .system-note')?.textContent === 'Vários dispositivos na sua bancada, cada um com a sua placa: cada FPGA com os seus pinos, cada microcontrolador com o seu firmware; o projeto não tem placa própria.', [], { what: 'Portuguese' });
  await page.dialogButton('Cancelar');
  await page.waitNoDialog();
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

uiTest('#7544 New Project ▸ Multi-device from uart-fpga-pico: its FPGA device\'s badge [VHDL-2008], as its modules\' (the project\'s standard); its Pico\'s [CircuitPython]', E, async (page) => {
  await newSystemProject(page, 'CoPico', 'uart-fpga-pico');
  const badges = (label) => page.eval((l) => [...document.querySelectorAll('#hier .row')].find((r) => r.querySelector('.lbl')?.textContent.trim() === l)
    ?.querySelectorAll('.badge').length ? [...[...document.querySelectorAll('#hier .row')].find((r) => r.querySelector('.lbl')?.textContent.trim() === l).querySelectorAll('.badge')].map((b) => b.textContent) : null, label);
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uart'), [], { what: 'its Design rows' });
  // (the device's language badge and its top's HDL badge: the same standard; VHDL-93 the device's before)
  assert.deepEqual([await badges('fpga'), await badges('uart')], [['VHDL-2008'], ['VHDL-2008']]);
  // (its Pico's runtime, CircuitPython: MicroPython before, the node's runtime not read)
  assert.deepEqual(await badges('pico'), ['CircuitPython']);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
