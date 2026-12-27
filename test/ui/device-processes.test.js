// UI (#11281): the Implementation tab of a bench of two Basys2, aa and bb, each its own module `top`: under each device its top
// module's row in bold and the same processes as a device alone's (compared with a project of one Basys2, the rows owed left out);
// each row its own device's: its RTL schematic, its Check Syntax, its implementation, its timing's report, its implemented design in
// documents of their own; each step's mark its own device's, right after its name, kept when the other's source changes, read
// from its last build when the page is loaded again. Portuguese. A Zynq's list, its PS's
// processes after its logic's, the same alone (gpio-zynq) and beside a terminal (uart-zynq). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { problems } from './console-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const top = (n) => `module top(input clk, output led);\n  reg [${n - 1}:0] count${n} = 0;\n  always @(posedge clk) count${n} <= count${n} + 1'b1;\n  assign led = count${n}[${n - 1}];\nendmodule\n`;
const UCF = 'NET "clk" LOC = "B8";\nNET "led" LOC = "M5";\n';
// the rows under a device's top module (`li`: its row's process id), indented, and the marks: [label, state]
const under = (page, id) => page.eval((p) => {
  const root = document.querySelector(`#procs li[data-proc="${p}"]`), out = [];
  const walk = (ul, d) => { for (const li of ul?.children ?? []) { out.push(`${'  '.repeat(d)}${li.querySelector(':scope > .row .lbl').textContent}`); walk(li.querySelector(':scope > ul'), d + 1); } };
  walk(root?.querySelector(':scope > ul'), 0);
  return { bold: root?.querySelector(':scope > .row').classList.contains('top-mod'), name: root?.querySelector(':scope > .row .lbl').textContent, rows: out };
}, id);
const marks = (page, id) => page.eval((n) => Object.fromEntries([...document.querySelectorAll(`#procs li[data-proc="impl-top-${n}"] .row .status`)].filter((s) => s.dataset.status).map((s) => [s.previousElementSibling.textContent, s.dataset.status])), id);
const run = (page, id) => page.eval((p) => document.querySelector(`#procs li[data-proc="${p}"] > .row`).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), id);
const shown = (page, id) => page.waitFor((p) => document.querySelector(`#procs li[data-proc="${p}"]`), [id], { what: id });
const active = (page, id, what) => page.waitFor((x) => window.Silinx.active?.id === x, [id], { what: what ?? id, timeout: 60000 });
const OWED = ['Analyze Design Using the Logic Analyzer', 'Logic Analyzer Settings', 'View the Last Capture'];   // (#11281's part 4)
const BUILT = { 'Synthesize - Yosys': 'ok', 'Implement Design': 'ok', Translate: 'ok', Map: 'ok', 'Place & Route': 'ok' };

