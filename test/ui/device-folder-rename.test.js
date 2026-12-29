// UI (#11645): the Files page's Rename Folder on a device's own folder is refused in the console, in English and in
// Portuguese, nothing changed; a bench with a device whose folder another program took away is not made ready to
// run, saying that its top is another device's. Of a device alone the folder's rename is the device's (#11666). No other warning nor error.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest } from './harness.js';
import { problems } from './console-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const TOP = 'module top(input sw, output led);\n  assign led = sw;\nendmodule\n';
const PINS = 'NET "sw" LOC = "P11";\nNET "led" LOC = "M5";\n';
const BENCH = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', lang: 'verilog', wires: [],
  parts: ['d1', 'd2'].map((label, i) => ({ id: `F${i + 1}`, type: 'fpga-basys2', x: i * 600, y: 0, label, module: 'top', constraints: `${label}/constraints/top.ucf` })) });

uiTest('#11645 Rename Folder of a device\'s folder: refused, English and Portuguese; the device whose folder is gone is not run with another\'s module', () => env, async (page) => {
  const dir = path.join(env.server.workspace, 'FolderPg');
  const files = { 'bench.circ.json': BENCH, ...Object.fromEntries(['d1', 'd2'].flatMap((d) => [[`${d}/src/top.v`, TOP], [`${d}/constraints/top.ucf`, PINS]])) };
  for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t); }
  fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ format: 6, name: 'FolderPg', profile: 'system', files: ['d1', 'd2'].map((d) => ({ path: `${d}/src/top.v`, lang: 'verilog', role: 'design' })) }));
  await page.openProject('FolderPg');
  await page.eval(async () => (await import('/js/app.js')).showLeftPage('files'));
  await page.waitFor(() => !!document.querySelector('#files-page tr[data-folder="d2"]'), [], { what: 'the Files page' });
  const said = { en: 'd2 is the folder of the device d2: rename the device in its Properties (Name), its folder goes with it', pt: 'd2 é a pasta do dispositivo d2: mude o nome do dispositivo nas suas Propriedades (Nome), a pasta vai com ele' };
  for (const lang of ['en', 'pt']) {
    await page.eval(async (l) => (await import('/js/i18n.js')).setLanguage(l), lang);
    await page.eval(() => { document.querySelector('#files-page tr[data-folder="d2"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 80, clientY: 200 })); });
    await page.waitFor(() => document.querySelectorAll('.menu-popup .mi').length > 1, [], { what: 'the folder\'s menu' });
    await page.eval(() => { [...document.querySelectorAll('.menu-popup .mi')].find((m) => /Rename Folder…|Mudar o Nome da Pasta…/.test(m.textContent)).click(); });
    await page.waitFor(() => !!document.querySelector('.dlg-body input'), [], { what: 'the new name' });
    await page.eval(() => { const i = document.querySelector('.dlg-body input'); i.value = 'two'; document.querySelector('.dlg-buttons button').click(); });
    await page.waitFor((t) => document.querySelector('#console-log').textContent.includes(t), [said[lang]], { what: `the refusal, ${lang}` });
    assert.ok(fs.existsSync(path.join(dir, 'd2/src/top.v')) && !fs.existsSync(path.join(dir, 'two')));
  }
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // (the folder taken away by another program: the bench is not made ready to run with d1's module as d2's; d1 alone is)
  const ready = () => page.eval(async () => {
    const { prepareHere } = await import('/js/bench-open.js'), { readBenchModel } = await import('/core/bench-doc.js');
    await (await import('/js/project.js')).reloadProject();
    const { system } = readBenchModel(await (await import('/js/api.js')).api.readFile('FolderPg', 'bench.circ.json'), { path: 'bench.circ.json', project: 'FolderPg' });
    const r = await prepareHere(system);
    await r.sim?.dispose?.();
    return r.error ?? null;
  });
  assert.equal(await ready(), null);
  fs.renameSync(path.join(dir, 'd2'), path.join(env.server.workspace, '..', 'd2-aside'));
  assert.equal(await ready(), "d2: its top module 'top' is in d1/src/top.v, neither in its folder nor in the Library");
  assert.deepEqual((await problems(page)).filter((l) => !/is the folder of the device|é a pasta do dispositivo/.test(l)), []);
});

uiTest('#11666 Rename Folder of the folder of a device alone: the device renamed with it on its bench, the bench not opened; a name no device can have refused, Portuguese', () => env, async (page) => {
  const dir = path.join(env.server.workspace, 'LonePg'), bench = JSON.parse(BENCH);
  const files = { 'bench.circ.json': JSON.stringify({ ...bench, parts: bench.parts.slice(0, 1) }), 'd1/src/top.v': TOP, 'd1/constraints/top.ucf': PINS };
  for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t); }
  fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ format: 6, name: 'LonePg', board: 'basys2', top: 'top', constraints: 'd1/constraints/top.ucf', files: [{ path: 'd1/src/top.v', lang: 'verilog', role: 'design' }] }));
  await page.openProject('LonePg');
  await page.eval(async () => (await import('/js/app.js')).showLeftPage('files'));
  const rename = async (to, said) => {
    await page.waitFor(() => !!document.querySelector('#files-page tr[data-folder="d1"]'), [], { what: 'the Files page' });
    await page.eval(() => { document.querySelector('#files-page tr[data-folder="d1"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 80, clientY: 200 })); });
    await page.waitFor(() => document.querySelectorAll('.menu-popup .mi').length > 1, [], { what: 'the folder\'s menu' });
    await page.eval(() => { [...document.querySelectorAll('.menu-popup .mi')].find((m) => /Rename Folder…|Mudar o Nome da Pasta…/.test(m.textContent)).click(); });
    await page.waitFor(() => !!document.querySelector('.dlg-body input'), [], { what: 'the new name' });
    await page.eval((t) => { const i = document.querySelector('.dlg-body input'); i.value = t; document.querySelector('.dlg-buttons button').click(); }, to);
    await page.waitFor((t) => document.querySelector('#console-log').textContent.includes(t), [said], { what: said });
  };
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await rename('lab-3', "'lab-3' não é um nome de dispositivo: uma letra, depois letras, algarismos e _");
  assert.ok(fs.existsSync(path.join(dir, 'd1/src/top.v')));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await rename('lab3', 'The device d1 renamed lab3, its folder with it.');
  const [part] = JSON.parse(fs.readFileSync(path.join(dir, 'bench.circ.json'), 'utf8')).parts;
  assert.deepEqual([part.label, part.constraints, fs.existsSync(path.join(dir, 'lab3/src/top.v')), fs.existsSync(path.join(dir, 'd1'))], ['lab3', 'lab3/constraints/top.ucf', true, false]);
  assert.equal(await page.eval(async () => !!(await import('/js/app.js')).findDoc('circ:bench.circ.json')), false);
  assert.deepEqual((await problems(page)).filter((l) => !/não é um nome de dispositivo|is no device's name/.test(l)), []);
});

uiTest('#11655 Check Bench of a device whose sources are in a folder of no device: a warning with the file and the folder to put it in, Portuguese', () => env, async (page) => {
  const dir = path.join(env.server.workspace, 'StrayPg'), bench = JSON.parse(BENCH);
  bench.parts[1].module = 'other';
  const files = { 'bench.circ.json': JSON.stringify(bench), 'd1/src/top.v': TOP, 'd1/constraints/top.ucf': PINS, 'two/src/other.v': TOP.replace('module top', 'module other'), 'd2/constraints/top.ucf': PINS };
  for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t); }
  fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ format: 6, name: 'StrayPg', profile: 'system', files: ['d1/src/top.v', 'two/src/other.v'].map((p) => ({ path: p, lang: 'verilog', role: 'design' })) }));
  await page.openProject('StrayPg');
  const said = { en: "d2: its top module 'other' is in two/src/other.v, in no device's folder: its build does not find it; put it in d2/",
    pt: "d2: o seu módulo de topo 'other' está em two/src/other.v, que não é da pasta de nenhum dispositivo: a implementação não o encontra; ponha-o em d2/" };
  for (const lang of ['en', 'pt']) {
    await page.eval(async (l) => (await import('/js/i18n.js')).setLanguage(l), lang);
    await page.eval(async () => (await import('/js/bench-open.js')).checkBench('bench.circ.json'));
    await page.waitFor((t) => document.querySelector('#console-log').textContent.includes(t), [said[lang]], { what: `the warning, ${lang}` });
  }
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // (its other warnings, the two boards joined by nothing; no error)
  const all = await problems(page), rest = all.filter((l) => !Object.values(said).some((t) => l.includes(t)));
  assert.equal(all.length - rest.length, 2, all.join('\n'));
  assert.deepEqual(rest.filter((l) => !/^WARNING: (bench\.circ\.json: )?d[12](: | )?(joins nothing: no link reaches it|não se junta a nada: nenhuma ligação chega a ele)$/.test(l)), []);
});
