// UI (#5449, #8475): a terminal joined to a real board over Web Serial, a fake port in the page (navigator.serial). A bench
// (an Arduino Uno and a serial terminal linked by UART, 19200 baud 7E1; the terminal a Terminal part on its drawing): its
// Try it (on the bench's drawing, #8372), the drawn terminal's row in Try it's panel: its Real Board… asks for a port among
// the Uno's USB ids, opens it at the link's baud and frame; the drawn Terminal shows what the board sends (the
// simulation's text) and sends the line typed on it to the board; Disconnect gives it back to the emulation; the board
// unplugged said; a browser with no Web Serial said in the console. Portuguese. (Before #8475, a terminal the bench's
// drawing shows had no Real Board….)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { oldSystemProject } from './old-system.js';
import { tryBenchItself } from './try-device.js';
import { avrAssemble, intelHex } from '../avr-asm.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const BAR = '.doc:not([hidden]) .try-panel', ED = '.doc:not([hidden]) .circuit-editor';
const REAL = `${BAR} .sys-term[data-term="term"] .sys-term-real`;
// the drawn terminal's part (its label or id the node's) and its text
const termPart = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => (p.label || p.id) === 'term')?.id);
const drawn = (page, id) => page.eval((i) => window.Silinx.active.circuitEditor.sim().boards()[i]?.text ?? null, id);
const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'ser', nodes: [
  { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/l.hex', interfaces: [{ name: 'Serial', kind: 'uart', baud: 19200, frame: '7E1' }], x: 0, y: 0 },
  { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 19200, frame: '7E1' }], x: 300, y: 0 },
], links: [{ id: 'console', kind: 'uart', a: 'term.serial', b: 'uno.Serial' }] }, null, 2);
const LOOP = ['loop:', 'rjmp loop'];
const lines = page => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map(l => l.textContent.trim()));

// a fake Web Serial in the page: window.__port (its open options, its writes; push(text) the board's bytes, lose())
const FAKE = () => {
  let ctl = null;
  const port = window.__port = { options: null, written: [], closed: 0, readable: null, writable: null, asked: null,
    async open(o) { port.options = o; port.readable = new ReadableStream({ start(c) { ctl = c; } }); port.writable = new WritableStream({ write(ch) { port.written.push(...ch); } }); },
    async close() { port.closed++; port.readable = null; },
    getInfo: () => ({ usbVendorId: 0x2341, usbProductId: 0x0043 }),
    push(text) { ctl.enqueue(new TextEncoder().encode(text)); },
    lose() { ctl.error(new Error('The device has been lost.')); } };
  Object.defineProperty(navigator, 'serial', { configurable: true, value: { async requestPort(o) { port.asked = o; return port; } } });
};

