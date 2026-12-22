// UI (#7522): a device's row's menu in the Design tree, its Properties…: the bench opened in the Circuit editor, the
// device's part selected, its side panel the device's properties: its language (an FPGA's VHDL-93, VHDL-2008 or Verilog;
// a microcontroller's base language) and its Id (its name, its folder's: a single device's renamed moves its folder,
// #7529, a reserved name refused: src, build and labs, #8610), a processor board's alone too (#9254). In Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const CED = '.doc:not([hidden]) .circuit-editor';
// the row `sel`'s menu item `item` chosen
async function choose(page, sel, item) {
  await page.eval((s) => { const r = document.querySelector(s); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 })); }, sel);
  await page.waitForSelector('body > .menu-popup');
  const items = await page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].map((x) => x.textContent));
  await page.click('body > .menu-popup .mi', { text: item });
  return items;
}
// the side panel's node fields: its Id's value, its language's choice
const fields = (page) => page.eval((ed) => ({ id: document.querySelector(`${ed} .circ-node-in[data-prop=id]`)?.value ?? null, lang: document.querySelector(`${ed} .circ-node-in[data-prop=lang]`)?.value ?? null }), CED);

uiTest('#7522 a device\'s Properties…: its part selected on the bench, its Id and its language; a microcontroller\'s too; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'DevProps', board: 'basys2', top: '' });
  await page.openProject('DevProps');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="device"]'), [], { what: 'the device\'s row' });
  const items = await choose(page, '#hier .row[data-key="device"]', 'Properties…');
  assert.ok(items.includes('Properties…') && items.includes('Design Properties…'), items.join(', '));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-node-in[data-prop=lang]`), [CED], { what: 'its Properties', timeout: 30000 });
  assert.deepEqual(await fields(page), { id: 'basys2', lang: 'vhdl-93' });
  // (its name changed: its folder renamed with it, #7529; a reserved name refused, said)
  const rename = (to) => page.eval(({ ed, to }) => { const i = document.querySelector(`${ed} .circ-node-in[data-prop=id]`); i.value = to; i.dispatchEvent(new Event('change', { bubbles: true })); }, { ed: CED, to });
  await rename('src');
  await page.waitConsole(/^ERROR: Rename: src is a reserved name of the project/m);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-node-in[data-prop=id]`), [CED], { what: 'its Properties again' });
  // (build/, Silinx's outputs, a root folder too: refused, its folder kept, #8610)
  await rename('build');
  await page.waitConsole(/^ERROR: Rename: build is a reserved name of the project \(its root's src, sim, lib, constraints, build, labs\): name the device otherwise$/m);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-node-in[data-prop=id]`), [CED], { what: 'its Properties again' });
  assert.ok(fs.existsSync(`${env.server.workspace}/DevProps/basys2`), 'its folder kept');
  await rename('mydev');
  await page.waitConsole(/^The device basys2 renamed mydev, its folder with it\.$/m);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-node-in[data-prop=id]`)?.value === 'mydev', [CED], { what: 'its new name', timeout: 30000 });
  const dir = `${env.server.workspace}/DevProps`;
  assert.ok(fs.existsSync(`${dir}/mydev`) && !fs.existsSync(`${dir}/basys2`), fs.readdirSync(dir).join(', '));
  assert.equal((await env.server.api('GET', '/api/projects/DevProps')).constraints, 'mydev/constraints/top.ucf');
  // (in Portuguese, back to its name: the console's line)
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    // (labs/, New Source's guided labs, refused in Portuguese, #8610)
    await rename('labs');
    await page.waitFor(() => document.querySelector('#console-log').textContent.includes('labs é um nome reservado do projeto (as pastas src, sim, lib, constraints, build e labs da sua raiz): dê outro nome ao dispositivo'), [], { what: 'the refusal in Portuguese', timeout: 30000 });
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-node-in[data-prop=id]`), [CED], { what: 'its Properties again' });
    assert.ok(fs.existsSync(`${dir}/mydev`) && !fs.existsSync(`${dir}/labs`), 'its folder kept');
    await rename('basys2');
    await page.waitFor(() => document.querySelector('#console-log').textContent.includes('O dispositivo mydev renomeado basys2, a sua pasta com ele.'), [], { what: 'the line in Portuguese', timeout: 30000 });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // (a multi-device project's microcontroller: its base language)
  await makeProject(env, { name: 'DevPropsUno', template: 'uart-avr' });
  await page.openProject('DevPropsUno');
  await page.waitFor(() => document.querySelector('#hier .row[data-key$=":uno"]'), [], { what: 'the Uno\'s row', timeout: 30000 });
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    const pt = await choose(page, '#hier .row[data-key$=":uno"]', 'Propriedades…');
    assert.ok(pt.includes('Propriedades…'), pt.join(', '));
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-node-in[data-prop=lang]`), [CED], { what: 'the Uno\'s Properties', timeout: 30000 });
    assert.deepEqual(await fields(page), { id: 'uno', lang: 'c' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#9254 a processor board alone: its Name in its Properties, its folder renamed with it; a taken name refused; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'DevPico', template: 'blinky-pico' });
  const dir = `${env.server.workspace}/DevPico`, bench = () => JSON.parse(fs.readFileSync(`${dir}/bench.circ.json`, 'utf8')).parts[0];
  fs.mkdirSync(`${dir}/other`); fs.writeFileSync(`${dir}/other/x.txt`, 'x\n');
  await page.openProject('DevPico');
  await page.waitFor(() => document.querySelector('#hier .row[data-key$=":pico"]'), [], { what: 'the Pico\'s row', timeout: 30000 });
  const rename = (to) => page.eval(({ ed, to }) => { const i = document.querySelector(`${ed} .circ-node-in[data-prop=id]`); i.value = to; i.dispatchEvent(new Event('change', { bubbles: true })); }, { ed: CED, to });
  const named = (to) => page.waitFor((ed, t) => document.querySelector(`${ed} .circ-node-in[data-prop=id]`)?.value === t, [CED, to], { what: `its name ${to}`, timeout: 30000 });
  await choose(page, '#hier .row[data-key$=":pico"]', 'Properties…');
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-node-in[data-prop=lang]`), [CED], { what: 'its Properties', timeout: 30000 });
  assert.equal((await fields(page)).id, 'pico');
  await rename('other');
  await page.waitConsole(/^ERROR: Rename: other\/ exists already in the project: name the device otherwise$/m);
  assert.ok(fs.existsSync(`${dir}/pico/main.py`), 'its folder kept');
  await rename('blinker');
  await page.waitConsole(/^The device pico renamed blinker, its folder with it\.$/m);
  await named('blinker');
  await page.waitFor(() => document.querySelector('#hier .row[data-key$=":blinker"]'), [], { what: 'its row' });
  assert.ok(fs.existsSync(`${dir}/blinker/main.py`) && !fs.existsSync(`${dir}/pico`), fs.readdirSync(dir).join(', '));
  assert.deepEqual([bench().label, bench().firmware], ['blinker', 'blinker/main.py']);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    assert.match(await page.eval((ed) => document.querySelector(`${ed} .circ-node-in[data-prop=id]`).closest('label').textContent, CED), /^Nome/, 'its Name in Portuguese');
    await rename('pico');
    await page.waitFor(() => document.querySelector('#console-log').textContent.includes('O dispositivo blinker renomeado pico, a sua pasta com ele.'), [], { what: 'the line in Portuguese', timeout: 30000 });
    await named('pico');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.ok(fs.existsSync(`${dir}/pico/main.py`) && !fs.existsSync(`${dir}/blinker`));
  assert.deepEqual((await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent))).filter((l) => /^WARNING/.test(l)), [], 'no warning');
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
