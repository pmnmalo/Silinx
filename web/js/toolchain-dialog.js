// Silinx - Toolchain Settings (#6800: out of web/js/wizards.js). The toolchain is the project's device's: its part, This
// project, chooses the toolchains that device has (core/family-profile.js toolchainsFor), its programmer and cable (saved
// into the project, as Design Properties' Toolchain and set_design_properties / set_process_properties do); the other,
// Installed tools, is this computer's (~/.silinx/config.json): how Xilinx ISE runs (no toolchain since #6940: the description of a
// device Silinx does not ship, iMPACT), the programmers found, the settings file.
import { api } from './api.js';
import { icons } from './icons.js';
import { h, dialog } from './ui.js';
import { S, app } from './app.js';
import { appLog, commandError } from './console.js';
import { select } from './wizards.js';
import { currentProject } from './project.js';
import { oneFpga, psTopped, systemOnBench } from '/core/project-devices.js';
import { deviceLabel } from '/packages/silinx-fpga/src/parts.js';
import { programmersFor, projectToolchain, supportedFamilies } from '/core/family-profile.js';
import { toolchainOptions } from './device-picker.js';

/** The toolchains' names, as the dialog and its console line say them. */
const TOOLCHAIN_NAMES = { silinx: 'Silinx toolchain', vivado: 'AMD Vivado', quartus: 'Intel Quartus Prime' };
const ISE_OPTS = [['local', 'Local (Xilinx ISE installed locally)'], ['docker', 'Docker image with Xilinx ISE'], ['ssh', 'Remote host with Xilinx ISE via SSH']];

const msg = (ok, title, ...rest) => h('div', { class: `msg ${ok ? '' : 'msg-warn'}`, style: { marginBottom: '10px' } }, h('div', { class: 'msg-icon' }, ok ? '✓' : '!'),
  h('div', { class: 'msg-text' }, h('b', {}, title), ...rest));
const heading = text => h('div', { class: 'tc-heading', style: { fontWeight: 'bold', margin: '10px 0 4px' } }, text);

/** A toolchain's status for the project's device: { available, title, reason } (the Silinx toolchain's from the device's
 *  status, the others' from what this computer has). */
function statusOf(id, tc, pj) {
  if (id === 'silinx') {
    const os = tc.open;
    return { available: !!os?.available, title: `Silinx toolchain for ${os?.part || pj.device.part}: ${os?.available ? 'available' : 'not available'}`, reason: os?.reason || '' };
  }
  const st = { vivado: tc.vivado, quartus: tc.quartus }[id] || {};   // (the browser edition offers the Silinx toolchain alone)
  return { available: !!st.available, title: `${TOOLCHAIN_NAMES[id]}: ${st.available ? 'available' : 'not available'}`, reason: st.reason || '' };
}

// This project: its device's toolchains, its programmer (null: no project, or one with no FPGA of its own)
function projectPart(tc) {
  const pj = S.project;
  if (!pj) return { rows: [h('div', { class: 'hint' }, 'Open a project to choose its toolchain and programmer.')] };
  if (!pj.device?.part || !oneFpga(pj) || systemOnBench(pj)) return { rows: [h('div', { class: 'hint' }, 'This project has no FPGA of its own on its bench: no toolchain to choose.')] };
  // (Design Properties' Toolchain list, its labels and its locks: web/js/device-picker.js)
  const t = toolchainOptions(pj.device);
  const tool = select(t.options, projectToolchain(pj, { standalone: api.standalone }));
  tool.disabled = t.locked || psTopped(pj);   // (a Zynq's PL top written by Silinx: its toolchain's alone, #9683)
  const status = h('div');
  const showStatus = () => {
    const st = statusOf(tool.value, tc, pj);
    status.replaceChildren(msg(st.available, st.title, st.reason ? h('div', { class: 'tc-reason' }, st.reason) : null));
  };
  tool.addEventListener('change', showStatus);
  showStatus();
  const board = app.projectBoard?.() || null;
  const pg = pj.programmer || {};
  const progs = programmersFor(board, pj.device);
  const prog = select([['', 'Board default'], ...progs.map(p => [p, p])], progs.includes(pg.tool) ? pg.tool : '');
  const cable = h('input', { type: 'text', value: pg.cable || '', placeholder: 'board default' });
  const rows = [
    h('div', { class: 'tc-project' }, h('b', {}, 'This project'), h('span', { 'data-no-i18n': '' }, `: ${pj.name}, ${deviceLabel(pj.device)}${board ? ` (${board.name})` : ''}`)),
    h('div', { class: 'form-grid', style: { margin: '6px 0' } }, h('label', {}, 'Toolchain:'), tool),
    status,
    // (the browser edition programs over WebUSB, its board's way: no tool to choose)
    api.standalone ? null : h('div', { class: 'form-grid' }, h('label', {}, 'Programmer tool:'), prog, h('label', {}, 'Cable:'), cable),
  ];
  const save = async () => {
    const p = await currentProject();
    if (p?.name !== pj.name) return;   // (another project opened meanwhile, #2281)
    const was = JSON.stringify([p.synthTool || null, p.programmer || null]);
    p.synthTool = tool.value;
    const own = { ...(prog.value ? { tool: prog.value } : {}), ...(cable.value.trim() ? { cable: cable.value.trim() } : {}) };
    if (api.standalone) { /* (no programmer of its own) */ } else if (Object.keys(own).length) p.programmer = own; else delete p.programmer;
    if (JSON.stringify([p.synthTool, p.programmer || null]) === was) return;
    await app.saveProjectJson();
    appLog(`Toolchain of ${p.name}: ${TOOLCHAIN_NAMES[p.synthTool]}${api.standalone ? '' : `; programmer: ${own.tool || 'the board\'s default'}${own.cable ? `, cable ${own.cable}` : ''}`}.`, 'info');
    app.renderProcesses();
  };
  return { rows, save };
}

