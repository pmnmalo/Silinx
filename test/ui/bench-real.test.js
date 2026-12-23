// UI (#9248): a device of a simulated bench that is its real board, over a fake Web Serial port in the page. The uart-avr
// example (an Uno and an FPGA by a UART cable): the Uno's Properties set to Real board (kept in the Simulation Properties);
// Simulate Bench: a project not trusted refused before a port is asked for; trusted, the port asked for (the Uno's USB
// ids) and opened at the cable's settings, the board's byte echoed by the simulated FPGA, the lag said; run again, the
// port not asked for; unplugged, an error, the bench going on; simulated again. The exact lines; Portuguese.
// And a device the MCP set to run in QEMU (#9773).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const TREE = '.task-sim-system', DOC = '.doc:not([hidden]) .sys-sim-doc', REAL = '.doc:not([hidden]) .circ-node-real';
const run = (page, label) => page.eval((b, l) => [...document.querySelectorAll(`${b} .row`)].find(x => x.querySelector('.lbl').textContent === l).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), TREE, label);
// (each line's text, without its buttons': a refusal's Trust Project)
const lines = page => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map(l => { const c = l.cloneNode(true); for (const b of c.querySelectorAll('button')) b.remove(); return c.textContent.trim(); }));
// (but what a busy computer adds: the bench slower than real time)
const problems = async page => (await lines(page)).filter(l => /^(WARNING|ERROR)/.test(l) && !/^WARNING: Simulate Bench: uno: the bench is slower than real time/.test(l));
const choose = (page, v) => page.eval((s, x) => { const e = document.querySelector(s); e.value = x; e.dispatchEvent(new Event('change', { bubbles: true })); }, REAL, v);

// a fake Web Serial in the page: window.__port (asked: how many times; push(text) the board's bytes, lose())
const FAKE = () => {
  let ctl = null;
  const port = window.__port = { options: null, written: [], closed: 0, asked: [], readable: null, writable: null,
    async open(o) { port.options = o; port.readable = new ReadableStream({ start(c) { ctl = c; } }); port.writable = new WritableStream({ write(b) { port.written.push(...b); } }); },
    async close() { port.closed++; port.readable = null; },
    getInfo: () => ({ usbVendorId: 0x2341, usbProductId: 0x0043 }),
    push(text) { ctl.enqueue(new TextEncoder().encode(text)); }, lose() { ctl.error(new Error('The device has been lost.')); } };
  Object.defineProperty(navigator, 'serial', { configurable: true, value: { async requestPort(o) { port.asked.push(o); return port; } } });
};

