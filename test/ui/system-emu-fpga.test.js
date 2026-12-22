// UI (#8051, phase 3a): a bench's FPGA board in the System Emulator with the Board Emulator's peripherals. uart-fpga's
// Basys2: its serial terminal under its board, what BTN0 makes it send shown (at 9600 baud), its pins said in the console,
// Clear; at 1200 baud the same message is not read. vga-fpga's: its VGA monitor (640×480) drawn, its refresh rate under it.
// No warnings; Portuguese (its boxes' names, the console's line). On the bench's Try it (#8372 phase 6g, #8503: the old
// Try it view gone): its FPGA's box in the Try it panel's body, its run's controls in the Try it bar, its power switch on
// the board's drawing.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryBenchItself, boardArtOf, clickOnBoard } from './try-device.js';
import { oldSystemProject } from './old-system.js';
import { example, exampleUcf } from '../examples-lib.mjs';
import { slowWarning } from '../../core/emulation-load.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
// (the Try it panel: its bar's controls, its body's boxes, #8372)
const EMU = '.doc:not([hidden]) .circuit-editor .circ-simbar';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
// the console's warnings and errors, but the run's own line of a slow runner (#9071): the emulation slowed down to keep up
// (#7199, said once when a run stays below half its rate, as CI's and a throttled CPU's do), matched as slowWarning says it,
// at any rate and device count, in either edition; every other warning still asserted exactly
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SLOW_BASE = slowWarning(7, 0.25), SLOW_TAIL = slowWarning(7, 0.25, { browser: true }).slice(SLOW_BASE.length);
const SLOW_LINE = new RegExp(`^WARNING: Try it: bench: ${esc(SLOW_BASE).replace('0\\.25', '[\\d.]+').replace('7 devices', '\\d+ devices?')}(${esc(SLOW_TAIL)})?$`);
const warnings = (said) => said.filter((l) => /^(WARNING|ERROR)/.test(l) && !SLOW_LINE.test(l));
// (the event-driven engine's warning on its serial terminal, said once the bench runs again on it: waited for, not read
// once with its ready line, #9071)
const NEEDS_COMPILED = (id) => `WARNING: Try it: bench: ${id}: the serial terminal needs the compiled engine (the event-driven one is too slow for a frame).`;
const waitNeedsCompiled = (page, id) => page.waitFor((t) => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent === t), [NEEDS_COMPILED(id)], { what: 'the serial terminal\'s warning', timeout: 60000 });
// a multi-device project whose bench holds the example's FPGA alone, on the Basys2 with its pins (its System migrated
// onto its bench when it opens, as a project of before format 6, #7925)
async function benchOf(name, ex, { uart = false } = {}) {
  const e = example(ex), { text } = exampleUcf(ex, { board: 'basys2', variant: '250' });
  const pins = Object.fromEntries([...text.matchAll(/^NET "([^"]+)"\s+LOC = "([^"]+)"/gm)].map((m) => [m[1], m[2]]));
  // (and a serial terminal, so that the bench holds more than one device's: on the FPGA's UART, or alone)
  const sys = { format: 'silinx-system', version: 2, name: 'lab', nodes: [
    { id: 'fpga', kind: 'fpga', module: e.project.top, board: 'basys2', variant: '250', pins, x: 0, y: 0, interfaces: uart ? [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx', baud: 9600, frame: '8N1' }] : [] },
    { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }], x: 300, y: 0 }],
  links: uart ? [{ id: 'console', kind: 'uart', a: 'term.serial', b: 'fpga.uart' }] : [] };
  const files = Object.fromEntries(e.design.map((f) => [`fpga/${f.path.split('/').pop()}`, f.text]));
  await makeProject(env, { name, files: { ...files, 'lab.sys.json': JSON.stringify(sys, null, 2) } });
  oldSystemProject(env, name);
}
// (the bench's own Try it, running once ready; its FPGA node's id. In the page, window.__board(node): what that node's
// board or terminal shows on the run, the editor's sim()'s; window.__now(): the run's time, ps)
async function emulate(page) {
  await tryBenchItself(page);
  await page.waitFor((e) => document.querySelector(`${e} .sysemu-run`)?.textContent === '⏸ Pause', [EMU], { what: 'running once ready', timeout: 90000 });
  await page.eval(() => {
    const ed = () => window.Silinx.active.circuitEditor;
    window.__part = (n) => ed().getModel().parts.find((q) => (q.label || q.id) === n)?.id;
    window.__board = (n) => ed().sim().boards()[window.__part(n)] ?? null;
    window.__now = () => ed().sim().time * 1000;
  });
  return 'fpga';
}
// (BTN0 held until the design sent its message: the bench's terminal, on its UART at 9600 baud, has it the `k`th time;
// waited for by the run's own time, 1 s of it (its debouncer's and its 19 ms message's many times over), not by a fixed
// 60 s of real time, which a slow runner's paced run had not reached, #8628)
async function press(page, id, k) {
  const t0 = await page.eval((n) => { window.Silinx.active.circuitEditor.sim().board(window.__part(n), 'btn', 0, true); return window.__now(); }, id);
  const got = await page.waitFor((k, t) => {
    if ((window.__board('term')?.text ?? '').split('Hello from Silinx!').length > k) return 'sent';
    return window.__now() > t + 1e12 ? `not sent in 1 s of the run (${JSON.stringify(window.__board('term')?.text ?? '')})` : null;
  }, [k, t0], { what: `its message (${k})`, timeout: 240000 });
  assert.equal(got, 'sent', `its message (${k})`);
  await page.eval((n) => window.Silinx.active.circuitEditor.sim().board(window.__part(n), 'btn', 0, false), id);
  // (let go for 100 ms of the run's time, past its debouncer, before the next press: from when the run lets it go, not
  // from the call: held down until the design had a real press, it is drawn down until then, #3109, #8457. Counted from
  // the call, the next press could come right after the run let go, on a slow runner before the debouncer saw it: one long
  // press, no second message, #9153)
  await page.waitFor((n) => window.__board(n)?.ins?.btn0 === false, [id], { what: 'the button let go by the run', timeout: 120000 });
  const t1 = await page.eval(() => window.__now());
  await page.waitFor((t) => window.__now() > t + 100e9, [t1], { what: 'let go', timeout: 120000 });
}
const serialOut = (page, id) => page.eval((e, n) => document.querySelector(`${e} [data-node="${n}"] .emu-serial-out`)?.textContent ?? null, EMU, id);

uiTest('#8051 phase 3a the System Emulator\'s FPGA board: its serial terminal (uart-fpga), BTN0\'s message at 9600 baud, not at 1200; Clear; Portuguese', E, async (page) => {
  await benchOf('EmuSerial', 'uart-fpga', { uart: true });
  await page.setViewport(1440, 900);
  await page.openProject('EmuSerial');
  const id = await emulate(page);
  assert.equal(await serialOut(page, id), '', 'its terminal under its board, empty');
  assert.equal(await page.eval((e, n) => document.querySelector(`${e} [data-node="${n}"] .emu-serial h4`).textContent, EMU, id), 'Serial terminal');
  assert.equal(await page.eval((e, n) => document.querySelector(`${e} [data-node="${n}"] .emu-serial select`).value, EMU, id), '9600');
  await press(page, id, 1);
  await page.waitFor((e, n) => document.querySelector(`${e} [data-node="${n}"] .emu-serial-out`)?.textContent === 'Hello from Silinx!\n', [EMU, id], { what: 'its message', timeout: 30000 });
  // Clear; at 1200 baud its message is not read as it was sent
  await page.click(`${EMU} [data-node="${id}"] .emu-serial .btn`);
  assert.equal(await serialOut(page, id), '');
  await page.eval((e, n) => { const s = document.querySelector(`${e} [data-node="${n}"] .emu-serial select`); s.value = '1200'; s.dispatchEvent(new Event('change', { bubbles: true })); }, EMU, id);
  await press(page, id, 2);
  await page.waitFor((e, n) => (document.querySelector(`${e} [data-node="${n}"] .emu-serial-out`)?.textContent ?? '').length > 0, [EMU, id], { what: 'something read', timeout: 30000 });
  await new Promise((r) => setTimeout(r, 2000));
  assert.notEqual(await serialOut(page, id), 'Hello from Silinx!\n');
  const said = await lines(page);
  assert.ok(said.some((l) => new RegExp(`^Try it: bench: ${id}: the serial terminal: TX: tx \\(pin \\S+\\) · RX: rx \\(pin \\S+\\)\\.$`).test(l)), said.join('\n'));
  assert.deepEqual(warnings(said), []);
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((e, n) => document.querySelector(`${e} [data-node="${n}"] .emu-serial h4`)?.textContent === 'Terminal série', [EMU, id], { what: 'Portuguese' });
  const pt = await lines(page);
  assert.ok(pt.some((l) => new RegExp(`^Experimentar: bancada: ${id}: o terminal série: TX: tx \\(pino \\S+\\) · RX: rx \\(pino \\S+\\)\\.$`).test(l)), pt.join('\n'));
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 600000 });

