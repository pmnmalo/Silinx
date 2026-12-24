// UI (#8135: the Board Emulator's "Run anyway?" in Try it): a bench FPGA tried on a netlist model with a cell that has no
// model (an empty black box): its errors in the console, one each, and the question; No: nothing runs; Yes: it runs on
// it, on the bench's drawing (#8372: a device's Try it runs there), the console naming the model. Portuguese: the question
// translated. The model is the Try it Properties' (the bench row's menu), the Try it the FPGA row's menu's (#8444: a model
// row under the FPGA's Try it in its Processes before).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, writeWs } from './harness.js';
import { fpgaBuildSources } from '../../core/bench-plan.js';
import { projectSystemOf, takeBuildRecord, writeBuildRecord } from '../../server/bench-plan.js';
import { runRowItem } from './row-menu.js';
import { BENCH_DOC, onBench } from './try-device.js';

let env;
// (its server's workspace this process's too: the build's record below written by the server's own functions)
before(async () => { env = await setupUi(); Object.assign(process.env, { SILINX_WORKSPACE: env.server.workspace, SILINX_CONFIG_DIR: env.server.configDir }); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
// what netgen writes for the FPGA's module (uart's ports), one cell with no model
const NETLIST = `library IEEE; use IEEE.STD_LOGIC_1164.ALL;
library UNISIM; use UNISIM.VCOMPONENTS.ALL;
entity uart is port ( clk : in STD_LOGIC; rx : in STD_LOGIC; tx : out STD_LOGIC; btn : in STD_LOGIC_VECTOR ( 0 downto 0 );
  led : out STD_LOGIC_VECTOR ( 7 downto 0 ); seg : out STD_LOGIC_VECTOR ( 6 downto 0 ); dp : out STD_LOGIC; an : out STD_LOGIC_VECTOR ( 3 downto 0 ) ); end uart;
architecture Structure of uart is
begin
  tx_OBUF : OBUF port map ( I => rx, O => tx );
  led_0_OBUF : SILINX_NO_SUCH_CELL port map ( I => btn(0), O => led(0) );
end Structure;
`;
const ERR = 'ERROR: Try it: fpga: fpga\'s post-synthesis model: build/nodes/fpga/build/netgen/synthesis/uart_synthesis.vhd:8: module/entity \'silinx_no_such_cell\' not found (instance \'led_0_obuf\')';

// the FPGA's build in the project `name` as its flow leaves it, its post-synthesis model NETLIST: its reports, the model, the
// record of what it was made from (without it the model is out of date: made again, a clean one, nothing to ask, #9827)
async function built(name) {
  await writeWs(env, name, 'build/nodes/fpga/build/reports.json', JSON.stringify({ simModels: { postsynth: { path: 'build/netgen/synthesis/uart_synthesis.vhd' } } }));
  await writeWs(env, name, 'build/nodes/fpga/build/netgen/synthesis/uart_synthesis.vhd', NETLIST);
  const { files, model } = await projectSystemOf(name), node = model.nodes.find((n) => n.id === 'fpga');
  await writeBuildRecord(name, node, await takeBuildRecord(name, node, fpgaBuildSources(files, node, [])));
}

// the FPGA's model chosen in the Try it Properties (the bench row's menu, #5581): its Post-Synthesis model
async function postSynthesis(page, project) {
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.leftTab('design');
  await runRowItem(page, '#hier', project, 'Try it Properties…');
  await page.waitFor(() => document.querySelector('.dlg .sys-emu-model'), [], { what: 'its model\'s choice' });
  await page.eval(() => { document.querySelector('.dlg .sys-emu-model').value = 'postsynth'; [...document.querySelectorAll('.dlg .btn')].find((b) => b.textContent === 'OK').click(); });
  await page.waitNoDialog();
}
// the FPGA's Try it, its row's menu's (#8444: its Post-Synthesis Model row in its Processes before)
async function tryModel(page) {
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.leftTab('design');
  await runRowItem(page, '#hier', 'fpga', 'Try it');
}

uiTest('#8135 Try it on a bench FPGA\'s model with a cell that has no model: its errors, "Run anyway?"; No: nothing opens; Yes: it runs', E, async (page) => {
  await makeProject(env, { name: 'TryAnyway', template: 'uart-avr' });
  await built('TryAnyway');
  await page.openProject('TryAnyway');
  await page.waitFor(() => document.querySelectorAll('#hier .row-tags').length >= 3, [], { what: 'the nodes' });
  await postSynthesis(page, 'TryAnyway');
  const ask = async (answer) => {
    await tryModel(page);
    await page.waitDialog('Try it: fpga');
    const text = await page.eval(() => document.querySelector('.dlg-overlay').innerText);
    assert.match(text, /1 elaboration error\(s\), 1 of them instances of cells or entities that have no model/);
    assert.match(text, /silinx_no_such_cell' not found/);
    assert.match(text, /The results will not match the hardware\. Run anyway\?/);
    await page.dialogButton(answer);
    await page.waitNoDialog();
  };
  await ask('No');
  await page.waitConsole(/^Try it: fpga: not run \(fpga's post-synthesis model has errors\)\.$/m);
  assert.equal(await page.eval((d) => !!window.SilinxApp.findDoc('sysemu:bench.circ.json') || !!window.SilinxApp.findDoc(d)?.circuitEditor?.sim(), BENCH_DOC), false, 'nothing runs');
  const ls = await lines(page);
  assert.deepEqual(ls.filter((l) => /out of date|not made yet/.test(l)), [], 'the model written here, not one made again');
  assert.equal(ls.filter((l) => l === ERR).length, 1, `its error said once: ${ls.filter((l) => /silinx_no/.test(l)).join(' / ')}`);
  await ask('Yes');
  await page.waitConsole(/^Try it: fpga on its board, its Post-Synthesis model$/m);
  await onBench(page, { what: 'run on its model' });
  assert.deepEqual(page.errors, []);
}, { timeout: 300000 });

uiTest('#8135 Try it\'s "Run anyway?" in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TryAnywayPt', template: 'uart-avr' });
  await built('TryAnywayPt');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.openProject('TryAnywayPt');
    await page.waitFor(() => document.querySelectorAll('#hier .row-tags').length >= 3, [], { what: 'the nodes' });
    // (its model the Try it Properties', set as the user does; the FPGA's Try it, its row's menu's)
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
    await postSynthesis(page, 'TryAnywayPt');
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await runRowItem(page, '#hier', 'fpga', 'Experimentar');
    await page.waitFor(() => document.querySelector('.dlg-overlay .msg-text')?.textContent, [], { what: 'the question', timeout: 60000 });
    const text = await page.eval(() => document.querySelector('.dlg-overlay .msg-text').textContent);
    assert.match(text, /^O circuito tem 1 erro\(s\) de elaboração, 1 deles instâncias de células ou entidades sem modelo \(não fariam nada\):/);
    assert.match(text, /Os resultados não corresponderão ao hardware\. Executar mesmo assim\?/);
    assert.doesNotMatch(text, /Run anyway/);
    await page.dialogButton('Não');
    await page.waitNoDialog();
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
}, { timeout: 300000 });
