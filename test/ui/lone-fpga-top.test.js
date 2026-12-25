// UI: Set as Top Module on a module of the bench, one FPGA there (#10770): refused in the console, the move into the FPGA
// asked: Cancel leaves everything as it was, Move to basys2 moves it (Move to ▸'s) and makes it the top. A project saved
// with its top on the bench opens as it was, nothing in it changed, and builds; its warning offers the move once: Not Now
// silent from the next opening on, Move to basys2 the move (refused over a file of that name; one Undo); offered in no
// project that is untrusted (once trusted), followed or read-only. In English and in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { msiBench } from '../circuit-helpers.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const INV = 'entity inv is port (a : in bit; y : out bit); end inv;\narchitecture rtl of inv is begin y <= not a; end rtl;\n';
const problems = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)\b/.test(l));
const WORDS = {
  en: { set: 'Set as Top Module', move: 'Move to basys2', cancel: 'Cancel', no: 'Not Now', left: 'inv left on the bench: not said again when this project opens.', ask: 'inv is a module of the bench. Move it into basys2 and make it its top module?', done: /^Top-level module set to 'inv'\.$/m,
    error: "ERROR: Set as Top Module: 'inv' is in no board's folder of the bench: an FPGA board's top module is a module of its folder; move it into basys2 first (its row's Move to ▸ basys2; the MCP's move_module).",
    saved: "WARNING: Open Project: src/inv.vhd: 'inv', the top module of basys2, is a module of the bench: an FPGA board's top module is a module of its folder (left as it is, and still built: move it into basys2, its row's Move to ▸ basys2)" },
  pt: { set: 'Definir como Módulo de Topo', move: 'Mover para basys2', cancel: 'Cancelar', no: 'Agora Não', left: 'inv deixado na bancada: não volta a ser dito quando este projeto abre.', ask: 'inv é um módulo da bancada. Movê-lo para basys2 e fazer dele o seu módulo de topo?', done: /'inv'\.$/m,
    error: "ERROR: Definir como Módulo de Topo: 'inv' não está na pasta de nenhuma placa da bancada: o módulo de topo de uma placa FPGA é um módulo da sua pasta; mova-o primeiro para basys2 (Mover para ▸ basys2 da sua linha; move_module do MCP).",
    saved: "WARNING: Abrir Projeto: src/inv.vhd: 'inv', o módulo de topo de basys2, é um módulo da bancada: o módulo de topo de uma placa FPGA é um módulo da sua pasta (deixado como está, e ainda construído: mova-o para basys2, Mover para ▸ basys2 da sua linha)" },
};

for (const lang of ['en', 'pt']) {
  const w = WORDS[lang];
  uiTest(`#10770 a module of the bench as a lone FPGA's top: refused, moved into it when asked (${lang})`, E, async (page) => {
    const name = `LoneTop${lang}`, api = `/api/projects/${name}`, has = (f) => fs.existsSync(path.join(env.server.workspace, name, f));
    await makeProject(env, { name, template: 'gates-fpga', board: 'basys2' });
    await page.openProject(name);
    await env.server.api('PUT', `${api}/file?path=src/inv.vhd`, INV);
    try {
      await page.eval(async (l) => { (await import('/js/i18n.js')).setLanguage(l); await window.SilinxApp.reloadProject(); }, lang);
      await page.leftTab('design');
      const was = (await env.server.api('GET', api)).top;
      const choose = async (button) => {
        await page.treeRow('#hier', 'inv', { right: true, exact: true });
        await page.waitForSelector('body > .menu-popup');
        await page.click('body > .menu-popup .mi', { text: w.set });
        await page.waitFor((t) => [...document.querySelectorAll('.msg-text')].some((x) => x.textContent === t), [w.ask], { what: 'the question' });
        await page.click('.dlg-overlay button', { text: button });
      };
      await choose(w.cancel);
      assert.deepEqual([(await env.server.api('GET', api)).top, has('src/inv.vhd')], [was, true]);
      await choose(w.move);
      await page.waitConsole(w.done);
      assert.deepEqual([(await env.server.api('GET', api)).top, has('src/inv.vhd'), has('basys2/src/inv.vhd')], ['inv', false, true]);
      assert.deepEqual(await problems(page), [w.error, w.error]);
    } finally {
      await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
    }
    assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
  });
}