/** The families each toolchain implements (core/family-profile.js supportedFamilies), from the device database. */
function supportedRows() {
  const s = supportedFamilies(S.devices);
  const ids = api.standalone ? ['silinx'] : ['silinx', 'vivado', 'quartus'];
  return ids.filter(id => s[id].length).map(id => h('div', { class: 'tc-supported', style: { color: 'var(--grey-3)' } }, h('b', {}, `${TOOLCHAIN_NAMES[id]}:`), h('span', { 'data-no-i18n': '' }, ` ${s[id].join(', ')}.`)));
}

// Installed tools: how ISE runs, its fields by mode; the programmers found
function installedPart(tc) {
  if (api.standalone) {
    return { rows: [h('div', { class: 'hint' }, 'The browser edition runs the Silinx toolchain alone: AMD Vivado and Intel Quartus Prime run in the Silinx application (npm start; File > Export Project (.zip)… moves a project there).')] };
  }
  const cfg = JSON.parse(JSON.stringify(tc.config));
  const mode = select(ISE_OPTS, ISE_OPTS.some(o => o[0] === cfg.mode) ? cfg.mode : 'docker');
  const inputs = {
    'local.settings': h('input', { type: 'text', value: cfg.local.settings || '', placeholder: 'auto-detect (…/14.7/ISE_DS/settings64.sh)' }),
    'docker.image': h('input', { type: 'text', value: cfg.docker.image || '', placeholder: 'e.g. my-ise:14.7' }),
    'docker.settings': h('input', { type: 'text', value: cfg.docker.settings || '' }),
    'ssh.host': h('input', { type: 'text', value: cfg.ssh.host || '' }),
    'ssh.user': h('input', { type: 'text', value: cfg.ssh.user || '' }),
    'ssh.port': h('input', { type: 'text', value: String(cfg.ssh.port || 22) }),
    'ssh.remoteDir': h('input', { type: 'text', value: cfg.ssh.remoteDir || '' }),
    'ssh.settings': h('input', { type: 'text', value: cfg.ssh.settings || '' }),
    'ssh.image': h('input', { type: 'text', value: cfg.ssh.image || '', placeholder: 'none: ISE installed on the host' }),
  };
  const groups = { local: ['local.settings'], docker: ['docker.image', 'docker.settings'], ssh: ['ssh.host', 'ssh.user', 'ssh.port', 'ssh.remoteDir', 'ssh.image', 'ssh.settings'] };
  const labels = {
    'local.settings': 'ISE settings64.sh:', 'docker.image': 'Docker image:', 'docker.settings': 'settings64.sh in image:',
    'ssh.host': 'Host:', 'ssh.user': 'User:', 'ssh.port': 'Port:', 'ssh.remoteDir': 'Remote build dir:', 'ssh.image': 'Docker image on the remote host:', 'ssh.settings': 'Remote settings64.sh:',
  };
  const modeBox = h('div', { class: 'form-grid', style: { margin: '6px 0 10px' } });
  const renderMode = () => { modeBox.replaceChildren(...groups[mode.value].flatMap(k => [h('label', {}, labels[k]), inputs[k]])); };
  mode.addEventListener('change', renderMode);
  renderMode();
  const st = tc.iseRun || tc.ise;
  const progRows = Object.entries(tc.programmers).map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', { html: v.found ? icons.ok : icons.err }), h('td', v.found ? { 'data-no-i18n': '' } : {}, v.found ? `${v.path}${v.version ? ` (${v.version})` : ''}` : 'not found')));
  const rows = [
    // (Xilinx ISE is no toolchain since #6940: what it still does here, said first)
    h('div', { class: 'hint tc-ise-use', style: { marginBottom: '6px' } }, 'Silinx no longer synthesizes with Xilinx ISE (XST). ISE builds the description of a Spartan-3E or Spartan-6 device that Silinx does not ship, and runs iMPACT.'),
    msg(st.available, `Xilinx ISE 14.7: ${st.available ? 'available' : 'not available'}`, h('div', { class: 'tc-reason' }, st.reason), h('div', { class: 'tc-help', style: { color: 'var(--grey-3)', marginTop: '4px' } }, st.help || ''),
      st.available ? null : h('div', { style: { marginTop: '8px' } }, h('b', {}, 'Easiest setup on any OS:'), ' ', 'build the private Docker image with the Silinx kit (docker/ise/README.md):', ' ',
        h('code', {}, 'docker/ise/build-ise-image.sh --installer <Xilinx_ISE_DS_Lin_14.7_1015_1.tar> --license <Xilinx.lic>'), ' ', '(Windows: build-ise-image.ps1). It configures Silinx automatically.')),
    h('div', { class: 'form-grid' }, h('label', {}, 'Xilinx ISE runs:'), mode),
    modeBox,
    heading('Device programmers'),
    h('table', { class: 'grid' }, h('tr', {}, h('th', {}, 'Tool'), h('th', {}, ''), h('th', {}, 'Location')), ...progRows),
  ];
  const save = async () => {
    // (how ISE runs alone: the projects with no toolchain of their own keep theirs, legacy, #6800)
    const out = { mode: mode.value, local: {}, docker: {}, ssh: {}, legacy: { toolchain: cfg.legacy?.toolchain || 'silinx' } };
    for (const [k, el] of Object.entries(inputs)) {
      const [g, f] = k.split('.');
      out[g][f] = f === 'port' ? (+el.value || 22) : el.value.trim();
    }
    S.toolchain = await api.saveToolchain(out);
    const r = S.toolchain.iseRun || S.toolchain.ise;
    appLog(`Toolchain settings saved (${r.mode}: ${r.reason}).`, r.available ? 'ok' : 'warn');
  };
  return { rows, save };
}

