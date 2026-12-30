// UI (#7946): a bench's Try it builds its microcontroller's firmware first (#7787), by its Build. The clock-pic24 example
// made by an assistant (an untrusted project, made through the MCP server): its C built by Silinx's XC16 in WebAssembly,
// which runs in its sandbox and asks no trust, then run on the bench (before, the Build refused every untrusted project
// and the run said only that the firmware did not build). Its C broken: XC16's error by file and line listed before the
// run's ERROR, the console's filter turned to the Build's lines, the Errors tab's rows exact. A compiler of this computer
// (arduino-cli, named in config.json) still refused for the untrusted clock-arduino: why, an ERROR line and an entry of
// the Errors tab with its Trust Project button, before the run's ERROR.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { XC16_OPEN, XC16_OPEN_NAME } from '../../core/xc16-pin.js';

// (Silinx's XC16 kept once in the tests' shared folder, the server's too: downloaded by the first run)
process.env.SILINX_XC16_DIR ??= path.join(os.tmpdir(), 'silinx-xc16-tests', XC16_OPEN.version);
await (await import('../../server/xc16-open.js')).xc16OpenFolder();

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const errorRows = (page) => page.eval(() => [...document.querySelectorAll('#console-errors .diag')].map((d) => d.textContent));
const said = (page, text) => page.waitFor((s) => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent === s), [text], { what: text, timeout: 180000 });
// (the emulation slowed down to keep up: this computer's speed, not the design's)
const SLOW = /^WARNING: Try it: bench: the emulation runs at [\d.]+× real time \(1 device\), slowed down to keep up$/;

// the example `template` made as an assistant makes it (untrusted, made through the MCP server), its bench open and tried
async function tryBench(page, name, template, edit = null) {
  await makeProject(env, { name, template });
  const dir = path.join(env.server.workspace, name);
  const pj = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ ...pj, trusted: false, madeBy: 'mcp' }, null, 2));
  edit?.(dir);
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((n) => window.Silinx.project?.name === n && !!window.Silinx.active?.circuitEditor, [name], { what: 'the bench open' });
  await page.waitFor((ed) => { const b = document.querySelector(`${ed} .circ-sim-btn`); return b && !b.disabled; }, [ED], { what: 'Try it enabled', timeout: 30000 });
  const from = (await lines(page)).length;
  await page.click(`${ED} .circ-sim-btn`);
  return from;
}

uiTest('#7946 Try it on an untrusted clock-pic24\'s bench: its C built by Silinx\'s XC16 (no trust asked), then run', E, async (page) => {
  const from = await tryBench(page, 'ClockTry', 'clock-pic24');
  await said(page, 'Try it: bench: pic ready, 1 board(s).');
  const all = (await lines(page)).slice(from).filter((l) => l && !SLOW.test(l));
  assert.deepEqual(all, [
    'Building pic\'s firmware first (no pic/build/clock.hex yet)',
    'Started : "Build (pic)".',
    `pic: its program (2 C and assembly file(s) of pic/) for the PIC24FJ1024GB610 (Explorer 16/32), by ${XC16_OPEN_NAME}, -O1 (XC16's free licence: -O0 to -O2), in build/nodes/pic/firmware/.`,
    'pic: its firmware pic/build/clock.hex, 477 program word(s).',
    'Memory of pic (PIC24FJ1024GB610, Explorer 16/32):',
    '  Flash: 477 of 352256 program words (0%)',
    '  RAM: 520 of 32768 bytes (2%), its static data (its global variables)',
    'Process "Build (pic)" completed successfully',
    'Try it: bench: compiling…',
    'pic: not simulated: the PMP\'s pin waveforms; SPI\'s and I²C\'s slave modes.',   // (#10220)
    'Try it: bench: pic ready, 1 board(s).',
  ]);
  assert.deepEqual(await errorRows(page), []);
  assert.ok(fs.existsSync(path.join(env.server.workspace, 'ClockTry/pic/build/clock.hex')));
  await page.click(`${ED} .circ-sim-btn`);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#7946 its C broken: XC16\'s error by file and line before the run\'s ERROR, the Build\'s lines shown, the Errors tab exact', E, async (page) => {
  const breakIt = (dir) => {
    const f = path.join(dir, 'pic/clock.c');
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('if (++hours == 24) hours = 0;', 'if (++hours == 24) hours = 0'));
  };
  await tryBench(page, 'ClockBad', 'clock-pic24', breakIt);
  const RUN = 'ERROR: pic: its firmware pic/build/clock.hex did not build: the run does not start';
  await said(page, RUN);
  const ERRORS = [
    'ERROR: pic/clock.c:25:1: expected \';\' before \'}\' token',
    'ERROR: pic: pic: its program did not compile (1 error(s), 0 warning(s))',
    'ERROR: the device(s) pic failed',
  ];
  const shown = await page.eval(() => [...document.querySelectorAll('#console-log .ln:not(.mc-off)')].map((l) => l.textContent).filter((l) => /^(ERROR|WARNING)/.test(l)));
  assert.deepEqual(shown.slice(-4), [...ERRORS, RUN]);
  assert.equal(await page.eval(() => document.querySelector('#mc-filters .filt[aria-pressed="true"]')?.dataset.src), 'impl');
  await page.waitFor(() => document.querySelectorAll('#console-errors .diag').length === 5, [], { what: 'the Errors tab\'s rows' });
  assert.deepEqual((await errorRows(page)).map((r) => r.replace(/^ERROR:Silinx - /, 'ERROR: ')), [...ERRORS, 'ERROR: Process failed: the device(s) pic failed', RUN]);
  assert.equal(fs.existsSync(path.join(env.server.workspace, 'ClockBad/pic/build/clock.hex')), false);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#7946 arduino-cli (this computer\'s) still refused for an untrusted project: why, an Errors entry with Trust Project, before the run\'s ERROR', E, async (page) => {
  const cfg = path.join(env.server.configDir, 'config.json'), was = fs.readFileSync(cfg, 'utf8');
  fs.writeFileSync(cfg, JSON.stringify({ mode: 'local', editor: 'off', paths: { 'arduino-cli': path.join(env.server.configDir, 'no-arduino-cli') } }));
  try {
    await tryBench(page, 'ClockUno', 'clock-arduino');
    const RUN = 'ERROR: uno: its firmware uno/build/clock.hex did not build: the run does not start';
    await said(page, RUN);
    const WHY = 'ERROR: uno: project \'ClockUno\' was made through the MCP server (by an assistant): arduino-cli runs only once you trust it (Trust Project, in the console when the project opens)';
    const all = await lines(page);
    const at = all.findIndex((l) => l.startsWith(WHY));
    assert.ok(at >= 0, all.join('\n'));
    assert.deepEqual(all.slice(at + 1).filter(Boolean), ['Process "Build (uno)" failed', RUN]);
    await page.waitFor(() => document.querySelectorAll('#console-errors .diag').length === 2, [], { what: 'the Errors tab\'s rows' });
    const rows = await errorRows(page);
    assert.ok(rows[0].startsWith(WHY.replace(/^ERROR: /, 'ERROR:Silinx - ')), rows[0]);
    assert.equal(rows[1], RUN.replace(/^ERROR: /, 'ERROR:Silinx - '));
    assert.equal(await page.eval(() => document.querySelectorAll('#console-errors .diag .ln-trust').length), 1);
  } finally { fs.writeFileSync(cfg, was); }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });
