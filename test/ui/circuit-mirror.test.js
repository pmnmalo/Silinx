// UI: a circuit's part mirrored and turned both ways (#8554): a resistor R1 beside the half adder mirrored by Ctrl+M, its pins
// flipped about its pin 1 and its wire's end with them, drawn flipped; Mirror Vertical (the toolbar's), Shift+R (turned
// back), the part's menu's Mirror Horizontal; its Properties' Rotation and Mirrored; saved and reloaded the same; Undo
// restores it. A breadboard turns but is not mirrored: the buttons disabled, its menu without them. Portuguese labels. No
// warnings. Every interface. Its module, web/js/circuit-turn.js, mounted alone too.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { halfAdder } from '../circuit-helpers.mjs';
import { partPins } from '../../core/circuit-parts.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const CTRL = 2, SHIFT = 8;
const model = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel());
const r1 = (m) => { const p = m.parts.find((x) => x.id === 'R1'); return [p.rot || 0, !!p.mirror]; };
const until = (page, rot, mirror, what) => page.waitFor((r, f) => { const p = window.Silinx.active.circuitEditor.getModel().parts.find((x) => x.id === 'R1'); return (p.rot || 0) === r && !!p.mirror === f; }, [rot, mirror], { what });
// the half adder with a resistor beside it, a wire on its pin 2
const withResistor = () => { const m = halfAdder(); m.parts.push({ id: 'R1', type: 'resistor', x: -12, y: 20 }); m.wires.push({ id: 'wr', points: [[-8, 20], [-8, 24]], color: 'blue' }); return m; };
async function partMenu(page, id, label) {
  await page.rightClick(`${ED} [data-kind=part][data-id=${id}]`);
  await page.waitFor(() => document.querySelector('.menu-popup'), [], { what: 'the part\'s menu' });
  const items = await page.eval(() => [...document.querySelectorAll('.menu-popup .mi')].map((e) => e.textContent.trim()));
  if (label) await page.click('.menu-popup .mi', { text: label });
  else await page.closeMenus();
  return items;
}

