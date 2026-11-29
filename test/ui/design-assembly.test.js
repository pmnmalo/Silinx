// UI (#6314, the assembly model's phase 1, roadmap #6313; web/js/design-system.js, core/project-assembly.js): a project's
// assembly in the Design pane. A Board project with a shield (clock-arduino): its top row the Assembly, its circuit's,
// [Circuit], opening the bench; the board under it, its program under the board, the sources before the firmware; no
// shield folder row; the board's double-click opens its program, not the System editor. A System with a bench (adc-pmod):
// the Assembly under the System, its board under it. A board with no shield (the Explorer 16/32): no Assembly. In
// Portuguese the row is Montagem. Both interfaces (SILINX_UI_INTERFACE=ise); no console warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the Design pane's rows, 'label (meta)', each indented by its depth
const rows = page => page.eval(() => [...document.querySelectorAll('#hier .row')].map(r => {
  let d = 0; for (let li = r.parentElement.parentElement.closest('li'); li; li = li.parentElement.closest('li')) d++;
  return '  '.repeat(d) + `${r.querySelector('.lbl')?.textContent.trim()} ${r.querySelector('.meta')?.textContent.trim() || ''}`.trim();
}));
const problems = page => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map(l => l.textContent).filter(l => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));
const tabs = page => page.eval(() => [...document.querySelectorAll('.tab, .doc-tab')].map(t => t.textContent.trim()));
async function open(page, name, template, first) {
  await makeProject(env, { name, template });
  await page.openProject(name);
  await page.leftTab('design');
  await page.waitFor(l => [...document.querySelectorAll('#hier .row .lbl')].some(x => x.textContent.trim() === l), [first], { what: `${name}'s ${first}` });
}

uiTest('#6314 a Board project with a shield: the Assembly the top row, the board under it, its program under the board', E, async (page) => {
  await open(page, 'AsmUno', 'clock-arduino', 'Assembly');
  assert.deepEqual(await rows(page), ['AsmUno', '  Assembly (shield.circ.json)', '    uno (Arduino Uno)', '      clock.ino', '      clock.hex']);
  const badges = await page.eval(() => [...document.querySelector('#hier .row.top-mod').querySelectorAll('.badge')].map(b => [b.textContent, b.title]));
  assert.deepEqual(badges, [['Circuit', 'Open']]);
  // (the board's double-click: its program, not the System)
  await page.treeRow('#hier', 'uno', { exact: true, dbl: true });
  await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /clock\.ino/.test(t.textContent)), [], { what: 'clock.ino open' });
  assert.ok(!(await tabs(page)).some(t => /\.sys\.json|System/.test(t)), (await tabs(page)).join(' | '));
  // (the Assembly's: the bench, the shield's circuit)
  await page.treeRow('#hier', 'Assembly', { exact: true, dbl: true });
  await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /shield\.circ\.json/.test(t.textContent)), [], { what: 'the bench open' });
  assert.ok(!(await tabs(page)).some(t => /\.sys\.json|System/.test(t)), (await tabs(page)).join(' | '));
  assert.deepEqual(await problems(page), []);
});

uiTest('#6314 a System with a bench (adc-pmod): the Assembly under the System, its board under it; a board with no shield: no Assembly', E, async (page) => {
  await open(page, 'AsmBench', 'adc-pmod', 'Assembly');
  const r = await rows(page);
  assert.deepEqual(r.slice(0, 4), ['AsmBench', '  adc_pmod', '    Assembly (bench.circ.json)', '      fpga (Digilent Basys2)'], r.join('\n'));
  assert.ok(r.includes('        adc_display (adc_display.vhd)'), r.join('\n'));
  assert.ok(!r.some(l => /^\s*bench\b/.test(l)), r.join('\n'));
  await open(page, 'AsmPic', 'clock-pic24', 'pic');
  assert.ok(!(await rows(page)).some(l => l.includes('Assembly')));
  assert.deepEqual(await problems(page), []);
});

uiTest('#6314 in Portuguese: the Assembly is Montagem, named again when the language changes', E, async (page) => {
  await open(page, 'AsmPt', 'clock-arduino', 'Assembly');
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some(x => x.textContent.trim() === 'Montagem'), [], { what: 'Montagem' });
    assert.deepEqual(await rows(page), ['AsmPt', '  Montagem (shield.circ.json)', '    uno (Arduino Uno)', '      clock.ino', '      clock.hex']);
    assert.deepEqual(await page.eval(() => [...document.querySelector('#hier .row.top-mod').querySelectorAll('.badge')].map(b => b.textContent)), ['Circuito']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some(x => x.textContent.trim() === 'Assembly'), [], { what: 'Assembly again' });
  assert.deepEqual(await problems(page), []);
});
