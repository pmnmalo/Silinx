// UI: phase 2's parts in the circuit editor (#3899, web/js/circuit-draw-parts.js): a DIP switch, a 7-segment display, an
// LED bar, a clock source, a slide switch and a pull-up drawn; Try it: a click on a DIP lever lights a segment, a click on
// the slide switch flips it, the clock ticks in real time; the library's groups (the 74LS and the 4000 gates), a 4001
// placed and its pinout; the properties: a clock's frequency, a DIP switch's levers as saved; in Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { newCircuit } from '../../core/circuit.js';
import { generateCircuit } from '../../core/circuit-hdl.js';
import * as E from '../../core/circuit-edit.js';
import { PARTS, PART_ORDER } from '../../core/circuit-parts.js';


let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .circuit-editor';

// a DIP switch's levers 1 and 2 from + to a display's a and b; a clock on an LED bar's first light; a slide switch
// between the rails on the bar's second light
function panel() {
  let m = newCircuit('panel');
  const ops = [['addPart', { type: 'dip-4', at: 'BB1.f3', id: 'S1', label: 'sw' }], ['addWire', { from: 'BB1.j3', to: 'BB1.bp3' }], ['addWire', { from: 'BB1.j4', to: 'BB1.bp4' }],
    ['addWire', { from: 'BB1.bp1', to: 'BB1.tp1', via: [[-2, 15], [-2, -4]] }],
    ['addPart', { type: 'seg7-cc', at: 'BB1.h12', id: 'DS1', label: 'hex' }], ['addWire', { from: 'BB1.a3', to: 'BB1.a15' }], ['addWire', { from: 'BB1.a4', to: 'BB1.b16' }], ['addWire', { from: 'BB1.e14', to: 'BB1.tn14' }],
    ['addPart', { type: 'clock', at: [-8, 20], id: 'CK1', label: 'clk' }], ['addPart', { type: 'led-bar-10', at: 'BB1.f20', id: 'D2', label: 'bar' }],
    ['addWire', { from: 'CK1.out', to: 'BB1.j20' }], ['addWire', { from: 'BB1.a20', to: 'BB1.tn20' }], ['addWire', { from: 'BB1.a21', to: 'BB1.tn21' }],
    ['addPart', { type: 'spdt', at: [34, 4], id: 'S2', label: 'sel' }], ['addWire', { from: 'S2.A', to: 'BB1.tn30', via: [[34, -3]] }], ['addWire', { from: 'S2.B', to: 'BB1.tp30', via: [[36, -4]] }],
    ['addWire', { from: 'S2.C', to: 'BB1.j21', via: [[35, 12], [20, 12]] }],
    ['addPart', { type: 'pull-up', at: [30, 20], id: 'R1' }], ['addWire', { from: 'R1.out', to: 'BB1.bp30' }]];
  for (const [f, a] of ops) { const r = E[f](m, a); if (r.error) throw new Error(`${f}: ${r.error}`); m = r.model; }
  return E.setPartProps(m, 'CK1', { hz: 20 }).model;
}
const litSegs = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} [data-id=DS1] .circ-seg.lit`)].map((s) => s.dataset.seg), ED);
const litBars = (page) => page.eval((ed) => document.querySelectorAll(`${ed} [data-id=D2] .circ-bar`).length && [...document.querySelectorAll(`${ed} [data-id=D2] .circ-bar`)].map((b) => (b.classList.contains('lit') ? 1 : 0)).join(''), ED);
// the selected part's details (#4126): their title, what it does, their rows (a list's lines joined by ;), its pins
const info = (page) => page.eval((ed) => {
  const b = document.querySelector(`${ed} .circ-selection .circ-info`);
  return { title: b.querySelector('.circ-lib-title').textContent, about: b.querySelector('.circ-note')?.textContent ?? null,
    rows: [...b.querySelectorAll('.circ-info-rows tr')].map((r) => { const d = r.querySelector('td'), l = [...d.querySelectorAll('div')]; return [r.querySelector('th').textContent, l.length ? l.map((x) => x.textContent).join('; ') : d.textContent]; }),
    pins: [...b.querySelectorAll('.circ-info-pins tr')].map((r) => [...r.cells].map((c) => c.textContent)) };
}, ED);
const centre = (page, sel) => page.eval((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);

uiTest('Circuit editor, phase 2\'s parts: a DIP switch, a display, an LED bar, a clock, a slide switch; tried live; the library and the properties; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'PartsPj', start: 'circuit', top: '', files: { 'src/panel.circ.json': JSON.stringify(panel(), null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('PartsPj');
  await page.eval(() => window.SilinxApp.openFile('src/panel.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=DS1] .circ-seg`), [ED], { what: 'the display drawn' });
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .doc-status .ds-f`)].map((f) => f.textContent), ED), ['0 IC(s) · 3 input(s) · 2 display(s) · 17 wire(s)']);
  assert.equal(await page.eval((ed) => document.querySelectorAll(`${ed} [data-id=S1] .circ-dip-lever`).length, ED), 4);
  // Try it: nothing lit; lever 1 on: segment a; lever 2 on: b too
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'trying it' });
  assert.deepEqual(await litSegs(page), []);
  await page.click(await centre(page, `${ED} [data-id=S1] .circ-dip-lever[data-lever="0"]`));
  await page.waitFor((ed) => document.querySelectorAll(`${ed} [data-id=DS1] .circ-seg.lit`).length === 1, [ED], { what: 'segment a lit' });
  await page.click(await centre(page, `${ED} [data-id=S1] .circ-dip-lever[data-lever="1"]`));
  await page.waitFor((ed) => document.querySelectorAll(`${ed} [data-id=DS1] .circ-seg.lit`).length === 2, [ED], { what: 'segments a and b lit' });
  assert.deepEqual(await litSegs(page), ['a', 'b']);
  // the clock (20 Hz) blinks the bar's first light; the slide switch lights its second
  const seen = new Set();
  // (for up to 3 s, not a count of looks: a slow page's live run may take longer to tick, #4425)
  for (const end = Date.now() + 3000; Date.now() < end && seen.size < 2;) { seen.add((await litBars(page))[0]); await new Promise((r) => setTimeout(r, 30)); }
  assert.deepEqual([...seen].sort(), ['0', '1'], 'the clock ticking');
  assert.equal((await litBars(page))[1], '0');
  await page.click(await centre(page, `${ED} [data-id=S2] .circ-sw-body`));
  await page.waitFor((ed) => document.querySelectorAll(`${ed} [data-id=D2] .circ-bar`)[1].classList.contains('lit'), [ED], { what: 'the slide switch on: light 2' });
  await page.click(`${ED} .circ-sim-btn`);
  // the library: the 74LS and the 4000 gates; a 4001 placed, its pinout
  // (the Parts panel's categories, #4062: a title, then its parts; a circuit of a Circuit project, the bench's (an FPGA
  // takes none, #8042): its boards, chips (folded, none drawn), instruments and shields too, #7716; the project's own
  // modules first, each a part, its one module here)
  const groups = await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title > span:first-child`)].map((g) => [g.textContent, document.querySelectorAll(`${ed} .circ-lib-part[data-group="${g.textContent}"]`).length]), ED);
  // (every board of the parts' own list, once each, #9487)
  const boards = PART_ORDER.filter((t) => PARTS[t].kind === 'board');
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-part[data-group="Boards"]`)].map((b) => b.dataset.part), ED), boards);
  assert.equal(new Set(boards).size, boards.length);
  assert.deepEqual(groups, [['Project modules', 1], ['Breadboards', 2], ['Power', 3], ['Boards', boards.length], ['Chips', 0], ['Instruments', 2], ['Shields', 1], ['Inputs', 13], ['Outputs', 11], ['Analog', 12], ['Gates (74LS)', 50], ['Gates (4000)', 21], ['MSI (74LS, 4000)', 52], ['Sequential (74LS, 4000)', 85], ['Project parts', 0], ['KiCad catalogue', 0]]);   // (the KiCad catalogue folded at first, #4305; the project's part packages with their Import Part… and New Part…, #6394; the Shields, #6321; a System's Instruments, #6433)
  await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="4001"]`).scrollIntoView({ block: 'center' }), ED);   // (the library scrolls)
  await page.click(`${ED} .circ-lib-part[data-part="4001"]`);
  const free = await page.eval((ed) => { const r = document.querySelector(`${ed} .circ-canvas`).getBoundingClientRect(); return { x: r.left + r.width * 0.75, y: r.top + 24 }; }, ED);
  assert.equal(await page.eval((p) => document.elementFromPoint(p.x, p.y)?.closest('[data-kind]') || null, free), null, 'an empty place of the canvas');
  await page.click(free);
  await page.waitFor((ed) => /^1 IC/.test(document.querySelector(`${ed} .doc-status .ds-f`).textContent), [ED], { what: 'a 4001 placed' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-selection h3`).textContent, ED), 'U1: Quad 2-input NOR');
  // (its pinout: pin 1 beside 14, 2 beside 13 …, as the chip seen from above)
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-pinout`).textContent, ED), 'CD4001B: pinout1A114VDD1B2134B1Y3124A2Y4114Y2A5103Y2B693BVSS783A');
  // (its details, #4126: Part info)
  assert.deepEqual(await info(page), { title: 'Part info', about: null, rows: [['Chip', 'CD4001B'], ['Family', '4000 (CMOS)'], ['Package', 'DIP-14'], ['Supply', 'VDD 14, VSS 7'],
    ['Logic', '1Y = NOR(1A, 1B); 2Y = NOR(2A, 2B); 3Y = NOR(3A, 3B); 4Y = NOR(4A, 4B)'], ['Typical delay', '60 ns'], ['An input left open', 'Reads X (unknown): connect every CMOS input']], pins: [] });
  await page.menu('Edit', 'Undo');
  await page.waitFor((ed) => /^0 IC/.test(document.querySelector(`${ed} .doc-status .ds-f`).textContent), [ED], { what: 'undone' });
  // the properties: the clock's frequency, the DIP switch's levers as saved (Try it starts from them)
  await page.click(await centre(page, `${ED} [data-id=CK1] .circ-supply-body`));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-hz-in`), [ED], { what: 'the clock selected' });
  assert.deepEqual(await info(page), { title: 'Part info', about: 'Drives its output to 1 and 0 in turn, at its frequency. An input of the HDL.', rows: [], pins: [['1', 'out', 'output']] });
  await page.fill(`${ED} .circ-hz-in`, '2.5');
  await page.waitFor((ed) => /clk 2\.5 Hz/.test(document.querySelector(`${ed} [data-id=CK1]`).textContent), [ED], { what: 'its frequency' });
  await page.click(await centre(page, `${ED} [data-id=S1] .circ-dip-body`));
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-on-in`).length === 4, [ED], { what: 'the DIP switch selected' });
  await page.click(`${ED} .circ-on-in`, { index: 2 });
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=S1] .circ-dip-lever[data-lever="2"]`).classList.contains('on'), [ED], { what: 'lever 3 on' });
  await page.eval(() => window.SilinxApp.saveAll());
  await page.waitFor(() => !window.Silinx.active?.dirty, [], { what: 'saved' });
  const m = JSON.parse(await readWs(env, 'PartsPj', 'src/panel.circ.json'));
  assert.deepEqual([m.parts.find((p) => p.id === 'CK1').hz, m.parts.find((p) => p.id === 'S1').on], [2.5, [false, false, true, false]]);
  // (its HDL made from it: a module of the bench has no HDL file, #8219)
  assert.match(generateCircuit(m, 'vhdl').code, /^    sw_1 : in std_logic;$/m);
  assert.ok(!(await page.eval(() => window.Silinx.fileTree)).includes('src/panel.vhd'));
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title > span:first-child`)].some((t) => t.textContent === 'Portas (4000)'), [ED], { what: 'the library in Portuguese' });
  assert.deepEqual(await page.eval((ed) => ['dip-4', 'seg7-cc', '7430', '4001', '7403'].map((t) => document.querySelector(`${ed} .circ-lib-part[data-part="${t}"]`).textContent), ED),
    ['Interruptor DIP (4)', 'Mostrador de 7 segmentos, cátodo comum', '7430 Uma porta NAND de 8 entradas', '4001 Quatro portas NOR de 2 entradas', '7403 Quatro portas NAND de 2 entradas, coletor aberto']);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-on`).closest('label').firstChild.textContent, ED), 'Alavancas ligadas');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });

uiTest('Circuit editor, the MSI ICs (#3900): a 7447 from the library\'s MSI group placed, its pinout with its active low pins barred; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'MsiPj', start: 'circuit', top: '', files: { 'src/m.circ.json': JSON.stringify(newCircuit('m'), null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('MsiPj');
  await page.eval(() => window.SilinxApp.openFile('src/m.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="7447"]`), [ED], { what: 'the library' });
  const group = (title) => page.eval((ed, t) => [...document.querySelectorAll(`${ed} .circ-lib-part[data-group="${t}"]`)].map((b) => b.dataset.part), ED, title);
  assert.deepEqual(await group('MSI (74LS, 4000)'), ['7447', '7448', '74138', '74139', '74151', '74153', '74157', '7483', '74283', '7485',
    '7442', '74145', '4028', '74137', '74237', '74238', '74154', '74155', '74156', '7446', '7449', '74246', '74247', '74248', '74249', '4056', '4543', '74147', '74148', '74348', '74923',
    '74158', '74257', '74258', '74251', '74253', '74352', '74353', '74298', '74398', '74399', '74181', '74182', '74280', '74688',
    '4016', '4066', '4051', '4052', '4053', '14529', '743861']);   // (#4397's decoders, encoders, multiplexers…, #9236's, #9237's switches)
  assert.deepEqual(await group('Sequential (74LS, 4000)'), ['7474', '7476', '74112', '7490', '7493', '74161', '74163', '74191', '74193', '74164', '74165', '74194', '74595', '4511', '4017',
    '7473', '7478', '74107', '74109', '74113', '74114', '4013', '4027', '7475', '7477', '74375', '74279', '74174', '74175', '74273', '74377', '74378', '74379', '74173', '74373', '74374', '74573', '74574',
    '74160', '74162', '74168', '74169', '74190', '74192', '74196', '74197', '74290', '74293', '74390', '74393', '7492', '74590', '74469', '748154', '4020', '4040', '4022', '4029', '4510', '4518', '4520', '4060', '4033',
    '7491', '7495', '74166', '74195', '74295', '74594', '74596', '4021', '74670', '74170', '74259', '74256', '74395', '74121', '74122', '74123', '74HC123', '74AHCT123', '74221', '4098', '4528', '4538']);   // (#4397's flip-flops, latches and registers, counters, shift registers, memories, #9236's)
  await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="7447"]`).scrollIntoView({ block: 'center' }), ED);
  await page.click(`${ED} .circ-lib-part[data-part="7447"]`);
  const free = await page.eval((ed) => { const r = document.querySelector(`${ed} .circ-canvas`).getBoundingClientRect(); return { x: r.left + r.width * 0.75, y: r.top + 40 }; }, ED);
  await page.click(free);
  await page.waitFor((ed) => /^1 IC/.test(document.querySelector(`${ed} .doc-status .ds-f`).textContent), [ED], { what: 'a 7447 placed' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-selection h3`).textContent, ED), 'U1: BCD to 7-segment decoder/driver, open collector, active low');
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-pinout tr`)].slice(0, 3).map((r) => r.textContent), ED), ['B116VCC', 'C215f', 'LT̅314g']);
  assert.deepEqual((await info(page)).rows.slice(4), [['Typical delay', '50 ns'], ['Outputs', 'Open collector'], ['An input left open', 'Reads 1 (a TTL input)']]);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection h3`).textContent === 'U1: Descodificador BCD para 7 segmentos, coletor aberto, ativo a 0', [ED], { what: 'in Portuguese' });
  assert.deepEqual(await info(page), { title: 'Informação da peça', about: null, rows: [['Circuito integrado', 'SN74LS47'], ['Família', '74LS (TTL)'], ['Encapsulamento', 'DIP-16'], ['Alimentação', 'VCC 16, GND 8'],
    ['Atraso típico', '50 ns'], ['Saídas', 'Coletor aberto'], ['Uma entrada deixada no ar', 'Lê 1 (uma entrada TTL)']], pins: [] });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="74138"]`).textContent, ED), '74138 Descodificador de 3 para 8 linhas');
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="74595"]`).textContent, ED), '74595 Registo de deslocamento de 8 bits com latches de saída, 3 estados');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 90000 });
