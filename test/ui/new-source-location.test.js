// UI (#7592, the maintainer's): New Source's Location a list of the project's places, not a path typed: the bench's (the
// root's src/, sim/), the device's folder and the folders it holds, the Library's (lib/); its default the kind's folder (a
// module's src/, a test bench's sim/); New folder… one more in the place chosen, a name the page refuses said beside its
// fields (#6271), as the MCP's new_source refuses it; a good one makes the file there. No Language asked. In Portuguese,
// its items and its groups.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { pickSourceType, waitNewSourcePage } from './new-source-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const errText = (page) => page.eval(() => document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent.trim());
const setLang = (page, l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
// the Location's list: [group, [its folders]] and the one chosen
const places = (page) => page.eval(() => {
  const s = document.querySelector('.dlg-overlay .wiz-main select');
  return { groups: [...s.querySelectorAll('optgroup')].map((g) => [g.label, [...g.querySelectorAll('option')].map((o) => o.value)]), last: s.options[s.options.length - 1].textContent, value: s.value };
});
const labels = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay .wiz-main .form-grid label')].map((l) => l.textContent));
async function open(page, type) {
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  await pickSourceType(page, type);
  await page.dialogButton('Next >');
  await waitNewSourcePage(page, 'File Name and Location');
}

uiTest('#7592 New Source: the Location a list of the project\'s places, the kind\'s folder by default, New folder…; no Language; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'NsLoc', board: 'basys2', files: { 'basys2/src/rtl/alu.vhd': 'entity alu is end alu;\narchitecture r of alu is begin end r;\n' } });
  await page.openProject('NsLoc');
  const before = await page.consoleText();
  await open(page, 'Memory Initialization File (.mem)');
  assert.deepEqual(await labels(page), ['Source type:', 'File name:', 'Location:'], 'no Language asked');
  assert.deepEqual(await places(page), {
    groups: [['Bench', ['src']], ['basys2', ['basys2/src', 'basys2', 'basys2/src/rtl']], ['Library', ['lib']]],
    last: 'New folder…', value: 'basys2/src',
  });
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'm1');
  // New folder…: a folder the page refuses (hidden), said beside its fields on Next >, the page kept
  const newFolder = async (name) => {
    await page.fill('.dlg-overlay .wiz-main select', '\u0000new');
    await page.waitDialog('New Folder');
    await page.fill('.dlg-overlay:last-of-type input[type=text]', name);
    await page.dialogButton('OK');
    await page.waitFor((v) => document.querySelector('.dlg-overlay .wiz-main select')?.value === v, [`basys2/src/${name}`], { what: `basys2/src/${name} chosen` });
  };
  await newFolder('.hidden');
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main')?.nextElementSibling?.textContent.trim() === 'Invalid location.', [], { what: 'Invalid location.' });
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main h3').textContent), 'File Name and Location');
  // a good one: the file made there
  await page.fill('.dlg-overlay .wiz-main select', 'basys2/src');
  await newFolder('mem');
  assert.ok((await places(page)).groups[1][1].includes('basys2/src/mem'));
  await page.dialogButton('Next >');
  await waitNewSourcePage(page, 'Summary');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => (window.Silinx.fileTree || []).includes('basys2/src/mem/m1.mem'), [], { what: 'basys2/src/mem/m1.mem registered' });
  assert.equal(typeof await readWs(env, 'NsLoc', 'basys2/src/mem/m1.mem'), 'string');
  // a test bench: sim/ by default; the bench's root sim/ and the Library's lib/sim among the places
  await open(page, 'Test Bench');
  const tb = await places(page);
  assert.deepEqual([tb.value, tb.groups.map(([g, l]) => [g, l[0]])], ['basys2/sim', [['Bench', 'sim'], ['basys2', 'basys2/sim'], ['Library', 'lib/sim']]]);
  // in Portuguese: its groups and its New folder…
  try {
    await setLang(page, 'pt');
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
    await page.menu('Projeto', 'Adicionar Fonte…');
    await page.waitDialog('Adicionar Fonte');
    await pickSourceType(page, 'Ficheiro de Inicialização de Memória (.mem)');
    await page.dialogButton('Seguinte >');
    await waitNewSourcePage(page, 'Nome do Ficheiro e Localização');
    const pt = await places(page);
    assert.deepEqual([pt.groups.map(([g]) => g), pt.last], [['Bancada', 'basys2', 'Biblioteca'], 'Nova pasta…']);
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally {
    await setLang(page, 'en');
  }
  // the dialog's own: nothing in the console
  const added = (await page.consoleText()).slice(before.length);
  assert.doesNotMatch(added, /warning|error/i, added);
});

// "Mais opções" (#7592, the maintainer's): More options, folded by default, its Language preset to the place's (the
// project's Preferred Language); opened, a Verilog module in a VHDL project; at the bench's place none (no language of its
// own, #7483); folded again the next time, nothing kept. In Portuguese, its label.
const more = (page) => page.eval(() => {
  const b = document.querySelector('.dlg-overlay .more-options'), body = document.querySelector('.dlg-overlay .more-options-body');
  return { shown: !!b && !b.hidden, label: b?.textContent.replace(/^[▸▾]/, ''), open: !!body && !body.hidden, lang: body?.querySelector('select')?.value ?? null };
});
uiTest('#7592 New Source: More options folded, its Language the place\'s; opened, a Verilog module in a VHDL project; none at the bench; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'NsMore', board: 'basys2' });
  await page.openProject('NsMore');
  await open(page, 'Module (HDL)');
  assert.deepEqual(await more(page), { shown: true, label: 'More options', open: false, lang: '' });
  // (at the bench's place: none)
  await page.fill('.dlg-overlay .wiz-main select', 'src');
  assert.equal((await more(page)).shown, false);
  await page.fill('.dlg-overlay .wiz-main select', 'basys2/src');
  await page.click('.dlg-overlay .more-options');
  assert.deepEqual(await more(page), { shown: true, label: 'More options', open: true, lang: '' });
  await page.fill('.dlg-overlay .more-options-body select', 'verilog');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'cnt');
  await page.dialogButton('Next >');
  await waitNewSourcePage(page, 'Define Module');
  await page.dialogButton('Next >');
  await waitNewSourcePage(page, 'Summary');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitConsole(/^Created Module \(HDL\) \(Verilog\) 'basys2\/src\/cnt\.v'\.$/m);
  assert.match(await readWs(env, 'NsMore', 'basys2/src/cnt.v'), /^module cnt/m);
  // (the next time: folded, the place's language again)
  await open(page, 'Module (HDL)');
  assert.deepEqual(await more(page), { shown: true, label: 'More options', open: false, lang: '' });
  try {
    await setLang(page, 'pt');
    assert.equal((await more(page)).label, 'Mais opções');
  } finally {
    await setLang(page, 'en');
  }
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
});
