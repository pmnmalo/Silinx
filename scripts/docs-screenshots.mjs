#!/usr/bin/env node
// The documentation's screenshots (#4499): the app driven through the examples by the UI tests' harness
// (test/ui/harness.js: the local server on a temporary workspace, configuration directory and HOME, so no user's
// name, path or host is ever in a picture), at a fixed size, in the light theme, each written to docs/images/ as
// WebP. Run again, it makes them again from the code as it is.
//
//   node scripts/docs-screenshots.mjs                 every shot
//   node scripts/docs-screenshots.mjs hero gates      the shots named (their names: --list)
//
// SHOTS is the list: a shot's `ui` gives the interfaces it is made in (silinx, the default; another one's file ends in
// -<its id>; the ISE style one, -ise, retired, #6335), `lang` its languages (en, pt: the Portuguese one's ends in -pt); `keepConsole` keeps the console's lines of its run (the
// shot empties it itself before), which the others' pictures never show.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { setupUi, makeProject, tick, ROOT } from '../test/ui/harness.js';

const OUT = path.join(ROOT, 'docs', 'images');
const SIZE = { width: 1280, height: 800 };
const QUALITY = 82;
const sleep = tick;

/** A project made from an example, opened, its board (an id of core's boards) changed when given. */
async function example(page, env, name, example, { board } = {}) {
  // (made again for each interface and language: the one before removed)
  await env.server.api('DELETE', `/api/projects/${encodeURIComponent(name)}`).catch(() => {});
  // (the board's device given at the creation: the example's constraints made again in its family's format, #3142)
  const device = board ? (await env.server.api('GET', '/api/devices')).boards.find((b) => b.id === board).device : undefined;
  await makeProject(env, { name, template: example, ...(board ? { board, device } : {}) });
  await page.openProject(name);
}
/** A file opened in its editor, and its document shown. */
async function open(page, file) {
  await page.eval((f) => window.SilinxApp.openFile(f), file);
  await page.waitFor((f) => window.Silinx.active?.path === f || window.Silinx.active?.id?.endsWith(f), [file], { what: `${file} open` });
  // (the Silinx interface's messages folded: empty, they would take a fifth of the picture)
  await panels(page, { console: false });
  await sleep(600);
}

/** The console emptied: the start-up lines name this computer's tools (ISE not found, the programmers). */
const clearConsole = (page) => page.eval(() => document.getElementById('console-clear').click());
/** A task of the Silinx interface (edit, sim, emu, impl); none in the ISE style one. */
async function task(page, id) {
  if (await page.eval(() => document.documentElement.dataset.layout === 'tasks')) {
    await page.click(`#task-switch .task-btn[data-task="${id}"]`);
    await page.waitFor((t) => document.documentElement.dataset.task === t, [id], { what: `task ${id}` });
  }
}
/** The Silinx interface's side panel or messages folded (`side`, `console`: false folds it), as its buttons do. */
async function panels(page, { side = true, console = true } = {}) {
  for (const [act, want] of [['side', side], ['console', console]]) {
    const open = await page.eval((a) => document.documentElement.dataset.layout === 'tasks' && document.documentElement.dataset[a] === 'open', act);
    if (open && !want) { await page.click(`#task-view [data-act=${act}]`); await sleep(300); }
  }
}
/** The Board Emulator of the project's top (its RTL model), running, its switches set as `on` says. */
async function emulate(page, lang = 'en') {
  await page.menu(lang === 'pt' ? 'Ferramentas' : 'Tools', lang === 'pt' ? 'Emulador da Placa' : 'Board Emulator');
  await page.waitFor(() => window.SilinxApp.findDoc('emulator')?.view?.outputs, [], { what: 'the emulator running', timeout: 60000 });
  await sleep(2500);
  await panels(page, { side: false, console: false });
  await foldProps(page);
}
/** The active document's side panels folded (their ‹ › buttons: Properties, a circuit's Parts), the drawing given
 *  the room and fitted to it again. */
async function foldProps(page, { all = false } = {}) {
  await page.eval((a) => { for (const b of document.querySelectorAll(`.doc:not([hidden]) .asm-fold${a ? '' : '[data-fold=props]'}`)) b.click(); }, all);
  await sleep(300);
  await page.eval(() => dispatchEvent(new Event('resize')));
  await sleep(800);
}
/** A process's label in the Processes panel, by its status id, in each language. */
const PROCESS = { bitgen: { en: 'Generate Programming File', pt: 'Gerar Ficheiro de Programação' }, impl: { en: 'Implement Design', pt: 'Implementar Projeto' } };
/** A process of the Processes panel run (the Silinx toolchain's), to its end (its status ok or warn). */
async function runProcess(page, id, lang = 'en') {
  await task(page, 'impl');
  await page.eval(async () => { window.SilinxApp.S.toolchain = await (await import('/js/api.js')).api.toolchain(); window.SilinxApp.renderProcesses(); });
  await page.treeRow('#procs', PROCESS[id][lang], { dbl: true, exact: true });
  const status = await page.waitFor((i) => ['ok', 'warn', 'error'].includes(window.SilinxApp.S.status?.[i]) && window.SilinxApp.S.status[i],
    [id], { what: `${PROCESS[id].en} done`, timeout: +process.env.SILINX_DOCS_TIMEOUT || 300000 });
  if (status === 'error') throw new Error(`${PROCESS[id].en} failed: ${(await page.consoleText()).slice(-1500)}`);
}

