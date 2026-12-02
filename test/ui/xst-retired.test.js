// UI: XST (Xilinx ISE) is no toolchain of Silinx's (#6940). A project that chose it opens on the Silinx toolchain, its console
// saying so (no warning, no error), its Design Properties' Toolchain the Silinx toolchain alone and its Processes the Silinx
// toolchain's; a project on a device XST alone implemented (a Spartan-3) opens for design and simulation: the console says
// so, its Processes have no implementation, and Implement is refused with the reason. In Portuguese too. (The harness's
// configuration is an old ISE mode: the projects with no toolchain of their own built with ISE before.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// (the project's silinx.json with its old synthesis tool, XST's)
async function chooseXst(name) {
  const pj = await env.server.api('GET', `/api/projects/${name}`);
  await env.server.api('PUT', `/api/projects/${name}`, { ...pj, synthTool: 'xst' });
}
const problems = async (page) => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR|AVISO|ERRO/.test(l));
const procLabels = (page) => page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].map((l) => l.textContent));
const toolchainField = (page) => page.eval(() => {
  const el = [...document.querySelectorAll('.dlg-overlay label')].find((x) => /^(Toolchain|Cadeia de ferramentas):$/.test(x.textContent))?.nextElementSibling;
  return el && { options: [...el.options].map((o) => [o.value, o.textContent]), value: el.value, disabled: el.disabled };
});

uiTest('a project that chose XST opens on the Silinx toolchain, its console saying so; Design Properties offers the Silinx toolchain alone', E, async (page) => {
  await makeProject(env, { name: 'OldXst', template: 'blinky-fpga', board: 'basys2' });
  await chooseXst('OldXst');
  await page.openProject('OldXst');
  await page.waitConsole(/Project OldXst synthesized with XST \(Xilinx ISE\), which Silinx no longer runs: it builds with the Silinx toolchain\./);
  assert.deepEqual(await problems(page), [], 'no warning, no error');
  const labels = await procLabels(page);
  assert.ok(labels.includes('Synthesize - Yosys') && !labels.includes('Synthesize - XST'), labels.join(', '));
  await page.menu('Project', 'Design Properties…');
  await page.waitDialog('Design Properties');
  assert.deepEqual(await toolchainField(page), { options: [['silinx', 'Silinx (VHDL/Verilog)']], value: 'silinx', disabled: true });
  await page.dialogButton('OK');
  await page.waitNoDialog();
  // (OK writes the toolchain it builds with: the note is not said again)
  await page.waitFor(async () => (await (await fetch('/api/projects/OldXst')).json()).synthTool === 'silinx', [], { what: 'saved as the Silinx toolchain\'s' });
  // in Portuguese: the note, and the Toolchain's label
  await makeProject(env, { name: 'OldXstPt', template: 'blinky-fpga', board: 'basys2' });
  await chooseXst('OldXstPt');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.openProject('OldXstPt');
    await page.waitConsole(/O projeto OldXstPt sintetizava com o XST \(Xilinx ISE\), que o Silinx já não corre: passa a construir com o toolchain do Silinx\./);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  // (Design Properties' Toolchain in Portuguese: its label, its one choice)
  await page.menu('Project', 'Design Properties…');
  await page.waitDialog('Design Properties');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay label')].some((x) => x.textContent === 'Cadeia de ferramentas:'), [], { what: 'Portuguese' });
    assert.deepEqual(await toolchainField(page), { options: [['silinx', 'Silinx (VHDL/Verilog)']], value: 'silinx', disabled: true });
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(await problems(page), [], 'no warning, no error');
});

uiTest('a Spartan-3 project, XST\'s alone before: for design and simulation, no implementation; Implement refused with the reason', E, async (page) => {
  await makeProject(env, { name: 'OldS3', template: 'blinky-fpga', device: { family: 'spartan3', part: 'xc3s200', package: 'ft256', speed: '-4' } });
  await chooseXst('OldS3');
  await page.openProject('OldS3');
  await page.waitConsole(/Project OldS3 synthesized with XST \(Xilinx ISE\), which Silinx no longer runs, and the Silinx toolchain does not implement the XC3S200: it is for design and simulation, with no implementation\./);
  const labels = await procLabels(page);
  for (const absent of ['Synthesize - XST', 'Synthesize - Yosys', 'Implement Design', 'Generate Programming File']) assert.ok(!labels.includes(absent), `${absent}: ${labels.join(', ')}`);
  assert.ok(labels.includes('Check Syntax'), labels.join(', '));
  assert.equal(await page.eval(async () => (await import('/js/processes.js')).projectTool().id), 'no-flow');
  // the server refuses an implementation (the MCP's run_process says the same)
  const r = await page.eval(async () => { const res = await fetch('/api/projects/OldS3/implement', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); return [res.status, (await res.json()).error]; });
  assert.deepEqual(r, [400, 'the Silinx toolchain does not implement the XC3S200 (Spartan-3), which only Xilinx ISE\'s XST did, and Silinx no longer runs it: a project on it is for design and simulation, with no implementation']);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.openProject('OldS3');
    await page.waitConsole(/O projeto OldS3 sintetizava com o XST \(Xilinx ISE\), que o Silinx já não corre, e o toolchain do Silinx não implementa a XC3S200: fica para projeto e simulação, sem implementação\./);
    // (the warning Design Properties and set_design_properties say on such a device, and Implement's refusal)
    assert.equal(await page.eval(async () => (await import('/js/i18n.js')).t('WARNING: the Silinx toolchain does not implement the XC3S200 (Spartan-3), which only Xilinx ISE\'s XST did, and Silinx no longer runs it: a project on it is for design and simulation, with no implementation.')),
      'WARNING: o toolchain do Silinx não implementa a XC3S200 (Spartan-3), que só o XST do Xilinx ISE implementava, e o Silinx já não o corre: um projeto nela fica para projeto e simulação, sem implementação.');
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(await problems(page), [], 'no warning, no error');
});
