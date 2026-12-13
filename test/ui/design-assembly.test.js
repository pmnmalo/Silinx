// UI (#6314, the bench model's phase 1, roadmap #6313; web/js/design-system.js, core/project-assembly.js): a project's
// bench in the Design pane (Bench, #6466; the project is its bench, #6834). A single device project with a shield (clock-arduino):
// its top row the project's, its bench's (bench.circ.json), [Circuit], opening the bench; the board under it, its program
// under the board, the sources before the firmware; no shield folder row; the board's double-click opens its program, not
// the System editor. A System with a bench (adc-pmod): its board under the project's row. A board with no shield (the
// Explorer 16/32): no bench row. In Portuguese the badge is Circuito. Both interfaces (SILINX_UI_INTERFACE=ise); no console
// warning.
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

uiTest('#6314 a single device project with a shield: the project row its bench, the board under it, its program under the board', E, async (page) => {
  await open(page, 'AsmUno', 'clock-arduino', 'uno');
  assert.deepEqual(await rows(page), ['AsmUno', '  uno (Arduino Uno)', '    clock.ino', '    clock.hex', '  U1 : SN74LS595']);   // (its shift register on the bench, #8223)
  const badges = await page.eval(() => [...document.querySelector('#hier .row[data-key="project"]').querySelectorAll('.badge')].map(b => [b.textContent, b.title]));
  assert.deepEqual(badges, [['Circuit', 'Open']]);
  // (the board's double-click: the bench, its part selected, #7569; no System document)
  await page.treeRow('#hier', 'uno', { exact: true, dbl: true });
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json' && window.Silinx.active.circuitEditor?.selection().length === 1, [], { what: 'the bench, the board selected' });
  assert.ok(!(await tabs(page)).some(t => /\.sys\.json|System/.test(t)), (await tabs(page)).join(' | '));
  // (its program: its own row's)
  await page.treeRow('#hier', 'clock.ino', { exact: true, dbl: true });
  await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /clock\.ino/.test(t.textContent)), [], { what: 'clock.ino open' });
  // (the project's row: the bench, bench.circ.json as a System's, #6788)
  await page.treeRow('#hier', 'AsmUno', { exact: true, dbl: true });
  await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /bench\.circ\.json/.test(t.textContent)), [], { what: 'the bench open' });
  assert.ok(!(await tabs(page)).some(t => /\.sys\.json|System/.test(t)), (await tabs(page)).join(' | '));
  assert.deepEqual(await problems(page), []);
});

uiTest('#6314 a bench of one FPGA and its Pmod (adc-pmod): the project row its bench (#6633, #6834), its board under it, a single device (format 6, #7925); a board with no shield: no bench row', E, async (page) => {
  await open(page, 'AsmBench', 'adc-pmod', 'Basys2');
  const r = await rows(page);
  assert.deepEqual(r.slice(0, 3), ['AsmBench', '  Basys2 (xc3s250e-4-cp132)', '    adc_display'], r.join('\n'));
  assert.ok(!r.some(l => /^\s*(bench|Bench)\b/.test(l)), r.join('\n'));
  await open(page, 'AsmPic', 'clock-pic24', 'pic');
  assert.ok(!(await rows(page)).some(l => l.includes('Bench')));
  assert.deepEqual(await problems(page), []);
});

uiTest('#6314 in Portuguese: the bench row (the project row) badged Circuito, named again when the language changes', E, async (page) => {
  await open(page, 'AsmPt', 'clock-arduino', 'uno');
  const badge = () => page.eval(() => [...document.querySelector('#hier .row[data-key="project"]').querySelectorAll('.badge')].map(b => b.textContent));
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor(() => [...document.querySelectorAll('#hier .row[data-key="project"] .badge')].some(x => x.textContent.trim() === 'Circuito'), [], { what: 'Circuito' });
    assert.deepEqual(await rows(page), ['AsmPt', '  uno (Arduino Uno)', '    clock.ino', '    clock.hex', '  U1 : SN74LS595']);
    assert.deepEqual(await badge(), ['Circuito']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await page.waitFor(() => [...document.querySelectorAll('#hier .row[data-key="project"] .badge')].some(x => x.textContent.trim() === 'Circuit'), [], { what: 'Circuit again' });
  assert.deepEqual(await badge(), ['Circuit']);
  assert.deepEqual(await problems(page), []);
});
