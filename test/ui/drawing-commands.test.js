// UI (#9394): a command that rewrites a drawing's file (the bench's above all) never writes over a change another program
// made just before it that the page was not told of (its events not listened to here, as with the stream broken): the
// change is still in the file afterwards, and what the command does is done; a drawing the project read before the change is
// left for its next reading. No errors, no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs, writeWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const BENCH = 'bench.circ.json';
const json = async (p, f) => JSON.parse(await readWs(env, p, f));
const part = (m, label) => m.parts.find((x) => x.label === label);
const settled = (page) => page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'no command running' });
// another program's change: a LED on the bench, an input of a state diagram
const theirs = async (p, f = BENCH) => { const m = await json(p, f); if (f === BENCH) m.parts.push({ id: 'LX', type: 'led', x: 300, y: 300, rot: 0, color: 'red' }); else m.inputs.push({ name: 'theirs', width: 1 }); await writeWs(env, p, f, JSON.stringify(m, null, 2)); };

// a function of a page module; one of core's on the page's store; one on the open bench's device `label`, asked in a dialog
const call = (mod, fn, ...args) => (page) => page.eval(async (m, f, a) => { await (await import(m))[f](...a); }, mod, fn, args);
const core = (mod, fn, ...args) => (page) => page.eval(async (m, f, a) => {
  const [M, { pageStore }] = await Promise.all([import(m), import('/js/page-store.js')]);
  await M[f](pageStore(), window.Silinx.project.name, ...a);
}, mod, fn, args);
// a device's row's command `fn` (its `id`; null a single device's), its dialog answered by `button`, its board `board` chosen
// (null: a processor board's first other one; none: no board asked)
const asked = (mod, fn, id, button, board, meanwhile = null) => async (page, name) => {
  await page.eval((m, f, i) => { window.__cmd = import(m).then((x) => x[f](i && { id: i })); }, mod, fn, id);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .dlg-buttons .btn'), [], { what: 'its dialog' });
  if (board !== undefined) await page.eval((b) => {
    const s = document.querySelector('.dlg-overlay select.chg-board') || document.querySelector('.dlg-overlay .form-grid select');
    s.value = b ?? [...s.options].find((o) => !o.selected).value;
    s.dispatchEvent(new Event('change'));
  }, board);
  await meanwhile?.(page, name);
  await page.dialogButton(button);
  await page.eval(() => window.__cmd);
};
// the page's write of a file whose address holds `what` held while another program changes the bench, then let go
const during = (what, run, change = theirs) => async (page, name) => {
  await page.eval((w) => {
    const real = window.fetch, gate = new Promise((r) => { window.__go = r; });
    window.__held = false;
    window.fetch = async (u, o) => { if (o?.method === 'PUT' && decodeURIComponent(String(u)).includes(w)) { window.fetch = real; window.__held = true; await gate; } return real(u, o); };
  }, what);
  await run(page);
  await page.waitFor(() => window.__held, [], { what: `the write of ${what}` });
  await change(name);
  await page.eval(() => { window.__go(); return window.__cmd; });
};
const edited = (label, f) => async (page, name) => {
  const m = await json(name, BENCH);
  f(part(m, label));
  await writeWs(env, name, BENCH, JSON.stringify(m, null, 2));
};
const FSM = 'basys2/src/traffic.fsm.json';

