// UI (#8138): Try it's panel the same in every editor that has one: the schematic, the circuit, the state diagram (FSM),
// the ASM chart, the Petri net, the part, the Boolean algebra and a processor's program. Started: the panel at the bottom of the editor, its
// bar a green dot and "Try it", its buttons, ⇆ and ✕ last; every side panel collapsed, one of no use disabled (inert,
// dimmed), one of use expanded again by a click; the view (its pan and its zoom, the code's scroll) as it was.
// Ended: each side panel as it was before, expanded or collapsed. ⇆ moves the panel to the left for that Try it; the next
// one starts at the bottom again. Only Try it's panel green, never a side panel (#8213). In Portuguese too. No message in
// the console.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newFsm } from '../../core/fsm.js';
import { newModel } from '../../core/asm.js';
import { newPetri } from '../../core/petri.js';
import { newDoc } from '../../core/schdoc.js';
import { newCircuit } from '../../core/circuit.js';
import { newTable } from '../../core/logic.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const DOC = '.doc:not([hidden])';
const MAJ3 = fs.readFileSync(new URL('../fixtures/parts/maj3.silinx-part.json', import.meta.url), 'utf8');
function schematic() {
  const doc = newDoc('s', 'vhdl');
  doc.ports.push({ id: 'P1', name: 'a', dir: 'in', width: 1, x: 100, y: 100 }, { id: 'P2', name: 'y', dir: 'out', width: 1, x: 300, y: 100 });
  doc.wires.push({ id: 'W1', points: [{ x: 100, y: 100 }, { x: 300, y: 100 }] });
  return doc;
}
// each editor: its file, its root, how Try it starts (`start`: its toolbar's button, `on`: the root's class while it runs, or
// its panel shown), its panel, its view's element (its transform: the pan and the zoom), its side panels [selector, the
// root's class folded, of use while trying it]
const EDITORS = [
  { kind: 'sch', file: 'xc3s250e/src/s.sch.json', text: JSON.stringify(schematic()), root: '.sch-editor', start: '.se-btn[data-act=sim]', on: 'sim-mode',
    panel: '.se-simbar', view: '.se-vp', sides: [['.se-left', 'sym-folded', false], ['.se-right', 'props-folded', true]], body: ['Inputs:', 'Outputs:', 'Time:'] },
  { kind: 'circ', file: 'src/b.circ.json', text: JSON.stringify(newCircuit('b')), root: '.circuit-editor', start: '.circ-sim-btn', on: 'circ-simulating',
    panel: '.circ-simbar', view: '.circ-world', sides: [['.circ-parts-side', 'parts-folded', false], [':scope > .asm-body > .asm-side', 'props-folded', true]], body: ['No inputs', 'No outputs'] },   // (an empty circuit, #8280)
  { kind: 'fsm', file: 'xc3s250e/src/m.fsm.json', text: JSON.stringify(newFsm('m')), root: '.fsm-editor', start: '.asm-toolbar .try-btn',
    panel: '.fsm-panel', view: '.fsm-vp', sides: [['.asm-side', 'props-folded', false]] },
  { kind: 'asm', file: 'xc3s250e/src/c.asm.json', text: JSON.stringify(newModel('c')), root: '.asm-editor:has(.asm-simpanel)', start: '.asm-toolbar .try-btn',
    panel: '.asm-simpanel', view: '.asm-vp', sides: [['.asm-side', 'props-folded', true]] },
  { kind: 'petri', file: 'xc3s250e/src/n.pn.json', text: JSON.stringify(newPetri('n')), root: '.petri-editor', start: '.asm-toolbar .try-btn',
    panel: '.pn-panel', view: '.pn-world', sides: [['.asm-side', 'props-folded', true]], body: ['Inputs:', 'Outputs:', 'Marking:'] },
  { kind: 'part', file: 'parts/maj3.silinx-part.json', text: MAJ3, root: '.part-editor', start: '.part-try', on: 'part-trying',
    panel: '.part-try-panel', view: '.part-canvas > g', sides: [['.asm-side', 'props-folded', false]], body: ['Inputs:', 'Outputs:'] },
  { kind: 'tt', file: 'xc3s250e/src/t.bool.json', text: JSON.stringify(newTable('t')), root: '.tt-editor', start: '.tt-try',   // (no side panel, #9243)
    panel: '.tt-try-panel', view: '.tt-body', sides: [], body: ['Inputs:', 'Outputs:'] },
];

