// UI: Add to Project of a constraints file of any family's format (#4733): the Files view's Add to Project makes an
// iCE40's PCF (and a 7-series board's XDC) the project's constraints when it has none, as the MCP's add_to_project does
// (core/project-entries.js); the .ucf alone did. Remove from Project leaves the project with none. A device takes its own
// family's constraints file only (#6096, #7863, #7887): an XDC in an iCE40's folder said as the project opens, its Add to
// Project refused, in the console. No other warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

async function fileMenu(page, file, item) {
  const i = await page.waitFor((f) => { const k = [...document.querySelectorAll('#files-page tr')].findIndex((tr) => tr.dataset.file === f); return k >= 0 ? k + 1 : 0; }, [file], { what: file }).then((k) => k - 1);
  await page.rightClick('#files-page tr', { index: i });
  await page.waitForSelector('body > .menu-popup');
  const items = await page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].map((m) => m.textContent.trim()));
  assert.ok(items.includes(item), `${file}: ${items.join(' | ')}`);
  await page.click('body > .menu-popup .mi', { text: item });
}
// (the Files view's row of `file` in the project again, or not)
const association = (page, file, not) => page.waitFor((f, n) => { const t = document.querySelector(`#files-page tr[data-file="${f}"] td:nth-child(2)`)?.textContent; return t && (t === 'Not in project') === n; }, [file, not], { what: `${file} ${not ? 'not ' : ''}in the project` });
const constraints = (page) => page.eval(() => window.Silinx.project.constraints || '');
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)\b/.test(l));

const A = 'library ieee; use ieee.std_logic_1164.all;\nentity a is port (x : in std_logic; y : out std_logic); end a;\narchitecture r of a is begin y <= x; end r;\n';
// (the kinds an iCE40 takes, as #7863's guard says them; no circuits since #8042)
const ICE40 = 'a .xdc file is not a source of an FPGA: it takes .v, .sv, .vh, .vhd, .vhdl, .pcf, .mem, .hex, .c, .cpp, .h, .hpp, schematics, state diagrams, ASM charts, Petri nets, truth tables, register maps and guided labs';

uiTest('#4733 Add to Project: a PCF is the iCE40 project\'s constraints when it has none, an XDC refused there (#7887); Remove from Project leaves none', E, async (page) => {
  await makeProject(env, { name: 'PcfPj', board: 'icebreaker', top: 'a', constraints: 'icebreaker/pins.pcf', files: { 'icebreaker/src/a.vhd': A, 'icebreaker/pins.pcf': 'set_io x 10\nset_io y 11\n', 'icebreaker/other.xdc': '' } });
  await page.openProject('PcfPj');
  await page.leftTab('files');
  assert.equal(await constraints(page), 'icebreaker/pins.pcf');
  const opened = `WARNING: Open Project: icebreaker/other.xdc: ${ICE40} (left as it is: move it, or remove it from the project)`;
  await page.waitFor((w) => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.includes('icebreaker/other.xdc')), [opened], { what: 'the XDC said' });
  assert.deepEqual(await warnings(page), [opened]);
  await fileMenu(page, 'icebreaker/pins.pcf', 'Remove');
  await page.dialogButton('Remove from Project');   // (one Remove, its question, #7625)
  await page.waitFor(() => !window.Silinx.project.constraints, [], { what: 'no constraints' });
  await page.waitFor(() => document.querySelector('#files-page tr[data-file="icebreaker/pins.pcf"] td:nth-child(2)')?.textContent === 'Not in project', [], { what: 'not in the project' });
  await fileMenu(page, 'icebreaker/pins.pcf', 'Add to Project');
  await page.waitFor(() => window.Silinx.project.constraints === 'icebreaker/pins.pcf', [], { what: 'the PCF the constraints again' });
  await association(page, 'icebreaker/pins.pcf', false);
  assert.deepEqual((await env.server.api('GET', '/api/projects/PcfPj')).excluded || [], []);
  // (an XDC, the project with none: not an iCE40's, refused)
  await fileMenu(page, 'icebreaker/pins.pcf', 'Remove');
  await page.dialogButton('Remove from Project');   // (one Remove, its question, #7625)
  await page.waitFor(() => !window.Silinx.project.constraints, [], { what: 'no constraints' });
  await association(page, 'icebreaker/pins.pcf', true);
  await fileMenu(page, 'icebreaker/other.xdc', 'Remove');
  await page.dialogButton('Remove from Project');   // (one Remove, its question, #7625)
  await page.waitFor(() => document.querySelector('#files-page tr[data-file="icebreaker/other.xdc"] td:nth-child(2)')?.textContent === 'Not in project', [], { what: 'the XDC not in the project' });
  await fileMenu(page, 'icebreaker/other.xdc', 'Add to Project');
  const refused = `ERROR: Add to Project: icebreaker/other.xdc: ${ICE40}`;
  await page.waitFor((r) => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.includes('Add to Project: icebreaker/other.xdc')), [refused], { what: 'refused' });
  assert.equal(await constraints(page), '');
  await association(page, 'icebreaker/other.xdc', true);
  assert.deepEqual(await warnings(page), [opened, refused]);
});

uiTest('#4733 Add to Project: an XDC is the 7-series project\'s constraints when it has none; Remove from Project leaves none', E, async (page) => {
  await makeProject(env, { name: 'XdcPj', board: 'basys3', top: 'a', constraints: 'basys3/constraints/pins.xdc', files: { 'basys3/src/a.vhd': A, 'basys3/constraints/pins.xdc': 'set_property PACKAGE_PIN V17 [get_ports x]\nset_property PACKAGE_PIN U16 [get_ports y]\n' } });
  await page.openProject('XdcPj');
  await page.leftTab('files');
  assert.equal(await constraints(page), 'basys3/constraints/pins.xdc');
  await fileMenu(page, 'basys3/constraints/pins.xdc', 'Remove');
  await page.dialogButton('Remove from Project');   // (one Remove, its question, #7625)
  await page.waitFor(() => !window.Silinx.project.constraints, [], { what: 'no constraints' });
  await association(page, 'basys3/constraints/pins.xdc', true);
  await fileMenu(page, 'basys3/constraints/pins.xdc', 'Add to Project');
  await page.waitFor(() => window.Silinx.project.constraints === 'basys3/constraints/pins.xdc', [], { what: 'the XDC the constraints' });
  await association(page, 'basys3/constraints/pins.xdc', false);
  assert.deepEqual(await warnings(page), []);
});
