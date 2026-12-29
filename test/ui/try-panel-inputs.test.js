// UI (#8214): the inputs changed in Try it's panel too, one control in every editor (web/js/sim-panel.js): a bit's
// button "name = 1" (green while 1) toggling it as its switch, its marker or its pin on the drawing does, and the drawing
// showing it; a bus's field (hex, binary or decimal typed, ↑ / ↓, a value that is none refused, red); a push button
// pressed while it is held; a clock source's level shown, disabled. In the schematic, the circuit, the part, the state
// diagram, the ASM chart and the Petri net; in Portuguese too. No message in the console.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newFsm } from '../../core/fsm.js';
import { newModel } from '../../core/asm.js';
import { newPetri } from '../../core/petri.js';
import { newDoc } from '../../core/schdoc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const DOC = '.doc:not([hidden])';
const MAJ3 = fs.readFileSync(new URL('../fixtures/parts/maj3.silinx-part.json', import.meta.url), 'utf8');
// a schematic: a → y, d(3:0) → q(3:0)
function schematic() {
  const doc = newDoc('s', 'vhdl');
  doc.ports.push({ id: 'P1', name: 'a', dir: 'in', width: 1, x: 100, y: 100 }, { id: 'P2', name: 'y', dir: 'out', width: 1, x: 300, y: 100 },
    { id: 'P3', name: 'd', dir: 'in', width: 4, x: 100, y: 200 }, { id: 'P4', name: 'q', dir: 'out', width: 4, x: 300, y: 200 });
  doc.wires.push({ id: 'W1', points: [{ x: 100, y: 100 }, { x: 300, y: 100 }] }, { id: 'W2', points: [{ x: 100, y: 200 }, { x: 300, y: 200 }] });
  return doc;
}
// a circuit: a logic switch, a push button and a clock source
const CIRC = { version: 1, name: 'k', parts: [{ id: 'P1', type: 'supply', x: -6, y: -8 }, { id: 'S1', type: 'logic-switch', label: 'sw', x: 0, y: 0 },
  { id: 'B1', type: 'button', label: 'go', x: 0, y: 6 }, { id: 'K1', type: 'clock', label: 'ck', x: 0, y: 12, hz: 1 }], wires: [] };
const FILES = { 'xc3s250e/src/s.sch.json': JSON.stringify(schematic()), 'src/k.circ.json': JSON.stringify(CIRC), 'parts/maj3.silinx-part.json': MAJ3,
  'xc3s250e/src/m.fsm.json': JSON.stringify(newFsm('m')), 'xc3s250e/src/c.asm.json': JSON.stringify(newModel('c')), 'xc3s250e/src/n.pn.json': JSON.stringify(newPetri('n')) };

/** The panel's inputs: each bit's [its text, on, disabled], each bus's [its value, refused]. */
const inputs = (page, panel) => page.eval((p) => {
  const el = document.querySelector(p);
  return Object.fromEntries([...el.querySelectorAll('.fsm-sim-inputs [data-input]')].map((c) => [c.dataset.input,
    c.tagName === 'BUTTON' ? [c.textContent, c.classList.contains('on'), c.disabled] : [c.value, c.classList.contains('bad')]]));
}, panel);
const titles = (page, panel) => page.eval((p) => [...document.querySelectorAll(`${p} .fsm-sim-inputs [data-input]`)].map((c) => c.title), panel);
const text = (page, sel) => page.eval((s) => document.querySelector(s)?.textContent, sel);
/** A bus's field: `value` typed, then `key` (Enter, ArrowUp…). */
const type = (page, sel, value, key = 'Enter') => page.eval((s, v, k) => {
  const e = document.querySelector(s);
  e.focus(); e.value = v;
  e.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  e.blur();
}, sel, value, key);
// (q's value as the buses' format shows it at first, Binary (Unsigned): its bits and its value)
const q4 = (n) => `q=${n.toString(2).padStart(4, '0')} = ${n}`;
const messages = (page) => page.eval(() => ['#console-errors', '#console-warnings'].map((s) => [...document.querySelectorAll(`${s} .diag`)].map((r) => r.textContent)));
const open = async (page, file, ready) => {
  await page.eval((f) => window.SilinxApp.openFile(f), file);
  await page.waitFor((doc, r) => !!document.querySelector(`${doc} ${r}`), [DOC, ready], { what: file });
};
const pt = (page, on) => page.eval(async (l) => (await import('/js/i18n.js')).setLanguage(l), on ? 'pt' : 'en');

uiTest('#8214 the schematic\'s inputs changed in Try it\'s panel: a bit as its marker, a bus typed; Portuguese', E, async (page) => {
  await page.setViewport(1600, 900);
  await makeProject(env, { name: 'TryIns', top: '', files: FILES });
  await page.openProject('TryIns');
  const before0 = await messages(page);
  for (const lang of [false, true]) {
    await pt(page, lang);
    await open(page, 'xc3s250e/src/s.sch.json', '.sch-editor .se-btn[data-act=sim]');
    const P = `${DOC} .sch-editor .se-simbar`;
    await page.click(`${DOC} .sch-editor .se-btn[data-act=sim]`);
    await page.waitFor((p) => !document.querySelector(p).hidden && !!document.querySelector(`${p} .fsm-bit[data-input=a]`), [P], { what: 'Try it' });
    // (the inputs' values of the last Try it kept, #2106: d 8 the second time)
    assert.deepEqual(await inputs(page, P), { a: ['a = 0', false, false], d: [lang ? '8' : '0', false] });
    assert.deepEqual(await titles(page, P), lang ? ['Clique para trocar a entrada', '4 bits: hex 0x1F, binário 0b101 ou decimal; ↑ / ↓ somam / subtraem 1']
      : ['Click to toggle the input', '4 bits: hex 0x1F, binary 0b101 or decimal; ↑ / ↓ add / subtract 1']);
    // a: toggled in the panel, its marker on the drawing switched too, y follows; its marker clicked: the panel's off again
    await page.click(`${P} .fsm-bit[data-input=a]`);
    await page.waitFor((p, o) => document.querySelector(`${p} .lv-outs`).textContent === o, [P, `y=1  ${q4(lang ? 8 : 0)}`], { what: 'y = 1' });
    assert.deepEqual((await inputs(page, P)).a, ['a = 1', true, false]);
    assert.equal(await page.eval((doc) => document.querySelector(`${doc} .sch-editor [data-lv=toggle][data-port=P1]`).classList.contains('lv-1'), DOC), true, 'its marker on');
    await page.click(`${DOC} .sch-editor [data-lv=toggle][data-port=P1]`);
    await page.waitFor((p) => document.querySelector(`${p} .fsm-bit[data-input=a]`).textContent === 'a = 0', [P], { what: 'the marker clicked: a = 0' });
    assert.equal(await text(page, `${P} .lv-outs`), `y=0  ${q4(lang ? 8 : 0)}`);
    // d: hex, binary, decimal typed; ↑; a value that is none (17 on 4 bits, a letter): red, d as it was
    const D = `${P} .fsm-bus[data-input=d]`;
    for (const [v, q] of [['0xA', 10], ['0b11', 3], ['7', 7]]) {
      await type(page, D, v);
      assert.equal(await text(page, `${P} .lv-outs`), `y=0  ${q4(q)}`, v);
      assert.deepEqual((await inputs(page, P)).d, [String(q), false]);
    }
    await type(page, D, '', 'ArrowUp');
    assert.equal(await text(page, `${P} .lv-outs`), `y=0  ${q4(8)}`);
    for (const bad of ['17', 'zz']) {
      await type(page, D, bad);
      assert.equal(await page.eval((s) => document.querySelector(s).classList.contains('bad'), D), true, `${bad}: red`);
      assert.equal(await text(page, `${P} .lv-outs`), `y=0  ${q4(8)}`, `${bad}: refused`);
    }
    await page.click(`${P} .try-close`);
    await page.waitFor((p) => document.querySelector(p).hidden, [P], { what: 'ended' });
  }
  await pt(page, false);
  assert.deepEqual(await messages(page), before0);
}, { timeout: 120000 });