uiTest('#9248 a device set to its real board in its Properties: Simulate Bench over its serial port, a project not trusted refused, unplugged, simulated again; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'RealUno', template: 'uart-avr' });
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.openProject('RealUno');
  await page.eval(FAKE);
  const saved = () => JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'RealUno', 'silinx.json'), 'utf8')).system?.simulate ?? null;
  const kept = async want => { for (let k = 0; k < 100 && JSON.stringify(saved()) !== JSON.stringify(want); k++) await new Promise(r => setTimeout(r, 100)); assert.deepEqual(saved(), want); };
  // its Properties, on the bench
  const props = () => page.eval(async () => { const { shownSystem } = await import('/js/design-bench.js'); await (await import('/js/device-menu.js')).deviceProperties(shownSystem().system.nodes.find(n => n.id === 'uno')); });
  await props();
  await page.waitFor(s => document.querySelector(s), [REAL], { what: 'its field' });
  assert.deepEqual(await page.eval(s => { const e = document.querySelector(s); return [e.value, ...[...e.options].map(o => o.textContent)]; }, REAL), ['', 'Simulated', 'Real board']);
  await choose(page, 'real');
  await kept({ real: ['uno'] });
  await page.waitConsole(/^uno: its real board in Simulate Bench, on a serial port chosen when it runs$/m);
  // not trusted: refused, no port asked for
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(b => [...document.querySelectorAll(`${b} .lbl`)].some(l => l.textContent === 'Simulate Bench'), [TREE], { what: 'the tree' });
  await page.eval(() => { const { S } = window.SilinxApp; window.__pj = S.project; S.project = { ...S.project, trusted: false }; });
  await run(page, 'Simulate Bench');
  const REFUSED = 'ERROR: Simulate Bench: project \'RealUno\' came from outside (imported): a real board on the bench runs only once you trust it (Trust Project, in the console when the project opens)';
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some(l => /a real board on the bench runs only once/.test(l.textContent)), [], { what: 'the refusal' });
  assert.equal(await page.eval(() => window.__port.asked.length), 0);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln-trust')].map(b => [b.textContent, b.dataset.trust])), [['Trust Project', 'RealUno']]);
  await page.eval(() => { window.SilinxApp.S.project = window.__pj; });
  // trusted: the port asked for, opened, the board said; its byte echoed by the FPGA
  await run(page, 'Simulate Bench');
  await page.waitFor(() => window.__port.options, [], { what: 'its port open', timeout: 60000 });
  assert.deepEqual(await page.eval(() => [window.__port.options, window.__port.asked.length, window.__port.asked[0].filters[0]]),
    [{ baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1 }, 1, { usbVendorId: 0x2341, usbProductId: 0x0043 }]);
  await page.eval(() => window.__port.push('A'));
  await page.waitFor(d => document.querySelector(d)?.closest('.doc')?.querySelector('.doc-status')?.textContent === 't = 100 ms', [DOC], { what: 'its run', timeout: 60000 });
  await page.waitFor(() => window.__port.written.includes(65), [], { what: 'the FPGA\'s echo on the board\'s port' });
  const said = await lines(page);
  assert.ok(said.includes('Simulate Bench: uno is the real board on USB 2341:0043 (9600 baud, 8N1): the bench runs in real time.'), said.join('\n'));
  assert.ok(said.some(l => /^Simulate Bench: the bench was at most \d+ ms behind real time(, \d+ ms of it not caught up)?\.$/.test(l)), said.join('\n'));
  assert.deepEqual(await problems(page), [REFUSED]);
  // run again: the same port, closed first; unplugged while it runs: said, the bench going on
  // (the first run's time gone before its port is closed: a time shown from then on is the second run's, #10201)
  await page.eval(d => { const p = window.__port, close = p.close; p.close = () => { p.shown = document.querySelector(d)?.closest('.doc')?.querySelector('.doc-status')?.textContent; p.close = close; return close(); }; }, DOC);
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await run(page, 'Simulate Bench');
  await page.waitFor(d => window.__port.closed === 1 && document.querySelector(d)?.closest('.doc')?.querySelector('.doc-status')?.textContent === 't = 100 ms', [DOC], { what: 'its second run', timeout: 60000 });
  assert.deepEqual(await page.eval(() => [window.__port.asked.length, window.__port.shown]), [1, '']);
  await page.eval(() => window.__port.lose());
  await page.eval(d => document.querySelector(`${d} .sys-run-for`).click(), DOC);
  await page.waitFor(d => document.querySelector(d)?.closest('.doc')?.querySelector('.doc-status')?.textContent === 't = 200 ms', [DOC], { what: 'on without it', timeout: 60000 });
  assert.deepEqual(await problems(page), [REFUSED, 'ERROR: Simulate Bench: uno: no longer connected: The device has been lost.']);
  // in Portuguese; simulated again
  const pt = await page.eval(async () => { const i = await import('/js/i18n.js'); i.setLanguage('pt'); try { return ['In Simulate Bench', 'Real board', 'uno: no longer connected: The device has been lost.', 'the bench was at most 12 ms behind real time.'].map(i.t); } finally { i.setLanguage('en'); } });
  assert.deepEqual(pt, ['Em Simular a Bancada', 'Placa real', 'uno: já não está ligado: The device has been lost.', 'a bancada esteve no máximo 12 ms atrasada em relação ao tempo real.']);
  await props();
  await page.waitFor(s => document.querySelector(s)?.value === 'real', [REAL], { what: 'its field, as kept' });
  await choose(page, '');
  await kept(null);
  await page.waitConsole(/^uno: simulated in Simulate Bench$/m);
  assert.deepEqual(page.console.filter(c => ['warning', 'warn', 'error'].includes(c.type)).map(c => c.text), []);
});