// what: { template, setup (before the bench is opened), command, file (the drawing), during (the change made in the middle
// of the command, by it), did (the drawing's text read: what the command did) }
const CASES = {
  'Set as Top Module of a device': { command: call('/js/bench-top-ui.js', 'makeNodeTop', 'uart_rx', 'fpga/uart_rx.vhd'), did: (m) => part(m, 'fpga').module === 'uart_rx' },
  'Unset as Top Module of a device': { command: call('/js/bench-top-ui.js', 'unsetNodeTop', 'uart', 'fpga/uart.vhd'), did: (m) => !part(m, 'fpga').module },
  'I/O Pin Planning, its file recorded on the bench': {
    setup: edited('fpga', (p) => { delete p.constraints; }),
    first: async (page) => { await call('/js/bench-constraints-ui.js', 'openNodePins', 'fpga')(page); await page.waitForSelector('.doc:not([hidden]) .pinplanner, .doc:not([hidden]) .pin-planner, .doc:not([hidden]) table'); },
    command: (page) => page.eval(async () => { const A = await import('/js/app.js'), d = window.Silinx.active; A.setDirty(d, true, { user: true }); await A.flushDoc(d); }),
    did: (m) => part(m, 'fpga').constraints === 'fpga/uart.ucf',
  },
  'Build, the bench changed while it builds': {
    setup: edited('uno', (p) => { delete p.firmware; }), during: true,
    // (the browser edition's build, in the page: api.standalone true for web/js/bench-firmware-ui.js alone, by who reads it;
    // the page's other modules, which may read it meanwhile, as Git's status does, find the local server's page they are in)
    command: during('hello.hex', (page) => page.eval(async () => {
      const [{ api }, F] = await Promise.all([import('/js/api.js'), import('/js/bench-firmware-ui.js')]), was = Object.getOwnPropertyDescriptor(api, 'standalone');
      const put = (d) => { delete api.standalone; if (d) Object.defineProperty(api, 'standalone', d); };
      put({ configurable: true, get: () => /\/js\/bench-firmware-ui\.js/.test(new Error().stack.split('\n')[2]) });
      window.__cmd = F.runNodeFirmware('uno', 'bench.circ.json').finally(() => put(was));
    }), async (name) => { await theirs(name); await edited('fpga', (p) => { p.module = 'uart_rx'; })(null, name); }),
    // (a device's change, not only a part's: its settings were written back as before the build)
    did: (m) => part(m, 'uno').firmware === 'uno/build/hello.hex' && part(m, 'fpga').module === 'uart_rx',
  },
  'a drawing\'s HDL file made and linked': { template: 'traffic-fpga', file: FSM, left: true, command: (page) => page.eval(async (f) => {
    const D = (await import('/js/state-design.js')).designState;
    D.viewSources = [{ path: f, module: 'traffic2', language: 'vhdl', lang: 'vhdl', text: '-- made\n', errors: 0 }];
    await (await import('/js/drawings.js')).adoptDrawnHdl();
  }, FSM) },
  'a drawing based on its HDL made the base': { template: 'traffic-fpga', file: FSM, left: true, setup: async (page, name) => writeWs(env, name, FSM, JSON.stringify({ ...await json(name, FSM), base: 'hdl' }, null, 2)),
    // (as the project's reading does, the drawing changed since it was read)
    hold: true, command: (page) => page.eval(async () => { await (await import('/js/drawings.js')).drawingsAsBase(); }) },
  'Rename Signal': { template: 'traffic-fpga', file: FSM, command: core('/core/rename-signal-project.js', 'renameSignalInProject', FSM, 'done', 'over'), did: (m) => m.inputs.some((x) => x.name === 'over') },
  'Rename Module': { template: 'traffic-fpga', file: FSM, now: 'basys2/src/lights.fsm.json', command: core('/core/rename-module.js', 'renameModule', 'traffic', 'lights', {}), did: (m) => m.name === 'lights' },
  'the drawings\' language': { template: 'traffic-fpga', file: FSM, command: core('/core/drawing-sync.js', 'drawingsInLanguage', 'verilog', {}), did: (m) => m.lang === 'verilog' },
  'Delete a device': { command: asked('/js/device-remove-ui.js', 'deleteDeviceRow', 'fpga', 'Delete'), did: (m) => !part(m, 'fpga') && !!part(m, 'uno') },
  'Change… an FPGA of several devices': { command: asked('/js/device-change-ui.js', 'changeDevice', 'fpga', 'Change', 'nexys2'), did: (m) => m.parts.some((x) => x.type === 'fpga-nexys2') && !m.parts.some((x) => x.type === 'fpga-basys2') },
  'Change… a processor board': { command: asked('/js/device-change-ui.js', 'changeDevice', 'uno', 'Change', null), did: (m) => !m.parts.some((x) => x.type === 'arduino-uno') },
  'Change… a single device\'s board': { template: 'traffic-fpga', command: asked('/js/device-change-ui.js', 'changeDevice', null, 'Change', 'nexys2'), did: (m) => m.parts.some((x) => x.type === 'fpga-nexys2') && !m.parts.some((x) => x.type === 'fpga-basys2') },
  'Move to Library': { command: core('/core/library-moves.js', 'moveToLibrary', 'sevenseg', {}), did: (m) => part(m, 'fpga').modules?.includes('sevenseg') },
};

