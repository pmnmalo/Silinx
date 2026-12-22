// UI (#9493): "Process failed: …" in Portuguese, whatever process failed: Implement Design, Synthesize and Generate
// Programming File of a single device; a bench's FPGA implemented, Build All, a device's Build, Program Node (the local
// server's and the browser edition's), Identify's Show Sign and a Zynq's PS programs. The jobs are stand-ins given to the
// page (no tool run, no board looked for): each says a tool's line and fails with a tool's message, both left as the tool wrote
// them, or with Silinx's own reason, translated. The line's message stays English, its entry of the Errors tab in Portuguese; no
// entry when the job says no reason; English again when the language changes. A process the user stopped says so in
// Portuguese too, as information (but Identify's, which has no Stop).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const TOOL = 'ERROR:Tool:7 - the device is not open', WHY = 'djtgcfg: the device is not open';   // (a tool's words, English ones)
const setLanguage = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
// the page's jobs stood in: each call named makes one, which says the tool's line and fails with `error`
const standIn = (page, calls) => page.eval(async (names, line) => {
  const { api } = await import('/js/api.js');
  window.__was ??= {};
  for (const n of [...names, 'job']) if (!(n in window.__was)) window.__was[n] = [Object.hasOwn(api, n), api[n]];
  for (const n of names) api[n] = async () => { window.__asked = n; return { job: 'stand-in' }; };
  const { runState } = await import('/js/state-run.js');
  api.job = async () => { if (window.__stop) runState.stopRequested = true; return { status: 'error', error: window.__error, lines: [line], next: 1 }; };
}, calls, TOOL);
const put = (page) => page.eval(async () => {
  const { api } = await import('/js/api.js');
  for (const [n, [had, f]] of Object.entries(window.__was || {})) { if (had) api[n] = f; else delete api[n]; }
  delete window.__was;
});
// a process run (`run` in the page) with its job's error: its lines after the header, drawn and as their messages, and the Errors tab
async function failing(page, error, call, run, ...args) {
  await page.eval(async (e) => { (await import('/js/console.js')).clearConsole(); window.__error = e; window.__asked = null; }, error);
  assert.notEqual(await page.eval(run, ...args), true, `${call}: it failed`);
  await page.eval(() => new Promise((r) => setTimeout(r, 120)));   // (the tabs drawn at most every 50 ms)
  const r = await page.eval(() => {
    const ln = [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent.trim()).map((l) => [l.firstChild.nodeValue, l.message.text]);
    return { asked: window.__asked, end: ln.at(-1), drawn: ln.map((l) => l[0]), rows: [...document.querySelectorAll('#console-errors .diag')].map((d) => d.textContent) };
  });
  assert.equal(r.asked, call, 'its job');
  assert.ok(r.drawn.includes(TOOL), `the tool's line as it is: ${r.drawn.join('\n')}`);
  return r;
}
async function fails(page, call, run, ...args) {
  for (const [why, pt] of [[WHY, WHY], ['the device(s) uno not programmed', 'o(s) dispositivo(s) uno não programado(s)']]) {
    const r = await failing(page, why, call, run, ...args);
    assert.deepEqual(r.end, [`O processo falhou: ${pt}`, `Process failed: ${why}`], call);
    assert.ok(r.rows.some((x) => x.endsWith(`O processo falhou: ${pt}`)), `${call}: ${r.rows.join('\n')}`);
  }
  const r = await failing(page, null, call, run, ...args);
  assert.deepEqual(r.end, ['O processo falhou: ver o registo', 'Process failed: see log'], call);
  assert.equal(r.rows.filter((x) => /processo falhou|Process failed/.test(x)).length, 0, `${call}: no entry of its own`);
  if (call === 'identify') return;
  await page.eval(() => { window.__stop = true; });
  try {
    const st = await failing(page, 'cancelled by user', call, run, ...args);
    assert.deepEqual(st.end, ['Processo parado pelo utilizador.', 'Process stopped by the user.'], call);
    assert.equal(st.rows.filter((x) => /parado|cancelled/.test(x)).length, 0, `${call}: information, no entry`);
  } finally { await page.eval(async () => { window.__stop = false; (await import('/js/state-run.js')).runState.stopRequested = false; }); }
}