/** What the editor shows: its panel (shown, at the bottom or on the left of its host, its bar), its view, its side panels. */
const look = (page, ed) => page.eval((doc, e) => {
  const root = document.querySelector(`${doc} ${e.root}`), panel = root.querySelector(e.panel), host = panel.parentElement;
  const pr = panel.getBoundingClientRect(), hr = host.getBoundingClientRect(), bar = panel.querySelector(':scope > .try-bar');
  const kids = [...bar.children].filter((c) => !c.hidden);
  const side = ([s, cls]) => { const el = root.querySelector(s); return { folded: root.classList.contains(cls), off: !!el.inert && el.classList.contains('try-off') }; };
  return {
    shown: !panel.hidden && pr.height > 0,
    place: host.classList.contains('dock-left') ? 'left'
      : Math.abs(pr.bottom - hr.bottom) < 2 && Math.abs(pr.width - hr.width) < 2 && pr.top > hr.top + 20 ? 'bottom' : `elsewhere ${JSON.stringify([pr, hr])}`,
    bar: { first: kids[0]?.textContent, dot: getComputedStyle(kids[0], '::before').borderRadius === '50%', title: kids[0]?.classList.contains('try-title'),
      last: kids.slice(-2).map((c) => (c.classList.contains('dock-btn') ? '⇆' : c.classList.contains('try-close') ? '✕' : c.className)),
      tips: kids.slice(-2).map((c) => c.title), green: getComputedStyle(bar).backgroundImage },
    body: [...panel.querySelectorAll(':scope > .try-body .try-row > b, :scope > .try-body .pn-sim-row > b')].map((b) => b.textContent.trim()),
    view: root.querySelector(e.view)?.getAttribute('transform') ?? null,
    sides: e.sides.map(side),
  };
}, DOC, ed);
const running = (page, ed) => page.eval((doc, e) => { const r = document.querySelector(`${doc} ${e.root}`); return e.on ? r.classList.contains(e.on) : !r.querySelector(e.panel).hidden; }, DOC, ed);
async function start(page, ed) {
  await page.click(`${DOC} ${ed.root} ${ed.start}`);
  await page.waitFor((doc, e) => { const r = document.querySelector(`${doc} ${e.root}`); return (e.on ? r.classList.contains(e.on) : true) && !r.querySelector(e.panel).hidden; }, [DOC, ed], { what: `${ed.kind}: Try it started` });
}
async function stop(page, ed) {
  await page.click(`${DOC} ${ed.root} ${ed.panel} .try-close`);
  await page.waitFor((doc, e) => document.querySelector(`${doc} ${e.root} ${e.panel}`).hidden, [DOC, ed], { what: `${ed.kind}: Try it ended` });
  assert.equal(await running(page, ed), false, `${ed.kind}: ended`);
}
/** A click on the side panel's strip (folded: one of use expanded by it). */
const clickSide = (page, ed, i) => page.eval((doc, e, k) => {
  const el = document.querySelector(`${doc} ${e.root}`).querySelector(e.sides[k][0]);
  const r = el.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  at?.click();
  return !!at && el.contains(at);
}, DOC, ed, i);
const foldAll = (page, ed) => page.eval((doc, e) => {
  const root = document.querySelector(`${doc} ${e.root}`);
  for (const [s, cls] of e.sides) if (!root.classList.contains(cls)) root.querySelector(s).querySelector('.asm-cap .asm-fold, .se-cap .se-fold').click();
  return e.sides.map(([, cls]) => root.classList.contains(cls));
}, DOC, ed);
/** The side panels' elements green while Try it runs (#8213): Try it's body's class, or its colour, on one or within it. */
const greenSides = (page, ed) => page.eval((doc, e) => {
  const root = document.querySelector(`${doc} ${e.root}`), green = getComputedStyle(root.querySelector(`${e.panel} > .try-body`)).backgroundColor;
  return e.sides.flatMap(([s]) => { const el = root.querySelector(s); return [el, ...el.querySelectorAll('*')]; })
    .filter((x) => x.classList.contains('try-it-body') || getComputedStyle(x).backgroundColor === green).map((x) => x.className.baseVal ?? x.className);
}, DOC, ed);
const messages = (page) => page.eval(() => ['#console-errors', '#console-warnings'].map((s) => [...document.querySelectorAll(`${s} .diag`)].map((r) => r.textContent)));

