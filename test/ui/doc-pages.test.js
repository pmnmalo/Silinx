// UI: the Design Summary and iMPACT as documents (#8954, docs/UI-GUIDELINES.md): no title inside (their name the tab's),
// a status line their last line (the Summary's implementation state and target device; iMPACT's device selected in the
// chain and its board), the Summary's tip naming the Implementation tab; a bitstream built for another part a WARNING
// line of the console when iMPACT reads it, once, never a mark in the page. In Portuguese too. No other warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, writeWs } from './harness.js';
import { makeBit } from '../server-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the document in front: its title elements, its status line's fields, whether that line is its last
const docShape = (page) => page.eval(() => {
  const d = document.querySelector('#workspace > .doc:not([hidden])'), line = d.querySelector('.doc-status');
  return { titles: d.querySelectorAll('h1, h2, h3').length, fields: [...(line?.querySelectorAll('.ds-f') || [])].map((f) => f.textContent),
    last: !!line && line === line.parentElement.lastElementChild && !line.nextElementSibling && line.getBoundingClientRect().bottom <= d.getBoundingClientRect().bottom + 1 };
});
const problems = async (page) => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l));
const pt = (page, on) => page.eval(async (l) => (await import('/js/i18n.js')).setLanguage(l), on ? 'pt' : 'en');

uiTest('#8954 the Design Summary: no title, a status line its last line (its state and device), its tip the Implementation tab\'s; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'DocSum', template: 'blinky-fpga', board: 'basys2' });
  await page.openProject('DocSum');
  await page.eval(() => window.SilinxApp.openSummary());
  await page.waitFor(() => window.Silinx.active?.id === 'summary' && !!document.querySelector('#workspace > .doc:not([hidden]) .summary-table'), [], { what: 'the Design Summary' });
  assert.deepEqual(await docShape(page), { titles: 0, fields: ['New', 'xc3s250e-4-cp132'], last: true });
  assert.ok(await page.eval(() => [...document.querySelectorAll('#workspace > .doc:not([hidden]) div')].some((d) => /^Tip: double-click a process of the Implementation tab to run it\./.test(d.textContent))));
  await pt(page, true);
  try {
    await page.waitFor(() => document.querySelector('#workspace > .doc:not([hidden]) .doc-status .ds-f')?.textContent === 'Novo', [], { what: 'the state in Portuguese' });
    assert.deepEqual((await docShape(page)).fields, ['Novo', 'xc3s250e-4-cp132']);
  } finally { await pt(page, false); }
  assert.deepEqual(await problems(page), []);
});

uiTest('#8954 iMPACT: no title, a status line its last line (the device selected, the board); a bitstream for another part a console WARNING once, not in the page; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'DocImp', template: 'gates-fpga', board: 'basys2' });
  await writeWs(env, 'DocImp', 'build/gates.bit', makeBit({ design: 'gates.ncd;UserID=0xFFFFFFFF', part: '3s500efg320' }));
  await page.openProject('DocImp');
  await page.eval(() => window.SilinxApp.openImpact());
  await page.waitFor(() => /^Bitstream: design gates\.ncd/.test(document.querySelector('#workspace > .doc:not([hidden]) .imp-file')?.textContent || ''), [], { what: 'iMPACT\'s bitstream' });
  const warning = 'WARNING: iMPACT: bitstream was built for \'3s500efg320\' but the target device is \'xc3s250e-cp132\'.';
  await page.waitConsole(/WARNING: iMPACT: /);
  assert.deepEqual(await docShape(page), { titles: 0, fields: ['XC3S100E/XC3S250E', 'Digilent Basys2'], last: true });
  assert.doesNotMatch(await page.eval(() => document.querySelector('#workspace > .doc:not([hidden]) .imp-file').textContent), /⚠|built for/);
  // (the PROM selected: the line says it; the FPGA again: its bitstream read again, the same warning not said twice)
  await page.click('#workspace > .doc:not([hidden]) .impact-chain .impact-dev', { text: 'XCF02S' });
  await page.waitFor(() => document.querySelector('#workspace > .doc:not([hidden]) .doc-status .ds-f')?.textContent === 'XCF02S', [], { what: 'the PROM selected' });
  await page.click('#workspace > .doc:not([hidden]) .impact-chain .impact-dev', { text: 'XC3S100E/XC3S250E' });
  await page.waitFor(() => document.querySelector('#workspace > .doc:not([hidden]) .doc-status .ds-f')?.textContent === 'XC3S100E/XC3S250E', [], { what: 'the FPGA selected' });
  await page.waitFor(() => /^Bitstream: design gates\.ncd/.test(document.querySelector('#workspace > .doc:not([hidden]) .imp-file')?.textContent || ''), [], { what: 'its bitstream read again' });
  await pt(page, true);
  try {
    assert.deepEqual((await docShape(page)).fields, ['XC3S100E/XC3S250E', 'Digilent Basys2']);
  } finally { await pt(page, false); }
  assert.deepEqual(await problems(page), [warning]);
});