export async function toolchainDialog() {
  // the dialog at once, filled in when the detection answers (it runs the programmers for their versions:
  // seconds on a slow machine, and the dialog opened after it came over whatever was done meanwhile, the
  // menu bar's next menu: #495); Save once it is filled in
  const body = h('div', { class: 'tc-detecting' }, h('p', {}, 'Detecting the toolchain (Xilinx ISE, the device programmers)…'));
  const save = { label: 'Save', primary: true, value: true, disabled: true };
  const answer = dialog({ title: 'Toolchain Settings', width: 640, body, buttons: [save, { label: 'Cancel', value: null }] });
  let tc;
  try {
    tc = await api.toolchain(S.project?.name || null);
    // (the device's status: the browser edition's toolchain answer carries none, its device's Implement asks openStatus,
    // the one asked here, #8557; with none, "not available" for a supported device)
    if (S.project?.device?.part && !tc.open) tc = { ...tc, open: await api.openStatus(S.project.name).catch(() => null) };
    if (!S.devices) S.devices = await api.devices();
  } catch (e) {
    body.replaceChildren(h('div', { class: 'msg msg-error' }, h('div', { class: 'msg-icon' }, '✖'), h('div', { class: 'msg-text' }, e.message)));
    body.classList.remove('tc-detecting');
    return answer;
  }
  const project = projectPart(tc), installed = installedPart(tc);
  body.replaceChildren(
    ...project.rows.filter(Boolean),   // (the browser edition's no programmer row: never a "null", #8557)
    heading('Installed tools (this computer)'),
    ...installed.rows,
    heading('Supported devices'),
    ...supportedRows(),
    h('div', { style: { color: 'var(--grey-5)', marginTop: '8px' } }, `Settings file: ${tc.configPath}`));
  body.classList.remove('tc-detecting');
  save.el.disabled = false;
  if (!await answer) return;
  try {
    if (!api.standalone) await installed.save();
    await project.save?.();
    app.renderProcesses();
  } catch (e) { commandError('Toolchain Settings', e.message); }
}