// the choice made as soon as its field is there, before the project's own is read: kept, not set back (#9773's first form lost it)
uiTest('#9773 regression: Real board chosen at once, as its field appears: kept', E, async (page) => {
  await makeProject(env, { name: 'AtOnce', template: 'uart-avr' });
  await page.openProject('AtOnce');
  const saved = () => JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'AtOnce', 'silinx.json'), 'utf8')).system?.simulate ?? null;
  await page.eval(async s => {
    new MutationObserver((_, o) => { const e = document.querySelector(s); if (e) { o.disconnect(); e.value = 'real'; e.dispatchEvent(new Event('change', { bubbles: true })); } }).observe(document.body, { childList: true, subtree: true });
    const { shownSystem } = await import('/js/design-bench.js');
    await (await import('/js/device-menu.js')).deviceProperties(shownSystem().system.nodes.find(n => n.id === 'uno'));
  }, REAL);
  await page.waitConsole(/^uno: (its real board|simulated) in Simulate Bench/m);
  assert.deepEqual([saved(), await page.eval(s => document.querySelector(s).value, REAL)], [{ real: ['uno'] }, 'real']);
  assert.deepEqual(await problems(page), []);
});

// an ESP32 the MCP set to run in QEMU (#9773): its Properties say it, not Simulated; Simulate Bench warns that it is
// simulated here; its real board chosen, its QEMU left, then simulated, no word more; Portuguese
uiTest('#9773 a device set to run in QEMU by the MCP: In QEMU in its Properties, its simulation here warned of; Real board, then Simulated in its place', E, async (page) => {
  await makeProject(env, { name: 'QemuEsp', template: 'uart-fpga-esp32' });
  const file = path.join(env.server.workspace, 'QemuEsp', 'silinx.json'), pj = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...pj, system: { ...pj.system, simulate: { qemu: { esp: 'esp/flash.bin' } } } }, null, 2));
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.openProject('QemuEsp');
  const saved = () => JSON.parse(fs.readFileSync(file, 'utf8')).system?.simulate ?? null;
  const kept = async want => { for (let k = 0; k < 100 && JSON.stringify(saved()) !== JSON.stringify(want); k++) await new Promise(r => setTimeout(r, 100)); assert.deepEqual(saved(), want); };
  const field = () => page.eval(s => { const e = document.querySelector(s); return [e.value, ...[...e.options].map(o => o.textContent)]; }, REAL);
  await page.eval(async () => { const { shownSystem } = await import('/js/design-bench.js'); await (await import('/js/device-menu.js')).deviceProperties(shownSystem().system.nodes.find(n => n.id === 'esp')); });
  await page.waitFor(s => document.querySelector(s)?.value === 'qemu', [REAL], { what: 'its field, In QEMU' });
  assert.deepEqual(await field(), ['qemu', 'Simulated', 'Real board', 'In QEMU']);
  // run: simulated here, said once, nothing else wrong
  const simulate = async () => {
    await page.click('#task-switch .task-btn[data-task="sim"]');
    await page.waitFor(b => [...document.querySelectorAll(`${b} .lbl`)].some(l => l.textContent === 'Simulate Bench'), [TREE], { what: 'the tree' });
    await run(page, 'Simulate Bench');
    await page.waitFor(d => document.querySelector(d)?.closest('.doc')?.querySelector('.doc-status')?.textContent === 't = 100 ms', [DOC], { what: 'its run', timeout: 60000 });
  };
  await simulate();
  const WARNED = 'WARNING: Simulate Bench: esp: set to run its firmware in QEMU, which only the MCP server\'s simulate does: its MicroPython is simulated here';
  assert.deepEqual(await problems(page), [WARNED]);
  assert.equal(await page.eval(async () => { const i = await import('/js/i18n.js'); i.setLanguage('pt'); try { return i.t('In QEMU'); } finally { i.setLanguage('en'); } }), 'No QEMU');
  // its real board in its place: its QEMU left, no longer offered; simulated: nothing kept, no warning more
  await page.eval(async () => { const { shownSystem } = await import('/js/design-bench.js'); await (await import('/js/device-menu.js')).deviceProperties(shownSystem().system.nodes.find(n => n.id === 'esp')); });
  await page.waitFor(s => document.querySelector(s)?.value === 'qemu', [REAL], { what: 'its field again' });
  await choose(page, 'real');
  await kept({ real: ['esp'] });
  assert.deepEqual(await field(), ['real', 'Simulated', 'Real board']);
  await choose(page, '');
  await kept(null);
  await page.waitConsole(/^esp: simulated in Simulate Bench$/m);
  assert.deepEqual(await problems(page), [WARNED]);
  assert.deepEqual(page.console.filter(c => ['warning', 'warn', 'error'].includes(c.type)).map(c => c.text), []);
});
