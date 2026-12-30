// UI (#11737): in the Simulation tab every test bench's row has its [Waveform] and its HDL's badge, after its state's mark:
// selected or not, simulated or not, with a simulation open or none, under each of two devices (two of one name), on the bench
// and in the Library, and in a single device. The language's opens its own place's file, and simulates nothing; [Waveform]
// simulates its own place's test bench, or brings its simulation to the front, not run again. A right click on a badge opens its row's menu (#11775). Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { problems } from './console-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const DUT = (name) => `module ${name}(input clk, output reg q);\n  initial q = 0;\n  always @(posedge clk) q <= ~q;\nendmodule\n`;
const TB = (name, uut) => `\`timescale 1ns/1ps\nmodule ${name};\n  reg clk = 0; wire q;\n  ${uut} uut(.clk(clk), .q(q));\n  always #5 clk = ~clk;\n  initial #100 $finish;\nendmodule\n`;
const VHD = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity tb_v is end;\narchitecture sim of tb_v is\n  signal clk, q : std_logic := \'0\';\nbegin\n  uut : entity work.fsm port map (clk => clk, q => q);\n  clk <= not clk after 5 ns when now < 100 ns else \'0\';\nend;\n';
// the test benches' rows shown: [whose (its device's row's, the Library's; null: the bench's), name, badges, its state]
const benches = (page) => page.eval(() => [...document.querySelectorAll('#task-sim-page li.task-sim-bench')].filter((li) => li.getClientRects().length).map((li) => {
  const row = li.querySelector(':scope > .row'), parts = [...row.children].map((c) => c.classList[0]).filter((c) => c === 'status' || c === 'badges');
  const up = li.parentElement.closest('li').querySelector(':scope > .row .lbl').textContent;
  return [up, row.querySelector('.lbl').textContent, [...row.querySelectorAll('.badge')].map((b) => `${b.textContent}${b.classList.contains('base') ? '*' : ''}`).join(' '), parts.join(' ')];
}));
const badge = (page, up, name, text) => page.eval((u, n, t) => {
  const li = [...document.querySelectorAll('#task-sim-page li.task-sim-bench')].filter((x) => x.getClientRects().length).find((x) => x.querySelector('.lbl').textContent === n && x.parentElement.closest('li').querySelector(':scope > .row .lbl').textContent === u);
  [...li.querySelectorAll(':scope > .row .badge')].find((b) => b.textContent === t).click();
}, up, name, text);
const simulated = (page, id) => page.waitFor((i) => { const d = window.Silinx.active; return d?.id === i && d.view && !d.view.state.running && d.view.now > 0; }, [id], { what: `${id} simulated`, timeout: 60000 });
const opened = (page, file) => page.waitFor((f) => window.Silinx.active?.id === `file:${f}`, [file], { what: file });
const isims = (page) => page.eval(() => window.Silinx.docs.map((d) => d.id).filter((i) => i.startsWith('isim:')).sort());
const toSim = async (page) => { await page.task('sim'); await page.waitFor(() => [...document.querySelectorAll('#task-sim-page li.task-sim-bench')].some((l) => l.getClientRects().length), [], { what: 'the test benches' }); };

uiTest('#11737 two devices, the bench and the Library: every test bench\'s row has [Waveform] and its HDL\'s badge, its own place\'s; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Tags', template: 'uart-two-fpga' });
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', '/api/projects/Tags/file?path=bench.circ.json', undefined, { text: true }));
  const part = (id, label, x) => ({ id, type: 'fpga-basys2', x, y: 0, label });
  const files = { 'bench.circ.json': JSON.stringify({ ...own, parts: [part('N1', 'fa', 0), part('N2', 'fb', 400)], wires: [] }, null, 2), 'lib/src/common.v': DUT('common'),
    'fa/src/fsm.v': DUT('fsm'), 'fb/src/fsm.v': DUT('fsm'), 'fa/sim/tb.v': TB('tb', 'fsm'), 'fb/sim/tb.v': TB('tb', 'fsm'), 'fb/sim/tb_v.vhd': VHD, 'sim/tb_own.v': TB('tb_own', 'common'), 'lib/sim/tb_lib.v': TB('tb_lib', 'common') };
  for (const [f, text] of Object.entries(files)) await env.server.api('PUT', `/api/projects/Tags/file?path=${encodeURIComponent(f)}`, text);
  await page.openProject('Tags');
  await toSim(page);
  const V = 'Waveform* Verilog*', rows = (...run) => [['fa', 'tb : fsm', V], ['fb', 'tb : fsm', V], ['fb', 'tb_v : fsm', 'Waveform* VHDL-2008*'], ['Tags', 'tb_own : common', V], ['Library', 'tb_lib : common', V]]
    .map((r) => [...r, run.includes(`${r[0]}/${r[1].split(' ')[0]}`) ? 'status badges' : 'badges']);
  assert.deepEqual(await benches(page), rows(), 'nothing simulated');
  // fb's [Verilog]: its own file, nothing simulated
  await badge(page, 'fb', 'tb : fsm', 'Verilog');
  await opened(page, 'fb/sim/tb.v');
  assert.deepEqual(await isims(page), []);
  // fb's [Waveform]: fb's own simulated, the others' badges as they were, the mark before the badges
  await toSim(page);
  await badge(page, 'fb', 'tb : fsm', 'Waveform');
  await page.waitFor(() => /^isim:/.test(window.Silinx.active?.id ?? ''), [], { what: 'a simulation', timeout: 60000 });
  const fb = await page.eval(() => window.Silinx.active.id);
  await simulated(page, fb);
  assert.equal(await page.eval(() => window.Silinx.active.device), 'fb');
  assert.deepEqual(await benches(page), rows('fb/tb'), 'fb\'s simulated');
  // with it open: fa's file, fa's simulated beside it, then fb's brought to the front, the same one
  await badge(page, 'fa', 'tb : fsm', 'Verilog');
  await opened(page, 'fa/sim/tb.v');
  await toSim(page);
  await page.eval((id) => { window.SilinxApp.findDoc(id)._mine = true; }, fb);
  await badge(page, 'fa', 'tb : fsm', 'Waveform');
  await page.waitFor((id) => /^isim:/.test(window.Silinx.active?.id ?? '') && window.Silinx.active.id !== id, [fb], { what: 'fa\'s simulation', timeout: 60000 });
  const fa = await page.eval(() => window.Silinx.active.id);
  await simulated(page, fa);
  assert.equal(await page.eval(() => window.Silinx.active.device), 'fa');
  await badge(page, 'fb', 'tb : fsm', 'Waveform');
  await simulated(page, fb);
  assert.equal(await page.eval(() => window.Silinx.active._mine), true, 'not run again');
  assert.deepEqual([await isims(page), await benches(page)], [[fa, fb].sort(), rows('fa/tb', 'fb/tb')]);
  // the bench's own and the Library's
  for (const [up, name] of [['Tags', 'tb_own'], ['Library', 'tb_lib']]) { await badge(page, up, `${name} : common`, 'Waveform'); await simulated(page, `isim:${name}`); }
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => [...document.querySelectorAll('#task-sim-page li.task-sim-bench > .row')].filter((r) => r.getClientRects().length).every((r) => r.querySelector('.badge').textContent === 'Forma de Onda'), [], { what: 'Portuguese' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await problems(page), []);
}, { timeout: 240000 });

