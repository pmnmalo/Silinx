// UI (#7644, the maintainer's): a drawing's signal renamed in its Properties renames it everywhere, as one command (one
// Undo): the lock's state diagram's input enter, its name field left, renamed press in its conditions and in its instance
// in the control schematic (web/js/signal-rename-ui.js, core/rename-signal-project.js), the console saying the files;
// Edit ▸ Undo puts both files back; a name refused (not an identifier, another signal's) said in the console, the field
// its old name again, nothing written. The timer's ASM chart's register cnt, its actions; the alarm's Petri net's inputs
// and outputs a table (Name, Width, ✕, + Input), its input fail renamed in its guards. In Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const F = 'basys2/src/lock.fsm.json', SCH = 'basys2/src/control.sch.json';

// (the last rename's command done: its line is said before it ends, its drawing opened again and its field free after it,
// a name given meanwhile ignored, a drawing opened meanwhile hidden by it, on a loaded runner, #7977)
const settled = (page) => page.waitFor(() => !window.Silinx.actions, [], { what: 'the rename done' });
// the field of key `key` in the open drawing's Properties: given `value`, then left (its change)
const rename = async (page, key, value) => {
  await settled(page);
  await page.eval((k, v) => {
    const el = document.querySelector(`.doc:not([hidden]) input[data-key="${k}"]`);
    el.value = v; el.dispatchEvent(new Event('change', { bubbles: true }));
  }, key, value);
};
const fieldValue = (page, key) => page.eval((k) => document.querySelector(`.doc:not([hidden]) input[data-key="${k}"]`)?.value ?? null, key);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /renamed|renomead|Rename|Renomear/.test(l)));
const lockInputs = async () => JSON.parse(await readWs(env, 'SigFsm', F)).inputs.map((p) => p.name);
const uLockPorts = async () => JSON.parse(await readWs(env, 'SigFsm', SCH)).symbols.find((s) => s.name === 'u_lock').params.ports.map((p) => p.name);

uiTest('#7644 a state diagram\'s input renamed in its Properties: its conditions, its schematic instance; one Undo; refusals in the console', E, async (page) => {
  await makeProject(env, { name: 'SigFsm', template: 'lock-fpga' });
  await page.openProject('SigFsm');
  await page.eval((f) => window.SilinxApp.openFile(f), F);
  await page.waitFor(() => !!window.Silinx.active?.fsmEditor && !!document.querySelector('.doc:not([hidden]) input[data-key="pin0"]'), [], { what: 'the state diagram' });
  assert.equal(await fieldValue(page, 'pin0'), 'enter');
  // (refused: not an identifier, another signal's name; nothing written, the field its name again)
  await rename(page, 'pin0', '2x');
  await page.waitConsole(/^ERROR: Rename: '2x' is not a valid name: letters, digits and _, starting with a letter \(no __, no _ at its end\)/m);
  await rename(page, 'pin0', 'CLEAR');
  await page.waitConsole(/'CLEAR' is already a name of lock: choose another name/);
  assert.equal(await fieldValue(page, 'pin0'), 'enter');
  assert.deepEqual((await lockInputs())[0], 'enter');
  // (renamed: the drawing, its instance in the control schematic; the console names the files)
  await rename(page, 'pin0', 'press');
  await page.waitConsole(/^Input enter renamed press \(\d+ uses renamed\); 1 other file\(s\) updated: basys2\/src\/control\.sch\.json$/m);
  await page.waitFor(() => window.Silinx.active?.fsmEditor?.getModel().inputs[0].name === 'press', [], { what: 'the editor shows the new name' });
  assert.ok(await page.eval(() => window.Silinx.active.fsmEditor.getModel().transitions.some((t) => /\bpress\b/.test(t.cond)) && !window.Silinx.active.fsmEditor.getModel().transitions.some((t) => /\benter\b/.test(t.cond))));
  assert.equal((await lockInputs())[0], 'press');
  assert.ok((await uLockPorts()).includes('press'));
  // (one Undo: both files back)
  await page.menu('Edit', 'Undo Rename Signal');
  for (let k = 0; k < 100 && (await lockInputs())[0] !== 'enter'; k++) await new Promise((r) => setTimeout(r, 100));
  assert.equal((await lockInputs())[0], 'enter');
  assert.ok((await uLockPorts()).includes('enter') && !(await uLockPorts()).includes('press'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#7644 an ASM chart\'s register renamed in its actions; a Petri net\'s ports a table, its input renamed in its guards; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'SigAsm', template: 'lock-fpga' });
  await page.openProject('SigAsm');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/timer.asm.json'));
  await page.waitFor(() => !!window.Silinx.active?.asmEditor && !!document.querySelector('.doc:not([hidden]) input[data-key="r-n:0"]'), [], { what: 'the ASM chart' });
  await rename(page, 'r-n:0', 'elapsed');
  await page.waitConsole(/^Register cnt renamed elapsed \(\d+ uses renamed\)$/m);
  await page.waitFor(() => window.Silinx.active?.asmEditor?.getModel().registers[0].name === 'elapsed', [], { what: 'the chart shows it' });
  assert.ok(!/\bcnt\b/.test(JSON.stringify(JSON.parse(await readWs(env, 'SigAsm', 'basys2/src/timer.asm.json')).nodes)));
  // the Petri net: its inputs and outputs in tables, + Input; its input fail renamed failed
  await settled(page);
  await page.eval(() => window.SilinxApp.openFile('basys2/src/alarm.pn.json'));
  await page.waitFor(() => !!window.Silinx.active?.petriEditor && !!document.querySelector('.doc:not([hidden]) input[data-key="pn-in0"]'), [], { what: 'the Petri net' });
  const table = () => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .pn-inputs input[data-key], .doc:not([hidden]) .pn-outputs input[data-key]')].map((i) => i.value));
  assert.deepEqual(await table(), ['fail', 'opened', 'fails', 'alarm']);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) .pn-inputs .asm-label')].some((l) => l.textContent === 'Entradas'), [], { what: 'Entradas' });
    assert.ok(await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .pn-inputs th')].map((t) => t.textContent).join('|') === 'Nome|Largura|'));
    await rename(page, 'pn-in0', 'failed');
    await page.waitConsole(/^Entrada fail renomeada failed \(3 usos renomeados\); 1 outro\(s\) ficheiro\(s\) atualizado\(s\): basys2\/src\/control\.sch\.json$/m);
    await page.waitFor(() => window.Silinx.active?.petriEditor?.getModel().inputs[0].name === 'failed', [], { what: 'the net shows it' });
    assert.deepEqual(JSON.parse(await readWs(env, 'SigAsm', 'basys2/src/alarm.pn.json')).transitions.filter((t) => /fail/.test(t.guard)).map((t) => t.guard), ['failed', 'failed', 'failed']);
    await rename(page, 'pn-in0', 'opened');
    await page.waitConsole(/'opened' já é um nome de alarm: escolha outro nome/);
    // (+ Input: a new row)
    await page.click('.doc:not([hidden]) .pn-add-in');
    await page.waitFor(() => document.querySelectorAll('.doc:not([hidden]) .pn-inputs input[data-key]').length === 3, [], { what: 'the new input' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