// a project saved with its lone FPGA's top on the bench, as 16.0 let it be; every file of it, with its text
const UCF = 'NET "a" LOC = "P11";\nNET "y" LOC = "M5";\n';
async function savedProject(name, more = {}) {
  await makeProject(env, { name, board: 'basys2', files: { 'src/inv.vhd': INV, 'basys2/constraints/inv.ucf': UCF, ...more }, top: 'inv', constraints: 'basys2/constraints/inv.ucf' });
}
const dirOf = (name) => path.join(env.server.workspace, name);
const has = (name, f) => fs.existsSync(path.join(dirOf(name), f));
const texts = (name) => fs.readdirSync(dirOf(name), { recursive: true }).map(String).filter((f) => !/^(build|\.silinx)\b/.test(f) && fs.statSync(path.join(dirOf(name), f)).isFile()).sort().map((f) => [f, fs.readFileSync(path.join(dirOf(name), f), 'utf8')]);
// the offers in the console, each its text and its buttons, on or off
const offers = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.querySelector('.ln-action:not(.ln-trust)'))
  .map((l) => [l.firstChild.textContent.trim(), ...[...l.querySelectorAll('.ln-action')].map((b) => `${b.textContent}${b.disabled ? ' off' : ''}`)]));
const press = (page, label) => page.eval((l) => [...document.querySelectorAll('#console-log .ln-action')].findLast((b) => b.textContent === l && !b.disabled).click(), label);

for (const lang of ['en', 'pt']) {
  const w = WORDS[lang];
  uiTest(`#10770 a project saved with its lone FPGA's top on the bench: opened as it was, it builds; Not Now, silent at its next opening (${lang})`, E, async (page) => {
    const name = `Saved${lang}`;
    await savedProject(name);
    try {
      await page.eval(async (l) => { (await import('/js/i18n.js')).setLanguage(l); }, lang);
      await page.openProject(name);   // (its first opening, which writes what any project's does)
      assert.deepEqual(await offers(page), [[w.saved, w.move, w.no]]);
      const was = texts(name);
      if (lang === 'en') {
        await page.leftTab('design');
        await page.treeRow('#procs', 'Synthesize - Yosys', { dbl: true });
        await page.waitConsole(/Process "Synthesize - Yosys" completed successfully(?! with)/, { timeout: 80000 });
      }
      await page.openProject(name);   // (not answered: offered again)
      assert.equal((await offers(page)).length, 2);
      await press(page, w.no);
      await page.waitFor((t) => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent === t), [w.left], { what: 'the answer said' });
      assert.deepEqual((await offers(page)).at(-1), [w.saved, `${w.move} off`, `${w.no} off`]);
      await page.openProject(name);
      assert.equal((await offers(page)).length, 2, 'answered: not offered again');
      assert.deepEqual(await problems(page), [w.saved, w.saved].map((x) => `${x} ${w.move} ${w.no}`));
      assert.deepEqual(texts(name), was, 'nothing of the project changed');
    } finally {
      await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
    }
  });

  uiTest(`#10770 the offer's move: refused over a file of that name, then done, one Undo; silent at its next opening (${lang})`, E, async (page) => {
    const name = `Moved${lang}`, taken = path.join(dirOf(name), 'basys2/src/inv.vhd');
    await savedProject(name);
    try {
      await page.eval(async (l) => { (await import('/js/i18n.js')).setLanguage(l); }, lang);
      await page.openProject(name);
      fs.mkdirSync(path.dirname(taken), { recursive: true });
      fs.writeFileSync(taken, '-- mine\n');
      await press(page, w.move);
      await page.waitFor(() => [...document.querySelectorAll('#console-log .ln.err')].some((l) => /basys2\/src\/inv\.vhd/.test(l.textContent)), [], { what: 'the refusal' });
      await page.waitFor(() => [...document.querySelectorAll('#console-log .ln-action')].every((b) => !b.disabled), [], { what: 'the buttons back' });
      assert.deepEqual([fs.readFileSync(taken, 'utf8'), has(name, 'src/inv.vhd')], ['-- mine\n', true]);
      fs.rmSync(taken);
      await press(page, w.move);
      await page.waitFor(() => /basys2\/src\/inv\.vhd/.test(document.querySelector('#console-log .ln.ok:last-of-type')?.textContent ?? '') || [...document.querySelectorAll('#console-log .ln.ok')].some((l) => /inv/.test(l.textContent) && /basys2/.test(l.textContent)), [], { what: 'the move said' });
      assert.deepEqual([has(name, 'src/inv.vhd'), has(name, 'basys2/src/inv.vhd'), (await env.server.api('GET', `/api/projects/${name}`)).top], [false, true, 'inv']);
      if (lang === 'en') {
        await page.menu('Edit', 'Undo Move to basys2');
        await page.waitConsole(/^Undo: Move to basys2\.$/m);
        assert.deepEqual([has(name, 'src/inv.vhd'), has(name, 'basys2/src/inv.vhd')], [true, false]);
        await page.menu('Edit', 'Redo Move to basys2');
        await page.waitConsole(/^Redo: Move to basys2\.$/m);
      }
      await page.openProject(name);
      assert.equal((await offers(page)).length, 1);
    } finally {
      await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
    }
  });
}

uiTest('#10770 the move not offered in an untrusted project till it is trusted, nor in one followed or of a newer Silinx', E, async (page) => {
  const name = 'Untrusted', w = WORDS.en;
  await savedProject(name);
  const file = path.join(dirOf(name), 'silinx.json');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), trusted: false }));
  await page.openProject(name);
  assert.deepEqual(await offers(page), []);
  await press(page, 'Trust Project');
  await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay button')].some((b) => b.textContent === 'Yes'), [], { what: 'the question' });
  await page.click('.dlg-overlay button', { text: 'Yes' });
  await page.waitFor(() => document.querySelector('#console-log .ln-action:not(.ln-trust)'), [], { what: 'the offer, once trusted' });
  assert.deepEqual(await offers(page), [[w.saved, w.move, w.no]]);
  const again = await page.eval(async () => {
    const [{ offerBenchTops }, { collab }, { setNewerProject }] = await Promise.all([import('/js/bench-top-offer.js'), import('/js/collab-state.js'), import('/js/newer-project.js')]);
    const count = () => document.querySelectorAll('#console-log .ln-action:not(.ln-trust)').length, out = [];
    const role = collab.role;
    collab.role = 'follower'; try { await offerBenchTops(); out.push(count()); } finally { collab.role = role; }
    setNewerProject('newer'); try { await offerBenchTops(); out.push(count()); } finally { setNewerProject(null); }
    await offerBenchTops(); out.push(count());
    return out;
  });
  assert.deepEqual(again, [2, 2, 4]);
});

uiTest('#10770 a saved project whose top is a circuit: no move offered, only Not Now; Set as Top Module refused with no question', E, async (page) => {
  const name = 'CircTop', circ = 'src/two.circ.json';
  await makeProject(env, { name, board: 'basys2', files: { [circ]: JSON.stringify({ ...msiBench('7442'), name: 'two', lang: 'vhdl' }) }, top: 'two' });
  await page.openProject(name);
  const line = "WARNING: Open Project: src/two.circ.json: 'two', the top module of basys2, is a module of the bench: an FPGA board's top module is a module of its folder (left as it is, and still built: a circuit is no source of an FPGA, its Convert to Schematic makes a schematic, which can move into basys2)";
  assert.deepEqual(await offers(page), [[line, 'Not Now']]);
  await page.eval(async () => { await (await import('/js/project-top-ui.js')).setTop('two'); });
  await page.waitConsole(/^ERROR: Set as Top Module: 'two' is in no board's folder .* makes a schematic, which can move into basys2\.$/m);
  assert.equal(await page.eval(() => document.querySelectorAll('.dlg-overlay').length), 0);
  await press(page, 'Not Now');
  await page.openProject(name);
  assert.equal((await offers(page)).length, 1);
});