uiTest('#8138 Try it\'s panel the same in the schematic, circuit, FSM, ASM, Petri net, part and Boolean algebra editors: at the bottom, ⇆ and ✕; the side panels collapsed and put back; the view kept; Portuguese', E, async (page) => {
  await page.setViewport(1600, 900);
  await makeProject(env, { name: 'TryPanel', top: '', files: Object.fromEntries(EDITORS.map((e) => [e.file, e.text])) });
  await page.openProject('TryPanel');
  const before0 = await messages(page);
  for (const ed of EDITORS) {
    await page.eval((f) => window.SilinxApp.openFile(f), ed.file);
    await page.waitFor((doc, e) => !!document.querySelector(`${doc} ${e.root} ${e.panel}`) && !!document.querySelector(`${doc} ${e.root}`).querySelector(e.view), [DOC, ed], { what: `the ${ed.kind} editor` });
    await new Promise((r) => setTimeout(r, 300));   // (its first fit done)
    // the side panels expanded: collapsed while it runs, the view kept, the panel at the bottom
    let l = await look(page, ed);
    assert.deepEqual(l.sides.map((s) => s.folded), ed.sides.map(() => false), `${ed.kind}: expanded at first`);
    const view = l.view;
    await start(page, ed);
    l = await look(page, ed);
    assert.equal(l.place, 'bottom', `${ed.kind}: at the bottom`);
    assert.deepEqual(l.bar.last, ['⇆', '✕'], `${ed.kind}: ⇆ and ✕ last`);
    assert.ok(l.bar.title && l.bar.first === 'Try it' && l.bar.dot, `${ed.kind}: its bar's green dot and Try it ${JSON.stringify(l.bar)}`);
    assert.equal(l.bar.green, 'linear-gradient(rgb(242, 251, 242), rgb(220, 239, 220))', `${ed.kind}: its bar green`);
    for (const b of ed.body ?? []) assert.ok(l.body.includes(b), `${ed.kind}: its body's ${b} ${JSON.stringify(l.body)}`);
    assert.equal(l.view, view, `${ed.kind}: the view kept`);
    // (no hint line in its body: the Petri net's transitions say what a click does, their tip)
    assert.equal(await page.eval((doc, e) => /click/i.test(document.querySelector(`${doc} ${e.root} ${e.panel} > .try-body`).textContent), DOC, ed), false, `${ed.kind}: no hint line`);
    if (ed.kind === 'petri') assert.equal(await page.eval((doc) => document.querySelector(`${doc} .pn-trans title`)?.textContent, DOC), 'Click an enabled transition (green: its guard is true) to fire it.');
    assert.deepEqual(l.sides, ed.sides.map(([, , useful]) => ({ folded: true, off: !useful })), `${ed.kind}: the side panels collapsed`);
    // one of use expanded by a click (one of no use is inert: no click reaches it)
    for (const [i, [, , useful]] of ed.sides.entries()) {
      if (!useful) continue;
      assert.ok(await clickSide(page, ed, i), `${ed.kind}: side ${i} clicked`);
      assert.equal((await look(page, ed)).sides[i].folded, false, `${ed.kind}: side ${i} expanded`);
    }
    assert.equal((await look(page, ed)).view, view, `${ed.kind}: the view kept as a panel expands`);
    // (#8213: only Try it's panel green; its side panels, the Properties expanded too, their own look)
    assert.deepEqual(await greenSides(page, ed), [], `${ed.kind}: no side panel green`);
    // ⇆: on the left, for this Try it
    await page.click(`${DOC} ${ed.root} ${ed.panel} .dock-btn`);
    assert.equal((await look(page, ed)).place, 'left', `${ed.kind}: ⇆ to the left`);
    await stop(page, ed);
    l = await look(page, ed);
    assert.deepEqual(l.sides.map((s) => s.folded), ed.sides.map(() => false), `${ed.kind}: expanded again`);
    assert.ok(l.sides.every((s) => !s.off), `${ed.kind}: enabled again`);
    // the side panels collapsed: collapsed after it, a panel of use expanded while it ran too; the next Try it at the bottom
    assert.deepEqual(await foldAll(page, ed), ed.sides.map(() => true), `${ed.kind}: collapsed by hand`);
    const view2 = (await look(page, ed)).view;
    await start(page, ed);
    l = await look(page, ed);
    assert.equal(l.place, 'bottom', `${ed.kind}: the next Try it at the bottom`);
    assert.equal(l.view, view2, `${ed.kind}: the view kept again`);
    for (const [i, [, , useful]] of ed.sides.entries()) if (useful) await clickSide(page, ed, i);
    await stop(page, ed);
    assert.deepEqual((await look(page, ed)).sides.map((s) => s.folded), ed.sides.map(() => true), `${ed.kind}: collapsed again`);
    // (expanded again for the next run of the test: remembered per editor)
    for (const [i] of ed.sides.entries()) await clickSide(page, ed, i);
    // in Portuguese
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await start(page, ed);
    l = await look(page, ed);
    assert.equal(l.bar.first, 'Experimentar', `${ed.kind}: Portuguese`);
    assert.equal(l.bar.tips[0], 'Mover o painel para a esquerda do desenho', `${ed.kind}: ⇆'s tip`);
    assert.match(l.bar.tips[1], /^Parar de experimentar/, `${ed.kind}: ✕'s tip`);
    if (ed.kind === 'petri') assert.match(await page.eval((doc) => document.querySelector(`${doc} .pn-trans title`)?.textContent, DOC), /^Clique numa transição habilitada/);
    for (const b of ed.body ?? []) assert.ok(l.body.includes({ 'Inputs:': 'Entradas:', 'Outputs:': 'Saídas:', 'Time:': 'Tempo:', 'Marking:': 'Marcação:', 'No inputs': 'Sem entradas', 'No outputs': 'Sem saídas' }[b]), `${ed.kind}: ${b} in Portuguese ${JSON.stringify(l.body)}`);
    await stop(page, ed);
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await messages(page), before0);
}, { timeout: 180000 });