uiTest('#8051 phase 3a the System Emulator\'s FPGA board: its VGA monitor (vga-fpga), the picture drawn, its refresh rate; Portuguese', E, async (page) => {
  await benchOf('EmuVga', 'vga-fpga');
  await page.setViewport(1440, 900);
  await page.openProject('EmuVga');
  const id = await emulate(page);
  const box = `${EMU} [data-node="${id}"] .emu-vga`;
  assert.equal(await page.eval((b) => document.querySelector(`${b} h4`)?.textContent, box), 'VGA monitor (640×480)');
  await page.waitFor((b) => /^640×480 · 59\.\d+ Hz/.test(document.querySelector(`${b} .emu-vga-stat`)?.textContent ?? ''), [box], { what: 'a frame', timeout: 90000 });
  assert.equal(await page.eval((b) => document.querySelector(`${b} .emu-vga-nosig`).hidden, box), true);
  // (the picture: more than one colour on its canvas)
  const colours = await page.eval((b) => { const c = document.querySelector(`${b} canvas`), d = c.getContext('2d').getImageData(0, 0, 640, 480).data, s = new Set(); for (let k = 0; k < d.length; k += 4 * 97) s.add(`${d[k]},${d[k + 1]},${d[k + 2]}`); return s.size; }, box);
  assert.ok(colours > 1, `${colours} colours`);
  assert.deepEqual(warnings(await lines(page)), []);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((b) => document.querySelector(`${b} h4`)?.textContent === 'Monitor VGA (640×480)', [box], { what: 'Portuguese' });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });

// (#8051 phase 3b) the side panel's FPGA box: its model, its engine (the event-driven one chosen: the bench run again on it,
// its serial terminal's warning), its rates: a bench of one FPGA and no processor its clock's too (1 kHz: its clock slowed
// to a thousand cycles a second), Max speed further than that; Portuguese
uiTest('#8051 phase 3b the System Emulator\'s side panel: an FPGA\'s model and engine, its rates (Max speed, its clock\'s); Portuguese', E, async (page) => {
  await benchOf('EmuSide', 'uart-fpga', { uart: true });
  await page.setViewport(1440, 900);
  await page.openProject('EmuSide');
  const id = await emulate(page);
  const box = `${EMU} .sysemu-fpga[data-node="${id}"]`;
  // (no timing generics' table of its own: the Watch's is its look's, #8051 phase 3d)
  assert.deepEqual(await page.eval((b) => { const x = document.querySelector(b); return [x.querySelector('h4').textContent, x.querySelector('.sysemu-model').textContent, x.querySelector('.sysemu-engine').value, !!x.querySelector(':scope > table')]; }, box),
    [id, 'Model: Behavioral (RTL)', 'compiled', false]);
  assert.deepEqual(await page.eval((e) => [...document.querySelector(`${e} .sysemu-speed`).options].map((o) => [o.value, o.textContent]), EMU), [
    ['1', 'Real time'], ['max', 'Max speed'], ['0.5', '1/2 of real time'], ['0.1', '1/10 of real time'], ['0.01', '1/100 of real time'], ['0.001', '1/1000 of real time'],
    ['hz:100000', '100 kHz'], ['hz:10000', '10 kHz'], ['hz:1000', '1 kHz'], ['hz:100', '100 Hz'], ['hz:10', '10 Hz'], ['hz:1', '1 Hz']]);
  // (its time over two seconds of the wall's at a rate)
  const pick = (v) => page.eval((e, x) => { const s = document.querySelector(`${e} .sysemu-speed`); s.value = x; s.dispatchEvent(new Event('change', { bubbles: true })); }, EMU, v);
  // (from half a second after the rate is chosen: a frame in flight at the rate before lands first)
  const over = async () => { await new Promise((r) => setTimeout(r, 500)); const a = await page.eval(() => [performance.now(), window.__now()]); await new Promise((r) => setTimeout(r, 2000)); const b = await page.eval(() => [performance.now(), window.__now()]); return (b[1] - a[1]) / ((b[0] - a[0]) / 1000); };
  await pick('hz:1000');
  const period = 20000;   // (the Basys2's 50 MHz)
  const slow = await over();
  assert.ok(slow > 0.5 * 1000 * period && slow < 1.5 * 1000 * period, `1 kHz: ${slow} ps a second`);
  await pick('max');
  const fast = await over();
  assert.ok(fast > 10 * slow, `Max speed: ${fast} ps a second, 1 kHz's ${slow}`);
  // the event-driven engine chosen: the bench run again on it, its serial terminal not run (said)
  await page.eval((b) => { const s = document.querySelector(`${b} .sysemu-engine`); s.value = 'event'; s.dispatchEvent(new Event('change', { bubbles: true })); }, box);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => /^Try it: bench: .+ ready, /.test(l.textContent)).length === 2, [], { what: 'run again on the event-driven engine', timeout: 90000 });
  assert.equal(await page.eval((b) => document.querySelector(`${b} .sysemu-engine`).value, box), 'event');
  await waitNeedsCompiled(page, id);
  assert.deepEqual(warnings(await lines(page)), [NEEDS_COMPILED(id)]);
  assert.equal(await page.eval((e) => document.querySelector(`${e} .sysemu-speed`).value, EMU), 'max', 'its rate kept');
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-model`)?.textContent === 'Modelo: Comportamental (RTL)', [box], { what: 'Portuguese' });
  assert.deepEqual(await page.eval((e) => [...document.querySelector(`${e} .sysemu-speed`).options].slice(0, 3).map((o) => o.textContent), EMU), ['Tempo real', 'Velocidade máxima', '1/2 do tempo real']);
  assert.deepEqual(await page.eval((b) => [document.querySelector(`${b} .sysemu-engine-row span`).textContent, [...document.querySelector(`${b} .sysemu-engine`).options].map((o) => o.textContent)], box),
    ['Motor', ['Compilado (velocidade real)', 'Por eventos (depuração)']]);
  assert.ok((await lines(page)).includes(`WARNING: Experimentar: bancada: ${id}: o terminal série precisa do motor compilado (o por eventos é demasiado lento para uma trama).`), (await lines(page)).join('\n'));
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// (#8051 phase 3c) the line typed to an FPGA board's serial port (uart-fpga, its board's own terminal: no link on its UART):
// sent on RX, its echo shown, the last byte (the CR) on its LEDs; its power switch off: the board dark; on: its design
// started again, its LEDs off; Portuguese
uiTest('#8051 phase 3c the System Emulator\'s FPGA board: a line typed to its RX (echoed), its power switch; Portuguese', E, async (page) => {
  await benchOf('EmuRx', 'uart-fpga');
  await page.setViewport(1440, 900);
  await page.openProject('EmuRx');
  const id = await emulate(page);
  const B = `${EMU} [data-node="${id}"]`;
  const leds = () => page.eval((n) => (window.__board(n)?.leds ?? []).map((x) => (x > 0.5 ? 1 : 0)).join(''), id);
  assert.deepEqual(await page.eval((b) => [document.querySelector(`${b} .emu-serial-in`).disabled, document.querySelector(`${b} .emu-serial .emu-serial-bar:last-child .btn`).textContent], B), [false, 'Send']);
  await page.fill(`${B} .emu-serial-in`, 'Z');
  await page.key('Enter');
  await page.waitFor((b) => document.querySelector(`${b} .emu-serial-out`)?.textContent.startsWith('Z'), [B], { what: 'its echo', timeout: 60000 });
  assert.equal(await page.eval((b) => document.querySelector(`${b} .emu-serial-in`).value, B), '', 'the line sent, emptied');
  // (the CR, 0x0D, the last byte on its LEDs: LD0, LD2, LD3)
  await page.waitFor((n) => (window.__board(n)?.leds ?? []).map((x) => (x > 0.5 ? 1 : 0)).join('') === '10110000', [id], { what: 'the CR on its LEDs', timeout: 30000 });
  // its power switch (on the board's drawing, #8505) off: dark, drawn down; on: started again, its LEDs off, drawn up
  const sel = await boardArtOf(page, id);
  const knobY = () => page.eval((s) => +document.querySelector(`${s} [data-part="power"] .circ-bd-pow-knob`).getAttribute('y'), sel);
  const up = await knobY();
  await clickOnBoard(page, sel, 'power');
  await page.waitFor((n) => window.__board(n)?.off === true, [id], { what: 'off', timeout: 30000 });
  assert.ok(await knobY() > up, 'drawn off');
  assert.equal(await leds(), '');
  await clickOnBoard(page, sel, 'power');
  await page.waitFor((n) => { const s = window.__board(n); return s && !s.off && s.leds?.length === 8 && s.leds.every((x) => x < 0.5); }, [id], { what: 'on again, its LEDs off', timeout: 30000 });
  assert.equal(await knobY(), up, 'drawn on');
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((b) => document.querySelector(`${b} .emu-serial .emu-serial-bar:last-child .btn`)?.textContent === 'Enviar', [B], { what: 'Portuguese' });
  assert.equal(await page.eval((b) => document.querySelector(`${b} .emu-serial-in`).placeholder, B), 'Escreva uma linha; Enter envia-a com CR');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(warnings(await lines(page)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

// (#8051 phase 3d) an FPGA's design looked into from its side panel's box: its Watch (uart-fpga's display multiplexer's
// `sel`, its value after each run, changing), kept in the project and so shown again after the bench runs again on the
// event-driven engine; its oscilloscope's `sel(0)` on CH1, its trace drawn from the compiled engine's probes (#5383),
// then from the event-driven one's waveform; Portuguese
uiTest('#8051 phase 3d an FPGA\'s Watch and oscilloscope in the System Emulator, on both engines; Portuguese', E, async (page) => {
  await benchOf('EmuLook', 'uart-fpga');
  await page.setViewport(1440, 900);
  await page.openProject('EmuLook');
  const id = await emulate(page);
  const box = `${EMU} .sysemu-fpga[data-node="${id}"]`;
  // the Watch: `sel` added, its values (two bits and their hex) changing from run to run
  const name = await page.eval((b) => { const s = document.querySelector(`${b} .emu-watch-add`); const o = [...s.options].find((x) => /\.sel$/.test(x.textContent)); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); return o.textContent; }, box);
  await page.waitFor((b) => { const v = document.querySelector(`${b} .emu-watch-val`)?.textContent; if (/^[01]{2} \([0-3]h\)$/.test(v ?? '')) (window.__seen ??= new Set()).add(v); return (window.__seen?.size ?? 0) >= 2; }, [box], { what: 'sel\'s values, changing', timeout: 60000 });
  assert.equal(await page.eval((b) => document.querySelector(`${b} .emu-watch-name`).textContent, box), name);
  // the compiled engine: the scope's channels on its probes (#5383), their tips saying it
  assert.deepEqual(await page.eval((b) => [...document.querySelectorAll(`${b} .emu-scope select`)].map((s) => [s.disabled, /On the compiled engine, its value after each rising edge of the clock\.$/.test(s.title)]), box),
    [0, 1].map(() => [false, true]));
  await page.eval((b, n) => { const s = document.querySelector(`${b} .emu-scope-ch1`); s.value = [...s.options].find((o) => o.textContent === `${n}(0)`).value; s.dispatchEvent(new Event('change', { bubbles: true })); }, box, name);
  await page.waitFor((b) => (document.querySelector(`${b} .emu-scope-svg .circ-scope-trace.circ-scope-ch1`)?.getAttribute('d') ?? '').length > 0, [box], { what: 'CH1\'s trace on the compiled engine', timeout: 60000 });
  // the event-driven engine: run again, the Watch the project's again; `sel(0)` on CH1, its trace drawn
  await page.eval((b) => { const s = document.querySelector(`${b} .sysemu-engine`); s.value = 'event'; s.dispatchEvent(new Event('change', { bubbles: true })); }, box);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => /^Try it: bench: .+ ready, /.test(l.textContent)).length === 2, [], { what: 'run again on the event-driven engine', timeout: 90000 });
  await page.waitFor((b) => /^[01]{2} \([0-3]h\)$/.test(document.querySelector(`${b} .emu-watch-val`)?.textContent ?? ''), [box], { what: 'the Watch again, its value', timeout: 60000 });
  assert.equal(await page.eval((b) => document.querySelector(`${b} .emu-watch-name`).textContent, box), name);
  await page.eval((b, n) => { const s = document.querySelector(`${b} .emu-scope-ch1`); s.value = [...s.options].find((o) => o.textContent === `${n}(0)`).value; s.dispatchEvent(new Event('change', { bubbles: true })); }, box, name);
  await page.waitFor((b) => (document.querySelector(`${b} .emu-scope-svg .circ-scope-trace.circ-scope-ch1`)?.getAttribute('d') ?? '').length > 0, [box], { what: 'CH1\'s trace', timeout: 60000 });
  assert.equal(await page.eval((b) => document.querySelector(`${b} .emu-scope-ch1`).disabled, box), false);
  await waitNeedsCompiled(page, id);
  assert.deepEqual(warnings(await lines(page)), [NEEDS_COMPILED(id)], 'the event-driven engine\'s alone');
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((b) => document.querySelector(`${b} .emu-watch h4`)?.textContent === 'Observar', [box], { what: 'Portuguese' });
  assert.equal(await page.eval((b) => document.querySelector(`${b} .emu-scope h4`).textContent, box), 'Osciloscópio');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });
