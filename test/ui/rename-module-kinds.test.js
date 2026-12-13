// UI: Rename of a drawn module (#4731) through core/rename-module.js, the MCP's rename_module's: a Petri net's and a
// circuit's module renamed with its file (the drawing, named after it, following it), its HDL made again by the drawing's
// kind (the interface sent anything not an ASM chart, a truth table or a state diagram to the schematic's generator, its
// error swallowed); the same files as the MCP's rename_module on a twin project; a rename refused (a reserved word) changes
// nothing. The console's line, no warnings. The circuit: breadboard-circuit's, a module in a Circuit project's src/ (no
// top: none set by its rename), since the FPGA example whose top was a circuit, breadboard-fpga, went (#8041): a module of
// the bench, its drawing alone, no HDL file (#8219).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs, ROOT } from './harness.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { newPetri } from '../../core/petri.js';

let env, handle;

before(async () => {
  env = await setupUi();
  if (env.server?.workspace) {
    process.env.SILINX_WORKSPACE = env.server.workspace;
    ({ handle } = await import('../../server/mcp.js'));
  }
});
after(async () => { await env?.teardown?.(); });
const E = () => env;
let id = 0;
const mcp = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return r.structuredContent;
};
const pj = (name) => env.server.api('GET', `/api/projects/${encodeURIComponent(name)}`);
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)\b/.test(l));

// Rename… of module `mod` (its file `file`) to `to`, as the dialog does
async function rename(page, file, mod, to) {
  page.eval(async (f, m) => (await import('/js/rename.js')).renameDialog(f, m), file, mod).catch(() => {});
  await page.waitDialog('Rename');
  await page.eval((t) => { const i = document.querySelector('.dlg-overlay .form-grid input'); i.value = t; i.dispatchEvent(new Event('input')); }, to);
  await page.dialogButton('Rename');
  await page.waitNoDialog();
}

const KINDS = [
  { kind: 'Petri net', make: async (name) => makeProject(env, { name, top: 'ctl', files: { 'xc3s250e/src/ctl.pn.json': JSON.stringify(newPetri('ctl', 'vhdl'), null, 2) } }),
    drawing: 'xc3s250e/src/ctl.pn.json', mod: 'ctl', to: 'ctrl', after: 'xc3s250e/src/ctrl.pn.json', top: 'ctrl' },
  { kind: 'circuit', make: async (name) => {
    const circ = JSON.parse(await fs.readFile(path.join(ROOT, 'examples/breadboard-circuit/bench/bench.circ.json'), 'utf8'));
    return makeProject(env, { name, template: 'breadboard-circuit', files: { 'src/breadboard.circ.json': JSON.stringify({ ...circ, name: 'breadboard' }, null, 2) } });
  }, drawing: 'src/breadboard.circ.json', mod: 'breadboard', to: 'board1', after: 'src/board1.circ.json', top: '', bench: true },
];