uiTest('#8554 Circuit editor: a part mirrored (Ctrl+M, the toolbar, its menu) and turned back (Shift+R), its wires following; Properties; saved, reloaded, undone', E, async (page) => {
  await makeProject(env, { name: 'CircMirror', start: 'circuit', top: '', files: { 'src/half_adder.circ.json': JSON.stringify(withResistor(), null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircMirror');
  await page.eval(() => window.SilinxApp.openFile('src/half_adder.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=R1]`), [ED], { what: 'the circuit editor' });
  await page.eval(() => { try { localStorage.removeItem('silinx.circuit.keep'); } catch { /* none */ } });
  const m0 = await model(page), p0 = m0.parts.find((x) => x.id === 'R1');
  // (its wire wr starts on its pin 2: where that pin goes, the wire's end goes)
  const pin = partPins(p0).find((q) => q.n === 2);
  assert.deepEqual(m0.wires.find((w) => w.id === 'wr').points[0], [pin.x, pin.y]);
  // Ctrl+M: mirrored horizontally about its pin 1, its wire's end with its pin, drawn flipped
  await page.click(`${ED} [data-kind=part][data-id=R1]`);
  await page.key('m', { modifiers: CTRL });
  await until(page, 0, true, 'mirrored');
  let m = await model(page);
  const flip = (q) => [2 * p0.x - q.x, q.y];
  assert.deepEqual(partPins(m.parts.find((x) => x.id === 'R1')).map((q) => [q.x, q.y]), partPins(p0).map(flip));
  assert.deepEqual(m.wires.find((w) => w.id === 'wr').points[0], flip(pin));
  assert.match(await page.eval((ed) => document.querySelector(`${ed} [data-id=R1]`).getAttribute('transform'), ED), /scale\(-1 1\)/);
  // its Properties: Rotation 0°, Mirrored ticked
  assert.deepEqual(await page.eval((ed) => [document.querySelector(`${ed} .circ-rot-in`).value, document.querySelector(`${ed} .circ-mirror-in`).checked], ED), ['0', true]);
  // the toolbar's Mirror Vertical: top and bottom too, a half turn as seen; Shift+R: a quarter back
  await page.click(`${ED} [data-act=mirrorv]`);
  await until(page, 2, false, 'mirrored vertically');
  await page.click(`${ED} [data-kind=part][data-id=R1]`);
  await page.key('R', { modifiers: SHIFT });
  await until(page, 1, false, 'turned back');
  // its menu's Mirror Horizontal; its Properties' Rotation set to 0°
  const items = await partMenu(page, 'R1', 'Mirror Horizontal');
  for (const x of ['Rotate', 'Rotate Left', 'Mirror Horizontal', 'Mirror Vertical']) assert.ok(items.some((t) => t.startsWith(x)), `${x} in ${items}`);
  await until(page, 3, true, 'mirrored from its menu');
  await page.eval((ed) => { const s = document.querySelector(`${ed} .circ-rot-in`); s.value = '0'; s.dispatchEvent(new Event('change')); }, ED);
  await until(page, 0, true, 'Rotation 0°');
  // Undo: back a step, then to the start
  await page.menu('Edit', 'Undo');
  await until(page, 3, true, 'undone');
  // saved and reloaded: the same
  await page.click(`${ED} [data-kind=part][data-id=R1]`);
  await page.key('s', { modifiers: CTRL });
  await page.waitFor(() => !window.Silinx.active.tab.classList.contains('dirty'), [], { what: 'saved', timeout: 15000 });
  assert.equal(JSON.parse(await page.eval(async () => (await (await import('/js/api.js')).api.readFile(window.SilinxApp.S.project.name, 'src/half_adder.circ.json')))).parts.find((p) => p.id === 'R1').mirror, true);
  m = await model(page);
  await page.reload();
  await page.openProject('CircMirror');
  await page.eval(() => window.SilinxApp.openFile('src/half_adder.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=R1]`), [ED], { what: 'the circuit editor again' });
  assert.deepEqual(await model(page), m);
  assert.deepEqual(r1(m), [3, true]);
  // mirrored once more after the reload, then undone: as it was loaded
  await page.click(`${ED} [data-kind=part][data-id=R1]`);
  await page.key('m', { modifiers: CTRL });
  await until(page, 1, false, 'mirrored once more');
  await page.menu('Edit', 'Undo');
  await until(page, 3, true, 'undone after reload');
  // a breadboard: turned, not mirrored (the buttons disabled, its menu without them)
  await page.eval(() => window.Silinx.active.circuitEditor.reveal({ id: 'BB1' }));
  await page.click(`${ED} [data-kind=part][data-id=BB1]`);
  assert.deepEqual(await page.eval((ed) => ['rotate', 'mirror', 'mirrorv'].map((a) => document.querySelector(`${ed} [data-act=${a}]`).disabled), ED), [false, true, true]);
  const bb = await partMenu(page, 'BB1');
  assert.ok(bb.some((t) => t.startsWith('Rotate')) && !bb.some((t) => t.startsWith('Mirror')), bb.join(', '));
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.eval(() => window.Silinx.active.circuitEditor.reveal({ id: 'R1' }));
  await page.click(`${ED} [data-kind=part][data-id=R1]`);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection h3`)?.textContent.startsWith('R1'), [ED], { what: 'R1 selected' });
  await page.waitFor((ed) => document.querySelector(`${ed} [data-act=mirror]`).title === 'Espelhar na horizontal (Ctrl+M)', [ED], { what: 'Portuguese' });
  assert.deepEqual(await page.eval((ed) => [document.querySelector(`${ed} [data-act=mirrorv]`).title, document.querySelector(`${ed} [data-act=rotate]`).title,
    ...[...document.querySelectorAll(`${ed} .circ-selection .asm-field > span`)].map((e) => e.textContent).filter((t) => /Rota|Espelh/.test(t))], ED),
  ['Espelhar na vertical', 'Rodar a seleção um quarto de volta no sentido dos ponteiros do relógio (R; Shift+R no sentido contrário)', 'Rotação', 'Espelhada']);
  const pt = await partMenu(page, 'R1');
  for (const x of ['Rodar', 'Rodar para a esquerda', 'Espelhar na horizontal', 'Espelhar na vertical']) assert.ok(pt.some((t) => t.startsWith(x)), `${x} in ${pt}`);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });

uiTest('#8554 web/js/circuit-turn.js mounted alone: a part turned both ways and mirrored, a selection, a breadboard refused, none while read-only or trying it', E, async (page) => {
  const r = await page.eval(async () => {
    const { mountCircuitTurn } = await import('/js/circuit-turn.js');
    const run = ({ ids, readOnly = false, trying = false }) => {
      let M = { parts: [{ id: 'U1', type: '7400', x: 10, y: 10 }, { id: 'U2', type: '7400', x: 10, y: 20 }, { id: 'BB1', type: 'breadboard-half', x: 40, y: 0 }], wires: [] };
      const errors = [], items = ids.map((id) => ({ kind: 'part', id }));
      const pick = { many: () => ids.length > 1, items: () => items, ids: () => ids };
      const t = mountCircuitTurn({ M: () => M, sel: () => items[0] ?? null, pick, readOnly, trying: () => trying, keep: () => true,
        applyEdit: (x) => { if (x.error) errors.push(x.error); else M = x.model; } });
      return { t, M: () => M, errors };
    };
    const one = run({ ids: ['U1'] }), out = {};
    out.can = [one.t.turnable(), one.t.mirrorableSel(), one.t.mirrorableId('BB1')];
    one.t.rotate(); one.t.rotate(-1); one.t.rotate(-1);
    out.turned = one.M().parts[0].rot;
    one.t.mirror(); out.mirrored = [one.M().parts[0].rot, one.M().parts[0].mirror];
    one.t.mirror(true); out.vertical = [one.M().parts[0].rot ?? 0, one.M().parts[0].mirror ?? false];
    const two = run({ ids: ['U1', 'U2'] }); two.t.mirror(true);
    out.two = two.M().parts.slice(0, 2).map((p) => [p.y, p.rot, p.mirror]);
    const bb = run({ ids: ['BB1'] }); bb.t.mirror();
    out.bb = [bb.t.turnable(), bb.t.mirrorableSel(), bb.errors.length, bb.M().parts[2].mirror ?? false];
    for (const o of [{ readOnly: true }, { trying: true }]) { const x = run({ ids: ['U1'], ...o }); x.t.rotate(); x.t.mirror(); out[Object.keys(o)[0]] = x.M().parts[0]; }
    return out;
  });
  assert.deepEqual(r.can, [true, true, false]);
  assert.equal(r.turned, 3);
  assert.deepEqual(r.mirrored, [1, true]);
  assert.deepEqual(r.vertical, [1, false]);
  assert.deepEqual(r.two, [[10, 2, true], [0, 2, true]]);
  assert.deepEqual(r.bb, [true, false, 1, false]);
  assert.deepEqual([r.readOnly, r.trying], [{ id: 'U1', type: '7400', x: 10, y: 10 }, { id: 'U1', type: '7400', x: 10, y: 10 }]);
}, { timeout: 60000 });
