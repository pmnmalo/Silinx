// UI: Toolchain Settings, the project's device's toolchain and programmer (#6800). This project: the toolchains its device
// has (a Spartan-3E's, an iCE40's the Silinx toolchain alone, XST no more, #6940; a Spartan-3's none that implements it), its board's programmers, saved into the
// project (no warning); no project: a hint; Installed tools: how ISE runs, this computer's; the families each toolchain
// implements; Design Properties' Toolchain the same list; the browser edition's (no Toolchain Settings in its menus, #8556:
// About says its toolchain; the dialog, called, says its device available, never "null", #8557); Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const open = async (page) => {
  await page.menu('Tools', 'Toolchain Settings…');
  await page.waitDialog('Toolchain Settings');
  await page.waitFor(() => !document.querySelector('.dlg-overlay .tc-detecting'), [], { what: 'toolchain detected' });
};
// a field of the dialog by its label: its options, its value, whether it is disabled
const field = (page, label) => page.eval((l) => {
  const el = [...document.querySelectorAll('.dlg-overlay label')].find((x) => x.textContent === l)?.nextElementSibling;
  return el ? { options: el.options ? [...el.options].map((o) => o.value) : null, value: el.value, disabled: el.disabled } : null;
}, label);
const set = (page, label, v) => page.eval((l, val) => {
  const el = [...document.querySelectorAll('.dlg-overlay label')].find((x) => x.textContent === l).nextElementSibling;
  el.value = val; el.dispatchEvent(new Event('change'));
}, label, v);
const headings = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay .tc-heading')].map((x) => x.textContent));
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l));

// where Toolchain Settings is: the Settings menu, the Tools menu, the toolbar's gear (the local application's alone, #8556)
const places = (page) => page.eval(async () => {
  const { settingsItems } = await import('/js/menus.js');
  const tools = window.SilinxApp.S.menus.find((m) => m.label === 'Tools');
  const has = (items) => items.some((x) => x?.label === 'Toolchain Settings…');
  return { settings: has(settingsItems()), tools: has(typeof tools.items === 'function' ? tools.items() : tools.items), gear: !!document.querySelector('#toolbar [data-cmd=gear]') };
});

uiTest('Toolchain Settings with no project: a hint, this computer\'s tools, the families each toolchain implements', E, async (page) => {
  assert.deepEqual(await places(page), { settings: true, tools: true, gear: true });   // (the local application's, #8556)
  await open(page);
  const text = await page.eval(() => document.querySelector('.dlg-overlay .dlg-body').innerText);
  assert.match(text, /^Open a project to choose its toolchain and programmer\.\n/);
  assert.equal(await field(page, 'Toolchain:'), null);
  assert.equal(await field(page, 'Programmer tool:'), null);
  assert.deepEqual(await headings(page), ['Installed tools (this computer)', 'Device programmers', 'Supported devices']);
  assert.deepEqual((await field(page, 'Xilinx ISE runs:')).options, ['local', 'docker', 'ssh']);
  // (ISE no toolchain since #6940: what it still does said above its status; the start-up line the Silinx toolchain's, no warning)
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .tc-ise-use').textContent),
    'Silinx no longer synthesizes with Xilinx ISE (XST). ISE builds the description of a Spartan-3E or Spartan-6 device that Silinx does not ship, and runs iMPACT.');
  assert.match(await page.consoleText(), /^Toolchain: Silinx toolchain \(no ISE\): /m);
  assert.doesNotMatch(await page.consoleText(), /Toolchain: ISE/);
  const supported = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .tc-supported')].map((x) => x.textContent));
  assert.deepEqual(supported, [
    'Silinx toolchain: Spartan-3E, Spartan-6, Artix-7, Spartan-7, Zynq-7000, iCE40, ECP5, Gowin GW1N, GateMate, MachXO2, MachXO3, CrossLink-NX, Certus-NX, Cyclone V.',
    'AMD Vivado: Artix-7, Spartan-7, Kintex-7, Zynq-7000.',
    'Intel Quartus Prime: MAX 10, Cyclone IV E, Cyclone V.']);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => document.querySelector('.dlg-overlay .dlg-body').innerText.startsWith('Abra um projeto para escolher a sua cadeia de ferramentas e o seu programador.'), [], { what: 'Portuguese' });
    assert.deepEqual(await headings(page), ['Ferramentas instaladas (este computador)', 'Programadores de dispositivos', 'Dispositivos suportados']);
    assert.ok((await field(page, 'O Xilinx ISE corre:')), 'its label');
    assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .tc-ise-use').textContent),
      'O Silinx já não sintetiza com o Xilinx ISE (XST). O ISE constrói a descrição de um dispositivo Spartan-3E ou Spartan-6 que o Silinx não traz, e corre o iMPACT.');
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .tc-supported').textContent), /^Toolchain Silinx: Spartan-3E, /);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
});

uiTest('Toolchain Settings: a Basys2 project\'s toolchain and programmer saved into it; Design Properties\' Toolchain the same', E, async (page) => {
  await makeProject(env, { name: 'TcB2', template: 'blinky-fpga', board: 'basys2' });
  await page.openProject('TcB2');
  await open(page);
  // (no toolchain of its own: its device's, the Silinx toolchain alone, whatever the harness's old ISE mode says, #6940)
  assert.deepEqual(await field(page, 'Toolchain:'), { options: ['silinx'], value: 'silinx', disabled: true });
  assert.deepEqual(await field(page, 'Programmer tool:'), { options: ['', 'adepttool', 'djtgcfg', 'impact', 'xc3sprog', 'openFPGALoader'], value: '', disabled: false });
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .tc-project').textContent), /^This project: TcB2, xc3s250e-4-cp132 \(Digilent Basys2/);
  assert.deepEqual(await headings(page), ['Installed tools (this computer)', 'Device programmers', 'Supported devices']);
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .msg b').textContent), /^Silinx toolchain for \S+: available$/);
  await set(page, 'Programmer tool:', 'xc3sprog');
  await page.eval(() => { const el = [...document.querySelectorAll('.dlg-overlay label')].find((x) => x.textContent === 'Cable:').nextElementSibling; el.value = ' nexys2 '; });
  const before = await warnings(page);
  await page.dialogButton('Save');
  await page.waitNoDialog();
  await page.waitConsole(/Toolchain of TcB2: Silinx toolchain; programmer: xc3sprog, cable nexys2\./);
  assert.deepEqual(await warnings(page), before, 'no warning');
  const pj = JSON.parse(await readWs(env, 'TcB2', 'silinx.json'));
  assert.deepEqual([pj.synthTool, pj.programmer], ['silinx', { tool: 'xc3sprog', cable: 'nexys2' }]);
  // the Processes: the Silinx toolchain's synthesis, never XST's
  const labels = await page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].map((l) => l.textContent));
  assert.ok(labels.includes('Synthesize - Yosys') && !labels.includes('Synthesize - XST'), labels.join(', '));
  // reopened: as saved; Design Properties' Toolchain says the same
  await open(page);
  assert.deepEqual([(await field(page, 'Toolchain:')).value, (await field(page, 'Programmer tool:')).value], ['silinx', 'xc3sprog']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await page.menu('Project', 'Design Properties…');
  await page.waitDialog('Design Properties');
  assert.deepEqual(await field(page, 'Toolchain:'), { options: ['silinx'], value: 'silinx', disabled: true });
  assert.equal(await page.eval(() => [...document.querySelectorAll('.dlg-overlay label')].find((x) => x.textContent === 'Toolchain:').nextElementSibling.selectedOptions[0].textContent), 'Silinx (VHDL/Verilog)');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    assert.ok(await field(page, 'Cadeia de ferramentas:'), 'Portuguese');
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // the programmer back to the board's: no programmer of its own
  await open(page);
  await set(page, 'Programmer tool:', '');
  await page.eval(() => { const el = [...document.querySelectorAll('.dlg-overlay label')].find((x) => x.textContent === 'Cable:').nextElementSibling; el.value = ''; });
  await page.dialogButton('Save');
  await page.waitNoDialog();
  await page.waitConsole(/Toolchain of TcB2: Silinx toolchain; programmer: the board's default\./);
  assert.equal(JSON.parse(await readWs(env, 'TcB2', 'silinx.json')).programmer, undefined);
});

uiTest('Toolchain Settings: an iCE40\'s the Silinx toolchain alone, its board\'s programmer; a Spartan-3\'s the Silinx toolchain\'s list, which implements nothing (#6940)', E, async (page) => {
  await makeProject(env, { name: 'TcStick', board: 'icestick' });
  await page.openProject('TcStick');
  await open(page);
  assert.deepEqual(await field(page, 'Toolchain:'), { options: ['silinx'], value: 'silinx', disabled: true });
  assert.deepEqual((await field(page, 'Programmer tool:')).options, ['', 'openFPGALoader']);
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .msg b').textContent), /^Silinx toolchain for \S+: available$/);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await makeProject(env, { name: 'TcS3', device: { family: 'spartan3', part: 'xc3s200', package: 'ft256', speed: '-4' } });
  await page.openProject('TcS3');
  await open(page);
  assert.deepEqual(await field(page, 'Toolchain:'), { options: ['silinx'], value: 'silinx', disabled: true });
  assert.deepEqual((await field(page, 'Programmer tool:')).options, ['', 'impact', 'openFPGALoader', 'djtgcfg', 'xc3sprog']);
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .msg b').textContent), /^Silinx toolchain for \S+: not available$/);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await page.menu('Project', 'Design Properties…');
  await page.waitDialog('Design Properties');
  assert.deepEqual(await field(page, 'Toolchain:'), { options: ['silinx'], value: 'silinx', disabled: true });
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
});

uiTest('#8556 #8557 the browser edition: no Toolchain Settings in its menus, About says its toolchain; the dialog, called, says a Basys2\'s xc3s250e available, never "null"', E, async (page) => {
  await makeProject(env, { name: 'TcWeb', template: 'blinky-fpga', board: 'basys2' });
  await page.openProject('TcWeb');
  // (the browser edition's api, as web/js/api-local.js answers: its toolchain carries no device status, `open`)
  await page.eval(async () => {
    const { api } = await import('/js/api.js');
    window.__tcApi = { standalone: api.standalone, toolchain: api.toolchain, githubSignedIn: api.githubSignedIn };
    api.standalone = true;
    api.githubSignedIn = async () => false;   // (the browser edition's, asked by the File menu while it is standalone)
    api.toolchain = async () => ({ platform: 'browser', configPath: '(browser edition)', config: { mode: 'docker', legacy: { toolchain: 'silinx', programmer: { tool: '', cable: '' } } },
      ise: { mode: 'silinx', available: true, reason: 'the Silinx toolchain, in the browser (no Xilinx tool)' }, programmers: {}, helpers: {} });
  });
  try {
    // (the menus' items read api.standalone when they open; the toolbar was made at start-up, the local application's: the
    // standalone build's has no gear, test/ui/standalone.test.js)
    const { settings, tools } = await places(page);
    assert.deepEqual({ settings, tools }, { settings: false, tools: false });
    assert.ok(!(await page.openMenu('Tools')).some((i) => i.label === 'Toolchain Settings…'));
    await page.closeMenus();
    // About: the Silinx toolchain's families, where Vivado and Quartus run
    await page.eval(async () => { (await import('/js/wizards.js')).aboutDialog(); });   // (not awaited: it answers when closed)
    await page.waitDialog('About Silinx');
    await page.waitFor(() => /Spartan-3E/.test(document.querySelector('.dlg-overlay .about-toolchain')?.textContent || ''), [], { what: 'About\'s toolchain row' });
    assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .about-toolchain').innerText.replace(/\s+/g, ' ').trim()),
      'Toolchain: Silinx toolchain: Spartan-3E, Spartan-6, Artix-7, Spartan-7, Zynq-7000, iCE40, ECP5, Gowin GW1N, GateMate, MachXO2, MachXO3, CrossLink-NX, Certus-NX, Cyclone V. The browser edition runs the Silinx toolchain alone: AMD Vivado and Intel Quartus Prime run in the Silinx application (npm start; File > Export Project (.zip)… moves a project there).');
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    try {
      await page.waitFor(() => /^Cadeia de ferramentas: Toolchain Silinx: Spartan-3E, .* A edição no navegador corre só a toolchain Silinx: /.test(document.querySelector('.dlg-overlay .about-toolchain').innerText.replace(/\s+/g, ' ').trim()), [], { what: 'About in Portuguese' });
    } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
    await page.dialogButton('OK');
    await page.waitNoDialog();
    // the Design Summary's tip points at no gear
    await page.eval(() => window.SilinxApp.openSummary());
    await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) div')].some((d) => d.textContent === 'Tip: double-click a process of the Implementation tab to run it. Simulation and the Silinx toolchain\'s synthesis and implementation run entirely in this browser.'), [], { what: 'the browser edition\'s tip' });
    // the dialog itself (no menu opens it there): the device's status asked of openStatus, the one Implement reads
    await page.eval(async () => { (await import('/js/wizards.js')).toolchainDialog(); });
    await page.waitDialog('Toolchain Settings');
    await page.waitFor(() => !document.querySelector('.dlg-overlay .tc-detecting'), [], { what: 'toolchain detected' });
    assert.deepEqual(await field(page, 'Toolchain:'), { options: ['silinx'], value: 'silinx', disabled: true });
    assert.equal(await field(page, 'Programmer tool:'), null);
    assert.equal(await field(page, 'Xilinx ISE runs:'), null);
    const text = await page.eval(() => document.querySelector('.dlg-overlay .dlg-body').innerText);
    assert.doesNotMatch(text, /\bnull\b/, 'no "null" (#8557)');
    assert.match(text, /The browser edition runs the Silinx toolchain alone: AMD Vivado and Intel Quartus Prime run in the Silinx application/);
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .tc-supported b')].map((x) => x.textContent)), ['Silinx toolchain:']);
    assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .msg b').textContent), 'Silinx toolchain for xc3s250ecp132-4: available');
    assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .msg').classList.contains('msg-warn')), false);
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    try {
      assert.match(await page.eval(() => document.querySelector('.dlg-overlay .dlg-body').innerText), /A edição no navegador corre só a toolchain Silinx: o AMD Vivado e o Intel Quartus Prime correm/);
      assert.match(await page.eval(() => document.querySelector('.dlg-overlay .msg b').textContent), /^Toolchain Silinx para xc3s250ecp132-4: disponível$/);
    } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
    await page.dialogButton('Cancel');
    await page.waitNoDialog();
    assert.deepEqual(await warnings(page), []);
  } finally {
    await page.eval(async () => { const { api } = await import('/js/api.js'); Object.assign(api, window.__tcApi); });
  }
});

uiTest('#9542 why a tool cannot be used, and how to set it up, in the interface\'s language', E, async (page) => {
  await page.eval(async () => {
    const { api } = await import('/js/api.js');
    window.__tcApi = { toolchain: api.toolchain };
    const tc = await api.toolchain(null);
    const { reason, help } = { reason: "'docker' command not found", help: 'Set {"mode":"docker","docker":{"image":"<your-ise-image>","settings":"/opt/Xilinx/14.7/ISE_DS/settings64.sh"}} via PUT /api/toolchain. The image must already exist locally (Silinx never pulls/builds images). The build directory is mounted at /work and run.sh is executed there.' };
    api.toolchain = async () => ({ ...tc, iseRun: { mode: 'docker', available: false, reason, help } });
  });
  const said = () => page.eval(() => [...document.querySelectorAll('.dlg-overlay .tc-reason, .dlg-overlay .tc-help')].slice(-2).map((x) => x.textContent));
  try {
    await open(page);
    const [reason, help] = await said();
    assert.equal(reason, "'docker' command not found");
    assert.match(help, /^Set \{"mode":"docker"/);
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    const [motivo, ajuda] = await said();
    assert.equal(motivo, "comando 'docker' não encontrado");
    assert.match(ajuda, /^Defina \{"mode":"docker".* A pasta de build é montada em \/work e o run\.sh é executado lá\.$/);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); Object.assign((await import('/js/api.js')).api, window.__tcApi); });
  }
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
});
