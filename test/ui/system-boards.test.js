// UI (#5489's part 2): a System's nodes matched to the connected boards by their USB id. The local server's listing is
// a stand-in (test/fixtures/usb-devices-stub, and arduino-cli's, test/fixtures/arduino-cli-stub: config.json's paths),
// its devices in the config folder. The uart-avr project's Implement task has Connected Boards under its bench: its
// devices and each node's board in the console, exact; the Uno's USB serial written on its bench part (a USB id is
// edit_circuit's set alone, not in the Circuit editor's Properties: a bad one's refusal is test/system-usb.test.js's);
// Connected Boards again: the Uno's board with that serial missing, warned; in Portuguese; the browser edition says the
// local server lists them.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { browserEdition } from './browser-edition.mjs';
import { benchSaved } from './system-helpers.js';
import { ROOT } from '../server-helpers.js';

const STUB = path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices');
const CLI = path.join(ROOT, 'test/fixtures/arduino-cli-stub/arduino-cli');
let env;
before(async () => {
  env = await setupUi();
  if (!env?.server) return;
  const dir = env.server.configDir;
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ mode: 'silinx', editor: 'off', paths: { 'usb-devices': STUB, 'arduino-cli': CLI } }));
  fs.writeFileSync(path.join(dir, 'usb-devices.json'), JSON.stringify([{ vendor: '1443', product: '0007', serial: 'D1', name: 'Digilent USB Device' }]));
  fs.writeFileSync(path.join(dir, 'arduino-ports.json'), JSON.stringify([{ port: { address: '/dev/cu.usbmodem101', properties: { vid: '0x2341', pid: '0x0043', serialNumber: 'A1' } } }]));
});
after(async () => { await env?.teardown?.(); });
const E = () => env;
const BENCH = 'bench.circ.json';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
// the Implement task's tree (#5581): Connected Boards under the bench, run
const procs = (page) => page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].map((l) => l.textContent.trim()));
async function implement(page) {
  await page.implementation();
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Connected Boards'), [], { what: 'the Implement task\'s Connected Boards' });
}
const runBoards = (page) => page.treeRow('#procs', 'Connected Boards', { exact: true, dbl: true });
const runs = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => /^Process "Connected Boards" completed successfully( with \d+ warning\(s\))?$/.test(l.textContent)).length);   // (the runs, with warnings or none)

uiTest('#5489 Connected Boards: the System\'s nodes and their boards by USB id; a node\'s USB serial on its bench part; Portuguese; the browser edition', E, async (page) => {
  if (process.platform === 'win32') return;   // (the stand-ins are scripts run by their #! line)
  await makeProject(env, { name: 'SysBoards', template: 'uart-avr' });
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.openProject('SysBoards');
  await implement(page);
  assert.deepEqual((await procs(page)).slice(0, 4), ['SysBoards', 'Build Plan', 'Connected Boards', 'Build All']);   // (the project its bench, #7660)
  await runBoards(page);
  await page.waitConsole(/^Process "Connected Boards" completed successfully$/m);
  let all = await lines(page);
  const found = ['Connected USB devices (2):', '  USB 1443:0007, serial D1 (Digilent USB Device)', '  USB 2341:0043, serial A1 (port /dev/cu.usbmodem101)',
    'The bench\'s devices:', '  fpga: USB 1443:0007, serial D1 (Digilent USB Device)', '  uno: USB 2341:0043, serial A1 (port /dev/cu.usbmodem101)'];
  assert.deepEqual(all.filter((l) => found.includes(l)), found, all.join('\n'));
  assert.deepEqual(all.filter((l) => /^(WARNING|ERROR)/.test(l)), [], 'no warning');
  // the Uno's USB serial on its bench part (the project opened again: the bench read anew)
  const bench = JSON.parse(await readWs(env, 'SysBoards', BENCH));
  bench.parts.find((p) => p.label === 'uno').usb = { serial: 'B2' };
  await env.server.api('PUT', `/api/projects/SysBoards/file?path=${encodeURIComponent(BENCH)}`, JSON.stringify(bench, null, 2));
  assert.deepEqual((await benchSaved(await readWs(env, 'SysBoards', BENCH))).nodes.find((n) => n.id === 'uno').usb, { serial: 'B2' });
  await page.openProject('SysBoards');
  await implement(page);
  // Connected Boards again: its board missing, warned (another of its kind there, #8232)
  await runBoards(page);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^Process "Connected Boards" completed successfully with 1 warning/.test(l.textContent)), [], { what: 'the second run' });
  all = await lines(page);
  // (the project's own serial number read, this computer having none; another Uno there: never taken, said, #8232)
  assert.ok(all.includes('WARNING: uno: its board (serial B2) is not connected; another Arduino Uno is (USB 2341:0043, serial A1 (port /dev/cu.usbmodem101)): use it, or identify it'), all.join('\n'));
  assert.ok(all.includes('Process "Connected Boards" completed successfully with 1 warning(s)'), all.join('\n'));
  assert.equal(await runs(page), 2);
  // Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Placas Ligadas'), [], { what: 'Portuguese' });
    // (its lines in the console too, #10298)
    const pt = await lines(page);
    for (const l of ['Dispositivos USB ligados (2):', '  USB 1443:0007, número de série D1 (Digilent USB Device)', 'Os dispositivos da bancada:', '  uno: USB 2341:0043, número de série A1 (porta /dev/cu.usbmodem101)',
      'WARNING: uno: a sua placa (número de série B2) não está ligada; está outra Arduino Uno (USB 2341:0043, número de série A1 (porta /dev/cu.usbmodem101)): use-a, ou identifique-a']) assert.ok(pt.includes(l), `${l}\n${pt.join('\n')}`);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
  // the browser edition: the local server's, said
  // (and its GitHub sign-in, for the Collaboration tab drawn again meanwhile by a git status read: the browser edition's api has it)
  await page.eval(browserEdition, true);
  await runBoards(page);
  await page.waitConsole(/^ERROR: Connected Boards: the local server lists the boards connected to its computer \(the browser edition sees only a board it was given, when it programs it\)$/m);
  await page.eval(browserEdition, false);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