uiTest('#11281 two Basys2, each its own top: a device alone\'s processes under each, each its own build\'s, documents and marks; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Alone', board: 'basys2', top: 'top', files: { 'basys2/top.v': top(4) } });
  await page.openProject('Alone');
  await page.implementation();
  await shown(page, 'impl-top');
  const alone = await under(page, 'impl-top');
  await makeProject(env, { name: 'Pair', template: 'uart-two-fpga' });
  const put = (f, text) => env.server.api('PUT', `/api/projects/Pair/file?path=${encodeURIComponent(f)}`, text);
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', '/api/projects/Pair/file?path=bench.circ.json', undefined, { text: true }));
  const part = (id, label, x) => ({ id, type: 'fpga-basys2', x, y: 0, label, module: 'top', constraints: `${label}/top.ucf` });
  for (const [f, text] of Object.entries({ 'bench.circ.json': JSON.stringify({ ...own, parts: [part('N1', 'aa', 0), part('N2', 'bb', 400)], wires: [] }, null, 2),
    'aa/top.v': top(4), 'bb/top.v': top(9), 'aa/top.ucf': UCF, 'bb/top.ucf': UCF })) await put(f, text);
  await page.openProject('Pair');
  await page.implementation();
  for (const id of ['aa', 'bb']) {
    await shown(page, `impl-top-${id}`);
    const d = await under(page, `impl-top-${id}`);
    assert.deepEqual([d.name, d.bold], ['top', true], id);
    assert.deepEqual(d.rows, alone.rows.filter((r) => !OWED.includes(r.trim())), id);
    assert.deepEqual(await marks(page, id), {}, id);
  }
  // bb's syntax and its RTL schematic: its own module's, its mark alone
  await run(page, 'impl-check-bb');
  await page.waitFor(() => document.querySelector('#procs li[data-proc="impl-check-bb"] > .row .status')?.dataset.status === 'ok', [], { what: 'bb\'s Check Syntax' });
  assert.deepEqual([await marks(page, 'aa'), await marks(page, 'bb')], [{}, { 'Check Syntax': 'ok' }]);
  // both implemented, one after the other: each its own marks
  for (const id of ['bb', 'aa']) {
    await run(page, `impl-impl-${id}`);
    await page.waitConsole(new RegExp(`^Process "Implement Design \\(${id}\\)" completed successfully$`, 'm'), { timeout: 180000 });
  }
  await page.waitFor(() => document.querySelector('#procs li[data-proc="impl-par-aa"] > .row .status')?.dataset.status === 'ok', [], { what: 'aa\'s marks' });
  assert.deepEqual([await marks(page, 'aa'), await marks(page, 'bb')], [{ ...BUILT, 'Check Syntax': 'ok' }, { ...BUILT, 'Check Syntax': 'ok' }]);
  // each its timing's report, its implemented design, in documents of their own
  for (const id of ['aa', 'bb']) {
    await run(page, `impl-timrep-${id}`);
    await active(page, `file:build/nodes/${id}/build/open/timing.txt`);
    await run(page, `impl-fpgaview-${id}`);
    await page.waitFor((n) => window.Silinx.active?.title?.includes(n) && /FPGA/.test(window.Silinx.active.title), [`${id}: top`], { what: `${id}'s implemented design`, timeout: 60000 });
  }
  // aa's source changed: aa's steps out of date, bb's as they were
  await put('aa/top.v', top(5));
  await page.reload(); await page.booted({ startup: true });
  await page.waitFor(() => window.Silinx.project?.name === 'Pair' && document.querySelector('#left-tabs .tab[data-page="impl"]')?.getClientRects().length, [], { what: 'the project open again' });
  await page.implementation();
  await page.waitFor(() => document.querySelector('#procs li[data-proc="impl-impl-aa"] > .row .status')?.dataset.status === 'stale', [], { what: 'aa out of date' });
  assert.deepEqual([await marks(page, 'aa'), await marks(page, 'bb')], [Object.fromEntries(Object.keys(BUILT).map((k) => [k, 'stale'])), BUILT]);
  // Portuguese: iMPACT's row disabled, said why
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#procs li[data-proc="impl-tech-aa"] > .row .lbl')?.textContent === 'Ver Esquemático Tecnológico', [], { what: 'Portuguese' });
  assert.equal(await page.eval(() => document.querySelector('#procs li[data-proc="impl-impact-aa"] > .row').title), 'aa: a página do iMPACT é de uma FPGA sozinha: Configurar Dispositivo programa esta');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await problems(page), []);
  assert.deepEqual(page.console.filter((c) => ['error', 'warning', 'warn'].includes(c.type)).map((c) => c.text), []);
}, { timeout: 480000 });

uiTest('#11281 a bench\'s FPGA with no top module: the note and Set Top Module… of a device alone, for that device; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'NoTopAlone', board: 'basys2', top: '', files: { 'basys2/top.v': top(4) } });
  await page.openProject('NoTopAlone');
  await page.eval(async () => { window.SilinxApp.S.project.top = ''; await window.SilinxApp.saveProjectJson(); window.SilinxApp.renderProcesses(); });
  await page.implementation();
  const note = (host) => page.eval((s) => { const n = document.querySelector(`${s} .task-no-top`); return n?.getClientRects().length ? [n.querySelector('p').textContent, n.querySelector('button').textContent] : null; }, host);
  const alone = await page.waitFor(() => !!document.querySelector('#procs .task-no-top'), [], { what: 'the note' }) && await note('#procs');
  assert.deepEqual(await note('#procs li[data-proc="impl-device"]'), alone, 'under its device\'s row');
  await makeProject(env, { name: 'NoTopPair', template: 'uart-two-fpga' });
  const put = (f, text) => env.server.api('PUT', `/api/projects/NoTopPair/file?path=${encodeURIComponent(f)}`, text);
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', '/api/projects/NoTopPair/file?path=bench.circ.json', undefined, { text: true }));
  const part = (id, label, x) => ({ id, type: 'fpga-basys2', x, y: 0, label });
  for (const [f, text] of Object.entries({ 'bench.circ.json': JSON.stringify({ ...own, parts: [{ ...part('N1', 'aa', 0), module: 'top' }, part('N2', 'bb', 400), part('N3', 'cc', 800)], wires: [] }, null, 2),
    'aa/top.v': top(4), 'bb/top.v': top(9), 'bb/other.v': top(2).replace('module top', 'module other') })) await put(f, text);
  await page.openProject('NoTopPair');
  await page.implementation();
  await shown(page, 'impl-no-top-bb');
  assert.deepEqual([await note('#procs li[data-proc="impl-n-bb"]'), await note('#procs li[data-proc="impl-n-cc"]'), await note('#procs li[data-proc="impl-n-aa"]')], [alone, alone, null]);
  assert.equal(await page.eval(() => document.querySelectorAll('#procs li[data-proc="impl-n-bb"] .row').length), 1, 'no processes');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#procs li[data-proc="impl-n-bb"] .task-no-top button')?.textContent === 'Definir Módulo de Topo…', [], { what: 'Portuguese' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // cc has no module of its own (the example's Library's are all it could take); bb's are its own, then the Library's
  await page.click('#procs li[data-proc="impl-n-bb"] .task-no-top button');
  await page.waitDialog('Set Top Module (bb)');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay select option')].map((o) => o.value).slice(0, 2)), ['other', 'top']);
  await page.eval(() => { document.querySelector('.dlg-overlay select').value = 'top'; });
  await page.dialogButton('OK');
  await shown(page, 'impl-synth-bb');
  assert.equal(await note('#procs li[data-proc="impl-n-bb"]'), null);
  const parts = JSON.parse(await env.server.api('GET', '/api/projects/NoTopPair/file?path=bench.circ.json', undefined, { text: true })).parts;
  assert.deepEqual(parts.map((p) => [p.label, p.module ?? null]), [['aa', 'top'], ['bb', 'top'], ['cc', null]]);
  assert.deepEqual((await problems(page)).filter((l) => !/no constraints file/.test(l)), []);
}, { timeout: 240000 });

uiTest('#11281 a bench\'s FPGA\'s run starts with its own Check Syntax: its error stops it, another device\'s does not', E, async (page) => {
  await makeProject(env, { name: 'CheckPair', template: 'uart-two-fpga' });
  const put = (f, text) => env.server.api('PUT', `/api/projects/CheckPair/file?path=${encodeURIComponent(f)}`, text);
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', '/api/projects/CheckPair/file?path=bench.circ.json', undefined, { text: true }));
  const part = (id, label, x) => ({ id, type: 'fpga-basys2', x, y: 0, label, module: 'top', constraints: `${label}/top.ucf` });
  for (const [f, text] of Object.entries({ 'bench.circ.json': JSON.stringify({ ...own, parts: [part('N1', 'aa', 0), part('N2', 'bb', 400)], wires: [] }, null, 2),
    'aa/top.v': top(4), 'bb/top.v': top(9).replace('assign led =', 'assign led = = '), 'aa/top.ucf': UCF, 'bb/top.ucf': UCF })) await put(f, text);
  await page.openProject('CheckPair');
  await page.implementation();
  await shown(page, 'impl-synth-bb');
  await run(page, 'impl-synth-aa');
  await page.waitConsole(/^Process "Synthesize - Yosys \(aa\)" completed successfully$/m, { timeout: 120000 });
  assert.deepEqual([await problems(page), await marks(page, 'aa'), await marks(page, 'bb')], [[], { 'Synthesize - Yosys': 'ok', 'Check Syntax': 'ok' }, {}]);
  await run(page, 'impl-synth-bb');
  await page.waitConsole(/^Process "Synthesize - Yosys \(bb\)" stopped: Check Syntax found errors \(see the Errors tab\)\.$/m);
  assert.deepEqual([await marks(page, 'aa'), await marks(page, 'bb')], [{ 'Synthesize - Yosys': 'ok', 'Check Syntax': 'ok' }, { 'Synthesize - Yosys': 'err', 'Check Syntax': 'err' }]);
  assert.ok(!(await env.server.api('GET', '/api/projects/CheckPair/reports?node=bb')).available, 'nothing built');
}, { timeout: 240000 });

uiTest('#11281 a Zynq\'s logic and its processor\'s processes, the same alone and beside another; a compile\'s state its own device\'s', E, async (page) => {
  const list = async (name, template, dev) => {
    await makeProject(env, { name, template });
    await page.openProject(name);
    await page.implementation();
    await shown(page, dev ? `impl-ps-${dev}` : 'ps');
    return page.eval((d) => {
      const at = (p) => document.querySelector(`#procs li[data-proc="${p}"]`), labels = (li) => [...li.querySelectorAll(':scope > ul .lbl')].map((x) => x.textContent), ps = at(d ? `impl-ps-${d}` : 'ps');
      return { pl: labels(at(d ? `impl-top-${d}` : 'impl-top')), ps: labels(ps), row: ps.querySelector('.row').textContent.replace(/^[▾▸]/, ''), after: ps.previousElementSibling.dataset.proc };
    }, dev);
  };
  const alone = await list('ZynqAlone', 'gpio-zynq', null), beside = await list('ZynqBeside', 'uart-zynq', 'zybo');
  assert.deepEqual(beside.pl, alone.pl.filter((l) => !OWED.includes(l)));
  assert.deepEqual([alone.ps, alone.row, alone.after], [['Compile PS Program', 'Run PS Program', 'Write PYNQ Overlay'], 'PS(Cortex-A9)', 'impl-top']);
  assert.deepEqual([beside.ps, beside.row, beside.after], [alone.ps, alone.row, 'impl-top-zybo']);
  // (the server's answer stood in: a run that fails, its row's state)
  await page.eval(async () => { const { api } = await import('/js/api.js'); api.psProgram = async () => { throw new Error('stubbed'); }; });
  await run(page, 'impl-ps-compile-zybo');
  await page.waitConsole(/^Process "Compile PS Program \(zybo\)" failed: stubbed$/m);
  assert.equal(await page.eval(() => document.querySelector('#procs li[data-proc="impl-ps-compile-zybo"] > .row .status')?.dataset.status), 'err');
  // (renamed and not saved yet, #11511: the save the process starts with renames it, and it is run, and marked, under its new name; taken off: said)
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.implementation();
  await shown(page, 'impl-ps-compile-zybo');
  const edit = (to, row) => page.eval(async (name, r) => {
    window.__ps = [];
    (await import('/js/api.js')).api.psProgram = async (p, n) => { window.__ps.push(n); throw new Error('stubbed'); };
    const d = window.SilinxApp.findDoc('circ:bench.circ.json'), m = d.circuitEditor.getModel(), zynq = (p) => p.type === 'fpga-zybo-z7';
    d.circuitEditor.applyModel({ ...m, parts: name === null ? m.parts.filter((p) => !zynq(p)) : m.parts.map((p) => (zynq(p) ? { ...p, label: name } : p)) }, { mine: true });
    document.querySelector(`#procs li[data-proc="${r}"] > .row`).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  }, to, row);
  await edit('left', 'impl-ps-compile-zybo');
  await page.waitConsole(/^Process "Compile PS Program \(left\)" failed: stubbed$/m);
  await page.waitFor(() => document.querySelector('#procs li[data-proc="impl-ps-compile-left"] > .row .status')?.dataset.status === 'err', [], { what: 'its mark under its new name' });
  assert.deepEqual(await page.eval(() => window.__ps), ['left']);
  await edit(null, 'impl-ps-compile-left');
  await page.waitConsole(/^Process "Compile PS Program \(left\)" stopped: left is no longer on the bench\.$/m);
  assert.deepEqual(await page.eval(() => window.__ps), []);
  assert.deepEqual((await problems(page)).filter((l) => /^WARNING/.test(l)), []);
}, { timeout: 240000 });