export const SHOTS = [
  {
    name: 'hero',
    about: 'The IDE: the traffic example\'s state diagram, its Design pane',
    async run(page, env) {
      await example(page, env, 'traffic-fpga', 'traffic');
      await open(page, 'src/traffic.fsm.json');
    },
  },
  {
    name: 'new-project',
    about: 'New Project: its name, its example to start from and its device, on one page',
    async run(page) {
      await page.menu('File', 'New Project…');
      await page.waitDialog(null);
      // past the mode (Board) to Create New Project, its name and its device on one page (#6143)
      await page.eval(() => [...document.querySelectorAll('.dlg-overlay button')].find((b) => /^(Next|Seguinte) >$/.test(b.textContent)).click());
      await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
      // a name, and an example to start from
      await page.eval(() => {
        const d = [...document.querySelectorAll('.dlg-overlay')].pop();
        const name = d.querySelector('input[type=text], input:not([type])');
        name.value = 'my-traffic-light'; name.dispatchEvent(new Event('input', { bubbles: true }));
        const from = [...d.querySelectorAll('select')].find((s) => [...s.options].some((o) => /traffic/.test(o.textContent)));
        from.value = [...from.options].find((o) => /traffic/.test(o.textContent)).value; from.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await sleep(800);
    },
  },
  {
    name: 'hdl',
    about: 'The HDL editor: the stopwatch example\'s VHDL',
    async run(page, env) {
      await example(page, env, 'stopwatch-fpga', 'stopwatch');
      await open(page, 'src/stopwatch.vhd');
    },
  },
  {
    name: 'schematic',
    about: 'The schematic editor: the gates example',
    async run(page, env) {
      await example(page, env, 'gates-fpga', 'gates');
      await open(page, 'src/gates.sch.json');
    },
  },
  {
    name: 'asm',
    about: 'An ASM chart: the blinky example\'s speed control',
    async run(page, env) {
      await example(page, env, 'blinky-fpga', 'blinky');
      await open(page, 'src/speed_ctrl.asm.json');
    },
  },
  {
    name: 'algebra',
    about: 'Boolean algebra, a truth table: the traffic example\'s lamps',
    async run(page, env) {
      await example(page, env, 'traffic-fpga', 'traffic');
      await open(page, 'src/lamps.bool.json');
      await panels(page, { console: false });
    },
  },
  {
    name: 'circuit',
    about: 'A digital circuit on a breadboard: the breadboard example',
    async run(page, env) {
      await example(page, env, 'breadboard', 'breadboard-circuit');
      await open(page, 'bench.circ.json');
      await panels(page, { side: false, console: false });
      await foldProps(page, { all: true });
    },
  },
  {
    name: 'try-it',
    about: 'Try it: the breadboard example\'s circuit running, its LEDs lit',
    async run(page, env) {
      await example(page, env, 'breadboard', 'breadboard-circuit');
      await open(page, 'bench.circ.json');
      await panels(page, { side: false, console: false });
      await foldProps(page, { all: true });
      const ed = '.doc:not([hidden]) .circuit-editor';
      await page.click(`${ed} .circ-sim-btn`);
      await page.waitFor((e) => document.querySelector(e).classList.contains('circ-simulating'), [ed], { what: 'Try it' });
      const at = (sel) => page.eval((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
      const lit = (n) => page.waitFor((e, k) => document.querySelectorAll(`${e} .circ-led.lit`).length === k, [ed, n], { what: `${n} LEDs lit`, timeout: 30000 });
      // SW0 on (the counter no longer cleared), then BTN0 pressed three times (held over its 1 Hz clock's edges): a count
      // of 3 on LD1..LD0, the third press still held (LD4..LD7, the button through the shift register)
      await page.click(await at(`${ed} [data-id=S1] .circ-sw-body`));
      const btn = await at(`${ed} [data-id=B1] .circ-btn-body`);
      for (const [count, ones] of [[1, 1], [2, 1], [3, 2]]) {
        await page.mouse('mousePressed', btn.x, btn.y);
        await lit(4 + ones);   // the count's LEDs and the shift register's four
        if (count < 3) { await page.mouse('mouseReleased', btn.x, btn.y); await lit(ones); }
      }
    },
  },
  {
    name: 'simulation',
    about: 'The waveforms of a simulation: the traffic example\'s test bench',
    async run(page, env) {
      await example(page, env, 'traffic-fpga', 'traffic');
      await task(page, 'sim');
      await page.eval(() => window.SilinxApp.runSimulation('tb_traffic'));
      await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_traffic' && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { what: 'the simulation run', timeout: 60000 });
      await panels(page, { console: false });
      await page.eval(() => window.Silinx.active.view.state && document.querySelector('.doc:not([hidden]) canvas')?.focus());
      await page.key('f');
      await sleep(800);
    },
  },
  {
    name: 'emulator-basys2',
    about: 'The Board Emulator: the stopwatch example on a Basys2',
    async run(page, env, { lang }) {
      await example(page, env, 'stopwatch-fpga', 'stopwatch');
      await task(page, 'emu');
      await emulate(page, lang);
    },
  },
  {
    name: 'emulator-nexys3',
    about: 'The Board Emulator: the vga example on a Nexys3, its VGA monitor',
    async run(page, env, { lang }) {
      await example(page, env, 'vga-fpga', 'vga', { board: 'nexys3' });
      await task(page, 'emu');
      await emulate(page, lang);
    },
  },
  {
    name: 'emulator-icebreaker',
    about: 'The Board Emulator: the clock example on an iCEBreaker',
    async run(page, env, { lang }) {
      await example(page, env, 'clock-fpga', 'clock', { board: 'icebreaker' });
      await task(page, 'emu');
      await emulate(page, lang);
    },
  },
  {
    name: 'emulator-basys3',
    about: 'The Board Emulator: the clock example on a Basys 3 (7-series)',
    async run(page, env, { lang }) {
      await example(page, env, 'clock-fpga', 'clock', { board: 'basys3' });
      await task(page, 'emu');
      await emulate(page, lang);
    },
  },
  {
    name: 'share',
    about: 'Share Project…, live: the traffic example shared with the class, its links made',
    async run(page, env, { lang }) {
      const pt = lang === 'pt';
      await example(page, env, 'traffic-fpga', 'traffic');
      await open(page, 'src/traffic.fsm.json');
      await page.menu(pt ? 'Ficheiro' : 'File', pt ? 'Partilhar Projeto…' : 'Share Project…');
      await page.waitDialog(null);
      await page.click('.dlg-overlay input[data-field=how-live]');
      await page.waitFor(() => !!document.querySelector('.dlg-overlay .collab-dlg'), [], { what: 'the live window' });
      await page.fill('.dlg-overlay input[data-field=name]', 'Ana');
      await page.dialogButton(pt ? 'Começar a Partilhar' : 'Start Sharing');
      // (the links made, hidden until Show: their address is this computer's)
      await page.waitFor(() => (document.querySelector('.dlg-overlay .link-field:has([data-field=link]) .link-generate:not(:disabled)')?.click(),
        document.querySelector('.dlg-overlay input[data-field=link]')?.value), [], { what: 'the link made', timeout: 20000 });
      await sleep(800);
    },
  },
  {
    name: 'implement-nexys2',
    about: 'Implementation with the Silinx toolchain: blinky on a Nexys2, its Design Summary',
    async run(page, env, { lang }) {
      await example(page, env, 'blinky-fpga', 'blinky', { board: 'nexys2' });
      await runProcess(page, 'bitgen', lang);
      await page.eval(() => window.SilinxApp.openSummary());
      await panels(page, { console: false });
      await sleep(1000);
    },
  },
  {
    name: 'implement-icebreaker',
    about: 'Implementation with the Silinx toolchain: blinky on an iCEBreaker (iCE40), its Design Summary',
    async run(page, env, { lang }) {
      await example(page, env, 'blinky-fpga', 'blinky', { board: 'icebreaker' });
      await runProcess(page, 'bitgen', lang);
      await page.eval(() => window.SilinxApp.openSummary());
      await panels(page, { console: false });
      await sleep(1000);
    },
  },
  {
    name: 'fpga-view',
    about: 'The implemented design inside the chip: blinky on a Basys2',
    async run(page, env, { lang }) {
      await example(page, env, 'blinky-fpga', 'blinky');
      await runProcess(page, 'impl', lang);
      await page.menu(lang === 'pt' ? 'Ferramentas' : 'Tools', lang === 'pt' ? 'Projeto Implementado (Vista da FPGA)' : 'Implemented Design (FPGA View)');
      await page.waitFor(() => window.Silinx.active?.id === 'fpgaview' && document.querySelector('.doc:not([hidden]) .fv-site'), [], { what: 'FPGA view', timeout: 60000 });
      await panels(page, { console: false });
      await sleep(1500);
    },
  },
  {
    name: 'mode-cards',
    about: 'New Project: its three modes, Circuit, Board and System',
    async run(page) {
      await page.menu('File', 'New Project…');
      await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project\'s modes' });
      await sleep(600);
    },
  },
  {
    name: 'system-bench',
    about: 'A multi-device project\'s bench in its component view: the uart-avr example, an Arduino Uno and a Basys2 cabled by a UART, the FPGA board\'s Properties',
    async run(page, env) {
      await system(page, env, 'uart-avr');
      await benchShown(page, { part: 'fpga' });
    },
  },
  {
    name: 'system-cable',
    about: 'A multi-device project\'s bench in parts and wires: the uart-avr example\'s UART cable selected, its wiring pin by pin in its Properties',
    async run(page, env) {
      await system(page, env, 'uart-avr');
      await page.click(`${BENCH_ED} .circ-comp-btn`);
      await benchShown(page, { cable: 'serial' });
    },
  },
  {
    name: 'system-try',
    about: 'Simulate Bench: the uart-avr example run 100 ms, the link inspector\'s bytes',
    async run(page, env) {
      await system(page, env, 'uart-avr');
      await simulateSystem(page);   // (it runs for the Simulation Properties' time, 100 ms, #6717: no Run clicked)
      await page.waitFor(() => { const s = window.Silinx.active.sim?.state(); return s && !s.running && s.now >= 100e9; }, [], { what: '100 ms run', timeout: 120000 });
      await sleep(800);
    },
  },
  {
    name: 'system-emulator',
    about: 'The System Emulator: the uart-avr example, the Basys2 and the Arduino Uno side by side, running',
    async run(page, env) {
      await system(page, env, 'uart-avr');
      await emulateSystem(page);
      await zoomOut(page, 0.7);
      await sleep(3000);
    },
  },
  {
    name: 'zynq',
    about: 'A Zynq-7000: the uart-zynq example on a Zybo Z7, its PS\'s program and its PL, run, the PS\'s hello on the terminal',
    async run(page, env) {
      await system(page, env, 'uart-zynq');
      await simulateSystem(page);   // (run for the Simulation Properties' time, #6717)
      await page.waitFor((ed) => /Hello from the Cortex-A9/.test(document.querySelector(`${ed} .sys-term-out[data-term="term"]`)?.textContent || '') && !window.Silinx.active.sim.state()?.running,
        [SYS_SIM], { what: 'the hello', timeout: 300000 });
      await sleep(800);
    },
  },
  {
    name: 'pic24-board',
    about: 'A processor board emulated: the traffic-pic24 example on the Explorer 16/32, its LCD',
    async run(page, env) {
      await system(page, env, 'traffic-pic24');
      await emulateSystem(page);
      await page.waitFor((e) => [...document.querySelectorAll(`${e} .sys-exp-lcd-row`)].some((r) => r.textContent.trim()), [SYS_EMU], { what: 'the LCD written', timeout: 60000 });
      await sleep(2500);
    },
  },
  {
    name: 'pico-shield',
    about: 'A Raspberry Pi Pico with its shield emulated: the blinky-pico example',
    async run(page, env) {
      await system(page, env, 'blinky-pico');
      await emulateSystem(page);
      await page.waitFor(() => !!document.querySelector('.sys-emu-circuit[data-node="bench"]'), [], { what: 'the shield emulated', timeout: 60000 });
      await zoomOut(page, 0.7);
      await sleep(3000);
    },
  },
  {
    name: 'analog',
    about: 'Analog parts in a circuit: an RC oscillator on a 74LS14 on the oscilloscope, a potentiometer, an LED and a voltmeter, tried',
    async run(page, env) {
      await project(env, 'analog', { kind: 'design', top: '', files: { 'src/analog.circ.json': JSON.stringify(ANALOG, null, 2) } });
      await page.openProject('analog');
      await open(page, 'src/analog.circ.json');
      await panels(page, { side: false, console: false });
      await foldProps(page, { all: true });
      const ed = '.doc:not([hidden]) .circuit-editor';
      await page.click(`${ed} .circ-sim-btn`);
      await page.waitFor((e) => document.querySelectorAll(`${e} .circ-canvas [data-id=OSC1] .circ-scope-trace`).length === 2 && document.querySelector(`${e} .circ-canvas [data-id=D1] .circ-led.lit`),
        [ed], { what: 'the traces, the LED lit', timeout: 30000 });
      await sleep(2000);
    },
  },
  {
    name: 'petri',
    about: 'A Petri net tried: the lock example\'s alarm, its tokens moved by the clock steps',
    async run(page, env) {
      await example(page, env, 'lock-fpga', 'lock');
      await open(page, 'src/alarm.pn.json');
      const ed = '.doc:not([hidden]) .petri-editor';
      await page.click(`${ed} .pn-tab-btn`, { text: 'Try it' });
      await page.waitFor((e) => document.querySelector(`${e} .pn-sim-ins input[type=checkbox]`), [ed], { what: 'Try it' });
      // fail held: two clock steps, the token from none to two, fail3 ready
      await page.click(`${ed} .pn-sim-ins input[type=checkbox]`);
      for (let k = 0; k < 2; k++) { await page.click(`${ed} .asm-codebar .asm-btn`, { text: '⏭ Clock step' }); await sleep(400); }
      await page.waitFor((e) => /two=1/.test(document.querySelector(`${e} .pn-marking`)?.textContent || ''), [ed], { what: 'the token in two' });
      await sleep(800);
    },
  },
  {
    name: 'hls-report',
    about: 'C synthesis (HLS): the isqrt example\'s C source and its synthesis report beside it',
    async run(page, env) {
      await example(page, env, 'isqrt-fpga', 'isqrt');
      await page.waitFor(() => window.SilinxApp.S.sources.some((s) => s.view && s.path === 'src/isqrt.c'), [], { what: 'the C module' });
      await open(page, 'src/isqrt.c');
      await page.rightClick(await page.eval(() => {
        const r = [...document.querySelectorAll('#doc-tabs .tab')].find((x) => x.querySelector('.tlabel')?.textContent === 'isqrt.c' && x.getClientRects().length).getBoundingClientRect();
        return { x: r.left + r.width / 3, y: r.top + r.height / 2 };
      }));
      await page.click('body > .menu-popup .mi', { text: 'Show C Synthesis Report Beside' });
      await page.waitFor(() => window.Silinx.docs.find((d) => d.id === 'crep:src/isqrt.c')?.el.getClientRects().length, [], { what: 'the report beside', timeout: 60000 });
      await panels(page, { side: false, console: false });
      await sleep(1000);
    },
  },
  {
    name: 'verify', keepConsole: true,
    about: 'Verify Equivalence: a counter against its reference, the counterexample\'s test bench simulated, the difference in the console',
    async run(page, env) {
      await project(env, 'verify', { top: 'cnt', files: { 'src/cnt.vhd': CNT, 'sim/cnt_ref.v': CNT_REF } });
      await page.openProject('verify');
      await task(page, 'sim');
      await clearConsole(page);
      await page.treeRow('#hier', 'cnt', { right: true });
      await page.click('body > .menu-popup .mi', { text: 'Verify Equivalence…' });
      await page.waitDialog('Verify Equivalence');
      await page.click('.dlg-buttons .btn.primary');
      await page.waitFor(() => window.Silinx.active?.id === 'isim:verify_cnt' && window.Silinx.active.view && !window.Silinx.active.view.state.running
        && /VERIFY FAILED/.test(window.__console()), [], { what: 'the counterexample simulated', timeout: 120000 });
      await panels(page, { console: true });
      await page.eval(() => document.querySelector('.doc:not([hidden]) canvas')?.focus());
      await page.key('f');
      await sleep(1000);
    },
  },
  {
    name: 'logic-analyzer',
    about: 'The logic analyzer\'s settings: blinky\'s signals to watch on the board, the samples, the trigger',
    async run(page, env) {
      await example(page, env, 'blinky-fpga', 'blinky');
      await task(page, 'impl');
      await page.eval(async () => { window.SilinxApp.S.toolchain = await (await import('/js/api.js')).api.toolchain(); window.SilinxApp.renderProcesses(); });
      await page.treeRow('#procs', 'Logic Analyzer Settings', { dbl: true });
      const d = '.dlg.capture-dialog';
      await page.waitFor((x) => document.querySelector(x), [d], { what: 'the settings' });
      await page.eval((x) => {
        const dlg = document.querySelector(x), list = dlg.querySelector('.capture-probes');
        for (const o of list.options) o.selected = ['u_knight.count', 'u_knight.dir'].includes(o.value);
        list.dispatchEvent(new Event('change'));
        const depth = dlg.querySelector('.capture-depth'); depth.value = '1024'; depth.dispatchEvent(new Event('input'));
        const pre = dlg.querySelector('.capture-pre'); pre.value = '256'; pre.dispatchEvent(new Event('input'));
        [...dlg.querySelectorAll('button')].find((b) => /condition/.test(b.textContent) && !b.title).click();
        const [sig, op] = [...dlg.querySelectorAll('.capture-cond')].pop().querySelectorAll('select');
        sig.value = 'u_knight.dir'; op.value = 'rise'; op.dispatchEvent(new Event('input'));
      }, d);
      await sleep(800);
    },
  },
  {
    name: 'lab', keepConsole: true,
    about: 'A guided lab beside the project: the gates example\'s First steps, its first steps checked',
    async run(page, env) {
      await example(page, env, 'gates-fpga', 'gates');
      await clearConsole(page);
      await page.menu('Project', 'Guided Labs…');
      await page.waitDialog('Guided Labs');
      await page.click('.dlg-overlay .lab-pick[data-lab="gates-first-steps"]');
      await page.waitNoDialog();
      const d = '.doc:not([hidden]) .lab';
      await page.waitFor((x) => window.Silinx.active?.id === 'lab:gates-first-steps' && document.querySelector(x)?.dataset.ready === '1', [d], { what: 'the lab' });
      for (const k of [1, 2]) {
        await page.click(`${d} .lab-bar .asm-btn`, { text: 'Check Step' });
        await page.waitFor((x, n) => document.querySelector(`${x} .lab-num`)?.textContent === `Step ${n + 1} of 5` && !document.querySelector(`${x} .lab-bar [data-cmd="check-step"]`).disabled,
          [d, k], { what: `step ${k} done`, timeout: 60000 });
      }
      await panels(page, { console: true });
      await sleep(800);
    },
  },
  {
    name: 'grading',
    about: 'An exercise graded: the counter4 exercise\'s tests run on a design that forgets its enable, their verdicts and points',
    async run(page, env) {
      const ex = (f) => fs.readFileSync(path.join(ROOT, 'exercises/counter4', f), 'utf8');
      const right = ex('ref/counter4.vhd');
      await project(env, 'counter4', { board: 'basys2', top: 'counter4', files: { 'src/counter4.vhd': right.replace("elsif en = '1' then", 'else'),
        'counter4.exercise.json': ex('counter4.exercise.json'), 'tests/count.vec': ex('tests/count.vec'), 'ref/counter4.vhd': right, 'tb/tb_counter4.vhd': ex('tb/tb_counter4.vhd') } });
      // (the teacher's reference and test bench beside the exercise: files of the folder, not sources of the project)
      const pj = await env.server.api('GET', '/api/projects/counter4');
      delete pj.fileTree;
      pj.files = pj.files.filter((f) => f.path === 'src/counter4.vhd');
      await env.server.api('PUT', '/api/projects/counter4', pj);
      await page.openProject('counter4');
      await page.menu('Project', 'Exercise…');
      const d = '.doc:not([hidden]) .ex';
      await page.waitFor((x) => window.Silinx.active?.id === 'exercise:counter4.exercise.json' && document.querySelector(x)?.dataset.ready === '1', [d], { what: 'the exercise' });
      const before = await page.eval(() => window.__console().length);
      await page.click(`${d} .ex-bar .tb-more-btn`);
      await page.click(`${d} .ex-bar .tb-more-menu .asm-btn`, { text: 'Run All Tests' });
      await page.waitFor((n) => /Process "Run All Tests" (completed|failed)/.test(window.__console().slice(n)), [before], { what: 'the tests run', timeout: 120000 });
      await panels(page, { console: false });
      await sleep(800);
    },
  },
  {
    name: 'versions',
    about: 'Project ▸ Versions…: the stopwatch example\'s versions, each kept with a name',
    async run(page, env) {
      await example(page, env, 'stopwatch-fpga', 'stopwatch');
      await page.eval(() => localStorage.setItem(Object.keys(localStorage).find((k) => k.endsWith('silinx.collab.name')) || 'silinx.collab.name', 'Ana'));
      await open(page, 'src/stopwatch.vhd');
      for (const [k, name] of [[0, 'the example as it is'], [1, 'the lap time'], [2, 'faster tenths']]) {
        if (k) {
          await page.eval((n) => { const e = window.Silinx.active.editor; e.setValue(`${e.getValue()}-- change ${n}\n`); }, k);
          await page.eval(() => window.SilinxApp.saveAll());
          await sleep(500);
        }
        await page.menu('Project', 'Save Version…');
        await page.waitDialog('Save Version');
        await page.fill('.dlg-overlay input[type=text]', name);
        await page.dialogButton('OK');
        await page.waitConsole(new RegExp(`saved: ${name}\\.$`, 'm'));
      }
      await page.menu('Project', 'Versions…');
      await page.waitDialog();
      await page.waitFor(() => document.querySelectorAll('.dlg-overlay table.versions tbody tr').length >= 3 && !document.querySelector('.dlg-overlay [data-loading]'), [], { what: 'the versions' });
      await sleep(800);
    },
  },
];

/** A project made from its files (the one before removed), not opened. */
async function project(env, name, opts) {
  await env.server.api('DELETE', `/api/projects/${encodeURIComponent(name)}`).catch(() => {});
  await makeProject(env, { name, ...opts });
}
/** The analog shot's circuit: test/ui/circuit-scope.test.js's RC oscillator on its oscilloscope, and
 *  test/ui/circuit-analog.test.js's potentiometer driving an LED through a resistor, a voltmeter on its wiper. */
const ANALOG = { format: 'silinx-circuit', version: 1, name: 'analog', lang: 'vhdl',
  parts: [{ id: 'P1', type: 'supply', x: -10, y: 0 }, { id: 'U1', type: '7414', x: 0, y: 3 }, { id: 'R1', type: 'resistor', x: 0, y: 7, ohms: 1000 },
    { id: 'C1', type: 'capacitor', x: -1, y: 9, farads: 1e-6 }, { id: 'OSC1', type: 'oscilloscope', x: 12, y: 24, tdiv: 0.0005, level: 1.2 },
    { id: 'P2', type: 'supply', x: 24, y: 2 }, { id: 'RV1', type: 'potentiometer', x: 28, y: 0, ohms: 10000, pos: 25 }, { id: 'R2', type: 'resistor', x: 29, y: 4, ohms: 330 },
    { id: 'D1', type: 'led', x: 35, y: 4 }, { id: 'VM1', type: 'voltmeter', x: 29, y: 10 }],
  wires: [{ id: 'w1', points: [[-10, 0], [0, 0]], color: 'red' }, { id: 'w2', points: [[6, 3], [6, 5], [-9, 5], [-9, 1], [-10, 1]], color: 'black' },
    { id: 'w3', points: [[0, 3], [0, 7]], color: 'blue' }, { id: 'w4', points: [[1, 3], [1, 4], [4, 4], [4, 7]], color: 'blue' },
    { id: 'w5', points: [[0, 7], [0, 9]], color: 'blue' }, { id: 'w6', points: [[-1, 9], [-10, 9], [-10, 1]], color: 'black' },
    { id: 'w7', points: [[4, 7], [4, 22], [12, 22], [12, 24]], color: 'yellow' }, { id: 'w8', points: [[0, 9], [0, 26], [13, 26], [13, 24]], color: 'blue' },
    { id: 'w9', points: [[24, 2], [28, 2], [28, 0]], color: 'red' }, { id: 'w10', points: [[29, 0], [29, 4]], color: 'green' },
    { id: 'w11', points: [[33, 4], [35, 4]], color: 'green' }, { id: 'w12', points: [[30, 0], [30, -2], [36, -2], [36, 4]], color: 'black' },
    { id: 'w13', points: [[29, 4], [29, 10]], color: 'green' }, { id: 'w14', points: [[36, 4], [36, 10], [30, 10]], color: 'black' },
    { id: 'w15', points: [[24, 3], [24, 12], [30, 12], [30, 10]], color: 'black' }] };
/** The verify shot's counter and its reference (test/ui/verify.test.js's): the reference counts in decimal, the counter
 *  in binary. */
const CNT = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity cnt is port (clk, rst, en : in std_logic; q : out std_logic_vector(3 downto 0)); end cnt;
architecture rtl of cnt is
  signal c : unsigned(3 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then
      if rst = '1' then c <= (others => '0'); elsif en = '1' then c <= c + 1; end if;
    end if;
  end process;
  q <= std_logic_vector(c);
end rtl;
`;
const CNT_REF = `module cnt_ref (input clk, rst, en, output [3:0] q);
  reg [3:0] c = 0;
  assign q = c;
  always @(posedge clk) if (rst) c <= 0; else if (en) c <= (c == 9) ? 0 : c + 1;
endmodule
`;
/** The Circuit editor (a System's bench), a System's simulation and the System Emulator of the active document. */
const BENCH_ED = '.doc:not([hidden]) .circuit-editor', SYS_SIM = '.doc:not([hidden]) .sys-sim-doc', SYS_EMU = '.doc:not([hidden]) .sys-emu';
/** A System example's project made, opened, its bench open in the Circuit editor (the System editor gone, #6678). */
async function system(page, env, name) {
  await example(page, env, name, name);
  await task(page, 'edit');
  await page.eval(async () => { const { systemFileOf } = await import('/core/system-doc.js'); (await import('/js/app.js')).openFile(systemFileOf(window.SilinxApp.S.fileTree)); });
  await page.waitFor((ed) => document.querySelector(ed), [BENCH_ED], { what: 'the bench', timeout: 30000 });
  await panels(page, { console: false });
  await sleep(800);
}
/** The open bench with its Parts panel folded, the part labelled `part` (a node) or the cable `cable` selected, fitted. */
async function benchShown(page, { part, cable }) {
  await page.eval((ed) => document.querySelector(`${ed} .circ-parts-side .asm-fold`)?.click(), BENCH_ED);
  await page.eval(([p, c]) => {
    const ed = window.Silinx.active.circuitEditor, m = ed.getModel();
    ed.select(c ? { kind: 'cable', id: c } : { kind: 'part', id: m.parts.find((x) => x.label === p)?.id });
    ed.fit();
  }, [part, cable]);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection`)?.textContent.trim(), [BENCH_ED], { what: 'its Properties' });
  await sleep(800);
}
/** The page seen as the browser's zoom `z` shows it (0.7: 70 %), the picture still SIZE: what a System's boards need. */
async function zoomOut(page, z) {
  await page.send('Emulation.setDeviceMetricsOverride', { width: Math.round(SIZE.width / z), height: Math.round(SIZE.height / z), deviceScaleFactor: z, mobile: false });
  await page.eval(() => dispatchEvent(new Event('resize')));
  await sleep(1000);
}
/** The open System's Simulate Bench: its simulation in a document of its own, ready to run. */
async function simulateSystem(page) {
  await page.eval(async () => (await import('/js/system-simulate-ui.js')).simulateSystem());
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-run-for`), [SYS_SIM], { what: 'Simulate Bench', timeout: 60000 });
}
/** The open System's whole bench in the System Emulator, running (#8051: Emulate Bench's view, an old System's Try it). */
async function emulateSystem(page) {
  await page.eval(async () => (await import('/js/system-emulate-ui.js')).trySystemDocument((await import('/js/design-system.js')).shownSystem()));
  await page.waitFor((e) => document.querySelector(`${e} .sysemu-run`)?.textContent === '⏸ Pause', [SYS_EMU], { what: 'the System Emulator running', timeout: 120000 });
  await panels(page, { side: false, console: false });
  await sleep(1500);
}

/** A shot's file in docs/images/ for an interface and a language. */
export const shotFile = (shot, ui, lang) => `${shot.name}${ui && ui !== 'silinx' ? `-${ui}` : ''}${lang === 'pt' ? '-pt' : ''}.webp`;
/** Every file the shots make. */
export const shotFiles = (shots = SHOTS) => shots.flatMap((s) => (s.ui || ['silinx']).flatMap((ui) => (s.lang || ['en']).map((l) => shotFile(s, ui, l))));
/** The largest a picture may be (bytes): test/docs-images.test.js checks it. */
export const MAX_BYTES = 150 * 1024;

async function shoot(env, shot, ui, lang) {
  const page = await env.newPage(undefined, { ui });
  try {
    await page.setViewport(SIZE.width, SIZE.height);
    // the light theme, the default notation (the tests' is the text one), the language
    await page.eval((l) => { localStorage.setItem('silinx.theme', 'light'); localStorage.setItem('silinx.notation', 'engineering'); localStorage.setItem('silinx.lang', l); }, lang);
    await page.goto(env.server.url);
    await page.booted({ startup: true, timeout: 30000 });
    await shot.run(page, env, { ui, lang });
    // (a shot whose console shows its run's lines empties it itself before its run)
    if (!shot.keepConsole) await clearConsole(page);
    await sleep(400);
    // the temporary workspace shown as the default one, ~/Silinx-projects (the Start page's Where Projects Are Kept)
    await page.eval((ws) => {
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n; (n = w.nextNode());) if (n.nodeValue.includes(ws)) n.nodeValue = n.nodeValue.split(ws).join('~/Silinx-projects');
    }, env.server.workspace);
    const leak = await page.eval(() => { const t = document.body.innerText; return (/(\/var\/folders|\/private\/|\/tmp\/|\/Users\/|\/home\/|[A-Z]:\\Users|silinx-ui-)[^\s]*|[\w.+-]+@[\w-]+\.[\w.]+/.exec(t) || [])[0]; });
    if (leak) throw new Error(`the page shows a path or an address of this computer (${leak}): not shot`);
    const r = await page.send('Page.captureScreenshot', { format: 'webp', quality: QUALITY });
    const file = path.join(OUT, shotFile(shot, ui, lang));
    await fsp.writeFile(file, Buffer.from(r.data, 'base64'));
    const errs = page.errors.filter((e) => !(shot.allowErrors || []).some((re) => re.test(e)));
    if (errs.length) throw new Error(`page errors: ${errs.join(' | ')}`);
    return file;
  } finally { await page.close(); }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--list')) { for (const s of SHOTS) console.log(`${s.name.padEnd(16)} ${s.about}`); return; }
  const unknown = args.filter((a) => !SHOTS.some((s) => s.name === a));
  if (unknown.length) throw new Error(`no such shot: ${unknown.join(', ')} (--list)`);
  const shots = args.length ? SHOTS.filter((s) => args.includes(s.name)) : SHOTS;
  await fsp.mkdir(OUT, { recursive: true });
  const env = await setupUi();
  if (env.skip) throw new Error(env.skip);
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  let failed = 0;
  try {
    for (const shot of shots) for (const ui of shot.ui || ['silinx']) for (const lang of shot.lang || ['en']) {
      try {
        const file = await shoot(env, shot, ui, lang);
        console.log(`${path.relative(ROOT, file)}  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
      } catch (e) { failed++; console.error(`${shot.name} (${ui}, ${lang}): ${e.message}`); }
    }
  } finally { await env.teardown(); }
  if (failed) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
