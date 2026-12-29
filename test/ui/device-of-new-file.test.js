// UI (#11287 and the device of the file, #11286's): on a bench of a Nexys3, a Basys 3 and an Arduino Uno, in both orders,
// what New Source writes for one of the FPGAs is that one's: its files' header, its test bench's module (one of a name both
// have, the Basys 3's with a port more), whose is asked, in Portuguese too, when it goes to neither's folder; and the
// device primitives offered are the family's of the device whose file is open, a schematic's palette and the editor's
// Device Primitives; none for a file of the bench, nor in a project with no device. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { problems } from './console-helpers.js';
import { pickSourceType, waitNewSourcePage } from './new-source-helpers.js';
import { newDoc } from '../../core/schdoc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .sch-editor', BAR = '.doc:not([hidden]) .editor-bar .btn';
const gate = (c) => `module gate(input a, input b,${c ? ' input c,' : ''} output y);\n  assign y = a & b${c ? ' & c' : ''};\nendmodule\n`;
const sch = (name) => JSON.stringify(newDoc(name, 'verilog'));

// Add Source for `node`: the type and the name chosen, then its next page
async function source(page, node, type, name) {
  await page.eval((n) => { import('/js/new-source.js').then((m) => m.newSourceWizard({ node: n })); }, node);
  await page.waitDialog('Add Source');
  await pickSourceType(page, type);
  await page.fill('.dlg-overlay .add-source-name input[type=text]', name);
  await page.dialogButton('Next >');
}
// Associate Source's one row of the name both have, `gate (<its file>)`
const pickGate = async (page) => assert.equal(await page.eval(() => { const r = [...document.querySelectorAll('.dlg-overlay .src-types .st')].filter((e) => /^gate \(/.test(e.lastChild.textContent.trim())); r[0]?.click(); return r.length; }), 1);
// the primitives of the open text file's Templates ▾ ▸ Device Primitives; null: disabled
async function textPrimitives(page) {
  await page.click(BAR, { text: 'Templates ▾' });
  await page.waitForSelector('body > .menu-popup');
  const at = await page.eval(() => [...document.querySelectorAll('body > .menu-popup > .mi')].findIndex((r) => r.querySelector('.lbl').textContent === 'Device Primitives'));
  assert.ok(at >= 0);
  if (await page.eval((k) => document.querySelectorAll('body > .menu-popup > .mi')[k].classList.contains('disabled'), at)) { await page.closeMenus(); return null; }
  await page.hover(await page.point('body > .menu-popup > .mi', { index: at }));
  await page.waitForSelector('.menu-popup.sub .mi');
  const list = await page.eval(() => [...document.querySelectorAll('.menu-popup.sub .mi')].map((r) => r.querySelector('.lbl').textContent));
  await page.closeMenus();
  return list;
}
// the open schematic's palette's Device Primitives
async function schPrimitives(page, path) {
  await page.eval((p) => window.SilinxApp.openSch(p), path);
  await page.waitFor((sel, p) => window.Silinx.active?.id === `sch:${p}` && document.querySelector(`${sel} .se-cat`), [ED, path], { what: path });
  await page.fill(`${ED} .se-cat`, 'Device Primitives');
  await page.waitFor((sel) => /^Device Primitives/.test(document.querySelector(`${sel} .se-cathead`)?.textContent ?? '') || document.querySelector(`${sel} .se-empty`), [ED], { what: 'the category' });
  return page.eval((sel) => [...document.querySelectorAll(`${sel} .se-symrow .nm`)].map((x) => x.textContent), ED);
}

for (const order of [['n3', 'b3'], ['b3', 'n3']]) {
  uiTest(`New Source, the palette and the Device Primitives (${order.join(', ')}): of the device whose folder the file is in`, E, async (page) => {
    const name = `Nf${order.join('')}`, type = { n3: 'fpga-nexys3', b3: 'fpga-basys3' };
    await makeProject(env, { name, template: 'uart-two-fpga' });
    const file = `/api/projects/${name}/file?path=`;
    const { cables: _, ...own } = JSON.parse(await env.server.api('GET', `${file}bench.circ.json`, undefined, { text: true }));
    const parts = [...order.map((l, k) => ({ id: `N${k + 1}`, type: type[l], x: k * 400, y: 0, label: l })), { id: 'A1', type: 'arduino-uno', x: 900, y: 0, label: 'uno' }];
    const files = { 'bench.circ.json': JSON.stringify({ ...own, parts, wires: [] }, null, 2), 'n3/src/gate.v': gate(false), 'b3/src/gate.v': gate(true), 'src/chip.v': 'module chip(input p, output q);\n  assign q = p;\nendmodule\n',
      'n3/src/sn.sch.json': sch('sn'), 'b3/src/sb.sch.json': sch('sb') };
    for (const [f, text] of Object.entries(files)) await env.server.api('PUT', file + encodeURIComponent(f), text);
    await page.openProject(name);
    // (its text, wherever in the device's folder it went, #11291)
    const made = async (at, f) => {
      const its = (x, y) => window.SilinxApp.S.project.files.find((z) => z.path.startsWith(`${x}/`) && z.path.endsWith(`/${y}`))?.path;
      await page.waitFor(its, [at, f], { what: `${f} in ${at}` });
      return readWs(env, name, await page.eval(its, at, f));
    };

    // a module's header, a test bench's module (in the devices' language, VHDL)
    for (const [at, part, c] of [['n3', 'xc6slx16', false], ['b3', 'xc7a35t', true]]) {
      await source(page, at, 'Module (HDL)', `m_${at}`);
      await page.dialogButton('Finish');
      assert.match(await made(at, `m_${at}.vhd`), new RegExp(`^-- Target Devices: ${part}-`, 'm'));
      await source(page, at, 'Test Bench', `tb_${at}`);
      await waitNewSourcePage(page, 'Associate Source');
      await pickGate(page);
      await page.dialogButton('Finish');
      const text = await made(at, `tb_${at}.vhd`);
      assert.match(text, /\bb\s*=>\s*b\b/i);
      assert.equal(/\bc\s*=>\s*c\b/i.test(text), c, `${at}: ${text}`);
    }

    // a Library test bench: neither's folder, asked whose
    await source(page, 'lib', 'Test Bench', 'tb_x');
    await waitNewSourcePage(page, 'Associate Source');
    await pickGate(page);
    await page.dialogButton('Finish');
    const said = (re) => page.waitFor((src) => new RegExp(src).test(document.querySelector('.dlg-overlay').textContent), [re.source], { what: String(re) });
    await said(/'gate' is a module of (n3 and of b3|b3 and of n3): say whose the test bench is by its location \((n3|b3)\/sim\)/);
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
    await said(/'gate' é um módulo de (n3 e de b3|b3 e de n3)/);
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
    await page.dialogButton('Cancel');

    // the primitives offered, by the file open
    for (const [at, prim, sheet] of [['n3', 'RAMB8BWER', 'sn'], ['b3', null, 'sb']]) {
      await page.eval((p) => window.SilinxApp.openFile(p), `${at}/src/gate.v`);
      await page.waitFor((p) => window.Silinx.active?.path === p && window.Silinx.active.editor, [`${at}/src/gate.v`]);
      const list = await textPrimitives(page), drawn = await schPrimitives(page, `${at}/src/${sheet}.sch.json`);
      if (prim) { assert.ok(list?.includes(prim), `${at}: ${list}`); assert.ok(drawn.includes(prim), `${at}: ${drawn}`); } else assert.deepEqual([list, drawn], [null, []], at);
    }
    await page.eval(() => window.SilinxApp.openFile('src/chip.v'));
    await page.waitFor(() => window.Silinx.active?.path === 'src/chip.v' && window.Silinx.active.editor);
    assert.equal(await textPrimitives(page), null, 'the bench\'s own');
    assert.deepEqual(await problems(page), []);
  }, { timeout: 240000 });
}

uiTest('a project with no device: no header\'s device, no device primitives', E, async (page) => {
  await makeProject(env, { name: 'NfNone', start: 'circuit', files: { 'src/chip.v': 'module chip(input p, output q);\n  assign q = p;\nendmodule\n' } });
  await page.openProject('NfNone');
  assert.equal(await page.eval(() => document.documentElement.dataset.noDevice != null), true);
  await page.eval(() => window.SilinxApp.openFile('src/chip.v'));
  await page.waitFor(() => window.Silinx.active?.path === 'src/chip.v' && window.Silinx.active.editor);
  assert.equal(await textPrimitives(page), null);
  assert.deepEqual(await problems(page), []);
});
