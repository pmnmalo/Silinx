// UI: part packages in the circuit editor (#6394): the Parts panel's "Project parts" (a truth table's chip, a part drawn
// only with its drawing, as an image) with Import Part… and New Part…; placed parts drawn, their Part info (by its
// truth table, its package's id and SHA-256); hostile files refused with their reasons in the console, nothing kept,
// nothing run, no button, no request to another host, a name that is HTML shown as text; your library (this browser's):
// a part imported into it, then placed (copied into the project); New Part…'s check; a part's ⋮ menu (Export Part…,
// Remove…); Portuguese. No browser warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { newCircuit } from '../../core/circuit.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const MAJ3 = fs.readFileSync(new URL('../fixtures/parts/maj3.silinx-part.json', import.meta.url), 'utf8');
const M3 = 'parts/maj3.silinx-part.json', SN = 'parts/sensor.silinx-part.json', TG = 'parts/toggle.silinx-part.json';
const TOGGLE = fs.readFileSync(new URL('../fixtures/parts/toggle.silinx-part.json', import.meta.url), 'utf8');
const SVG = '<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 40 10\\"><rect x=\\"1\\" y=\\"1\\" width=\\"38\\" height=\\"8\\" fill=\\"#2255aa\\"/></svg>';
const pkg = (id, over = '') => `{ "format": "silinx-part", "version": 1, "id": "${id}", "name": "Part ${id}", "number": "${id.toUpperCase()}", "footprint": "PinHeader_1x03_P2.54mm",
  "pins": [{ "n": 1, "name": "VCC", "dir": "vcc" }, { "n": 2, "name": "GND", "dir": "gnd" }, { "n": 3, "name": "OUT", "dir": "out" }], ${over}"behaviour": { "kind": "drawn" } }`;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const centre = (page, sel) => page.eval((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
const rows = (page, group) => page.eval((ed, g) => [...document.querySelectorAll(`${ed} .circ-lib-part[data-group="${g}"]`)].map((b) => [b.dataset.part ?? b.dataset.libraryPart, b.querySelector('.nm').textContent, b.title]), ED, group);
async function importPart(page, file, into = 'project') {
  await page.click(`${ED} .circ-import-part`);
  await page.waitDialog('Import Part');
  await page.setFiles('.dlg-overlay input[data-field=part-file]', [file]);
  await page.eval((v) => { const s = document.querySelector('.dlg-overlay select[data-field=part-into]'); s.value = v; }, into);
  await page.dialogButton('Import');
  await page.waitNoDialog();
}

uiTest('#6394 part packages: the panel, placed and drawn, Part info; hostile files refused; your library; New Part…; ⋮ Remove…; Portuguese', E, async (page) => {
  const m = newCircuit('pk', 'vhdl');
  m.parts.push({ id: 'U1', type: M3, x: 40, y: 20 }, { id: 'M1', type: SN, x: 40, y: 30 });
  await makeProject(env, { name: 'CircPkg', top: '', files: { 'xc3s250e/src/pk.circ.json': JSON.stringify(m, null, 2), [M3]: MAJ3, [SN]: pkg('sensor', `"drawing": "${SVG}", `), [TG]: TOGGLE } });
  await page.setViewport(1440, 900);
  await page.eval(() => localStorage.removeItem('silinx.parts.library'));
  await page.openProject('CircPkg');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/pk.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-group="Project parts"]`), [ED], { what: 'the project\'s parts' });
  // the panel: Project parts, its actions under its heading, each part its number and name, how it behaves
  assert.deepEqual(await rows(page, 'Project parts'), [
    [M3, 'MAJ3 High when two or more of its three inputs are high', 'MAJ3, by its truth table: click it, then the drawing (Esc: done)'],
    [SN, 'SENSOR Part sensor', 'SENSOR, drawn only (not simulated): click it, then the drawing (Esc: done)'],
    [TG, 'TGL1 Its output changes at each clock while T is high', 'TGL1, by its state machine: click it, then the drawing (Esc: done)']]);   // (#6394 phase 2)
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-pkg-tools button`)].map((b) => b.textContent), ED), ['Import Part…', 'New Part…', 'Parts Catalogue…']);
  // on the canvas: the chip named by its number; the sensor's drawing an image of data:, over its body
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-canvas .circ-ic-text`)].map((t) => t.textContent), ED), ['U1  MAJ3']);
  const img = await page.eval((ed) => document.querySelector(`${ed} [data-id=M1] image.circ-pkg-drawing`)?.getAttribute('href'), ED);
  assert.ok(img.startsWith('data:image/svg+xml,%3Csvg%20xmlns'), img);
  // Part info: by its truth table, its package and SHA-256
  await page.click(await centre(page, `${ED} [data-id=U1] .circ-ic-body`));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info`), [ED], { what: 'U1 selected' });
  const info = await page.eval((ed) => { const b = document.querySelector(`${ed} .circ-selection .circ-info`); return { about: b.querySelector('.circ-note').textContent, rows: Object.fromEntries([...b.querySelectorAll('.circ-info-rows tr')].map((r) => [r.querySelector('th').textContent, r.querySelector('td').textContent])) }; }, ED);
  assert.equal(info.about, 'Simulated by its truth table, in Try it and in the HDL.');
  assert.equal(info.rows['Part package'], `maj3 (${M3})`);
  assert.match(info.rows['SHA-256'], /^[0-9a-f]{64}$/);
  assert.equal(info.rows['Typical delay'], '20 ns');

  // hostile files: refused with their reasons, nothing written
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-parts-ui-'));
  const put = (name, text) => { const f = path.join(dir, name); fs.writeFileSync(f, text); return f; };
  const hostile = [
    ['evil-onload.silinx-part.json', pkg('evil', '"drawing": "<svg xmlns=\\"http://www.w3.org/2000/svg\\" onload=\\"window.__pwned = 1\\"/>", '), '"drawing": <svg> has an attribute onload, which a part\'s drawing may not have'],
    ['evil-script.silinx-part.json', pkg('evil', '"drawing": "<svg xmlns=\\"http://www.w3.org/2000/svg\\"><script>window.__pwned = 1</script></svg>", '), '"drawing": the SVG has an element <script>, which a part\'s drawing may not have'],
    ['evil-url.silinx-part.json', pkg('evil', '"datasheet": "javascript:window.__pwned = 1", '), '"datasheet" is not an https: address'],
    ['evil-key.silinx-part.json', pkg('evil', '"onclick": "x", '), 'the part has "onclick", which a part may not have'],
    ['evil-huge.silinx-part.json', `${pkg('evil')}${' '.repeat(70000)}`, 'the part\'s file is over 64 KB'],
    ['evil-code.silinx-part.json', 'alert(1)', 'the part\'s file is not JSON ('],
  ];
  for (const [name, text, why] of hostile) {
    await importPart(page, put(name, text));
    await page.waitFor((n) => window.__console().includes(`The part file '${n}' was not imported: `), [name], { what: `${name} refused` });
    const line = (await lines(page)).find((t) => t.includes(`'${name}'`));
    assert.ok(line.includes(`was not imported: ${why}`), `${name}: ${line}`);
  }
  assert.equal((await readWs(env, 'CircPkg', 'parts/evil.silinx-part.json').catch(() => null)), null, 'nothing written');
  // a name that is HTML: kept and shown as a text
  await importPart(page, put('html.silinx-part.json', pkg('html_name').replace('"Part html_name"', '"<img src=x onerror=\\"window.__pwned = 1\\">"')));
  await page.waitConsole(/^parts\/html_name\.silinx-part\.json written: HTML_NAME, <img src=x onerror="window\.__pwned = 1">: drawn only: not simulated \(from 'html\.silinx-part\.json'\)$/m);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="parts/html_name.silinx-part.json"]`), [ED], { what: 'its row' });
  assert.equal(await page.eval((ed) => document.querySelectorAll(`${ed} .circ-lib img`).length, ED), 0, 'no element made of its name');
  assert.equal(await page.eval(() => document.querySelectorAll('#console-log .ln-action').length), 0, 'no button from a file\'s text');

  // your library: one imported into it, then placed (copied into the project)
  await importPart(page, put('lamp.silinx-part.json', pkg('lamp')), 'library');
  await page.waitConsole(/^lamp added to your library from 'lamp\.silinx-part\.json': LAMP, Part lamp: drawn only: not simulated$/m);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-group="Your library"]`), [ED], { what: 'your library' });
  assert.deepEqual(await rows(page, 'Your library'), [['lamp', 'LAMP Part lamp', 'LAMP, Part lamp: click it to copy it into the project and place it']]);
  assert.match(await page.eval(() => localStorage.getItem('silinx.parts.library')), /^\{"lamp":"\{\\n {2}\\"format\\": \\"silinx-part\\"/);
  await page.click(`${ED} .circ-lib-part[data-library-part=lamp]`);
  await page.waitConsole(/^parts\/lamp\.silinx-part\.json written: LAMP, Part lamp: drawn only: not simulated \(from your library\)$/m);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part.active[data-part="parts/lamp.silinx-part.json"]`), [ED], { what: 'placing it' });
  assert.equal(await readWs(env, 'CircPkg', 'parts/lamp.silinx-part.json'), JSON.parse(await page.eval(() => localStorage.getItem('silinx.parts.library'))).lamp);
  await page.key('Escape');

  // New Part… (#6394 phase 4): its id asked, the part made (an AND of two) and opened in the Part editor; the circuit's panel lists it
  await page.click(`${ED} .circ-new-part`);
  await page.waitDialog('New Part');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay [data-field=part-id]').value), 'my_part');
  await page.dialogButton('Create');
  await page.waitNoDialog();
  await page.waitConsole(/^parts\/my_part\.silinx-part\.json written: MY-PART, My part: a truth table of 2 input\(s\) and 1 output\(s\), its delay 10 ns$/m);
  await page.waitFor(() => window.Silinx.active?.path === 'parts/my_part.silinx-part.json', [], { what: 'the Part editor' });
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/pk.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="parts/my_part.silinx-part.json"]`), [ED], { what: 'its row' });

  // its ⋮ menu: Edit Part…, Export Part…, Save to Your Library, Remove… (clicked as a user does: clear of an overlay scrollbar)
  await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="parts/my_part.silinx-part.json"] + .circ-pkg-more`).scrollIntoView({ block: 'center' }), ED);
  await page.click(`${ED} .circ-lib-part[data-part="parts/my_part.silinx-part.json"] + .circ-pkg-more`);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.menu-popup .mi .lbl')].map((l) => l.textContent)), ['Edit Part…', 'Export Part…', 'Copy Part Link', 'Save to Your Library', 'Remove…']);
  await page.eval(() => [...document.querySelectorAll('.menu-popup .mi')].find((x) => x.textContent.includes('Remove…')).click());
  await page.waitDialog('Remove Part');
  await page.dialogButton('Remove');
  await page.waitConsole(/^parts\/my_part\.silinx-part\.json removed\.$/m);
  await page.waitFor((ed) => !document.querySelector(`${ed} .circ-lib-part[data-part="parts/my_part.silinx-part.json"]`), [ED], { what: 'its row gone' });

  // no request to another host, nothing run
  const out = await page.eval(() => performance.getEntriesByType('resource').map((e) => e.name).filter((u) => !u.startsWith(location.origin) && !u.startsWith('data:') && !u.startsWith('blob:')));
  assert.deepEqual(out, []);
  assert.equal(await page.eval(() => window.__pwned ?? null), null);

  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-import-part`).textContent === 'Importar peça…', [ED], { what: 'Portuguese' });
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-pkg-tools button`)].map((b) => b.textContent), ED), ['Importar peça…', 'Nova peça…', 'Catálogo de peças…']);
  const titles = await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title > span:first-child`)].map((x) => x.textContent), ED);
  assert.ok(titles.includes('Peças do projeto') && titles.includes('A sua biblioteca'), titles.join());
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="${'parts/maj3.silinx-part.json'}"]`).title, ED), 'MAJ3, pela sua tabela de verdade: clique nela e depois no desenho (Esc: terminar)');
  await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="parts/lamp.silinx-part.json"] + .circ-pkg-more`).scrollIntoView({ block: 'center' }), ED);
  await page.click(`${ED} .circ-lib-part[data-part="parts/lamp.silinx-part.json"] + .circ-pkg-more`);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.menu-popup .mi .lbl')].map((l) => l.textContent)), ['Editar peça…', 'Exportar peça…', 'Copiar ligação da peça', 'Guardar na sua biblioteca', 'Remover…']);
  await page.key('Escape');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  await page.eval(() => localStorage.removeItem('silinx.parts.library'));
  fs.rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });

// a module drawn only with a switch on S, a button on B, an LED from S to GND, a display on its segments (#6394 phase 3)
const BOARD = { format: 'silinx-part', version: 1, id: 'board', name: 'A play board', number: 'PB1', footprint: 'PinHeader_1x11_P2.54mm', behaviour: { kind: 'drawn' },
  pins: [{ n: 1, name: 'GND', dir: 'gnd' }, { n: 2, name: 'S', dir: 'out' }, { n: 3, name: 'B', dir: 'out' }, ...'ABCDEFG'.split('').map((c, i) => ({ n: 4 + i, name: `S${c}`, dir: 'in' })), { n: 11, name: 'COM', dir: 'in' }],
  bits: [{ kind: 'switch', name: 'sw', pin: 'S', at: [1, -1.5] }, { kind: 'button', name: 'go', pin: 'B', at: [3, -1.5] }, { kind: 'led', name: 'on', anode: 'S', cathode: 'GND', color: 'green', at: [-1, -1.5] },
    { kind: 'seg7', name: 'd', segments: ['SA', 'SB', 'SC', 'SD', 'SE', 'SF', 'SG'], common: 'COM', type: 'cathode', at: [6, -3] },
    { kind: 'text', name: 'st', pins: ['S'], texts: { 0: 'OFF', 1: '<b>ON</b>' }, at: [-2, 1.5] }],
  tests: [{ set: { sw: '1' }, expect: { S: '1' } }, { set: { go: '1' }, expect: { B: '1' } }] };