for (const k of KINDS) {
  uiTest(`#4731 Rename of a ${k.kind}'s module: its file and its HDL made again by its kind, as the MCP's rename_module`, E, async (page) => {
    const name = `Ren_${k.mod}`, twin = `Twin_${k.mod}`;
    await k.make(name);
    await page.openProject(name);
    await page.waitFor((m) => window.Silinx.modules?.some((x) => x.name === m), [k.mod], { what: 'the module' });
    // (its module's file: its HDL file's, or a bench's drawing itself, #8219)
    const hdl = await page.eval((m) => window.Silinx.modules.find((x) => x.name === m).file, k.mod);
    if (k.bench) assert.equal(hdl, k.drawing);
    else await page.waitFor((h, d) => window.Silinx.hdlToSch?.[h] === d, [hdl, k.drawing], { what: 'the drawing linked' });
    // a name taken: refused in the dialog, nothing changed
    page.eval(async (f, m) => (await import('/js/rename.js')).renameDialog(f, m), hdl, k.mod).catch(() => {});
    await page.waitDialog('Rename');
    // (the module's own name, another letter case: allowed; an HDL keyword: refused)
    await page.eval(() => { const i = document.querySelector('.dlg-overlay .form-grid input'); i.value = 'entity'; i.dispatchEvent(new Event('input')); });
    await page.dialogButton('Rename');
    await page.waitFor(() => /reserved word/i.test(document.querySelector('.dlg-overlay .hint:last-child')?.textContent || ''), [], { what: 'the refusal' });
    await page.dialogButton('Cancel');
    await page.waitNoDialog();
    assert.equal(JSON.parse(await readWs(env, name, k.drawing)).generatedFile, k.bench ? undefined : hdl);
    // (its twin for the MCP: a copy of the project as it is now)
    await fs.cp(path.join(env.server.workspace, name), path.join(env.server.workspace, twin), { recursive: true });
    const tj = path.join(env.server.workspace, twin, 'silinx.json');
    await fs.writeFile(tj, JSON.stringify({ ...JSON.parse(await fs.readFile(tj, 'utf8')), name: twin }, null, 2));
    // renamed
    await rename(page, hdl, k.mod, k.to);
    await page.waitConsole(new RegExp(`^Rename: module '${k.mod}' renamed to '${k.to}'`, 'm'));
    const line = (await page.consoleText()).split('\n').find((l) => /^Rename: /.test(l));
    const project = await pj(name);
    assert.equal(project.top, k.top);
    const newHdl = k.bench ? null : hdl.replace(new RegExp(`${k.mod}(\\.\\w+)$`), `${k.to}$1`);
    if (k.bench) {
      // (a module of the bench: the drawing alone, no HDL file made, #8219)
      assert.equal(line, `Rename: module '${k.mod}' renamed to '${k.to}' (1 file(s) updated); ${k.drawing} → ${k.after}.`);
      assert.ok(!project.files.some((f) => /\.(vhd|v)$/.test(f.path)), JSON.stringify(project.files));
    } else {
      await page.waitFor((h, d) => window.Silinx.hdlToSch?.[h] === d, [newHdl, k.after], { what: 'the renamed drawing linked' });
      assert.match(line, new RegExp(`^Rename: module '${k.mod}' renamed to '${k.to}' \\(\\d+ file\\(s\\) updated\\); ${k.drawing.replace('.', '\\.')} → ${k.after.replace('.', '\\.')}; ${hdl.replace('.', '\\.')} → ${newHdl.replace('.', '\\.')}\\.$`));
      assert.ok(project.files.some((f) => f.path === newHdl) && !project.files.some((f) => f.path === hdl), JSON.stringify(project.files));
    }
    // the MCP's rename_module on a twin: the same drawing and HDL text (its project's name aside)
    await mcp('rename_module', { project: twin, module: k.mod, to: k.to });
    const { readFile } = await import('../../server/projects.js');
    assert.equal(await readWs(env, name, k.after), await readFile(twin, k.after), 'the drawing');
    if (newHdl) {
      assert.equal(await readWs(env, name, newHdl), await readFile(twin, newHdl), 'its HDL');
      assert.match(await readWs(env, name, newHdl), new RegExp(`\\b(entity|module) ${k.to}\\b`));
    } else assert.equal(JSON.parse(await readWs(env, name, k.after)).name, k.to);
    assert.deepEqual(await warnings(page), []);
  });
}

// #5250: Rename… closes the editors of the files it changes and opens them again: each in its tab's place (the renamed
// file's under its new name), the one in front kept in front, the renamed file's cursor kept; a module's rename (its
// file, the bench that instantiates it) and a file's alone (a constraints file).
const ALU = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity alu is\n  port (a : in std_logic; y : out std_logic);\nend alu;\n\narchitecture rtl of alu is\nbegin\n  y <= not a;\nend rtl;\n';
const TB = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity tb_alu is\nend tb_alu;\n\narchitecture sim of tb_alu is\n  signal a, y : std_logic := \'0\';\nbegin\n  uut : entity work.alu port map (a => a, y => y);\n  a <= \'1\' after 10 ns;\nend sim;\n';
const OTHER = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity other is\n  port (b : in std_logic; z : out std_logic);\nend other;\n\narchitecture rtl of other is\nbegin\n  z <= b;\nend rtl;\n';
uiTest('#5250 Rename… keeps the editors\' tabs in their places, the one in front and the renamed file\'s cursor', E, async (page) => {
  await makeProject(env, { name: 'RenTabs', board: 'basys2', top: 'other', files: { 'basys2/src/alu.vhd': ALU, 'basys2/sim/tb_alu.vhd': TB, 'basys2/src/other.vhd': OTHER, 'basys2/constraints/top.ucf': 'NET "b" LOC = "P11";\nNET "z" LOC = "M5";\n' }, roles: { 'basys2/sim/tb_alu.vhd': 'sim' } });
  await page.openProject('RenTabs');
  await page.waitFor(() => window.Silinx.modules?.some((x) => x.name === 'alu'), [], { what: 'the modules' });
  for (const f of ['basys2/src/alu.vhd', 'basys2/sim/tb_alu.vhd', 'basys2/constraints/top.ucf', 'basys2/src/other.vhd']) await page.eval((p) => window.SilinxApp.openFile(p), f);
  const docs = () => page.eval(() => [window.Silinx.docs.map((d) => d.id).filter((d) => d !== 'summary'), window.Silinx.active?.id]);
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/other.vhd', [], { what: 'the four editors open' });
  // (alu.vhd's cursor on line 10, column 3; other.vhd in front)
  await page.eval(() => { const d = window.Silinx.docs.find((x) => x.id === 'file:basys2/src/alu.vhd'); d.editor.setCursor({ line: 9, ch: 2 }); window.SilinxApp.activateDoc(window.Silinx.docs.find((x) => x.id === 'file:basys2/src/other.vhd')); });
  const ids = ['file:basys2/src/alu2.vhd', 'file:basys2/sim/tb_alu.vhd', 'file:basys2/constraints/top.ucf', 'file:basys2/src/other.vhd'];
  await rename(page, 'basys2/src/alu.vhd', 'alu', 'alu2');
  await page.waitConsole(/^Rename: module 'alu' renamed to 'alu2'/m);
  await page.waitFor((want) => JSON.stringify(window.Silinx.docs.map((d) => d.id).filter((d) => d !== 'summary')) === want, [JSON.stringify(ids)], { what: 'the editors opened again', timeout: 10000 }).catch(() => {});
  assert.deepEqual(await docs(), [ids, 'file:basys2/src/other.vhd']);
  assert.deepEqual(await page.eval(async () => { await new Promise((r) => setTimeout(r, 100)); return window.Silinx.docs.find((x) => x.id === 'file:basys2/src/alu2.vhd').editor.getCursor(); }), { line: 9, ch: 2 });
  // a file alone (no module): the bench in front
  await page.eval(() => window.SilinxApp.activateDoc(window.Silinx.docs.find((x) => x.id === 'file:basys2/sim/tb_alu.vhd')));
  await rename(page, 'basys2/constraints/top.ucf', null, 'basys2/constraints/board.ucf');
  await page.waitConsole(/^Rename: basys2\/constraints\/top\.ucf → basys2\/constraints\/board\.ucf\.$/m);
  ids[2] = 'file:basys2/constraints/board.ucf';
  await page.waitFor((want) => JSON.stringify(window.Silinx.docs.map((d) => d.id).filter((d) => d !== 'summary')) === want, [JSON.stringify(ids)], { what: 'the editors opened again', timeout: 10000 }).catch(() => {});
  assert.deepEqual(await docs(), [ids, 'file:basys2/sim/tb_alu.vhd']);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^Rename: /.test(l)), ["Rename: module 'alu' renamed to 'alu2' (2 file(s) updated); basys2/src/alu.vhd → basys2/src/alu2.vhd.", 'Rename: basys2/constraints/top.ucf → basys2/constraints/board.ucf.']);
  assert.deepEqual(await warnings(page), []);
});
