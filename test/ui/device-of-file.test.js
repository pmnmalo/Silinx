// UI (#11286, #11292, #11287): on a bench of two FPGAs of different families and an Arduino, what the interface makes for one
// of them is that one's, not the default device's: the wizards (a PLL at the Nexys3's 100 MHz, refused on the Basys 3; the
// XADC offered on the Basys 3 alone), a C source's schedule, and a test bench of a module both have, its expected values its
// own device's; a folder of another device and a test bench of no device said, in Portuguese too.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { pickSourceType } from './new-source-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const gate = (op) => `module gate(input a, input b, output y);\n  assign y = a ${op} b;\nendmodule\n`;
const POLY = (f) => `int ${f}(int x) {\n  return ((x * 3 + 5) * x + 7) * x + 11;\n}\n`;
const setLang = (page, l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
const errText = (page) => page.eval(() => document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent);
const step = (page, title) => page.waitFor((t) => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === t, [title], { what: `page ${title}` });
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));

for (const order of [['n3', 'b3'], ['b3', 'n3']]) {
  uiTest(`a bench of a Nexys3, a Basys 3 and an Arduino Uno (${order.join(', ')}): each tool works for its folder's device`, E, async (page) => {
    const name = `Of${order.join('')}`, type = { n3: 'fpga-nexys3', b3: 'fpga-basys3' };
    await makeProject(env, { name, template: 'uart-two-fpga' });
    const file = `/api/projects/${name}/file?path=`;
    const { cables: _, ...own } = JSON.parse(await env.server.api('GET', `${file}bench.circ.json`, undefined, { text: true }));
    const parts = [...order.map((l, k) => ({ id: `N${k + 1}`, type: type[l], x: k * 400, y: 0, label: l })), { id: 'A1', type: 'arduino-uno', x: 900, y: 0, label: 'uno' }];
    const files = { 'bench.circ.json': JSON.stringify({ ...own, parts, wires: [] }, null, 2), 'n3/src/gate.v': gate('&'), 'b3/src/gate.v': gate('|'),
      'n3/src/poly.c': POLY('polyn'), 'b3/src/poly.c': POLY('polyb') };
    for (const [f, text] of Object.entries(files)) await env.server.api('PUT', file + encodeURIComponent(f), text);
    await page.openProject(name);

    // New Source's list: the XADC of the Basys 3 alone
    const open = (node) => page.eval((n) => { import('/js/new-source.js').then((m) => m.newSourceWizard({ node: n })); }, node);
    for (const [node, has] of [['b3', true], ['n3', false]]) {
      await open(node);
      await page.waitDialog('Add Source');
      assert.equal((await page.eval(() => [...document.querySelectorAll('.dlg-overlay .src-types .st')].map((e) => e.lastChild.textContent.trim()))).includes('XADC (analog inputs)'), has, node);
      if (node === 'b3') await page.dialogButton('Cancel');
    }
    // the Nexys3's Clocking Wizard: its oscillator, a PLL
    await pickSourceType(page, 'Clock Manager (DCM / PLL)');
    await page.fill('.dlg-overlay .add-source-name input[type=text]', 'ck');
    await page.dialogButton('Wizard >');
    await page.waitDialog('Clocking Wizard');
    assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .cw-fin').value), '100');
    await page.dialogButton('Cancel');
    const clock = (location) => page.eval((l) => { import('/js/clock-wizard.js').then((m) => m.clockWizard({ location: l })); }, location);
    await clock('b3/src');
    await page.waitConsole(/ERROR: Clocking Wizard: The Clocking Wizard makes a DCM for the Spartan-3E/);
    // another device's folder typed: said
    await clock('n3/src');
    await page.waitDialog('Clocking Wizard');
    await page.fill('.dlg-overlay .cw-loc', 'b3/src');
    await page.dialogButton('Next >');
    await page.waitFor(() => /is not in the folder of n3/.test(document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent), [], { what: 'the refusal' });
    await setLang(page, 'pt');
    await page.waitFor(() => /não está na pasta de n3/.test(document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent), [], { what: 'the refusal in Portuguese' });
    await setLang(page, 'en');
    await page.dialogButton('Cancel');

    // the C source's schedule: the Nexys3's
    const hls = (path) => page.eval(async (f) => { const { options, clockFrom, refusal } = (await import('/js/c-source.js')).hlsAt(f); return [options.clock, options.luts, clockFrom, refusal]; }, path);
    const luts = (part) => page.eval((x) => window.SilinxApp.S.devices.parts.find((q) => q.part === x).luts, part);
    const n = await luts('xc6slx16'), b = await luts('xc7a35t');
    assert.ok(n > 0 && b > 0 && n !== b, `${n} ${b}`);
    assert.deepEqual(await hls('n3/src/poly.c'), [10, n, "the board's oscillator", null]);
    assert.deepEqual(await hls('b3/src/poly.c'), [10, b, "the board's oscillator", null]);

    // (and its Check Syntax, made with the same: no message)
    for (const at of ['n3', 'b3']) assert.equal(await page.eval(async (f) => (await import('/js/processes.js')).checkFileSyntax(f), `${at}/src/poly.c`), true, at);

    // the test bench of `gate`, each device's its own values
    for (const [at, op] of [['n3', (a, b) => a & b], ['b3', (a, b) => a | b]]) {
      await page.eval((l) => { import('/js/tbwizard.js').then((m) => m.testBenchWizard({ module: 'gate', name: `tb_${l}`, location: `${l}/sim`, lang: 'verilog', choice: 'verilog' })); }, at);
      await page.waitDialog('Test Bench Wizard');
      for (const t of ['Clock and Reset', 'Input Vectors', 'Vectors and Expected Outputs']) { await page.dialogButton('Next >'); await step(page, t); }
      await page.click('.dlg-overlay .btn', { text: 'Fill Expected from Current Design' });
      await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay .tbw-exp')].every((e) => e.value !== ''), [], { what: 'the expected values' });
      const seen = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .tbw-exp')].map((e) => { const r = e.closest('tr'), v = (p) => Number(r.querySelector(`.tbw-in[data-port=${p}]`).value); return [v('a'), v('b'), Number(e.value)]; }));
      assert.equal(seen.length, 4);
      for (const [a, b, y] of seen) assert.equal(y, op(a, b), `${at}: ${a} ${b}`);
      await page.dialogButton('Next >');
      await step(page, 'Summary');
      await page.dialogButton('Finish');
      await page.waitFor((f) => window.SilinxApp.S.project.files.some((x) => x.path === f), [`${at}/sim/tb_${at}.v`], { what: 'the test bench' });
    }
    assert.match(await readWs(env, name, 'n3/sim/tb_n3.v'), /module tb_n3/);
    // none of its devices' folders: whose is asked
    await page.eval(() => { import('/js/tbwizard.js').then((m) => m.testBenchWizard({ module: 'gate', name: 'tb_x', location: 'sim' })); });
    await page.waitDialog('Test Bench Wizard');
    await page.dialogButton('Next >');
    await page.waitFor(() => /say whose/.test(document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent), [], { what: 'whose' });
    assert.match(await errText(page), /^'gate' is a module of (n3 and of b3|b3 and of n3): say whose the test bench is by its location \((n3|b3)\/sim\)$/);
    await page.dialogButton('Cancel');
    assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l) && !/Clocking Wizard makes a DCM/.test(l)), []);
  }, { timeout: 240000 });
}