uiTest('#6394 a part package\'s bits: drawn on its body, played in Try it (a switch lights its LED, a button its segment); Part info\'s tests; Portuguese', E, async (page) => {
  const m = newCircuit('pb', 'vhdl', { breadboard: false });
  m.parts.push({ id: 'M1', type: 'parts/board.silinx-part.json', x: 10, y: 10, label: 'brd' }, { id: 'P1', type: 'supply', x: 2, y: 10 });
  // (GND and COM on the supply's −, B on the segment a's pin)
  m.wires.push({ id: 'w1', points: [[2, 11], [10, 10]] }, { id: 'w2', points: [[2, 11], [20, 11], [20, 10]] }, { id: 'w3', points: [[12, 10], [12, 12], [13, 12], [13, 10]] });
  await makeProject(env, { name: 'CircBits', top: '', files: { 'xc3s250e/src/pb.circ.json': JSON.stringify(m, null, 2), 'parts/board.silinx-part.json': JSON.stringify(BOARD, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircBits');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/pb.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=M1] [data-bit=sw]`), [ED], { what: 'its bits drawn' });
  assert.deepEqual(await page.eval((ed) => [...new Set([...document.querySelectorAll(`${ed} [data-id=M1] [data-bit]`)].map((x) => x.dataset.bit))], ED), ['sw', 'go', 'on', 'd', 'st']);
  // its text display (#6503): its first text, dim, while not trying it
  const shownText = () => page.eval((ed) => { const t = document.querySelector(`${ed} [data-id=M1] [data-text=st]`); return [t.textContent, t.classList.contains('idle'), t.children.length]; }, ED);
  assert.deepEqual(await shownText(), ['OFF', true, 0]);
  // its Part info: its tests' outcome
  await page.click(await centre(page, `${ED} [data-id=M1] .circ-drawn-body`));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info`), [ED], { what: 'M1 selected' });
  const rows = await page.eval((ed) => Object.fromEntries([...document.querySelectorAll(`${ed} .circ-selection .circ-info-rows tr`)].map((r) => [r.querySelector('th').textContent, r.querySelector('td').textContent])), ED);
  assert.equal(rows.Tests, '2 step(s) pass');
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-note`).textContent, ED), 'Drawn: its LEDs, displays, switches, buttons, texts and potentiometers work in Try it; it has no other logic.');
  // Try it: the switch lights its LED; the button, held, lights the segment a
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'trying it' });
  const lit = () => page.eval((ed) => [...document.querySelectorAll(`${ed} [data-id=M1] .lit`)].map((x) => x.dataset.bit ?? x.dataset.seg), ED);
  assert.deepEqual(await lit(), []);
  await page.click(await centre(page, `${ED} [data-id=M1] .circ-sw-slot[data-bit=sw]`));
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=M1] [data-bit=on].lit`), [ED], { what: 'its LED lit' });
  // its text follows its pin, as a text (its HTML-like text not markup)
  assert.deepEqual(await shownText(), ['<b>ON</b>', false, 0]);
  const at = await centre(page, `${ED} [data-id=M1] [data-bit=go]`);
  await page.mouse('mouseMoved', at.x, at.y);
  await page.mouse('mousePressed', at.x, at.y, { button: 'left', clickCount: 1 });
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=M1] [data-seg=a].lit`), [ED], { what: 'segment a lit while the button is held' });
  await page.mouse('mouseReleased', at.x, at.y, { button: 'left', clickCount: 1 });
  await page.waitFor((ed) => !document.querySelector(`${ed} [data-id=M1] [data-seg=a].lit`), [ED], { what: 'released' });
  assert.deepEqual(await lit(), ['on']);
  await page.key('Escape');
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.click(await centre(page, `${ED} [data-id=M1] .circ-drawn-body`));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-note`)?.textContent.startsWith('Desenhada'), [ED], { what: 'Portuguese' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-note`).textContent, ED), 'Desenhada: os seus LEDs, mostradores, interruptores, botões, textos e potenciómetros funcionam no Experimentar; não tem outra lógica.');
  assert.ok(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-info-rows th`)].some((t) => t.textContent === 'Testes'), ED));
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });

// a knob drawn only: its ends on the supply, its wiper on a voltmeter (#6513)
const KNOB = { format: 'silinx-part', version: 1, id: 'knob', name: 'A knob', number: 'KNB', footprint: 'PinHeader_1x03_P2.54mm', behaviour: { kind: 'drawn' },
  pins: [{ n: 1, name: 'VCC', dir: 'vcc' }, { n: 2, name: 'OUT', dir: 'out' }, { n: 3, name: 'GND', dir: 'gnd' }],
  bits: [{ kind: 'pot', name: 'pos', ends: ['GND', 'VCC'], wiper: 'OUT', ohms: 10000, at: [1, -2] }] };

uiTest('#6513 a part package\'s potentiometer: its knob and − + on its body; in Try it, + turns it and the voltmeter on its wiper follows', E, async (page) => {
  const m = newCircuit('kn', 'vhdl', { breadboard: false });
  m.parts.push({ id: 'M1', type: 'parts/knob.silinx-part.json', x: 10, y: 10 }, { id: 'P1', type: 'supply', x: 2, y: 10 }, { id: 'VM1', type: 'voltmeter', x: 11, y: 14 });
  m.wires.push({ id: 'w1', points: [[2, 10], [10, 10]] }, { id: 'w2', points: [[2, 11], [2, 13], [12, 13], [12, 10]] }, { id: 'w3', points: [[11, 10], [11, 14]] }, { id: 'w4', points: [[12, 14], [12, 16], [2, 16], [2, 11]] });
  await makeProject(env, { name: 'CircKnob', top: '', files: { 'xc3s250e/src/kn.circ.json': JSON.stringify(m, null, 2), 'parts/knob.silinx-part.json': JSON.stringify(KNOB, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircKnob');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/kn.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=M1] [data-bit=pos]`), [ED], { what: 'its knob drawn' });
  const val = () => page.eval((ed) => document.querySelector(`${ed} [data-id=M1] .circ-an-val[data-prop=pos]`).textContent, ED);
  assert.equal(await val(), '50 %');
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'trying it' });
  const meter = () => page.eval((ed) => document.querySelector(`${ed} [data-id=VM1] .circ-meter-text`)?.textContent ?? null, ED);
  await page.waitFor((ed) => /^2\.5 V$/.test(document.querySelector(`${ed} [data-id=VM1] .circ-meter-text`)?.textContent ?? ''), [ED], { what: 'the voltmeter at 2.5 V' });
  await page.click(await centre(page, `${ED} [data-id=M1] .circ-an-btn[data-input=sense-up]`));
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=M1] .circ-an-val[data-prop=pos]`).textContent === '60 %', [ED], { what: 'its knob at 60 %' });
  await page.waitFor((ed) => /^3 V$/.test(document.querySelector(`${ed} [data-id=VM1] .circ-meter-text`)?.textContent ?? ''), [ED], { what: 'the voltmeter at 3 V' });
  assert.equal(await meter(), '3 V');
  await page.key('Escape');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });

// a switch on OUT and a serial display on RX, OUT wired to RX (#6504)
const TERM = { format: 'silinx-part', version: 1, id: 'term', name: 'A switch and a serial display', number: 'SWS', footprint: 'PinHeader_1x03_P2.54mm', behaviour: { kind: 'drawn' },
  pins: [{ n: 1, name: 'GND', dir: 'gnd' }, { n: 2, name: 'OUT', dir: 'out' }, { n: 3, name: 'RX', dir: 'in' }],
  bits: [{ kind: 'switch', name: 'sw', pin: 'OUT', at: [0, -1.5] }, { kind: 'serial', name: 'term', pin: 'RX', baud: 9600, rows: 2, cols: 16, at: [-1, -4] }] };

uiTest('#6504 a part package\'s serial display: its lines on its body, empty; in Try it, the frames its pin receives shown as text', E, async (page) => {
  const m = newCircuit('st', 'vhdl', { breadboard: false });
  m.parts.push({ id: 'M1', type: 'parts/term.silinx-part.json', x: 10, y: 10 }, { id: 'P1', type: 'supply', x: 2, y: 10 });
  m.wires.push({ id: 'w1', points: [[2, 11], [10, 10]] }, { id: 'w2', points: [[11, 10], [11, 12], [12, 12], [12, 10]] });
  await makeProject(env, { name: 'CircSerial', top: '', files: { 'xc3s250e/src/st.circ.json': JSON.stringify(m, null, 2), 'parts/term.silinx-part.json': JSON.stringify(TERM, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircSerial');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/st.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=M1] [data-bit=term]`), [ED], { what: 'its serial display drawn' });
  const shown = () => page.eval((ed) => [...document.querySelectorAll(`${ed} [data-id=M1] .circ-pkg-serial-line`)].map((t) => [t.textContent, t.children.length]), ED);
  assert.deepEqual(await shown(), [['', 0], ['', 0]], 'its two lines, empty while not trying it');
  // Try it: the switch on (the line idle), then "Hi<" sent a bit at a time (9600 baud), its last stop bit the switch's click
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'trying it' });
  await page.click(await centre(page, `${ED} [data-id=M1] .circ-sw-slot[data-bit=sw]`));
  await page.waitFor(() => window.Silinx.active.circuitEditor.sim().inputs().M1 === true, [], { what: 'the line idle' });
  await page.eval(() => {
    const sim = window.Silinx.active.circuitEditor.sim(), bit = 1e9 / 9600;
    const levels = [...'Hi<'].flatMap((c) => [0, ...Array.from({ length: 8 }, (_, k) => (c.charCodeAt(0) >> k) & 1), 1]);
    sim.advance(5 * bit);
    for (const v of levels.slice(0, -1)) { sim.set('M1', v === 1, 0); sim.advance(bit); }
  });
  await page.click(await centre(page, `${ED} [data-id=M1] .circ-sw-slot[data-bit=sw]`));
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=M1] .circ-pkg-serial-line[data-row="0"]`).textContent === 'Hi<', [ED], { what: 'its characters shown' });
  assert.deepEqual(await shown(), [['Hi<', 0], ['', 0]], 'shown as text');
  assert.deepEqual(await page.eval(() => window.Silinx.active.circuitEditor.sim().serials()), { M1: { term: { lines: ['Hi<'], received: 3, errors: 0 } } });
  await page.key('Escape');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });
