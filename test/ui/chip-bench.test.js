// UI: New Project from an FPGA example with no evaluation board (#6898, core/chip-bench.js): its bench the device's chip
// and around it the parts its top needs (a clock, switches, buttons, LEDs, displays), each wired to its pin, opened
// first; the console says what is on it (None Specified: no board, kept when the example is chosen, #7930); with another package, its parts not wired, said as a warning; a Spartan-6 package's every pin known, lock-fpga's every part wired (#8120). No other warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// a field of the wizard's page by its label: its select's index among the page's
const wizSelect = (page, label) => page.eval((l) => [...document.querySelectorAll('.dlg-overlay .wiz-main select')].indexOf([...document.querySelectorAll('.dlg-overlay .wiz-main label')].find((x) => x.textContent === l)?.nextElementSibling), label);
const wizFill = async (page, label, value) => page.fill('.dlg-overlay .wiz-main select', value, { index: await wizSelect(page, label) });
async function newProject(page, name, template, pkg = null, { family = null, part = null } = {}) {
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA)
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Create New Project');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.fill('.dlg-overlay .wiz-main select', template, { index: 0 });
  // (None Specified: no board; the example leaves it as the user set it, #7930)
  await wizFill(page, 'Evaluation Development Board:', '');
  if (family) await wizFill(page, 'Family:', family);
  if (part) await wizFill(page, 'Device:', part);
  if (pkg) await wizFill(page, 'Package:', pkg);
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor((n) => window.Silinx.project?.name === n, [name], { what: `project ${name} open` });
}
const consoleLines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const problems = async (page) => (await consoleLines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));

uiTest('#6898 New Project from blinky with no board: its bench the chip and the parts around it, wired, opened first; the console says it; no warning', E, async (page) => {
  await newProject(page, 'ChipUi', 'blinky-fpga');
  assert.equal(await page.eval(() => window.Silinx.project.board), null);
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json' && !!window.Silinx.active.circuitEditor, [], { what: 'the bench opened' });
  const m = await page.eval(() => window.Silinx.active.circuitEditor.getModel());
  const kinds = {};
  for (const p of m.parts) kinds[p.type] = (kinds[p.type] ?? 0) + 1;
  assert.deepEqual(kinds, { 'chip:xc3s250e-cp132': 1, supply: 2, clock: 1, 'logic-switch': 4, button: 2, 'pull-down': 2, led: 8, 'seg7-ca': 4 });
  assert.deepEqual(m.parts.filter((p) => p.label).map((p) => p.label).slice(0, 8), ['xc3s250e', 'clk', 'sw[0]', 'sw[1]', 'sw[2]', 'sw[3]', 'btn[0]', 'btn[1]']);   // (the chip's label its device's folder, #7013)
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.includes('ChipUi: its bench')), [], { what: 'the console\'s line' });
  assert.ok((await consoleLines(page)).includes('ChipUi: its bench bench.circ.json: the XC3S250E CP132 and around it 19 part(s) on its ports, as a board would give them.'));
  // (the Design pane: the device's row, no board)
  assert.ok(await page.eval(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'xc3s250e-4-cp132')));
  assert.deepEqual(await problems(page), []);
});

uiTest('#6898 the same on another package: the parts placed, not wired, said as a warning', E, async (page) => {
  // (a package whose pins Silinx knows not: the XC4VLX15 FF676, of which Xilinx publishes no package file; the XC3S250E
  // PQ208 one until #8212)
  await newProject(page, 'ChipUiPq', 'gates-fpga', 'ff676', { family: 'virtex4', part: 'xc4vlx15' });
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.includes('ChipUiPq: its bench')), [], { what: 'the console\'s line' });
  // (and the Virtex-4's own: a family the Silinx toolchain implements not)
  assert.deepEqual(await problems(page), ['WARNING: the Silinx toolchain does not implement the XC4VLX15 (Virtex-4), which only Xilinx ISE\'s XST did, and Silinx no longer runs it: a project on it is for design and simulation, with no implementation.',
    'WARNING: ChipUiPq: its bench bench.circ.json: the XC4VLX15 FF676 and around it 6 part(s) on its ports, as a board would give them; not wired, its constraints placing them on no pin of the XC4VLX15 FF676 (an example\'s pins are its own board\'s device\'s): sw[0], sw[1], sw[2], sw[3], led[0], led[1]; place them in I/O Pin Planning, then wire them to the chip\'s pins.']);
});

// #8049 (Pedro: "Make the default pin assignment on packages Silinx knows"): another family's package whose pins Silinx
// knows (the XC6SLX9 TQG144's): the parts wired to pins Silinx chose, written to the constraints, said (no warning)
uiTest('#8049 another package Silinx knows: its pins chosen, the parts wired, said', E, async (page) => {
  await newProject(page, 'ChipUiTq', 'gates-fpga', 'tqg144', { family: 'spartan6', part: 'xc6slx9' });
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.includes('ChipUiTq: its bench')), [], { what: 'the console\'s line' });
  assert.ok((await consoleLines(page)).includes('ChipUiTq: its bench bench.circ.json: the XC6SLX9 TQG144 and around it 6 part(s) on its ports, as a board would give them; its pins chosen by Silinx among the XC6SLX9 TQG144\'s free I/O pins (the example\'s are its own board\'s device\'s), written to its constraints: change them in I/O Pin Planning.'));
  assert.deepEqual(await problems(page), []);
  const ucf = await page.eval(() => fetch(`/api/projects/ChipUiTq/file?path=${encodeURIComponent(window.Silinx.project.constraints)}`).then((r) => r.text()));
  assert.match(ucf, /^# Pins chosen by Silinx for top 'gates' on the XC6SLX9 TQG144 with no board/);
  assert.match(ucf, /NET "sw<0>"\s+LOC = "P1"/);
});

// #8120 (Pedro: lock-fpga on a bare XC6SLX4 CPG196, its inputs wired to the chip, its LEDs and digits not): the bench
// drawn with every part on its ports wired to the chip, the package's pins Silinx's from Xilinx's package file; no warning
uiTest('#8120 lock-fpga on a bare XC6SLX4 CPG196: every LED and digit wired to the chip, no warning', E, async (page) => {
  await newProject(page, 'ChipUiLock', 'lock-fpga', 'cpg196', { family: 'spartan6', part: 'xc6slx4' });
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json' && !!window.Silinx.active.circuitEditor, [], { what: 'the bench opened' });
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.includes('ChipUiLock: its bench')), [], { what: 'the console\'s line' });
  assert.deepEqual(await problems(page), []);
  // (each labelled part, but the chip, has a pin on a net of the chip's: the drawn bench's model)
  const unwired = await page.eval(async () => {
    const { circuitNets } = await import('/core/circuit-net.js');
    const m = window.Silinx.active.circuitEditor.getModel(), chip = m.parts.find((p) => p.type.startsWith('chip:'));
    const { nets, pinNet } = circuitNets(m), onChip = new Set(nets.flatMap((n, i) => (n.pins.some((q) => q.part === chip.id) ? [i] : [])));
    return m.parts.filter((p) => p !== chip && p.label && ![...pinNet].some(([k, i]) => k.startsWith(`${p.id}.`) && onChip.has(i))).map((p) => p.label);
  });
  assert.deepEqual(unwired, []);
  const labels = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.filter((p) => p.label).map((p) => p.label));
  assert.deepEqual(labels.filter((l) => /^(led|digit)/.test(l)), ['led[0]', 'led[1]', 'led[2]', 'led[3]', 'led[4]', 'led[5]', 'led[6]', 'led[7]', 'digit0', 'digit1', 'digit2', 'digit3']);
});
