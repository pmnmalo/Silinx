// UI: a project with no device's editors show their HDL as an FPGA project's (#7892, which retired #3891's rule, after
// #3780): the schematic's sheet (its Language, the HDL kept with it), its I/O markers (their HDL type), its palette (the
// HDL BLOCK, a module's language; no device primitives, a device's), the state diagram's description, the ASM chart's
// generics, the truth table's tick boxes; in Portuguese; no warnings. As an FPGA project's (test/ui/diagrams.test.js,
// test/ui/fsm-side.test.js…).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';
import { newDoc } from '../../core/schdoc.js';
import { newModel } from '../../core/asm.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const FSM = fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8');
const BOOL = fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/lamps.bool.json'), 'utf8');
const D = '.doc:not([hidden])';
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l));
// every text of the document in front: its text, its tips, its placeholders, its options (the hidden ones too)
const texts = (page) => page.eval((d) => {
  const el = document.querySelector(d);
  const out = [];
  const walk = (n) => {
    if (n.nodeType === 3) { const t = n.textContent.trim(); if (t) out.push(t); return; }
    if (n.nodeType !== 1 || n.tagName === 'svg' || n.tagName === 'SCRIPT') return;
    for (const a of ['title', 'placeholder', 'aria-label']) if (n.getAttribute(a)) out.push(n.getAttribute(a));
    for (const c of n.childNodes) walk(c);
  };
  walk(el);
  return out;
}, D);
const open = async (page, file, id) => {
  await page.eval((f) => window.SilinxApp.openFile(f), file);
  await page.waitFor((x) => window.Silinx.active?.id === x && document.querySelector('.doc:not([hidden])'), [id], { what: id });
};

uiTest('#7892 a project with no device\'s editors: their HDL fields, as an FPGA project\'s; no device primitive; Portuguese; no warnings', E, async (page) => {
  const sch = newDoc('board', 'vhdl');
  sch.ports.push({ id: 'P1', name: 'a', dir: 'in', width: 1, x: 100, y: 200, rot: 0 });
  sch.symbols.push({ id: 'S1', type: 'fdce', x: 400, y: 300, rot: 0, mirror: false, name: 'U1', params: { init: '0' } });
  const asm = newModel('seq', 'vhdl');
  asm.generics = [{ name: 'N', default: 4 }];
  await makeProject(env, { name: 'DrawnEd', start: 'circuit', top: 'traffic',
    files: { 'src/traffic.fsm.json': FSM, 'src/lamps.bool.json': BOOL, 'src/board.sch.json': JSON.stringify(sch), 'src/seq.asm.json': JSON.stringify(asm) } });
  await page.openProject('DrawnEd');
  await page.waitFor(() => document.documentElement.dataset.noDevice != null && window.Silinx.modules.some((m) => m.name === 'seq'), [], { what: 'the design project' });

  // the schematic: its sheet's properties with its Language and its HDL; the palette's HDL BLOCK, no Device Primitives
  await open(page, 'src/board.sch.json', 'sch:src/board.sch.json');
  await page.waitFor((d) => document.querySelector(`${d} .se-symrow`), [D], { what: 'the palette' });
  const sheet = await page.eval((d) => ({ fields: [...document.querySelectorAll(`${d} .se-props .se-field > label`)].map((l) => l.textContent), sections: [...document.querySelectorAll(`${d} .se-props summary`)].map((s) => s.textContent),
    cats: [...document.querySelectorAll(`${d} .se-cat option`)].map((o) => o.textContent) }), D);
  assert.deepEqual(sheet.fields, ['Module name', 'Language', 'Description', 'Sheet size', 'Context clause', 'Generics', 'Declarations', 'Architecture name']);
  assert.deepEqual(sheet.cats, ['<--All Symbols-->', 'Logic', 'Buffers', 'Arithmetic', 'Flip-Flops', 'Mux', 'Decoders/Encoders', 'Bus', 'General', 'Project modules']);   // (no Device Primitives)
  await page.fill(`${D} .se-search`, 'HDL');
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .se-symrow`)].filter((r) => r.getClientRects().length).map((r) => r.textContent), D), ['HDL BLOCK', 'lamps', 'seq', 'traffic']);   // (its HDL BLOCK; the modules by their language)
  await page.fill(`${D} .se-search`, 'traffic');
  await page.click(`${D} .se-symrow`, { text: 'traffic' });
  assert.equal(await page.eval((d) => document.querySelector(`${d} .se-sum`).textContent, D), '6 ports · VHDL · src/traffic.fsm.json');   // (its drawing: a module of the bench has no HDL file, #8219)
  // an I/O marker's properties: its HDL type
  await page.key('Escape');   // (the palette's symbol no longer being placed)
  await page.click(`${D} g.port[data-id="P1"] .iomark`);
  const fields = () => page.eval((d) => [...document.querySelectorAll(`${d} .se-props .se-field > label`)].map((l) => l.textContent), D);
  await page.waitFor((d) => [...document.querySelectorAll(`${d} .se-props .se-ptitle`)].some((t) => t.textContent === 'I/O Marker'), [D], { what: 'the marker\'s properties' });
  assert.deepEqual(await fields(page), ['Name', 'Direction', 'Width', 'HDL type']);

  // the truth table's tick boxes: the output's HDL logic
  await open(page, 'src/lamps.bool.json', 'tt:src/lamps.bool.json');
  await page.waitFor((d) => document.querySelector(`${d} .tt-hdl`), [D], { what: 'the truth table\'s results' });
  const ticks = await page.eval((d) => [...new Set([...document.querySelectorAll(`${d} .tt-hdl`)].map((e) => e.title))], D);
  assert.deepEqual(ticks, ['The HDL logic of this output: its module and its schematic in this form']);
  // the ASM chart's generics: their table, the chart's own in it (its paragraph is in the guide, #10766)
  await open(page, 'src/seq.asm.json', 'asm:src/seq.asm.json');
  const en = await texts(page);
  assert.deepEqual(['Generics', 'Add an integer generic / parameter'].filter((t) => !en.includes(t)), []);
  assert.equal(await page.eval((d) => document.querySelector(`${d} [aria-label="Default of N"]`)?.value, D), '4');

  // in Portuguese
  await page.eval(() => Promise.all(window.Silinx.docs.filter((d) => d.id === 'asm:src/seq.asm.json').map((d) => window.SilinxApp.closeDoc(d))));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await open(page, 'src/seq.asm.json', 'asm:src/seq.asm.json');
    const pt = await texts(page);
    assert.deepEqual(['Genéricos', 'Adicionar um genérico / parâmetro inteiro'].filter((t) => !pt.includes(t)), []);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await warnings(page), []);
});
