// UI: a drawing's condition that does not parse, its Check's error in Portuguese with the parser's reason translated
// too (#5196: core/asm-expr.js's errors had no Portuguese: "transição start: guarda 'go &': unexpected end of
// expression"): a Petri net's guard, a state diagram's transition, an ASM chart's decision; the Errors tab's row, exact, and no
// warning; an ASM chart's own error and Check Schematic's lines and entries, in both languages (#11553). Both interfaces (SILINX_UI_INTERFACE).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newModel, validate } from '../../core/asm.js';
import { newFsm } from '../../core/fsm.js';
import { newPetri } from '../../core/petri.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const json = (m) => JSON.stringify(m, null, 2);
const tab = (page, id) => page.eval((i) => [...document.querySelectorAll(`#${i} .diag`)].map((r) => r.textContent), id);

// the drawing opened, its error listed (the only problem), then in Portuguese: its row (its file then the message)
async function inPortuguese(page, name, file, en, pt) {
  await page.openProject(name);
  await page.eval((f) => window.SilinxApp.openFile(f), file);
  await page.waitFor((m) => [...document.querySelectorAll('#console-errors .diag')].some((r) => r.textContent.endsWith(m)), [en], { what: 'the error in English' });
  assert.deepEqual(await tab(page, 'console-warnings'), []);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((m) => [...document.querySelectorAll('#console-errors .diag')].some((r) => r.textContent.endsWith(m)), [pt], { what: 'the error in Portuguese' });
    assert.deepEqual((await tab(page, 'console-errors')).map((r) => r.split(`"${file}": `)[1]), [pt]);
    assert.deepEqual(await tab(page, 'console-warnings'), []);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
}

uiTest('#5196 a Petri net\'s guard that does not parse: its error in Portuguese, the reason too', E, async (page) => {
  const m = newPetri('ctl');
  m.transitions[0].guard = 'go &';
  await makeProject(env, { name: 'ExprPtPn', top: '', files: { 'xc3s250e/src/ctl.pn.json': json(m) } });
  await inPortuguese(page, 'ExprPtPn', 'xc3s250e/src/ctl.pn.json', "transition start: guard 'go &': unexpected end of expression",
    "transição start: guarda 'go &': fim inesperado da expressão");
});

uiTest('#5196 a state diagram\'s condition that does not parse: its error in Portuguese, the reason and its column too', E, async (page) => {
  const m = newFsm('ctl');
  m.transitions[0].cond = 'x &';
  await makeProject(env, { name: 'ExprPtFsm', top: '', files: { 'xc3s250e/src/ctl.fsm.json': json(m) } });
  await inPortuguese(page, 'ExprPtFsm', 'xc3s250e/src/ctl.fsm.json', "Transition S0 → S1: the condition 'x &' is not valid (column 4: unexpected end of expression)",
    "Transição S0 → S1: a condição 'x &' não é válida (coluna 4: fim inesperado da expressão)");
});

uiTest('#5196 an ASM chart\'s decision that does not parse: its error in Portuguese, the reason too', E, async (page) => {
  const m = newModel('ctl', 'vhdl');
  m.nodes.find((n) => n.id === 'd1').cond = 'start &';
  await makeProject(env, { name: 'ExprPtAsm', top: '', files: { 'xc3s250e/src/ctl.asm.json': json(m) } });
  await inPortuguese(page, 'ExprPtAsm', 'xc3s250e/src/ctl.asm.json', "Decision 'start &': unexpected end of expression",
    "Decisão 'start &': fim inesperado da expressão");
});

uiTest('#11553 an ASM chart\'s own error, not its parser\'s, in Portuguese: a decision without its 0 branch', E, async (page) => {
  const m = newModel('ctl', 'vhdl');
  m.edges = m.edges.filter((e) => !(e.from === 'd1' && e.port === 'false'));
  const errors = validate(m);
  assert.deepEqual(errors.map((d) => `${d.severity}: ${d.message}`), ["error: Decision 'start' has no 0 (false) branch"]);
  await makeProject(env, { name: 'ChkPtAsm', top: '', files: { 'xc3s250e/src/ctl.asm.json': json(m) } });
  await inPortuguese(page, 'ChkPtAsm', 'xc3s250e/src/ctl.asm.json', errors[0].message, "A decisão 'start' não tem ramo 0 (falso)");
});

uiTest('#11553 Check Schematic in Portuguese: its lines in the console and its Warnings tab, drawn again when the language changes', E, async (page) => {
  const doc = { name: 'loose', lang: 'vhdl', symbols: [{ id: 's1', type: 'inv', name: 'U1', x: 200, y: 200, params: {} }], ports: [{ id: 'p1', name: 'a', dir: 'in', width: 1, x: 40, y: 40 }], wires: [], labels: [] };
  const EN = ['input pin I of U1 (inv) is not connected', "I/O marker 'a' is not connected", 'U1: input I unconnected, tied to 0'];
  const PT = ['o pino de entrada I de U1 (inv) não está ligado', "o marcador de E/S 'a' não está ligado", 'U1: a entrada I não está ligada, fica a 0'];
  await makeProject(env, { name: 'ChkPtSch', top: '', files: { 'xc3s250e/src/loose.sch.json': json(doc) } });
  await page.openProject('ChkPtSch');
  await page.showMessages();
  await page.eval(() => window.SilinxApp.openSch('xc3s250e/src/loose.sch.json'));
  const CHECK = '.doc:not([hidden]) .se-btn[data-act=check]';
  await page.waitFor((s) => document.querySelector(s), [CHECK], { what: 'the schematic' });
  await page.click(CHECK);
  await page.waitFor(() => /completed successfully with 3 warning\(s\)/.test(window.__console()), [], { what: 'Check Schematic' });
  const lines = () => page.eval(() => [...document.querySelectorAll('#console-log .ln.mc-draw')].map((l) => l.firstChild.nodeValue).sort());
  const same = async (list) => {
    await page.waitFor((l) => { const r = [...document.querySelectorAll('#console-warnings .diag')].map((x) => x.textContent); return r.length === l.length && l.every((m) => r.some((x) => x.endsWith(m))); }, [list], { what: `the Warnings tab: ${list[0]}…` });
    assert.deepEqual(await lines(), list.map((m) => `WARNING: ${m}`).sort());
    assert.deepEqual(await tab(page, 'console-errors'), []);
  };
  await same(EN);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await same(PT);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await same(EN);
});
