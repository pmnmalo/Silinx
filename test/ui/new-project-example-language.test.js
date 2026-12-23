// UI (#7930): New Project from an example keeps the board, the device and the Preferred Language the user set, chosen
// before the example or after it (before #7930 the example's own were written over them, #6270's and #6898's: the
// Basys2 and VHDL-2008, clock's and pong's Verilog). The summary and the project made say them; the example's drawings
// are in the language, its HDL written by hand as the example has it, the console saying both
// (core/example-language.js; the MCP's new_project_from_example the same: test/mcp-example-language.test.js). In
// English and in Portuguese, no warning. And (#6416) an empty project's default, VHDL-93.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const L = {
  en: { file: 'File', item: 'New Project…', next: 'Next >', finish: 'Finish', example: 'Example:', board: 'Evaluation Development Board:', language: 'Preferred Language:', sumBoard: 'Board:        ',
    made: 'made from the example', gates: (n) => [
      `${n}: made from the example gates-fpga in Verilog, the project's Preferred Language (the example's own: VHDL-2008); 1 drawing(s) made again in it.`,
      `${n}: its HDL written by hand stays as the example has it: nexys2/sim/tb_gates.vhd in VHDL-2008; new sources are Verilog.`,
      'nexys2/src/gates.sch.json: its HDL is now in Verilog, nexys2/src/gates.v (nexys2/src/gates.vhd removed)'],
    traffic: (n) => `${n}: made from the example traffic-fpga in VHDL-93, the project's Preferred Language (the example's own: VHDL-2008); 2 drawing(s) made again in it.` },
  pt: { file: 'Ficheiro', item: 'Novo Projeto…', next: 'Seguinte >', finish: 'Concluir', example: 'Exemplo:', board: 'Placa de Desenvolvimento:', language: 'Linguagem Preferida:', sumBoard: 'Placa:          ',
    made: 'feito a partir do exemplo', gates: (n) => [   // (#9860)
      `${n}: feito a partir do exemplo gates-fpga em Verilog, a Linguagem Preferida do projeto (a do exemplo: VHDL-2008); 1 desenho(s) gerado(s) de novo nela.`,
      `${n}: o seu HDL escrito à mão fica como o exemplo o tem: nexys2/sim/tb_gates.vhd em VHDL-2008; as fontes novas são em Verilog.`,
      'nexys2/src/gates.sch.json: o seu HDL é agora em Verilog, nexys2/src/gates.v (nexys2/src/gates.vhd removido)'],
    traffic: (n) => `${n}: feito a partir do exemplo traffic-fpga em VHDL-93, a Linguagem Preferida do projeto (a do exemplo: VHDL-2008); 2 desenho(s) gerado(s) de novo nela.` },
};
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR/.test(l));
const consoleLines = page => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map(l => l.textContent));
// a field of the page by its label: its value, or set as the user does
const field = (page, label) => page.eval(l => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find(x => x.textContent === l).nextElementSibling.value, label);
const choose = (page, label, value) => page.eval((l, v) => { const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find(x => x.textContent === l).nextElementSibling; s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, label, value);
const summary = page => page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre')?.textContent ?? null);
// (time for an example's settings to be looked up, as the wizard did before #7930)
const settle = page => page.eval(() => new Promise(r => setTimeout(r, 400)));

// New Project ▸ Single device ▸ the name `name`, then `steps` (each [label, value], in that order: the example, the board,
// the language); the page's board and language then; finish(): the summary, the project made
async function newProject(page, l, name, steps) {
  await page.menu(l.file, l.item);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  await page.click('.dlg-overlay .kind-card[data-start=single] input');
  await page.dialogButton(l.next);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
  for (const [label, value] of steps) await choose(page, l[label], value);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await settle(page);
  return { shown: { board: await field(page, l.board), language: await field(page, l.language) }, async finish() {
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
    const s = await summary(page);
    await page.dialogButton(l.finish);
    await page.waitNoDialog();
    await page.waitFor(n => window.Silinx.project?.name === n, [name], { what: 'the project' });
    await page.waitFor((n, made) => [...document.querySelectorAll('#console-log .ln')].some(x => x.textContent.startsWith(`${n}: ${made}`)), [name, l.made], { what: 'the console\'s line' });
    return { summary: s, pj: await page.eval(() => ({ board: window.Silinx.project.board ?? null, part: window.Silinx.project.device.part, preferredLanguage: window.Silinx.project.preferredLanguage ?? null, vhdlStandard: window.Silinx.project.vhdlStandard ?? null })) };
  } };
}

// the board and the language chosen first, then the example; then the example first; each kept (`l`: the interface's language)
async function keepsChoice(page, l, suffix) {
  const gates = await newProject(page, l, `GatesV${suffix}`, [['board', 'nexys2'], ['language', 'verilog'], ['example', 'gates-fpga']]);
  assert.deepEqual(gates.shown, { board: 'nexys2', language: 'verilog' });
  const g = await gates.finish();
  // (the summary's lines in the interface's language, #9399)
  assert.ok(g.summary.includes(`\n  ${l.sumBoard}Digilent Nexys2\n`), g.summary);
  assert.ok(g.summary.endsWith(`\n  ${l.language} Verilog`), g.summary);
  assert.deepEqual(g.pj, { board: 'nexys2', part: 'xc3s500e', preferredLanguage: 'verilog', vhdlStandard: '2008' });
  const lines = await consoleLines(page);
  for (const line of l.gates(`GatesV${suffix}`)) assert.ok(lines.includes(line), `${line}\n${lines.join('\n')}`);
  // (the example first, then the board and the language)
  const traffic = await newProject(page, l, `TrafficN${suffix}`, [['example', 'traffic-fpga'], ['board', 'nexys2'], ['language', 'vhdl-93']]);
  assert.deepEqual(traffic.shown, { board: 'nexys2', language: 'vhdl-93' });
  const t = await traffic.finish();
  assert.ok(t.summary.endsWith(`\n  ${l.language} VHDL-93`), t.summary);
  assert.deepEqual(t.pj, { board: 'nexys2', part: 'xc3s500e', preferredLanguage: 'vhdl', vhdlStandard: null });
  assert.ok((await consoleLines(page)).includes(l.traffic(`TrafficN${suffix}`)));
  assert.deepEqual(await warnings(page), []);
}

uiTest('#7930 regression: Nexys2 and Verilog chosen, then the gates example (or the example first): both kept, in the page, the summary and the project; its schematic in Verilog, said; no warning', E, async (page) => {
  await keepsChoice(page, L.en, '');
});

uiTest('#7930 in Portuguese: the same, the fields\' labels, the summary and the console\'s lines translated', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await keepsChoice(page, L.pt, 'Pt');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});