uiTest('#5449 a drawn terminal of the bench\'s Try it on a real board over Web Serial: its link\'s settings, the board\'s text, the line typed, Disconnect, unplugged; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CoSer', template: 'uart-fpga', files: { 'ser.sys.json': SYS, 'uno/l.hex': intelHex(avrAssemble(LOOP)) } });
  oldSystemProject(env, 'CoSer');   // (a multi-device project of before format 6, its System migrated onto its bench, #7925)
  await page.openProject('CoSer');
  await tryBenchItself(page);
  const T = await termPart(page);
  assert.ok(T, 'the terminal drawn');
  await page.waitFor((r) => document.querySelector(r), [REAL], { what: 'its Real Board…', timeout: 60000 });
  assert.equal(await page.eval((r) => document.querySelector(r).textContent, REAL), 'Real Board…');
  // (no Web Serial: said in the console, nothing joined)
  await page.eval(() => Object.defineProperty(navigator, 'serial', { configurable: true, value: undefined }));
  await page.click(REAL);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some(l => /Web Serial is not in this browser/.test(l.textContent)), [], { what: 'the refusal' });
  assert.ok((await lines(page)).includes('ERROR: Serial terminal term: Web Serial is not in this browser: a real board\'s serial port needs Chrome or Edge (not Safari, nor the iPad).'), (await lines(page)).join('\n'));
  // joined: the Uno's USB ids asked, the link's 19200 7E1
  await page.eval(FAKE);
  await page.click(REAL);
  await page.waitFor(r => document.querySelector(r)?.textContent === 'Disconnect', [REAL], { what: 'joined' });
  const port = await page.eval(() => ({ options: window.__port.options, asked: window.__port.asked }));
  assert.deepEqual(port.options, { baudRate: 19200, dataBits: 7, parity: 'even', stopBits: 1 });
  assert.deepEqual(port.asked.filters[0], { usbVendorId: 0x2341, usbProductId: 0x0043 });
  assert.equal(port.asked.filters.length, 5);
  assert.ok((await lines(page)).includes('Serial terminal term: joined to the real board of uno (USB 2341:0043, link console) at 19200 baud, 7E1, through Web Serial.'), (await lines(page)).join('\n'));
  // the board's text (its bytes as the simulation shows them) on the drawn Terminal, the line typed on it sent to the board
  await page.eval(() => window.__port.push('Hello\r\nT=21\x01'));
  await page.waitFor((i) => window.Silinx.active.circuitEditor.sim().boards()[i]?.text === 'Hello\r\nT=21\\x01', [T], { what: 'the board\'s text drawn' });
  await page.eval((ed, i) => document.querySelector(`${ed} [data-id="${i}"] [data-input="term"]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })), ED, T);
  await page.waitFor(() => document.activeElement?.classList.contains('circ-term-line'), [], { what: 'its line open' });
  await page.type('go');
  await page.key('Enter');
  await page.waitFor(() => window.__port.written.length === 3, [], { what: 'the line written' });
  assert.deepEqual(await page.eval(() => window.__port.written), [0x67, 0x6f, 0x0a]);
  await page.key('Escape');
  // (Disconnect: the port closed, the terminal the emulation's again)
  await page.click(REAL);
  await page.waitFor(r => document.querySelector(r)?.textContent === 'Real Board…', [REAL], { what: 'disconnected' });
  assert.equal(await page.eval(() => window.__port.closed), 1);
  assert.ok((await lines(page)).includes('Serial terminal term: the real board\'s serial port closed: the terminal shows the emulation again.'));
  await page.waitFor((i) => !/Hello/.test(window.Silinx.active.circuitEditor.sim().boards()[i]?.text ?? ''), [T], { what: 'the emulation\'s text again' });
  // (unplugged while joined: said)
  await page.click(REAL);
  await page.waitFor(r => document.querySelector(r)?.textContent === 'Disconnect', [REAL], { what: 'joined again' });
  await page.eval(() => window.__port.lose());
  await page.waitFor(r => document.querySelector(r)?.textContent === 'Real Board…', [REAL], { what: 'lost' });
  assert.ok((await lines(page)).includes('ERROR: Serial terminal term: the real board\'s serial port was lost (The device has been lost.): the terminal shows the emulation again.'));
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(r => document.querySelector(r)?.textContent === 'Placa Real…', [REAL], { what: 'Portuguese' });
  await page.click(REAL);
  await page.waitFor(r => document.querySelector(r)?.textContent === 'Desligar', [REAL], { what: 'Disconnect in Portuguese' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  const said = (await lines(page)).filter(l => /^(WARNING|ERROR)/.test(l));
  assert.deepEqual(said, [
    'ERROR: Serial terminal term: Web Serial is not in this browser: a real board\'s serial port needs Chrome or Edge (not Safari, nor the iPad).',
    'ERROR: Serial terminal term: the real board\'s serial port was lost (The device has been lost.): the terminal shows the emulation again.',
  ]);
  assert.deepEqual(page.console.filter(c => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map(c => c.text), []);
});
