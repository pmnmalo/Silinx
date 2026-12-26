// UI (#11009): the circuit editor's Properties under the user's hands (web/js/panel-keep.js), on the uart-fpga-esp32
// example's bench, its ESP32 selected. A redraw that comes by itself (partsChanged, a board's drawing loaded) between a
// button's press and its release: the click still acts; one while a baud rate is typed: the whole number saved, none of it
// before. What it shows the same: the same elements left. The wait's ends: the release elsewhere, pointercancel, the
// window left, Space's keyup, another part selected, the part deleted, the tab closed. A field left focused: the panel
// around it follows a change made elsewhere, the field too when nothing is typed in it; a text typed for one part is set on
// that part alone. A panel left as it is, or a row kept, changes the part as it is now, in the saved file: once moved,
// after Undo and Redo, the file written again from outside, changed elsewhere with another. In Portuguese too. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs, writeWs } from './harness.js';
import { halfAdder } from '../circuit-helpers.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor', SEL = `${ED} .circ-selection`, SPI = `${SEL} .circ-add-spi`, BAUD = `${SEL} [data-iface="UART2"][data-field="baud"]`;
const FILE = 'bench.circ.json';

const redraw = (page) => page.eval(() => window.Silinx.active.circuitEditor.partsChanged());
const part = (page, label) => page.eval((l) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => (p.label || p.id) === l) ?? null, label);
const ifaces = async (page) => (await part(page, 'esp')).interfaces.map((f) => f.name);
const baud = async (page) => (await part(page, 'esp')).interfaces.find((f) => f.kind === 'uart').baud;
const select = async (page, label) => { const { id } = await part(page, label); await page.eval((i) => window.Silinx.active.circuitEditor.select({ id: i }), id); };
const title = (page) => page.eval((s) => document.querySelector(`${s} .circ-lib-title`)?.textContent ?? null, SEL);
const settle = (page) => page.eval(() => new Promise((r) => { setTimeout(r, 150); }));
const warnings = (page) => page.console.filter((c) => ['warning', 'warn', 'error'].includes(c.type)).map((c) => c.text);
// a change made elsewhere: the model merged in place, as another window's
const elsewhere = (page, f) => page.eval((src) => { const ed = window.Silinx.active.circuitEditor, m = ed.getModel(); (0, eval)(src)(m.parts.find((p) => p.label === 'esp'), m); ed.applyModel(m); }, String(f));