uiTest('#8138 a processor\'s program: Try it\'s panel below the code, ⇆ and ✕, the code\'s scroll kept, the next one at the bottom; Portuguese', E, async (page) => {
  await page.setViewport(1600, 900);
  await page.eval(async () => {
    await (await import('/js/processor-new.js')).createProcessorProject('UnoPanel', 'arduino-uno');
    await (await import('/js/app.js')).app.openFile('uno/blink.asm');
  });
  const P = `${DOC} .try-routine`;
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .try-routine-btn') && !!document.querySelector('.doc:not([hidden]) .cm-content'), [], { what: 'the program, its Try it' });
  const scroll = () => page.eval((doc) => document.querySelector(`${doc} .cm-scroller`).scrollTop, DOC);
  const look2 = () => page.eval((p) => {
    const panel = document.querySelector(p), host = panel?.parentElement;
    if (!panel) return null;
    const pr = panel.getBoundingClientRect(), hr = host.getBoundingClientRect(), kids = [...panel.querySelector(':scope > .try-bar').children].filter((c) => !c.hidden);
    return { place: host.classList.contains('dock-left') ? 'left' : Math.abs(pr.bottom - hr.bottom) < 2 && pr.top > hr.top + 20 ? 'bottom' : 'elsewhere',
      first: kids[0].textContent, last: kids.slice(-2).map((c) => (c.classList.contains('dock-btn') ? '⇆' : c.classList.contains('try-close') ? '✕' : c.className)), tip: kids.at(-2).title };
  }, P);
  await page.eval((doc) => { document.querySelector(`${doc} .cm-scroller`).scrollTop = 40; }, DOC);
  const s0 = await scroll();
  await page.click(`${DOC} .try-routine-btn`);
  await page.waitFor((p) => !!document.querySelector(`${p} .try-routine-pick option`), [P], { what: 'the panel' });
  assert.deepEqual(await look2(), { place: 'bottom', first: 'Try it', last: ['⇆', '✕'], tip: 'Move the panel to the left of the drawing' });
  assert.equal(await scroll(), s0, 'the code\'s scroll kept');
  await page.click(`${P} .dock-btn`);
  assert.equal((await look2()).place, 'left', '⇆ to the left');
  await page.click(`${P} .try-close`);
  assert.equal(await look2(), null, 'closed');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.click(`${DOC} .try-routine-btn`);
  await page.waitFor((p) => !!document.querySelector(`${p} .try-routine-pick option`), [P], { what: 'the panel again' });
  assert.deepEqual(await look2(), { place: 'bottom', first: 'Experimentar', last: ['⇆', '✕'], tip: 'Mover o painel para a esquerda do desenho' });
  await page.click(`${P} .try-close`);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
}, { timeout: 120000 });

uiTest('#8138 a narrow screen: a side panel shown over the canvas (☰) closed while Try it runs, shown again after it', E, async (page) => {
  await page.setViewport(900, 800);
  await makeProject(env, { name: 'TryNarrow', top: '', files: { 'xc3s250e/src/n.pn.json': JSON.stringify(newPetri('n')) } });
  await page.openProject('TryNarrow');
  await page.eval((f) => window.SilinxApp.openFile(f), 'xc3s250e/src/n.pn.json');
  const ED = `${DOC} .petri-editor`;
  await page.waitFor((ed) => !!document.querySelector(`${ed} .asm-toolbar`), [ED], { what: 'the Petri net editor' });
  const shown = () => page.eval((ed) => [document.querySelector(ed).classList.contains('side-open'), document.querySelector(`${ed} .asm-btn.narrow-only`).getAttribute('aria-pressed')], ED);
  if ((await shown())[0]) await page.click(`${ED} .asm-btn.narrow-only`, { text: '☰ Properties' });
  await page.click(`${ED} .asm-btn.narrow-only`, { text: '☰ Properties' });
  assert.deepEqual(await shown(), [true, 'true']);
  await page.click(`${ED} .try-btn`);
  await page.waitFor((ed) => !document.querySelector(`${ed} .pn-panel`).hidden, [ED], { what: 'Try it' });
  assert.deepEqual(await shown(), [false, 'false'], 'closed while it runs');
  await page.click(`${ED} .pn-panel .try-close`);
  assert.deepEqual(await shown(), [true, 'true'], 'shown again');
  await page.click(`${ED} .asm-btn.narrow-only`, { text: '☰ Properties' });
  await page.setViewport(1600, 900);
});