for (const [what, c] of Object.entries(CASES)) uiTest(`#9394 ${what}: another program's change just before is kept`, E, async (page) => {
  const name = `Cmd${Object.keys(CASES).indexOf(what)}`, file = c.file ?? BENCH;
  await makeProject(env, { name, template: c.template ?? 'uart-avr' });
  await page.openProject(name);
  await settled(page);
  await page.eval(async () => (await import('/js/project-watch.js')).stopWatching());
  if (c.setup) {
    await c.setup(page, name);
    if (c.hold) await page.eval(async (f) => { const D = (await import('/js/state-design.js')).designState; D.viewTexts[f] = await (await import('/js/api.js')).api.readFile(window.Silinx.project.name, f); }, file);
    else await page.eval(async () => { await (await import('/js/project.js')).reloadProject(); });
  }
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench' });
  await settled(page);
  await c.first?.(page);
  if (!c.during) await theirs(name, file);
  const changed = await readWs(env, name, file);
  await c.command(page, name);
  await settled(page);
  const at = c.now ?? file, now = await json(name, at);
  assert.ok(file === BENCH ? now.parts.some((x) => x.id === 'LX') : now.inputs.some((x) => x.name === 'theirs'), `the other program's change in ${at}`);
  if (c.left) assert.equal(await readWs(env, name, at), changed, 'left as it is, for the next reading');
  else assert.ok(c.did(now), `${what}: done: ${JSON.stringify(now.parts?.map((x) => [x.id, x.type, x.label]))}`);
  const said = (await page.consoleText()).split('\n').filter((l) => /^(ERROR|WARNING)/.test(l));
  assert.deepEqual(said, [], 'no errors, no warnings');
}, { timeout: 90000 });

// a project of before, its FPGA's pins on the bench: moved into its constraints file as the project is read (it names
// none: one named and there keeps its own pins, #10178)
uiTest('#9394 the bench\'s old pins moved into the constraints file: the bench changed meanwhile left as it is, moved at the next reading', E, async (page) => {
  const name = 'CmdPins';
  await makeProject(env, { name, template: 'uart-avr' });
  await page.openProject(name);
  await settled(page);
  await page.eval(async () => (await import('/js/project-watch.js')).stopWatching());
  await edited('fpga', (p) => { p.pins = { btn: 'G12' }; delete p.constraints; })(page, name);
  const reload = () => page.eval(() => { window.__cmd = import('/js/project.js').then((m) => m.reloadProject()).then(() => null); });
  await during('.ucf', reload)(page, name);
  let now = await json(name, BENCH);
  assert.ok(now.parts.some((x) => x.id === 'LX'), 'the other program\'s change');
  await reload();
  await page.eval(() => window.__cmd);
  now = await json(name, BENCH);
  assert.ok(now.parts.some((x) => x.id === 'LX') && !part(now, 'fpga').pins, JSON.stringify(part(now, 'fpga')));
}, { timeout: 90000 });

uiTest('#9394 Delete a device another program made another one while the question was open: refused, said, nothing written', E, async (page) => {
  const name = 'CmdOther';
  await makeProject(env, { name, template: 'uart-avr' });
  await page.openProject(name);
  await settled(page);
  await page.eval(async () => (await import('/js/project-watch.js')).stopWatching());
  const silinx = await readWs(env, name, 'silinx.json');
  let changed;
  await asked('/js/device-remove-ui.js', 'deleteDeviceRow', 'fpga', 'Delete', undefined, async () => {
    await edited('fpga', (p) => { p.label = 'other'; })(null, name);
    changed = await readWs(env, name, BENCH);
  })(page, name);
  await settled(page);
  assert.equal(await readWs(env, name, BENCH), changed);
  assert.equal(await readWs(env, name, 'silinx.json'), silinx);
  assert.match(await page.consoleText(), /^ERROR: Delete: fpga was changed in bench\.circ\.json by another program meanwhile: nothing done$/m);
}, { timeout: 90000 });
