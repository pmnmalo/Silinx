// UI (#8302 phase 2): a device's pins in the Design pane. Its top module's row has an [I/O Pins] tag that opens I/O Pin
// Planning for that device and module (a single device's, a multi-device project's FPGA node's); a module that is not a
// top has none, a processor's none; the constraints files are no rows of it (#8069's gone). A top whose file is not there
// yet: I/O Pin Planning starts from the board's pins by its ports' names, said in the console, the file written when it is
// saved. No warnings; Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
const HDL = (n) => `entity ${n} is port (clk : in bit; led : out bit_vector(1 downto 0)); end;\narchitecture a of ${n} is begin led <= clk & clk; end;\n`;

// the rows with an [I/O Pins] tag: [their label, the tag's text]; the constraints files' rows (none)
const tagged = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].filter((r) => r.querySelector('.row-tag[data-tag=pins]')).map((r) => [r.querySelector('.lbl').textContent, r.querySelector('.row-tag[data-tag=pins]').textContent]));
const fileRows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row .lbl')].map((l) => l.textContent).filter((t) => /\.(ucf|xdc|pcf|lpf|cst)$/.test(t)));
const clickTag = (page, label) => page.eval((l) => [...document.querySelectorAll('#hier .row')].find((r) => r.querySelector('.lbl').textContent === l).querySelector('.row-tag[data-tag=pins]').click(), label);
// the document in front: its title, its views' buttons, whether it is changed
const front = (page, id) => page.waitFor((x) => {
  const d = window.Silinx.active;
  if (d?.id !== x) return null;
  const el = document.querySelector('.doc:not([hidden]) .pp-view') ? document.querySelector('.doc:not([hidden])') : null;
  return el ? { title: d.title, views: [...el.querySelectorAll('.pp-view')].map((b) => b.textContent), dirty: !!d.dirty } : null;
}, [id], { what: `${id} in front` });
const closeFront = (page) => page.eval(async () => { const a = await import('/js/app.js'); a.setDirty(window.Silinx.active, false); await a.closeDoc(window.Silinx.active); });

uiTest('#8302 a single device\'s top row has [I/O Pins], its other modules none, no constraints rows; a top with no file yet starts from the board\'s pins, written when saved', E, async (page) => {
  await makeProject(env, { name: 'PinTag', board: 'basys2', files: { 'basys2/src/a.vhd': HDL('a'), 'basys2/src/b.vhd': HDL('b') } });
  await page.openProject('PinTag');
  await page.eval(async () => (await import('/js/design.js')).setTop('a', false));
  await page.waitFor(() => document.querySelector('#hier .row .row-tag[data-tag=pins]'), [], { what: 'the [I/O Pins] tag' });
  assert.deepEqual(await tagged(page), [['a', 'I/O Pins']]);
  assert.deepEqual(await fileRows(page), []);
  // (a's file not there yet: the board's pins by name, the document changed, nothing written until saved)
  await clickTag(page, 'a');
  assert.deepEqual(await front(page, 'pins'), { title: 'I/O Pin Planning', views: ['Table', 'Board', 'Text'], dirty: true });
  await page.waitConsole(/^I\/O Pin Planning: basys2\/constraints\/a\.ucf is new: /m);
  assert.ok((await lines(page)).includes('I/O Pin Planning: basys2/constraints/a.ucf is new: a\'s pins taken from the Digilent Basys2\'s, written when it is saved.'));
  const file = path.join(env.server.workspace, 'PinTag', 'basys2/constraints/a.ucf');
  assert.equal(fs.existsSync(file), false);
  await page.eval(() => window.Silinx.active.save());
  await page.waitFor((f) => !window.Silinx.active.dirty, [file], { what: 'saved' });
  assert.match(fs.readFileSync(file, 'utf8'), /^NET\s+"?clk"?\s+LOC/im);
  assert.match(fs.readFileSync(file, 'utf8'), /^NET\s+"?led<1>"?\s+LOC/im);
  await closeFront(page);
  // (b the top: the tag on b's row alone)
  await page.eval(async () => (await import('/js/design.js')).setTop('b', false));
  await page.waitFor(() => [...document.querySelectorAll('#hier .row')].find((r) => r.querySelector('.lbl').textContent === 'b')?.querySelector('.row-tag[data-tag=pins]'), [], { what: 'b\'s tag' });
  assert.deepEqual(await tagged(page), [['b', 'I/O Pins']]);
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#8302 a multi-device project\'s FPGA node\'s top row has [I/O Pins], opening its node\'s I/O Pin Planning, its processor\'s none; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'PinTagNode', template: 'i2c-avr' });
  await lang(page, 'pt');
  await page.openProject('PinTagNode');
  await page.waitFor(() => document.querySelector('#hier .row .row-tag[data-tag=pins]'), [], { what: 'the [I/O Pins] tag' });
  assert.deepEqual(await tagged(page), [['i2c_leds', 'Pinos de E/S']]);
  assert.deepEqual(await fileRows(page), []);
  await clickTag(page, 'i2c_leds');
  assert.deepEqual(await front(page, 'pins:fpga'), { title: 'I/O Pin Planning (fpga)', views: ['Tabela', 'Placa', 'Texto'], dirty: false });
  await closeFront(page);
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
  await lang(page, 'en');
});