uiTest('#9493 a single device\'s Synthesize, Implement Design and Generate Programming File that fail, in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'FailOne', template: 'gates-fpga', board: 'basys2' });
  await page.openProject('FailOne');
  await setLanguage(page, 'pt');
  try {
    await standIn(page, ['implement']);
    for (const steps of [['synth'], ['synth', 'translate', 'map', 'par'], ['synth', 'translate', 'map', 'par', 'bitgen']]) {
      await fails(page, 'implement', async (st) => (await import('/js/implement.js')).runImpl(window.Silinx.project.top, st), steps);
    }
    // (in English again)
    await setLanguage(page, 'en');
    assert.equal(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent.trim()).at(-1).firstChild.nodeValue), 'Process stopped by the user.');
  } finally { await put(page); await setLanguage(page, 'en'); }
}, { timeout: 180000 });

uiTest('#9493 a bench\'s processes that fail, in Portuguese: implement, build, program, identify, the PS\'s; the browser edition\'s Program', E, async (page) => {
  await makeProject(env, { name: 'FailBench', template: 'uart-avr' });
  await page.openProject('FailBench');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uno'), [], { what: 'the devices' });
  await setLanguage(page, 'pt');
  try {
    await standIn(page, ['implement', 'buildSystem', 'firmware', 'programSystem', 'identify', 'psProgram', 'psRun']);
    await fails(page, 'implement', async () => (await import('/js/bench-implement-ui.js')).runNodeImpl('fpga', ['synth'], 'Synthesize'));
    await fails(page, 'buildSystem', async () => (await import('/js/bench-build-ui.js')).runBuildAll('bench.circ.json'));
    await fails(page, 'firmware', async () => (await import('/js/bench-firmware-ui.js')).runNodeFirmware('uno', 'bench.circ.json'));
    await page.eval(async () => { const { api } = await import('/js/api.js'); window.__was.programPlan = [Object.hasOwn(api, 'programPlan'), api.programPlan]; api.programPlan = async () => ({ steps: [], devices: [] }); });   // (no board looked for)
    await fails(page, 'programSystem', async () => (await import('/js/bench-program-ui.js')).runProgramNodes('fpga'));
    for (const [i, call] of ['psProgram', 'psRun'].entries()) await fails(page, call, async (k) => (await import('/js/zynq-ps-ui.js')).psProcesses({ type: 'ps', node: 'fpga' })[k].run(), i);
    // Identify: its dialog's Show Sign, a board that is not there
    await page.eval(async () => {
      const { api } = await import('/js/api.js');
      window.__was.identifyCandidates = [Object.hasOwn(api, 'identifyCandidates'), api.identifyCandidates];
      api.identifyCandidates = async () => ({ board: 'Digilent Basys2', serial: null, how: 'fpga', refused: null, candidates: [{ number: 1, text: 'D1', sign: '1', key: 'D1', device: { serial: 'D1' } }] });
      (await import('/js/board-identify-ui.js')).identifyBoard('fpga');
    });
    await page.waitFor(() => document.querySelector('.dlg .identify-signal'), [], { what: 'Identify' });
    await fails(page, 'identify', async () => {
      const { procState } = await import('/js/state-proc.js');
      document.querySelector('.dlg .identify-signal').click();
      do await new Promise((r) => setTimeout(r, 20)); while (procState.busy);
    });
    await page.eval(() => [...document.querySelectorAll('.dlg .dlg-buttons button')].at(-1).click());
    // the browser edition's Program: a device it cannot program, said, none asked for
    await page.eval(async () => {
      const { api } = await import('/js/api.js');
      for (const [n, f] of [['standalone', true], ['githubSignedIn', () => false]]) { window.__was[n] = [Object.hasOwn(api, n), api[n]]; api[n] = f; }
      (await import('/js/console.js')).clearConsole();
    });
    assert.equal(await page.eval(async () => {
      const usb = Object.getOwnPropertyDescriptor(Navigator.prototype, 'usb');
      if (usb) Object.defineProperty(navigator, 'usb', { value: undefined, configurable: true });   // (a browser with no WebUSB)
      try { return await (await import('/js/bench-program-ui.js')).runProgramNodes('fpga'); } finally { if (usb) delete navigator.usb; }
    }), false);
    assert.deepEqual(await page.eval(() => { const l = [...document.querySelectorAll('#console-log .ln')].filter((x) => x.textContent.trim()).at(-1); return [l.firstChild.nodeValue, l.message.text]; }),
      ['O processo falhou: o(s) dispositivo(s) fpga não programado(s)', 'Process failed: the device(s) fpga not programmed']);
  } finally { await put(page); await setLanguage(page, 'en'); }
}, { timeout: 180000 });
