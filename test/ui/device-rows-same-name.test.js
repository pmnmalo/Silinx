// UI (#11301): devices of a bench each with modules of the same names (gate, top, tb: another logic each), the Design pane's rows:
// each device its own, none twice; Open, I/O PINS, Rename, Duplicate, Remove, Source Properties, Edit Symbol, Move to Library,
// Convert, Check Syntax (an error in one device's module its own), View RTL Schematic, Simulate and its waves act on the module
// of the device the row is under, whichever device is last; one device alone and names of one device as they were. In
// Portuguese too. The exact warnings: none.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const OP = { aa: '&', bb: '|', cc: '^' }, TYPE = { aa: 'fpga-basys3', bb: 'fpga-nexys3', cc: 'fpga-basys2', uno: 'arduino-uno' };
const gate = (d) => `module gate(input a, input b, output y);\n  assign y = a ${OP[d]} b;\nendmodule\n`;
const top = (d) => `module top(input a, input b, output y_${d});\n  gate u (.a(a), .b(b), .y(y_${d}));\nendmodule\n`;
const tb = (d) => `\`timescale 1ns/1ps\nmodule tb;\n  reg a = 1, b = 0; wire y;\n  top t (.a(a), .b(b), .y_${d}(y));\n  initial begin #10 $display("tb of ${d}: %b", y); $finish; end\nendmodule\n`;

// a bench of the devices `order`, each FPGA with its gate, top (its device's top) and tb; `more` files over them
async function open(page, name, order, more = {}) {
  await makeProject(env, { name, template: 'uart-two-fpga' });
  const file = `/api/projects/${name}/file?path=`;
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', `${file}bench.circ.json`, undefined, { text: true }));
  const fpga = order.filter((d) => OP[d]);
  const parts = order.map((label, k) => ({ id: `N${k + 1}`, type: TYPE[label], x: k * 400, y: 0, label, ...(OP[label] ? { module: 'top' } : {}) }));
  const files = { 'bench.circ.json': JSON.stringify({ ...own, parts, wires: [] }, null, 2),
    ...Object.assign({}, ...fpga.map((d) => ({ [`${d}/src/gate.v`]: gate(d), [`${d}/src/top.v`]: top(d), [`${d}/sim/tb.v`]: tb(d) }))), ...more };
  for (const [f, text] of Object.entries(files)) await env.server.api('PUT', file + encodeURIComponent(f), text);
  await page.openProject(name);
  await page.waitFor((n) => document.querySelectorAll('#hier .row[data-module="top"]').length >= n, [fpga.length], { what: 'the tops\' rows' });
}
// the index of the row of the module `mod` under the device `dev`, by the file it is of
const at = (page, dev, mod) => page.waitFor((d, m) => {
  // (the device's branch, by its label: the pane's structure, not the row's own file, which is what is tested)
  const rows = [...document.querySelectorAll('#hier .row')];
  const own = rows.find((r) => r.dataset.key?.startsWith('node:') && r.dataset.key.endsWith(`:${d}`));
  const i = rows.findIndex((r) => r.dataset.module === m && own?.closest('li').contains(r));
  return i < 0 ? null : { i };
}, [dev, mod], { what: `${dev}'s row of ${mod}` }).then((r) => r.i);
const pick = async (page, dev, mod, item) => {
  // (the last command ended, its rows drawn: an index taken before is another row's after)
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the last command ended' });
  await page.click('#hier .row > .lbl', { index: await at(page, dev, mod), button: 'right' });
  await page.waitFor((t) => [...document.querySelectorAll('body > .menu-popup .mi')].some((x) => x.textContent.trim().startsWith(t)), [item], { what: item });
  await page.click('body > .menu-popup .mi', { text: item });
};
const tagged = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR|AVISO|ERRO)\b/.test(l));
const active = (page, id) => page.waitFor((x) => window.SilinxApp.findDoc(x) && document.querySelector('.doc-tab.active, .tab.active') && true, [id], { what: id });
const dialogText = (page) => page.eval(() => { const d = [...document.querySelectorAll('.dlg-overlay')].pop(); return `${d.textContent} ${[...d.querySelectorAll('input')].map((i) => i.value).join(' ')}`; });

for (const order of [['aa', 'bb', 'cc'], ['cc', 'bb', 'aa']]) {
  const tag = order.join('');
  uiTest(`#11301 (${order.join(', ')}): each device's rows its own, none twice; Open, I/O PINS, the schematic, the windows and the marks are its row's`, E, async (page) => {
    await open(page, `Rows${tag}`, order);
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row[data-key^="dup:"]')].map((r) => r.dataset.key)), []);
    for (const d of order) {
      for (const m of ['top', 'gate']) {
        await pick(page, d, m, 'Open');
        await active(page, `file:${d}/src/${m}.v`);
        await page.eval(async (x) => { const A = window.SilinxApp; await A.closeDoc(A.findDoc(x)); }, `file:${d}/src/${m}.v`);
      }
      // (its name clicked: the row's middle is a badge with a wider font, whose click opens its file and marks nothing)
      await page.click('#hier .row > .lbl', { index: await at(page, d, 'gate') });
      await page.eval((i) => document.querySelectorAll('#hier .row')[i].dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), await at(page, d, 'gate'));
      await active(page, `file:${d}/src/gate.v`);
      await page.eval(async (x) => { const A = window.SilinxApp; await A.closeDoc(A.findDoc(x)); }, `file:${d}/src/gate.v`);
      // (the rows marked as its instances: its own alone; put again a moment after the pane is drawn)
      await page.waitFor(() => document.querySelector('#hier .row.same-mod'), [], { what: 'its instances marked' });
      assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row.same-mod')].map((r) => r.source?.file)), [`${d}/src/gate.v`], d);
      for (const item of ['Rename…', 'Source Properties…']) {
        await pick(page, d, 'gate', item);
        await page.waitFor(() => document.querySelector('.dlg-overlay'), [], { what: item });
        const said = await dialogText(page);
        assert.ok(said.includes(`${d}/src/gate.v`) && !order.some((o) => o !== d && said.includes(`${o}/src/gate.v`)), `${d} ${item}: ${said}`);
        await page.dialogButton('Cancel');
        await page.waitNoDialog();
      }
      await pick(page, d, 'gate', 'View RTL Schematic');
      await page.waitFor((x) => window.SilinxApp.findDoc(x), [`rtl:${d}/gate`], { what: `${d}'s schematic` });
      const pins = await page.eval((i) => { const b = [...document.querySelectorAll('#hier .row')[i].querySelectorAll('*')].find((x) => /^I\/O PINS$/i.test(x.textContent.trim()) && !x.children.length); b?.click(); return !!b; }, await at(page, d, 'top'));
      assert.ok(pins, `${d}: its I/O PINS button`);
      await page.waitFor((x) => window.SilinxApp.findDoc(`pins:${x}`)?.el?.textContent.includes(`y_${x}`), [d], { what: `${d}'s pins` });
    }
    assert.equal(await page.eval(() => [...document.querySelectorAll('.tab, .doc-tab')].filter((t) => /gate \((aa|bb|cc)\) \(RTL\)/.test(t.textContent)).length >= 3), true);
    assert.deepEqual(await tagged(page), []);
  }, { timeout: 240000 });

  uiTest(`#11301 (${order.join(', ')}): Check Syntax, Simulate and its waves, of the row's device`, E, async (page) => {
    const [first, mid, last] = order, name = `Check${tag}`;
    await open(page, `Check${tag}`, order, { [`${first}/src/gate.v`]: gate(first).replace(';\nendmodule', '\nendmodule') });
    await pick(page, first, 'gate', 'Check Syntax');
    await page.waitConsole(new RegExp(`^ERROR:HDLCompiler - "${first}/src/gate\\.v" Line \\d+`, 'm'));
    assert.ok(!(await tagged(page)).some((l) => l.includes(`${last}/`)));
    await page.eval(() => window.SilinxApp.clearConsole?.());
    await env.server.api('PUT', `/api/projects/Check${tag}/file?path=${encodeURIComponent(`${first}/src/gate.v`)}`, gate(first));
    await page.eval(() => window.SilinxApp.reloadProject());
    // the live check of a device's file: no module "redefined"
    const live = await page.eval(async (f, t) => (await (await import('/js/processes.js')).liveHdlDiagnostics(f, t)).map((x) => x.message), `${first}/src/top.v`, top(first));
    assert.deepEqual(live, []);
    for (const d of [mid, last, first]) {
      const want = { aa: 0, bb: 1, cc: 1 }[d];
      const place = await page.eval(async (f) => (await import('/js/place-modules.js')).twinPlace('tb', f), `${d}/sim/tb.v`);
      assert.equal(place, d);
      await page.eval((x) => window.SilinxApp.runSimulation('tb', undefined, { device: x }), d);
      await page.waitConsole(new RegExp(`tb of ${d}: ${want}`));
      assert.equal(await page.eval((x) => window.SilinxApp.findDoc(`isim:${x}/tb`).title, d), `SSim (tb (${d}))`);
    }
    // the waves of the first's, changed: saved beside it at once, the others' not; the project opened again: its simulation
    const has = () => page.eval(() => 1).then(() => Promise.all(order.map((d) => readWs(env, name, `${d}/sim/tb.wcfg`).then(() => d, () => null)))).then((l) => l.filter(Boolean));
    assert.deepEqual(await has(), []);
    // (once its first frames are drawn: a change is one from the waves drawn)
    await page.eval(async (d) => {
      const v = window.SilinxApp.findDoc(`isim:${d}/tb`).view, frame = () => new Promise((r) => requestAnimationFrame(r));
      for (let i = 0; i < 3; i++) { v.redraw(); await frame(); }
      v.state.rows[0].radix = 'hex'; v.redraw();
    }, first);
    await page.waitFor((f) => window.Silinx.project && fetch(`/api/projects/${window.Silinx.project.name}/file?path=${encodeURIComponent(f)}`).then((r) => r.ok), [`${first}/sim/tb.wcfg`], { what: 'the waves saved' });
    assert.deepEqual(await has(), [first]);
    await page.eval(() => window.SilinxApp.closeProject());
    await page.openProject(name);
    // (every simulation again, a tab each, #11308)
    await page.waitFor((l) => l.every((d) => window.SilinxApp.findDoc(`isim:${d}/tb`)), [order], { what: 'the simulations again' });
  }, { timeout: 240000 });

  uiTest(`#11301 (${order.join(', ')}): Duplicate, Edit Symbol, Convert to Schematic, Rename and Remove change the row's device's files alone`, E, async (page) => {
    const name = `Edit${tag}`, [d, mid, other] = order;
    await open(page, name, order);
    const files = () => page.eval(() => window.Silinx.project.files.map((f) => f.path).filter((p) => /\.(v|json)$/.test(p)).sort());
    const untouched = async () => { for (const o of [mid, other]) assert.deepEqual([await readWs(env, name, `${o}/src/gate.v`), await readWs(env, name, `${o}/src/top.v`)], [gate(o), top(o)], o); };
    await pick(page, d, 'gate', 'Edit Symbol');
    await page.waitFor((x) => window.SilinxApp.S.fileTree?.includes?.(x) || window.SilinxApp.docs?.some?.((y) => y.path === x) || [...document.querySelectorAll('.tab, .doc-tab')].some((t) => /gate/.test(t.textContent)), [`${d}/src/gate.sym.json`], { what: 'the symbol' });
    assert.equal(await page.eval((x) => !!window.SilinxApp.findDoc(`sym:${x}`), `${other}/src/gate.sym.json`), false);
    await pick(page, d, 'gate', 'Rename…');
    await page.waitDialog('Rename');
    await page.eval(() => { const i = [...document.querySelectorAll('.dlg-overlay')].pop().querySelector('input[type=text]'); i.value = 'gate2'; i.dispatchEvent(new Event('input')); });
    await page.dialogButton('Rename');
    await page.waitNoDialog();
    await page.waitConsole(/^Rename: module 'gate' renamed to 'gate2'/m);
    await untouched();
    assert.match(await readWs(env, name, `${d}/src/top.v`), /gate2 u/);
    await pick(page, mid, 'gate', 'Duplicate…');
    await page.waitFor(() => document.querySelector('.dlg-overlay'), [], { what: 'the window' });
    await page.dialogButton('Duplicate');
    await page.waitFor((x) => window.Silinx.project.files.some((f) => f.path === x), [`${mid}/src/gate_copy.v`], { what: 'the copy' });
    await untouched();
    await pick(page, mid, 'top', 'Convert to Schematic');
    await page.waitFor((x) => window.Silinx.viewTexts?.[x] || document.querySelector('.dlg-overlay'), [`${mid}/src/top.sch.json`], { what: 'the conversion' });
    if (await page.dialogCount()) await page.dialogButton('Convert');
    await page.waitFor((x) => window.Silinx.viewTexts?.[x], [`${mid}/src/top.sch.json`], { what: 'the schematic' });
    assert.match(await readWs(env, name, `${mid}/src/top.v`), new RegExp(`y_${mid}`));
    assert.equal(await readWs(env, name, `${other}/src/top.v`), top(other));
    // (two devices still have a `gate`: the middle one's removed, its file to the trash, the last one's kept)
    await pick(page, mid, 'gate', 'Remove');
    await page.waitFor(() => document.querySelector('.dlg-overlay'), [], { what: 'the question' });
    const said = await dialogText(page);
    assert.ok(said.includes(`${mid}/src/gate.v`) && !said.includes(`${other}/src/gate.v`), said);
    await page.dialogButton('Remove and Delete File');
    await page.waitFor((x) => !window.Silinx.project.files.some((f) => f.path === x), [`${mid}/src/gate.v`], { what: 'the file gone' });
    assert.ok((await files()).includes(`${other}/src/gate.v`));
    assert.equal(await readWs(env, name, `${other}/src/gate.v`), gate(other));
  }, { timeout: 240000 });
}

uiTest('#11301 an FPGA beside a microcontroller, and one device\'s names: the rows, ids and tabs as they were', E, async (page) => {
  await open(page, 'RowsAlone', ['aa', 'uno']);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row[data-key^="dup:"]')].length), 0);
  await pick(page, 'aa', 'gate', 'View RTL Schematic');
  await page.waitFor(() => window.SilinxApp.findDoc('rtl:gate'), [], { what: 'the schematic' });
  await pick(page, 'aa', 'gate', 'Open');
  await active(page, 'file:aa/src/gate.v');
  await pick(page, 'aa', 'gate', 'Check Syntax');
  await page.waitConsole(/completed successfully\.?$/m);
  assert.deepEqual(await tagged(page), []);
});

uiTest('#11301 a device\'s module dropped on the bench, another having one of its name: refused, the reason said, in Portuguese too; a device placed again: its own top', E, async (page) => {
  await open(page, 'DropTwin', ['aa', 'bb', 'cc'], { 'bb/src/only.v': 'module only(input a, output y);\n  assign y = a;\nendmodule\n' });
  const bench = () => readWs(env, 'DropTwin', 'bench.circ.json'), had = await bench();
  const drop = async (mod, dev = 'aa') => page.eval((i) => {
    const dt = new DataTransfer(), row = document.querySelectorAll('#hier .row')[i], to = document.querySelector('#hier .row[data-key="project"]');
    row.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    for (const t of ['dragover', 'drop']) to.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, await at(page, dev, mod));
  await drop('gate');
  await page.waitConsole(/^ERROR: Drop Module: 'gate' is a module of aa and of bb and of cc: a chip on the bench could not say whose it is\. Rename this one, or move it to the bench \(its row's Move to ▸\)/m);
  assert.equal(await bench(), had);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitConsole(/'gate' é um módulo de aa e de bb e de cc: um chip na bancada não poderia dizer de qual é\./);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  // (a name of one device: a chip of it, as before)
  await drop('only', 'bb');
  await page.waitConsole(/^only: its virtual chip \S+ placed on the bench/m);
  // (aa's sources out of the project, then back, as its board deleted and placed again: its one root its top, its own file)
  const got = await page.eval(async () => {
    const [{ removeDeviceSources }, { saveProjectJson }, R] = await Promise.all([import('/core/device-remove.js'), import('/js/design.js'), import('/js/device-remove-ui.js')]);
    const A = window.SilinxApp, r = removeDeviceSources(A.S.project, A.S.project.files.map((f) => f.path), ['aa']);
    Object.assign(A.S.project, { files: r.pj.files, excluded: r.pj.excluded });
    await saveProjectJson();
    await A.reloadProject();
    const tops = [];
    await R.addedBack(['aa'], (id, mod) => { tops.push([id, mod, A.moduleInfo?.(mod)?.file ?? window.Silinx.modules.find((m) => m.name === mod).file]); });   // (the file circuit-device-rename.js gives makeNodeTop)
    return tops;
  });
  assert.deepEqual(got, [['aa', 'top', 'aa/src/top.v']]);
}, { timeout: 240000 });

uiTest('#11301 one FPGA alone, its folder, the bench\'s src/ and the Library each with a module of one name: each row its own; an escaped name with a / is no place\'s', E, async (page) => {
  const mod = (w) => `// ${w}'s\nmodule counter(input a, output y);\n  assign y = ${w === 'bench' ? '~' : ''}a;\nendmodule\n`;
  await makeProject(env, { name: 'LoneTwin', template: 'pong-fpga' });
  const put = (f, t) => env.server.api('PUT', `/api/projects/LoneTwin/file?path=${encodeURIComponent(f)}`, t);
  // (the bench's written last: the one a library keeps)
  await put('basys2/src/counter.v', mod('basys2'));
  await put('basys2/src/esc.v', 'module \\aa/gate (input a, output y);\n  assign y = a;\nendmodule\n');
  await put('lib/counter.v', mod('lib'));
  await put('src/counter.v', mod('bench'));
  // (the FPGA's spare, used by none of its modules; the bench's box uses the bench's own)
  for (const f of ['basys2/src/spare.v', 'src/spare.v']) await put(f, 'module spare(input a, output y);\n  assign y = a;\nendmodule\n');
  await put('src/box.v', 'module box(input a, output y);\n  spare u (.a(a), .y(y));\nendmodule\n');
  await page.openProject('LoneTwin');
  const files = ['basys2/src/counter.v', 'lib/counter.v', 'src/counter.v'];
  const rows = await page.waitFor(() => { const r = [...document.querySelectorAll('#hier .row')].map((x) => x.source?.file).filter((f) => /counter\.v$/.test(f ?? '')); return r.length > 1 ? r : null; }, [], { what: 'the rows of counter' });
  assert.deepEqual([...rows].sort(), files);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row[data-module="spare"]')].map((r) => `${r.dataset.key} ${r.source?.file}`).sort()), ['m:bench:box/u src/spare.v', 'm:spare basys2/src/spare.v']);
  const row = (f) => page.eval((x) => [...document.querySelectorAll('#hier .row')].findIndex((r) => r.source?.file === x), f);
  for (const f of files) {
    await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the last command ended' });
    await page.click('#hier .row > .lbl', { index: await row(f), button: 'right' });
    await page.click('body > .menu-popup .mi', { text: 'Open' });
    await active(page, `file:${f}`);
    await page.click('#hier .row > .lbl', { index: await row(f), button: 'right' });
    await page.click('body > .menu-popup .mi', { text: 'Rename…' });
    await page.waitFor(() => document.querySelector('.dlg-overlay'), [], { what: 'Rename' });
    const said = await dialogText(page);
    assert.deepEqual(files.filter((x) => said.includes(x) && !files.some((y) => y !== x && y.endsWith(x) && said.includes(y))), [f], said);
    await page.dialogButton('Cancel');
    await page.waitNoDialog();
  }
  assert.deepEqual(await page.eval(async () => { const { keyModule } = await import('/js/place-modules.js'); return ['aa/gate', 'basys2/counter', 'basys2/aa/gate', 'lib/counter', 'counter'].map(keyModule); }),
    [{ name: 'aa/gate', device: null }, { name: 'counter', device: 'basys2' }, { name: 'aa/gate', device: 'basys2' }, { name: 'counter', device: 'lib' }, { name: 'counter', device: null }]);
}, { timeout: 180000 });

uiTest('#11301 a module its own place does not use, another device\'s of its name used there: it has its row, the bench\'s, a device\'s', E, async (page) => {
  const own = (w, n) => `// ${w}'s\nmodule ${n}(input a, input b, output y);\n  assign y = ~a;\nendmodule\n`;
  const box = 'module box(input a, input b, output y);\n  spare u (.a(a), .b(b), .y(y));\nendmodule\n';
  for (const order of [['aa', 'cc'], ['cc', 'aa'], ['cc', 'uno']]) {
    const two = order.includes('aa'), name = `Unused${order.join('')}`;
    await open(page, name, order, { 'src/gate.v': own('bench', 'gate'), ...(two ? { 'aa/src/spare.v': own('aa', 'spare'), 'cc/src/spare.v': own('cc', 'spare'), 'cc/src/box.v': box } : {}) });
    const rows = await page.eval(() => [...document.querySelectorAll('#hier .row')].filter((r) => /^(gate|spare)$/.test(r.dataset.module ?? '') || r.dataset.key?.startsWith('dup:')).map((r) => `${r.dataset.key} ${r.source?.file}`));
    assert.deepEqual(rows.sort(), [...order.filter((d) => d !== 'uno').map((d) => `m:${d}:top/u ${d}/src/gate.v`), 'm:bench:gate src/gate.v',
      ...(two ? ['m:aa:spare aa/src/spare.v', 'm:cc:box/u cc/src/spare.v'] : [])].sort(), name);
  }
}, { timeout: 180000 });

uiTest('#11301 the test bench\'s menu in an open simulation\'s tree: Open, Rename, Remove, Source Properties and Simulate are the simulated one\'s', E, async (page) => {
  await open(page, 'SimMenu', ['aa', 'bb', 'cc']);
  // (the simulated one's row, its device's, #11282)
  const item = async (text, d) => {
    await page.waitFor(() => !window.Silinx.actions, [], { what: 'the last command ended' });
    await page.eval((x) => {
      const r = document.querySelector(`#task-sim-host li[data-proc="sim-tb-${x}-tb"] > .row`), b = r.getBoundingClientRect();
      r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.x + 20, clientY: b.y + 5 }));
    }, d);
    const { i } = await page.waitFor((t) => { const k = [...document.querySelectorAll('.isim-menu-item')].findIndex((e) => e.querySelector('.lbl').textContent === t); return k < 0 ? null : { i: k }; }, [text], { what: text });
    await page.click('.isim-menu-item', { index: i });
  };
  const shown = (d) => page.waitFor((x) => window.Silinx.active?.id === `isim:${x}/tb` && window.Silinx.active.title === `SSim (tb (${x}))` && [...document.querySelectorAll('.isim-tree .row')].some((r) => r.getClientRects().length && r.textContent.includes('tb : top')), [d], { what: `${d}'s simulation` });
  for (const d of ['aa', 'cc']) {
    await page.eval((x) => window.SilinxApp.runSimulation('tb', undefined, { device: x }), d);
    await shown(d);
    for (const t of ['Rename…', 'Remove', 'Source Properties…']) {
      await item(t, d);
      await page.waitFor(() => document.querySelector('.dlg-overlay'), [], { what: t });
      const said = await dialogText(page);
      assert.deepEqual(['aa', 'bb', 'cc'].filter((x) => said.includes(`${x}/sim/tb.v`)), [d], `${t}: ${said}`);
      await page.dialogButton('Cancel');
      await page.waitNoDialog();
    }
    await item('Open', d);
    await active(page, `file:${d}/sim/tb.v`);
    await page.eval((x) => window.SilinxApp.openDoc({ id: `isim:${x}/tb` }), d);
    await shown(d);
    await page.eval((x) => { window.SilinxApp.findDoc(`isim:${x}/tb`).was = true; }, d);
    await item('Simulate', d);
    await page.waitFor((x) => { const s = window.SilinxApp.findDoc(`isim:${x}/tb`); return s && !s.was; }, [d], { what: 'simulated again' });
    await shown(d);
  }
  assert.deepEqual(await tagged(page), []);
}, { timeout: 180000 });

// (right before #11301 too: held here, not corrected)
uiTest('#11301 Set as Top Module of a row, and a row dragged to another device: the row\'s own device\'s module, as they were', E, async (page) => {
  const two = (d) => `// ${d}'s\nmodule two(input a, output y);\n  assign y = ${d === 'aa' ? '~' : ''}a;\nendmodule\n`;
  await open(page, 'HeldTwin', ['cc', 'aa', 'bb'], { 'aa/src/two.v': two('aa'), 'bb/src/two.v': two('bb') });
  const tops = async () => Object.fromEntries(JSON.parse(await readWs(env, 'HeldTwin', 'bench.circ.json')).parts.map((p) => [p.label, p.module]));
  await pick(page, 'aa', 'gate', 'Set as Top Module');
  await page.waitConsole(/'gate' is now aa's top module/);
  assert.deepEqual(await tops(), { aa: 'gate', bb: 'top', cc: 'top' });
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the top set' });
  await page.eval((i) => {
    const dt = new DataTransfer(), rows = [...document.querySelectorAll('#hier .row')], to = rows.find((r) => r.dataset.key?.startsWith('node:') && r.dataset.key.endsWith(':cc'));
    rows[i].dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    for (const t of ['dragover', 'drop']) to.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, await at(page, 'aa', 'two'));
  await at(page, 'cc', 'two');
  assert.equal(await readWs(env, 'HeldTwin', 'cc/src/two.v'), two('aa'));
  assert.equal(await readWs(env, 'HeldTwin', 'bb/src/two.v'), two('bb'));
}, { timeout: 180000 });

// (a state diagram and a C function of one name in two FPGAs, and the diagram's name in the Arduino's too)
uiTest('#11301 drawings and C functions of one name: each device\'s row its own, its drawing opened, its badge the drawing\'s', E, async (page) => {
  const fsm = (d, lang, ext) => JSON.stringify({ version: 1, kind: 'fsm', name: 'ctl', lang, type: 'moore', clock: 'clk', reset: null, encoding: 'binary', style: '3process', inputs: [],
    outputs: [{ name: `q_${d}`, width: 1, default: '0' }], states: [{ id: 's1', name: 'A', x: 100, y: 100, outputs: { [`q_${d}`]: '1' } }, { id: 's2', name: 'B', x: 300, y: 100, outputs: {} }],
    transitions: [{ id: 't1', from: 's1', to: 's2', cond: '', outputs: {} }, { id: 't2', from: 's2', to: 's1', cond: '', outputs: {} }], initial: 's1', generatedFile: `${d}/src/ctl.${ext}` });
  await open(page, 'RowsDrawn', ['aa', 'bb', 'uno'], Object.assign({}, ...['aa', 'bb'].map((d) => ({ [`${d}/src/ctl.fsm.json`]: fsm(d, 'verilog', 'v'), [`${d}/src/acc.c`]: `int acc(int x) {\n  return x + ${d === 'aa' ? 1 : 2};\n}\n` }))));
  for (const d of ['aa', 'bb']) {
    const i = await at(page, d, 'ctl');
    assert.match(await page.eval((k) => document.querySelectorAll('#hier .row')[k].textContent, i), /FSM/, d);
    await pick(page, d, 'ctl', 'Open');
    await active(page, `fsm:${d}/src/ctl.fsm.json`);
    await pick(page, d, 'ctl', 'Rename…');
    await page.waitDialog('Rename');
    const said = await dialogText(page), o = d === 'aa' ? 'bb' : 'aa';
    assert.ok(said.includes(`${d}/src/ctl.`) && !said.includes(`${o}/src/ctl.`), said);
    await page.dialogButton('Cancel');
    await page.waitNoDialog();
    await pick(page, d, 'acc', 'Open');
    await active(page, `file:${d}/src/acc.c`);
  }
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row[data-key^="dup:"]')].map((r) => r.dataset.key)), []);
  assert.deepEqual(await tagged(page), []);
}, { timeout: 240000 });

uiTest('#11684 a device whose own top module is gone does not show another device\'s: its row a missing module\'s, no Open, Rename nor file; its Check Syntax says it', E, async (page) => {
  await open(page, 'RowsGone', ['aa', 'cc']);
  await env.server.api('DELETE', '/api/projects/RowsGone/file?path=cc%2Fsrc%2Ftop.v');
  await page.openProject('RowsGone');
  const row = await at(page, 'cc', 'top');
  const said = await page.eval((i) => { const r = document.querySelectorAll('#hier .row')[i]; return [r.dataset.key, r.title.includes('aa/'), [...r.querySelectorAll('.lbl')].map((l) => l.textContent.trim())]; }, row);
  assert.deepEqual([said[0], said[1]], ['m:cc:top', false]);
  await page.click('#hier .row > .lbl', { index: row, button: 'right' });
  await page.waitForSelector('body > .menu-popup');
  const items = await page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].map((m) => m.textContent.trim()));
  assert.deepEqual(items.filter((x) => /^(Open|Rename|Duplicate|Move|Check|Edit)/.test(x)), [], items.join(', '));
  await page.closeMenus();
  // (the other device's row its own)
  assert.equal(await page.eval((i) => document.querySelectorAll('#hier .row')[i].title.includes('aa/src/top.v'), await at(page, 'aa', 'top')), true);
  const dev = await page.waitFor(() => { const i = [...document.querySelectorAll('#hier .row')].findIndex((r) => r.dataset.key?.startsWith('node:') && r.dataset.key.endsWith(':cc')); return i < 0 ? null : { i }; }, [], { what: 'cc\'s row' });
  await page.click('#hier .row > .lbl', { index: dev.i, button: 'right' });
  await page.click('body > .menu-popup .mi', { text: 'Check Syntax' });
  await page.waitConsole(/^Process "Check Syntax" failed/m);
  assert.deepEqual(await tagged(page), [`ERROR:Silinx - "aa/src/top.v" Line 1: cc: its top module 'top' is in aa/src/top.v, neither in its folder nor in the Library`]);
});