uiTest('#11737 a single device: both test benches\' badges; the language\'s simulates nothing, [Waveform] its own once', E, async (page) => {
  await makeProject(env, { name: 'TagsOne', board: 'basys2', top: 'fsm', files: { 'basys2/src/fsm.v': DUT('fsm'), 'basys2/sim/tb_a.v': TB('tb_a', 'fsm'), 'basys2/sim/tb_b.v': TB('tb_b', 'fsm') }, roles: { 'basys2/sim/tb_a.v': 'sim', 'basys2/sim/tb_b.v': 'sim' } });
  await page.openProject('TagsOne');
  await toSim(page);
  const of = async () => (await benches(page)).map((r) => r.slice(1));
  assert.deepEqual(await of(), [['tb_a : fsm', 'Waveform* Verilog*', 'badges'], ['tb_b : fsm', 'Waveform* Verilog*', 'badges']]);
  const up = (await benches(page))[0][0];
  await badge(page, up, 'tb_b : fsm', 'Verilog');
  await opened(page, 'basys2/sim/tb_b.v');
  assert.deepEqual(await isims(page), []);
  await toSim(page);
  await badge(page, up, 'tb_b : fsm', 'Waveform');
  await simulated(page, 'isim:tb_b');
  assert.deepEqual([await isims(page), await of()], [['isim:tb_b'], [['tb_a : fsm', 'Waveform* Verilog*', 'badges'], ['tb_b : fsm', 'Waveform* Verilog*', 'status badges']]]);
  assert.deepEqual(await problems(page), []);
}, { timeout: 120000 });

uiTest('#11775 a right click on a badge opens its row\'s menu: a test bench\'s two, the project\'s [Circuit] in both tabs', E, async (page) => {
  await makeProject(env, { name: 'TagsMenu', board: 'basys2', top: 'fsm', files: { 'basys2/src/fsm.v': DUT('fsm'), 'basys2/sim/tb_a.v': TB('tb_a', 'fsm'), 'basys2/sim/tb_b.v': TB('tb_b', 'fsm') }, roles: { 'basys2/sim/tb_a.v': 'sim', 'basys2/sim/tb_b.v': 'sim' } });
  await page.openProject('TagsMenu');
  // the menu a right click on `sel` opens, its entries, closed again
  const menu = async (sel, opts) => {
    await page.rightClick(sel, opts);
    await page.waitForSelector('body > .menu-popup', { what: `the menu of ${sel} ${opts?.text ?? ''}` });   // (the project's: its module loaded first)
    const items = await page.eval(() => [...document.querySelectorAll('body > .menu-popup > .mi > .lbl')].map((x) => x.textContent));
    await page.key('Escape');
    await page.waitFor(() => !document.querySelector('body > .menu-popup'), [], { what: 'the menu closed' });
    return items;
  };
  const alike = async (row) => {
    const name = await menu(`${row} > .lbl`);
    const texts = await page.eval((r) => [...document.querySelectorAll(`${r} > .badges > .badge`)].map((b) => b.textContent), row);
    for (const text of texts) assert.deepEqual(await menu(`${row} > .badges > .badge`, { text }), name, `${row} [${text}]`);
    return texts;
  };
  await toSim(page);
  const tb = (n) => `#task-sim-page li.task-sim-bench[data-bench=${n}] > .row`;
  for (const n of ['tb_a', 'tb_b']) assert.deepEqual(await alike(tb(n)), ['Waveform', 'Verilog']);
  assert.deepEqual(await alike('#task-sim-page li.task-sim-top > .row'), ['Circuit']);
  assert.deepEqual(await isims(page), [], 'nothing simulated');
  await page.implementation();
  assert.deepEqual(await alike('#procs li[data-proc="impl-project"] > .row'), ['Circuit']);
  assert.deepEqual(await problems(page), []);
}, { timeout: 120000 });
