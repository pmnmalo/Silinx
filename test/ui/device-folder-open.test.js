// UI: a single device's project of before moved into its device's folder as it opens (#7013, roadmap #6906's phase 3):
// the console says it once (in English and in Portuguese), its files in basys2/, its modules in the Design pane as
// before, no warnings; opened again, nothing said. The server's SILINX_DEVICE_FOLDERS on, as the
// product's (bin/silinx.js).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest } from './harness.js';
import { projectFromBench } from '../../core/device-settings.js';

let env;
before(async () => { process.env.SILINX_DEVICE_FOLDERS = '1'; env = await setupUi(); });
after(async () => { delete process.env.SILINX_DEVICE_FOLDERS; await env?.teardown?.(); });
const E = () => env;

const TOP = `library ieee; use ieee.std_logic_1164.all;
entity top is port (sw : in std_logic_vector(1 downto 0); led : out std_logic_vector(1 downto 0)); end top;
architecture rtl of top is begin led <= sw; end rtl;
`;
const UCF = 'NET "sw<0>" LOC = "P11";\nNET "sw<1>" LOC = "L3";\nNET "led<0>" LOC = "M5";\nNET "led<1>" LOC = "M11";\n';
const LINE = (n) => `Project "${n}": its files moved into its device's folder, basys2/ (constraints, src), its version before kept.`;
const PT = (n) => `Projeto "${n}": os seus ficheiros foram movidos para a pasta do seu dispositivo, basys2/ (constraints, src), guardada antes a sua versão.`;
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
// a project of before, its files at its root: made by the server (its trust recorded), then its folder written as an older
// Silinx left it (never opened since: no GET, which would move it)
async function before0(name) {
  await env.server.api('POST', '/api/projects', { name, template: 'empty', board: 'basys2' });
  const dir = path.join(env.server.workspace, name);
  // (its board and device as a project of before held them, in its silinx.json: read from its bench's part, format 5's,
  // before the bench goes with its other files, #7935)
  const { board, device } = projectFromBench(JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')), fs.readFileSync(path.join(dir, 'bench.circ.json'), 'utf8'));
  for (const f of fs.readdirSync(dir)) if (f !== 'silinx.json' && !f.startsWith('.')) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
  const pj = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  for (const [f, text] of Object.entries({ 'src/top.vhd': TOP, 'constraints/top.ucf': UCF })) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); }
  // (format 3's: in format 4 a root src/ is the bench's and stays, #7426)
  fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ ...pj, version: 3, board, device, top: 'top', constraints: 'constraints/top.ucf', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }] }, null, 2));
}

uiTest('A project of before opened: its files moved into basys2/, said once in the console, in English and in Portuguese (#7013)', E, async (page) => {
  await before0('OldEn');
  await page.openProject('OldEn');
  const text = await page.consoleText();
  assert.ok(text.includes(LINE('OldEn')), text);
  const pj = await env.server.api('GET', '/api/projects/OldEn');
  assert.equal(pj.constraints, 'basys2/constraints/top.ucf');
  assert.deepEqual(pj.files.map((f) => f.path), ['basys2/src/top.vhd']);
  assert.equal(pj.moved, undefined, 'said once');
  // (its module in the Design pane, Check Syntax with no warnings)
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent === 'top'), [], { what: 'the row of top' });
  assert.equal(await page.eval(() => window.SilinxApp.S?.project?.moved ?? null), null, 'never part of the project');
  // (opened again: nothing said)
  await page.openProject('OldEn');
  assert.equal((await page.consoleText()).split(LINE('OldEn')).length - 1, 1);
  try {
    await lang(page, 'pt');
    await before0('OldPt');
    await page.openProject('OldPt');
    assert.ok((await page.consoleText()).includes(PT('OldPt')), await page.consoleText());
  } finally {
    await lang(page, 'en');
  }
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR|AVISO|ERRO/);
});

uiTest('A project made from an FPGA example: its files in basys2/ at once, opened with nothing moved, its modules in the Design pane (#7013)', E, async (page) => {
  await env.server.api('POST', '/api/projects', { name: 'FromEx', template: 'blinky-fpga' });
  await page.openProject('FromEx');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent === 'top'), [], { what: 'the row of top' });
  const pj = await env.server.api('GET', '/api/projects/FromEx');
  assert.equal(pj.constraints, 'basys2/constraints/top.ucf');
  assert.ok(pj.fileTree.includes('basys2/src/top.vhd') && !pj.fileTree.some((f) => /^(src|sim|constraints)\//.test(f)), pj.fileTree.join(', '));
  assert.doesNotMatch(await page.consoleText(), /moved into its device's folder|WARNING|ERROR/);
});

uiTest('An example\'s project in basys2/: synthesized, emulated and simulated from the interface, no warnings (#7013)', E, async (page) => {
  await env.server.api('POST', '/api/projects', { name: 'RunEx', template: 'blinky-fpga' });
  await page.openProject('RunEx');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent === 'top'), [], { what: 'the row of top' });
  assert.equal(await page.eval(() => window.SilinxApp.S.project.constraints), 'basys2/constraints/top.ucf');
  await page.eval(async () => (await import('/js/implement.js')).runImpl('top', ['synth']));
  await page.waitFor(() => ['ok', 'warn', 'err'].includes(window.SilinxApp.S.status.synth), [], { what: 'the synthesis done', timeout: 300000 });
  assert.equal(await page.eval(() => window.SilinxApp.S.status.synth), 'ok');
  await page.eval(async () => (await import('/js/viewers.js')).openEmulator('top', { quiet: true }));
  await page.waitFor(() => window.SilinxApp.findDoc('emulator')?.view?.outputs, [], { what: 'the emulator running', timeout: 60000 });
  await page.eval(() => window.SilinxApp.runSimulation('tb_top'));
  await page.waitFor(() => !!window.SilinxApp.findDoc('isim:tb_top'), [], { what: 'the simulation open', timeout: 60000 });
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});