async function open(page, name) {
  await makeProject(env, { name, template: 'uart-fpga-esp32' });
  await page.setViewport(1440, 900);
  await page.openProject(name);
  await page.eval((f) => window.SilinxApp.openFile(f), FILE);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas`), [ED], { what: 'the bench' });
  await page.eval(() => window.Silinx.active.circuitEditor.ready);
  await select(page, 'esp');
  await page.waitFor((s) => document.querySelector(s), [SPI], { what: 'its Properties' });
  await page.eval(() => new Promise((r) => { setTimeout(r, 1000); }));   // (the boards' drawings loaded: the redraws are the test's alone)
}
async function press(page, sel) {
  await page.eval((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), sel);
  const at = await page.point(sel);
  await page.mouse('mouseMoved', at.x, at.y);
  await page.mouse('mousePressed', at.x, at.y, { button: 'left', clickCount: 1 });
  return at;
}
const release = (page, at) => page.mouse('mouseReleased', at.x, at.y, { button: 'left', clickCount: 1 });
const focusBaud = (page) => page.eval((s) => { const i = document.querySelector(s); i.scrollIntoView({ block: 'center' }); i.focus(); i.select(); }, BAUD);
// the UART's rate changed elsewhere, seen in the panel only once it is drawn again
const shownBaud = (page) => page.eval((s) => document.querySelector(s)?.value ?? null, BAUD);

uiTest('#11009 regression: + SPI pressed, the bench drawn again before the release: SPI1 added all the same', E, async (page) => {
  await open(page, 'KeptClick');
  const at = await press(page, SPI);
  await redraw(page);
  await release(page, at);
  await page.waitFor((s) => document.querySelector(`${s} .circ-iface[data-iface="SPI1"]`), [SEL], { what: 'its SPI1' });
  assert.deepEqual(await ifaces(page), ['UART2', 'SPI1']);
  assert.deepEqual(warnings(page), []);
});

uiTest('#11009 regression: 19200 typed, the bench drawn again before its last digit: 19200 saved, nothing before', E, async (page) => {
  await open(page, 'KeptType');
  await focusBaud(page);
  await page.type('1920');
  await redraw(page);
  await settle(page);
  assert.equal(await baud(page), 9600, 'nothing saved yet');
  await page.type('0');
  await page.key('Enter');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === 'esp').interfaces[0].baud === 19200, [], { what: '19200' });
  await settle(page);
  assert.equal(await shownBaud(page), '19200');
  assert.deepEqual(warnings(page), []);
});

uiTest('#11009 the Properties: left as they are when they show the same; drawn again for a change made elsewhere; Portuguese', E, async (page) => {
  await open(page, 'KeptSame');
  await page.eval((s) => { window.__el = document.querySelector(s); }, SPI);
  const same = () => page.eval((s) => document.querySelector(s) === window.__el, SPI);
  // (a board's drawing loaded, as when the bench opens)
  await page.eval(async () => (await import('/js/circuit-draw-board.js')).drawnAgain());
  assert.equal(await same(), true, 'a drawing loaded');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await settle(page);
  assert.equal(await page.eval((s) => document.querySelector(`${s} .circ-lib-title`).textContent, SEL), 'Dispositivo esp');
  assert.equal(await same(), true, 'translated in place');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await elsewhere(page, (p) => { p.interfaces[0].baud = 4800; });
  assert.equal(await shownBaud(page), '4800');
  assert.deepEqual(warnings(page), []);
});

uiTest('#11009 a press\'s wait ends: released elsewhere, pointercancel, the window left, Space, another part, the part deleted, the tab closed', E, async (page) => {
  await open(page, 'KeptEnds');
  let rate = 1000;
  // held: a change elsewhere is not shown; ended: it is
  const held = async (what, end, sel = SPI) => {
    const at = await press(page, sel);
    rate += 100;
    await page.eval((r) => { const ed = window.Silinx.active.circuitEditor, m = ed.getModel(); m.parts.find((p) => p.label === 'esp').interfaces[0].baud = r; ed.applyModel(m); }, rate);
    assert.notEqual(await shownBaud(page), String(rate), `${what}: held`);
    await end(at);
    await page.waitFor((s, v) => document.querySelector(s)?.value === v, [BAUD, String(rate)], { what: `${what}: drawn` });
    await page.mouse('mouseReleased', 700, 400, { button: 'left', clickCount: 1 });
    await settle(page);
  };
  await held('released elsewhere', () => release(page, { x: 700, y: 400 }));
  await held('pointercancel', () => page.eval(() => window.dispatchEvent(new PointerEvent('pointercancel'))));
  await held('the window left', () => page.eval(() => window.dispatchEvent(new FocusEvent('blur'))));
  assert.deepEqual(await ifaces(page), ['UART2'], 'none was a click');
  // Space held on a button
  await page.eval((s) => document.querySelector(s).focus(), SPI);
  await page.eval((s) => document.querySelector(s).dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })), SPI);
  await elsewhere(page, (p) => { p.interfaces[0].baud = 2400; });
  assert.notEqual(await shownBaud(page), '2400', 'Space: held');
  await page.eval((s) => document.querySelector(s).dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true })), SPI);
  await page.waitFor((s) => document.querySelector(s)?.value === '2400', [BAUD], { what: 'Space: drawn' });
  // another part selected, the button still down: shown at once
  let at = await press(page, SPI);
  await select(page, 'fpga');
  assert.equal(await title(page), 'Device fpga');
  await release(page, at);
  // the part deleted
  await select(page, 'esp');
  at = await press(page, SPI);
  await page.eval(() => { const ed = window.Silinx.active.circuitEditor, m = ed.getModel(); m.parts = m.parts.filter((p) => p.label !== 'esp'); m.cables = []; ed.applyModel(m); });
  assert.equal(await title(page), null);
  await release(page, at);
  // the tab closed: nothing drawn, no error
  await select(page, 'fpga');
  at = await press(page, `${SEL} .circ-add-spi`);
  await redraw(page);
  await page.eval(() => window.Silinx.active.circuitEditor.destroy());
  await release(page, at);
  await settle(page);
  assert.deepEqual([page.errors, warnings(page)], [[], []]);
});

uiTest('#11009 a field left focused: the panel around it follows; its text kept, set on its own part alone, dropped with its part; Undo', E, async (page) => {
  await open(page, 'KeptEdit');
  // focused, nothing typed: it follows too
  await focusBaud(page);
  await elsewhere(page, (p) => { p.interfaces[0].baud = 4800; p.interfaces.push({ name: 'SPI1', kind: 'spi', bus: 'SPI1', hz: 1000000, mode: 0 }); });
  const now = () => page.eval((s, b) => [!!document.querySelector(`${s} .circ-iface[data-iface="SPI1"]`), document.querySelector(b).value, document.activeElement === document.querySelector(b)], SEL, BAUD);
  assert.deepEqual(await now(), [true, '4800', true]);
  // typed: its text stays, the rest follows
  await page.type('57');
  await elsewhere(page, (p) => { p.interfaces = p.interfaces.filter((f) => f.kind === 'uart'); });
  assert.deepEqual((await now())[0], false);
  assert.match(await shownBaud(page), /57$/);
  await page.eval((s) => document.querySelector(s).select(), BAUD);
  await page.type('57600');
  // another part selected: set on its own part, not on the other
  const fpga = await part(page, 'fpga');
  await select(page, 'fpga');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === 'esp').interfaces[0].baud === 57600, [], { what: 'the ESP32\'s rate' });
  assert.equal(await title(page), 'Device fpga');
  assert.deepEqual(await part(page, 'fpga'), fpga);
  // Undo: what was set goes back, and the panel with it
  await page.eval(() => window.Silinx.active.circuitEditor.undo());
  await select(page, 'esp');
  assert.deepEqual([await baud(page), await shownBaud(page)], [4800, '4800']);
  // left as it was: the row follows what came meanwhile
  await focusBaud(page);
  await page.type('1');
  await page.eval((s) => { document.querySelector(s).value = '4800'; }, BAUD);
  await elsewhere(page, (p) => { p.interfaces[0].baud = 1200; });
  await page.eval(() => document.activeElement.blur());
  await page.waitFor((s) => ['1200', '4800'].includes(document.querySelector(s)?.value), [BAUD], { what: 'the row again' });
  assert.equal(await shownBaud(page), String(await baud(page)));
  // its part deleted: the text dropped, nothing said
  await focusBaud(page);
  await page.type('99');
  await page.eval(() => { const ed = window.Silinx.active.circuitEditor, m = ed.getModel(); m.parts = m.parts.filter((p) => p.label !== 'esp'); m.cables = []; ed.applyModel(m); });
  await settle(page);
  assert.equal(await title(page), null);
  assert.deepEqual([await part(page, 'esp'), page.errors, warnings(page)], [null, [], []]);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), []);
});

// the file as saved
const saved = async (page, project, file) => { assert.equal(await page.eval(() => window.SilinxApp.saveAll()), true); return JSON.parse(await readWs(env, project, file)); };
const pick = (page, sel, value) => page.eval((s, v) => { const e = document.querySelector(s); e.focus(); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, sel, value);

uiTest('#11009 a panel left as it is changes the part as it is now, in the saved file: moved, Undo and Redo, its file written from outside, two selected', E, async (page) => {
  const FILE = 'src/half_adder.circ.json', NAME = 'KeptNow', COLOUR = `${SEL} .circ-color-in`;
  await makeProject(env, { name: NAME, start: 'circuit', top: '', files: { [FILE]: JSON.stringify(halfAdder(), null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject(NAME);
  await page.eval((f) => window.SilinxApp.openFile(f), FILE);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-kind=part]`), [ED], { what: 'the circuit' });
  const leds = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.filter((p) => p.color).map((p) => p.id));
  assert.ok(leds.length >= 2, 'two LEDs');
  const [A, B] = leds, of = (m, id) => m.parts.find((p) => p.id === id);
  const now = async (id) => of(await page.eval(() => window.Silinx.active.circuitEditor.getModel()), id);
  const sel = (id) => page.eval((i) => window.Silinx.active.circuitEditor.select({ id: i }), id);
  const mark = () => page.eval((s) => { window.__el = document.querySelector(s); }, COLOUR), same = () => page.eval((s) => document.querySelector(s) === window.__el, COLOUR);
  const colours = ['red', 'green', 'yellow', 'blue'].filter((c) => c !== of(halfAdder(), A).color);
  // moved by the mouse, the panel left as it is
  await sel(A);
  await mark();
  const was = await now(A);
  const at = await page.eval((s, id) => { const r = document.querySelector(`${s} .circ-canvas [data-kind=part][data-id="${id}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, ED, A);
  await page.drag(at, { x: at.x + 60, y: at.y + 60 });
  const moved = await now(A);
  assert.notDeepEqual([moved.x, moved.y], [was.x, was.y]);
  assert.equal(await same(), true, 'moved: left as it is');
  await pick(page, COLOUR, colours[0]);
  let f = of(await saved(page, NAME, FILE), A);
  assert.deepEqual([f.color, f.x, f.y], [colours[0], moved.x, moved.y]);
  // Undo and Redo, back to the same drawing
  await page.eval(() => { const e = window.Silinx.active.circuitEditor; e.undo(); e.redo(); });
  await pick(page, COLOUR, colours[1]);
  f = of(await saved(page, NAME, FILE), A);
  assert.deepEqual([f.color, f.x, f.y], [colours[1], moved.x, moved.y]);
  // its file written from outside, the same circuit laid out otherwise, then another part changed with it
  for (const change of [(m) => m, (m) => { of(m, B).x += 3; return m; }]) {
    const m = change(JSON.parse(await readWs(env, NAME, FILE)));
    await writeWs(env, NAME, FILE, JSON.stringify(m));
    await page.waitFor((id, x) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === id).x === x, [B, of(m, B).x], { what: 'the file read again', timeout: 20000 });
    await page.eval(() => new Promise((r) => { setTimeout(r, 1500); }));
    await sel(A);
    const next = colours.find((c) => c !== of(m, A).color);
    await pick(page, COLOUR, next);
    const s = await saved(page, NAME, FILE);
    assert.deepEqual([of(s, A).color, of(s, B).x], [next, of(m, B).x]);
  }
  // two selected, one changed elsewhere: then each changed in the panel
  await page.eval((a, b) => window.Silinx.active.circuitEditor.selectItems([{ id: a }, { id: b }]), A, B);
  assert.equal(await page.eval((s) => document.querySelector(`${s} h3`).textContent, SEL), '2 objects selected');
  const wasB = (await now(B)).color, other = colours.find((c) => c !== wasB);
  await page.eval((b, c) => { const e = window.Silinx.active.circuitEditor, m = e.getModel(); m.parts.find((p) => p.id === b).color = c; e.applyModel(m, { mine: true }); }, B, other);
  await sel(B);
  assert.equal(await page.eval((s) => document.querySelector(s).value, COLOUR), other);
  const last = colours.find((c) => c !== other);
  await pick(page, COLOUR, last);
  const s = await saved(page, NAME, FILE);
  const { color } = await now(A);
  assert.deepEqual([of(s, B).color, of(s, A).color], [last, color]);
  assert.deepEqual([page.errors, warnings(page)], [[], []]);
}, { timeout: 120000 });

uiTest('#11009 a row kept while its field has the focus: its change made on the part as it is now, a rotation, a name set back', E, async (page) => {
  await open(page, 'KeptRow');
  const ROT = `${SEL} .circ-rot-in`;
  await page.eval((s) => document.querySelector(s).focus(), ROT);
  await elsewhere(page, (p) => { p.rot = 1; });
  assert.equal(await page.eval((s) => document.querySelector(s).value, ROT), '1');
  assert.equal(await page.eval((s) => document.activeElement === document.querySelector(s), ROT), true);
  await page.eval((s) => { const e = document.querySelector(s); e.value = '2'; e.dispatchEvent(new Event('change', { bubbles: true })); }, ROT);
  assert.equal((await part(page, 'esp')).rot, 2);
  // (a field that sets nothing for the value it was made with: changed elsewhere, then typed back to it)
  const FW = `${SEL} [data-prop="firmware"]`, first = (await part(page, 'esp')).firmware;
  await page.eval((s) => { const i = document.querySelector(s); i.focus(); i.select(); }, FW);
  await elsewhere(page, (p) => { p.firmware = 'esp/other.py'; });
  assert.equal(await page.eval((s) => document.querySelector(s).value, FW), 'esp/other.py');
  await page.eval((s) => document.querySelector(s).select(), FW);
  await page.type(first);
  await page.key('Enter');
  await page.waitFor((v) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === 'esp').firmware === v, [first], { what: 'its first program again' });
  const f = (await saved(page, 'KeptRow', FILE)).parts.find((p) => p.label === 'esp');
  assert.deepEqual([f.rot, f.firmware], [2, first]);
  assert.deepEqual([page.errors, warnings(page)], [[], []]);
});