uiTest('#7930 an example in its own language (clock, Verilog, chosen): nothing said of its language', E, async (page) => {
  const clock = await newProject(page, L.en, 'ClockOwn', [['board', 'basys2'], ['language', 'verilog'], ['example', 'clock-fpga']]);
  assert.deepEqual(clock.shown, { board: 'basys2', language: 'verilog' });
  await page.dialogButton(L.en.next);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
  await page.dialogButton(L.en.finish);
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'ClockOwn', [], { what: 'the project' });
  assert.equal(await page.eval(() => window.Silinx.project.preferredLanguage), 'verilog');
  assert.ok(!(await consoleLines(page)).some(x => x.startsWith('ClockOwn: made from the example')));
  assert.deepEqual(await warnings(page), []);
});

uiTest('#6416 New Project, an empty project: VHDL-93 preselected (core\'s DEFAULT_LANGUAGE), the summary saying it, the project VHDL-93; no warning', E, async (page) => {
  const { DEFAULT_LANGUAGE } = await import('../../core/preferred-language.js');
  assert.equal(DEFAULT_LANGUAGE, 'vhdl-93');
  const empty = await newProject(page, L.en, 'EmptyLang', [['example', 'empty']]);
  assert.equal(empty.shown.language, DEFAULT_LANGUAGE);
  await page.dialogButton(L.en.next);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
  assert.match(await summary(page), /Preferred Language: VHDL-93$/);
  await page.dialogButton(L.en.finish);
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'EmptyLang', [], { what: 'the project' });
  assert.deepEqual(await page.eval(() => ({ preferredLanguage: window.Silinx.project.preferredLanguage ?? null, vhdlStandard: window.Silinx.project.vhdlStandard ?? null })), { preferredLanguage: 'vhdl', vhdlStandard: null });
  assert.deepEqual(await warnings(page), []);
});