uiTest('#8214 the circuit\'s and the part\'s inputs changed in Try it\'s panel: a switch as on the drawing, a push button held, the clock source on a row of its own (#11163); Portuguese', E, async (page) => {
  await page.setViewport(1600, 900);
  await makeProject(env, { name: 'TryInsC', top: '', files: FILES });
  await page.openProject('TryInsC');
  const before0 = await messages(page);
  for (const lang of [false, true]) {
    await pt(page, lang);
    // the circuit
    await open(page, 'src/k.circ.json', '.circuit-editor .circ-canvas [data-id=S1]');
    const C = `${DOC} .circuit-editor`, P = `${C} .circ-simbar`;
    await page.click(`${C} .circ-sim-btn`);
    await page.waitFor((p) => !document.querySelector(p).hidden && !!document.querySelector(`${p} .fsm-bit[data-input=sw]`), [P], { what: 'the circuit\'s Try it' });
    const ins = await inputs(page, P);
    assert.deepEqual(ins, { sw: ['sw = 0', false, false], go: ['go = 0', false, false] });
    assert.deepEqual(await page.eval((p) => { const r = document.querySelector(`${p} .circ-try-clocks`).parentElement; return [r.getClientRects().length > 0, r.querySelector('b').textContent, r.querySelector('.circ-try-clocks').textContent]; }, P), [true, lang ? 'Relógios:' : 'Clocks:', 'ck 1 Hz']);
    assert.deepEqual(await titles(page, P), lang ? ['Clique para trocar a entrada', 'Carregue e mantenha para carregar no botão']
      : ['Click to toggle the input', 'Press and hold to press the button']);
    await page.click(`${P} .fsm-bit[data-input=sw]`);
    await page.waitFor((c) => !!document.querySelector(`${c} .circ-canvas [data-id=S1] .circ-sw-knob.on`), [C], { what: 'its switch on, on the drawing' });
    assert.deepEqual((await inputs(page, P)).sw, ['sw = 1', true, false]);
    await page.click(`${C} .circ-canvas [data-id=S1] .circ-sw-knob`);
    await page.waitFor((p) => document.querySelector(`${p} .fsm-bit[data-input=sw]`).textContent === 'sw = 0', [P], { what: 'the switch clicked: sw = 0' });
    // the push button: pressed while it is held
    const { x, y } = await page.point(`${P} .fsm-bit[data-input=go]`);
    await page.mouse('mouseMoved', x, y);
    await page.mouse('mousePressed', x, y);
    await page.waitFor((c) => !!document.querySelector(`${c} .circ-canvas [data-id=B1] .circ-btn-cap.down`), [C], { what: 'held: pressed on the drawing' });
    assert.deepEqual((await inputs(page, P)).go, ['go = 1', true, false]);
    await page.mouse('mouseReleased', x, y);
    await page.waitFor((c) => !document.querySelector(`${c} .circ-canvas [data-id=B1] .circ-btn-cap.down`), [C], { what: 'released' });
    assert.deepEqual((await inputs(page, P)).go, ['go = 0', false, false]);
    await page.click(`${C} .circ-stop`);
    await page.waitFor((c) => !document.querySelector(c).classList.contains('circ-simulating'), [C], { what: 'ended' });
    // the part: its input A toggled in the panel, its pin too; its pin clicked, the panel's too
    await open(page, 'parts/maj3.silinx-part.json', '.part-editor .part-try');
    const R = `${DOC} .part-editor`, Q = `${R} .part-try-panel`;
    await page.click(`${R} .part-try`);
    await page.waitFor((q) => !document.querySelector(q).hidden && !!document.querySelector(`${q} .fsm-bit[data-input=A]`), [Q], { what: 'the part\'s Try it' });
    assert.deepEqual(Object.keys(await inputs(page, Q)), ['A', 'B', 'C']);
    await page.click(`${Q} .fsm-bit[data-input=A]`);
    await page.click(`${Q} .fsm-bit[data-input=B]`);
    await page.waitFor((q) => document.querySelector(`${q} .part-try-outs`).textContent === 'Y=1', [Q], { what: 'Y = 1' });
    assert.equal(await page.eval((r) => document.querySelector(`${r} [data-pin="1"]`).classList.contains('lv-1'), R), true, 'pin A on');
    await page.click(`${R} [data-pin="1"]`);
    await page.waitFor((q) => document.querySelector(`${q} .fsm-bit[data-input=A]`).textContent === 'A = 0', [Q], { what: 'pin A clicked: A = 0' });
    assert.equal(await text(page, `${Q} .part-try-outs`), 'Y=0');
    await page.click(`${Q} .try-close`);
    await page.waitFor((q) => document.querySelector(q).hidden, [Q], { what: 'ended' });
  }
  await pt(page, false);
  // (its parts joined to nothing: Check's warnings at each Try it, nothing else)
  const [errs, warns] = await messages(page);
  assert.deepEqual(errs, before0[0]);
  const news = warns.slice(before0[1].length);
  assert.ok(news.length && news.every((w) => /: (P1|S1|B1|K1) \(.+\) (joins nothing|não liga a nada)$/.test(w)), JSON.stringify(news));
  assert.deepEqual([...new Set(news.map((w) => w.match(/: (\w+) \(/)[1]))].sort(), ['B1', 'K1', 'P1', 'S1']);
}, { timeout: 120000 });

uiTest('#8214 the state diagram\'s, the ASM chart\'s and the Petri net\'s inputs: the same control in Try it\'s panel; Portuguese', E, async (page) => {
  await page.setViewport(1600, 900);
  await makeProject(env, { name: 'TryInsD', top: '', files: FILES });
  await page.openProject('TryInsD');
  const before0 = await messages(page);
  const EDS = [['xc3s250e/src/m.fsm.json', '.fsm-editor', '.fsm-panel', 'x'], ['xc3s250e/src/c.asm.json', '.asm-editor:has(.asm-simpanel)', '.asm-simpanel', 'start'],
    ['xc3s250e/src/n.pn.json', '.petri-editor', '.pn-panel', 'go']];
  for (const lang of [false, true]) {
    await pt(page, lang);
    for (const [file, root, panel, name] of EDS) {
      await open(page, file, `${root} .asm-toolbar .try-btn`);
      const P = `${DOC} ${root} ${panel}`;
      await page.click(`${DOC} ${root} .asm-toolbar .try-btn`);
      await page.waitFor((p, n) => !document.querySelector(p).hidden && !!document.querySelector(`${p} .fsm-bit[data-input=${n}]`), [P, name], { what: `${file}: Try it` });
      assert.deepEqual((await inputs(page, P))[name], [`${name} = 0`, false, false], file);
      await page.click(`${P} .fsm-bit[data-input=${name}]`);
      await page.waitFor((p, n) => document.querySelector(`${p} .fsm-bit[data-input=${n}]`).textContent === `${n} = 1`, [P, name], { what: `${file}: on` });
      assert.equal((await titles(page, P))[0], lang ? 'Clique para trocar a entrada' : 'Click to toggle the input');
      await page.click(`${P} .fsm-bit[data-input=${name}]`);
      await page.click(`${P} .try-close`);
    }
  }
  await pt(page, false);
  assert.deepEqual(await messages(page), before0);
}, { timeout: 120000 });

uiTest('#11648 the circuit\'s Try it: a circuit with no clock source has no Clocks row drawn, one with a clock source has it; Portuguese', E, async (page) => {
  await page.setViewport(1600, 900);
  const none = { ...CIRC, name: 'n', parts: CIRC.parts.filter((p) => p.type !== 'clock') };
  await makeProject(env, { name: 'TryNoClock', top: '', files: { 'src/n.circ.json': JSON.stringify(none), 'src/k.circ.json': FILES['src/k.circ.json'] } });
  await page.openProject('TryNoClock');
  const before0 = await messages(page);
  const C = `${DOC} .circuit-editor`, P = `${C} .circ-simbar`;
  // (each row drawn, by its heading, not by its attribute)
  const rows = () => page.eval((p) => [...document.querySelectorAll(`${p} .try-row`)].filter((r) => r.getClientRects().length).map((r) => r.querySelector('b').textContent), P);
  for (const lang of [false, true]) {
    await pt(page, lang);
    for (const [file, clocks] of [['src/n.circ.json', []], ['src/k.circ.json', [lang ? 'Relógios:' : 'Clocks:']], ['src/n.circ.json', []]]) {
      await open(page, file, '.circuit-editor .circ-canvas [data-id=S1]');
      await page.click(`${C} .circ-sim-btn`);
      await page.waitFor((p) => !document.querySelector(p).hidden && !!document.querySelector(`${p} .fsm-bit[data-input=sw]`), [P], { what: `${file}: Try it` });
      assert.deepEqual(await rows(), [...clocks, ...(lang ? ['Entradas:', 'Sem saídas'] : ['Inputs:', 'No outputs'])], file);
      await page.click(`${P} .try-close`);
      await page.waitFor((p) => document.querySelector(p).hidden, [P], { what: 'ended' });
    }
  }
  await pt(page, false);
  // (its parts wired to nothing, said once each, and nothing else)
  const alone = (f, ...parts) => parts.map((x) => `WARNING:Circuit - "src/${f}.circ.json": ${x} joins nothing`);
  const PARTS = ['P1 (Power supply (+5 V, GND))', 'S1 (Logic switch)', 'B1 (Push button (momentary, normally open))'];
  assert.deepEqual(before0, [[], []]);
  assert.deepEqual(await messages(page), [[], [...alone('n', ...PARTS), ...alone('k', ...PARTS, 'K1 (Clock source)')]]);
}, { timeout: 120000 });
