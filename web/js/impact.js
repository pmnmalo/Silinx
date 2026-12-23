// iMPACT-like device configuration: JTAG chain view, scan, program the FPGA (SRAM, volatile)
// or the board's Platform Flash PROM (non-volatile: the design loads at power-up), or its SPI flash behind the FPGA
// (openFPGALoader's SPI-over-JTAG bridge: the EDGE Spartan 6's, #7480).
import { api, followJob } from './api.js';
import { jobLog } from './job-log.js';
import { h, toast, confirmDlg, dialog } from './ui.js';
import { S, app } from './app.js';
import { commandError, logError } from './console.js';
import { showCommandLines } from './messages.js';
import { countEvent } from './analytics.js';
import { runImpl } from './implement.js';
import { programFileState, implementFirstText } from './impact-file.js';
import { pinsReady } from './pins-check.js';
import { loadUcfText } from './processes.js';
import { mountOpenProgram } from './program-open.js';
import { openOnlyDevice, quartusDevice } from '/packages/silinx-fpga/src/parts.js';
import { vendorFlashText } from '/core/vendor-flash.js';
import { refusedProject, isTrusted } from '/core/trust.js';
import { noWebUsb } from '/core/webusb-support.js';
import { builtTop, flowTop } from '/core/project-devices.js';
import { browserProgramNote } from '/core/usb-program-note.js';
import { downloadUrl } from './download.js';
import { procState } from './state-proc.js';
import { statusLine } from './status-line.js';

// (#4683: a Zynq-7000's ARM DAP, the processing system's debug port, kept in BYPASS)
const roleOf = name => (/^arm_dap/i.test(name) ? 'dap' : /^xcf/i.test(name) ? 'prom' : /^(xc)?(3s|6s|4v|5v|6v|7[akvz])/i.test(name) ? 'fpga' : /^(xc)?(2c|95)/i.test(name) ? 'cpld' : 'other');

// (a board's SPI flash behind its FPGA, written by openFPGALoader on the local server, #7480: shown after the chain's
// devices, not a JTAG device of its own; not the browser edition's)
const spiFlashOf = b => (!api.standalone && b?.programmer?.tools?.openFPGALoader?.spiFlash ? (b.flash?.part || 'SPI flash') : null);
const chainOf = (b, pj) => {
  const spi = spiFlashOf(b);
  return [...(b?.jtagChain || [{ name: pj?.device.part || 'xc3s250e', role: 'fpga' }]), ...(spi ? [{ name: spi, role: 'spi' }] : [])];
};

export function mountImpact(el) {
  // (a document as the others, #8954: no title, its name the tab's; its status line last: the device selected in the chain
  // (an open family's: its target), the board)
  const page = h('div', { class: 'page' }), line = statusLine();
  el.append(h('div', { class: 'page-doc' }, page, line.el));
  // (an open family's: no JTAG chain, the iCE40's .bin into the board's SPI flash, the ECP5's .bit and the Gowin's .fs into
  // the FPGA's SRAM, #2298; an Intel FPGA's Quartus .rbf or .svf through its USB-Blaster, #5379)
  if (openOnlyDevice(S.project?.device) || quartusDevice(S.project?.device)) return mountOpenProgram(page, line);
  const pj = S.project;
  const db = S.devices;
  let board = db?.boards.find(b => b.id === pj?.board) || null;
  let chain = chainOf(board, pj);
  let selPos = Math.max(0, chain.findIndex(d => d.role === 'fpga'));
  let busy = false;
  const sel = () => chain[selPos] || chain[0];

  const boardSel = h('select', {}, h('option', { value: '' }, '(no board / generic JTAG)'), ...(db?.boards || []).map(b => h('option', { value: b.id, selected: b.id === board?.id }, b.name)));
  const toolSel = h('select', {}, ...['', 'impact', 'djtgcfg', 'adepttool', 'xc3sprog', 'openFPGALoader'].map(t => h('option', { value: t }, t || 'Board default / auto')));
  const cable = h('input', { type: 'text', placeholder: 'board default', style: { width: '160px' } });
  const fpgaFile = flowTop(pj) ? `build/${builtTop(pj)}.bit` : '';
  const promFile = flowTop(pj) ? `build/${builtTop(pj)}_prom.bit` : '';
  const bitfile = h('input', { type: 'text', style: { width: '360px' }, value: fpgaFile });
  const chainHost = h('div', { class: 'impact-chain' });
  const info = h('div', { class: 'imp-file', style: { color: 'var(--grey-2)', margin: '6px 0' } });
  const verify = h('input', { type: 'checkbox', checked: true });
  const reload = h('input', { type: 'checkbox' });
  const promBox = h('div', { class: 'prom-box' });
  const spiVerify = h('input', { type: 'checkbox', checked: true });
  const spiBox = h('div', { class: 'spi-box' });
  const fpgaBox = h('div', { class: 'imp-fpga' });
  const help = h('div', { class: 'note-box' });
  // the browser edition: a .bit from the disk (its bytes go to the board over WebUSB)
  let bitData = null;
  const bitPick = h('input', { type: 'file', accept: '.bit', hidden: true });
  bitPick.addEventListener('change', async () => {
    const f = bitPick.files[0];
    if (!f) return;
    bitData = new Uint8Array(await f.arrayBuffer());
    bitfile.value = f.name;
    renderChain(); loadBitInfo();
  });
  const bitRow = api.standalone
    ? h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, bitfile, h('button', { class: 'btn', onclick: () => bitPick.click() }, 'Choose .bit…'), bitPick)
    : bitfile;

  const renderChain = () => {
    chainHost.replaceChildren();
    chain.forEach((d, i) => {
      if (i) chainHost.append(h('div', { class: 'impact-link' }));
      const file = d.role === 'fpga' ? fpgaFile : d.role === 'prom' || d.role === 'spi' ? promFile : '';
      const dev = h('div', { class: `impact-dev${i === selPos ? ' sel' : ''}`, title: d.role === 'prom' ? 'Platform Flash PROM: holds the design across power cycles' : d.role === 'spi' ? 'SPI flash behind the FPGA: holds the design across power cycles' : d.role === 'fpga' ? 'FPGA (configuration is lost at power-off)' : '' },
        h('div', { class: 'chipbox' }, d.name.toUpperCase()),
        h('div', {}, file && i === selPos ? h('b', {}, bitfile.value.split('/').pop() || '(no file)') : file ? h('span', {}, file.split('/').pop()) : h('span', { class: 'bypass' }, 'bypass')),
        h('div', { style: { color: 'var(--grey-6)', fontSize: '11px' } }, d.role === 'spi' ? 'SPI flash · behind the FPGA' : `${d.role === 'prom' ? 'PROM' : d.role === 'fpga' ? 'FPGA' : d.role === 'dap' ? 'ARM DAP' : d.role} · position ${i + 1}`));
      dev.addEventListener('click', () => selectDevice(i));
      chainHost.append(dev);
    });
  };

  const selectDevice = i => {
    selPos = i;
    const d = sel();
    bitData = null;   // (a .bit chosen for the other device)
    bitfile.value = d.role === 'prom' || d.role === 'spi' ? promFile : fpgaFile;
    promBox.hidden = d.role !== 'prom';
    spiBox.hidden = d.role !== 'spi';
    fpgaBox.hidden = d.role === 'prom' || d.role === 'spi';
    line.set([{ text: d.name.toUpperCase(), noI18n: true }, board && { text: board.name, noI18n: true }].filter(Boolean));
    renderChain(); loadBitInfo();
  };

  boardSel.addEventListener('change', () => {
    board = db.boards.find(b => b.id === boardSel.value) || null;
    chain = chainOf(board, pj);
    selectDevice(Math.max(0, chain.findIndex(d => d.role === 'fpga')));
    renderHelp();
  });
  bitfile.addEventListener('change', () => { bitData = null; renderChain(); loadBitInfo(); });

  const renderHelp = () => {
    const p = board?.programmer;
    if (api.standalone) {
      // (by the board's USB as the browser drives it, a line each: translated each, #8519)
      help.replaceChildren(...browserProgramNote(board).map((line) => h('div', {}, line)));
      return;
    }
    // (a board whose maker's tool writes its flash over its USB: that first, the way it is programmed, #3711)
    const flash = vendorFlashText(board, builtTop(pj));
    help.textContent = board
      ? `${flash ? `${flash}\n` : ''}Board default programmer: ${p?.preferred} (falls back to an installed tool that uses the on-board USB).\n${Object.entries(p?.tools || {}).map(([k, v]) => `• ${k}: ${v.cable ? `cable ${v.cable}` : 'on-board USB'}${v.note ? ` — ${v.note}` : ''}${v.verified === false ? ' (unverified)' : ''}`).join('\n')}`
      : 'No board selected: choose the programming tool and cable explicitly.';
  };

  // Run a server job and stream its log to the console.
  const runJob = async (title, start, okMsg) => {
    if (busy) { logError('Another operation is running'); return null; }
    busy = true;
    // (its lines Implementation's, the board's, said here, not read from their phrasing, #4749)
    const own = { src: 'impl' };
    // (shown whatever the console's filter, a command the viewer ran, #2262: iMPACT is Design's since #8388, its filter Design's)
    showCommandLines('impl');
    app.log(`\n${title}...`, 'hdr', own);
    try {
      const { job } = await start();
      // (the job's error left to the "… failed:" line below, said once, #4597)
      const jl = jobLog((l, o) => app.logLine(l, { ...o, ...own }));
      let r;
      try { r = await followJob(job, jl.line); } finally { jl.end(r); }
      if (r.status === 'ok') { app.log(okMsg, 'ok', own); toast(okMsg, 'ok'); }
      else logError(`${title} failed: ${r.error || 'see log'}`);
      return r;
    } catch (e) {
      // (an untrusted project's refusal, the server's: in the console, with its Trust Project button, #4583)
      if (refusedProject(e.message)) logError(`${title} failed: ${e.message}`); else commandError('iMPACT', e.message);
      return null;
    }
    finally { busy = false; }
  };

  // (the browser edition: the board's USB asked for at the click itself, before any await: Chrome shows its chooser only
  // then, #4593; an untrusted project's refusal, or another operation running, asks for nothing)
  const pickUsb = (op, file = '') => { if (!busy && isTrusted(pj)) api.usbPick?.({ board: board?.id, device: pj?.device || null, file, op }); };

  const scan = async () => {
    pickUsb('scan');
    const r = await runJob('Scanning JTAG chain', () => api.scan({ tool: toolSel.value || undefined, cable: cable.value.trim() || undefined, board: board?.id }), 'Scan finished.');
    if (r?.status === 'ok' && r.result?.devices?.length) {
      chain = r.result.devices.map(d => ({ name: d.name || d.idcode, role: roleOf(d.name || '') }));
      selectDevice(Math.max(0, chain.findIndex(d => d.role === 'fpga')));
    }
  };

  // (the browser edition in a browser with no WebUSB, #4592: nothing asked first, its reason said at once by Program)
  const cannotProgram = () => !!api.standalone && !!noWebUsb();
  // the project's programming file not built, or older than the sources: implement the design first, then program
  // it (#1024; as Generate and Simulate, #490); false when it is not built (No, or the implementation failed)
  const fileReady = async () => {
    if (cannotProgram() || bitData || !pj?.top || bitfile.value.trim() !== fpgaFile) return true;   // (a file of the student's choice)
    // (is the file there: a build in the browser's storage is gone after a reload, its processes' state is not, #1084)
    const there = await api.bitinfo(pj.name).then(b => b?.available, () => undefined);
    const st = programFileState(procState.status, there);
    if (st === 'running') { logError('The design is being implemented: program it when it ends'); return false; }
    const text = implementFirstText(st, pj.top, !!api.standalone);
    if (!text) return true;
    const go = await dialog({
      title: 'Program FPGA', width: 440, className: 'impact-implement-dlg',
      body: h('div', { class: 'msg msg-question' }, h('div', { class: 'msg-icon' }, '?'),
        h('div', { class: 'msg-text' }, ...text.map((l, i) => h('div', { style: i ? { marginTop: '8px' } : {} }, l)))),
      buttons: [{ label: 'Yes', value: true, primary: true }, { label: 'No', value: false }],
    });
    if (!go || !await runImpl(pj.top, ['synth', 'translate', 'map', 'par', 'bitgen'])) return false;
    loadBitInfo();
    return true;
  };
  // (the project's own design with no pins set: said first, I/O Pin Planning one click away, #1508)
  const pinsFirst = async () => cannotProgram() || bitData || !pj?.top || bitfile.value.trim() !== fpgaFile || pinsReady(await loadUcfText(), 'program', () => app.openPinPlanner(), pj.device);
  const programFpga = async () => pickUsb('program', bitfile.value.trim()) || (await pinsFirst()) && (await fileReady()) && runJob('Programming FPGA (SRAM)', () => api.program({
    project: pj?.name, tool: toolSel.value || undefined, cable: cable.value.trim() || undefined, board: board?.id, position: selPos + 1, bitfile: bitfile.value.trim(),
    ...(bitData ? { bitData } : {}),
  }), "'1': Programmed successfully.").then(r => { if (r?.status === 'ok') countEvent('program'); return r; });

  const prom = async op => {
    pickUsb('prom');
    const name = sel().name.toUpperCase();
    if (op === 'program' && !await confirmDlg('Program PROM', `Erase the ${name} and write ${bitfile.value.trim()}?\n\nThe design will then load automatically at power-up when the board's mode jumper is set to ROM (Basys2: JP3).\nTip: use "Back up PROM" first if it holds something you want to keep.`)) return;
    if (op === 'erase' && !await confirmDlg('Erase PROM', `Erase the whole ${name}? The board will no longer boot a design from flash.`)) return;
    const titles = { program: `Programming ${name}`, verify: `Verifying ${name}`, erase: `Erasing ${name}`, read: `Backing up ${name}`, reconfigure: 'Reloading the FPGA from the PROM' };
    const oks = { program: `'${selPos + 1}': ${name} programmed${verify.checked ? ' and verified' : ''}${reload.checked ? '; FPGA loaded from the PROM (DONE)' : ''}.`, verify: `${name} verified: contents match.`, erase: `${name} erased.`, read: api.standalone ? 'PROM backup downloaded.' : 'PROM backup saved in build/prom-backup/.', reconfigure: 'FPGA loaded from the PROM (DONE).' };
    const r = await runJob(titles[op], () => api.prom({ project: pj?.name, board: board?.id, op, bitfile: bitfile.value.trim(), verify: verify.checked, reconfigure: reload.checked,
      ...(bitData ? { bitData } : {}) }), oks[op]);
    if (r?.status === 'ok' && op === 'read' && r.download) {   // the browser edition: the backup downloaded
      downloadUrl(r.download.url, r.download.filename);
    } else if (r?.status === 'ok' && op === 'read') app.reloadProject(false);
  };

  let warned = null;
  const loadBitInfo = async () => {
    if (!pj) return;
    const f = bitfile.value.trim();
    if (f !== fpgaFile) { info.textContent = `Configuration file: ${f}${bitData ? ` (${bitData.length} bytes)` : ''}`; return; }
    try {
      const b = await api.bitinfo(pj.name);
      info.textContent = b.available ? `Bitstream: design ${b.designName || ''}, part ${b.part || ''}, built ${b.date || ''} ${b.time || ''}` : 'No bitstream yet — run "Generate Programming File" first (or enter the path of an existing .bit file).';
      // (the part mismatch a warning in the console, once a bitstream, never in the page, #8954)
      const said = b.available && b.warning ? `${b.part} ${b.date} ${b.time} ${b.warning}` : null;
      if (said && said !== warned) app.log(`WARNING: iMPACT: ${b.warning}.`, 'warn');
      warned = said;
    } catch { /* ignore */ }
  };

  // (the SPI flash behind the FPGA, openFPGALoader's: program, verified unless unticked, #7480)
  const programSpi = async () => {
    const name = sel().name.toUpperCase(), file = bitfile.value.trim();
    if (!await confirmDlg('Program Flash', `Write ${file} into the ${name} SPI flash?\n\nThe FPGA then loads the design from it at every power-up.`)) return;
    await runJob(`Programming the ${name} SPI flash`, () => api.prom({ project: pj?.name, board: board?.id, op: 'program', bitfile: file, verify: spiVerify.checked }),
      `${name} SPI flash programmed${spiVerify.checked ? ' and verified' : ''}.`);
  };
  spiBox.append(
    h('div', { style: { display: 'flex', gap: '16px', margin: '4px 0 8px' } }, h('label', { style: { margin: 0 } }, spiVerify, ' Verify after programming')),
    h('div', { style: { display: 'flex', gap: '8px' } }, h('button', { class: 'btn primary', onclick: programSpi }, 'Program Flash')),
    h('div', { style: { color: 'var(--grey-4)', marginTop: '6px' } },
      'The flash image is build/<top>_prom.bit (generated with StartUpClk:CCLK by "Generate Programming File"), written by openFPGALoader through the FPGA (its SPI-over-JTAG bridge) over the board\'s USB; the FPGA loads it at every power-up.'));

  fpgaBox.append(h('div', { style: { display: 'flex', gap: '8px' } },
    h('button', { class: 'btn primary', onclick: programFpga }, 'Program FPGA'),
    h('span', { style: { color: 'var(--grey-4)', alignSelf: 'center' } }, 'Loads the FPGA directly (volatile: lost at power-off). Select the PROM in the chain to store the design in flash.')));
  promBox.append(
    h('div', { style: { display: 'flex', gap: '16px', margin: '4px 0 8px' } },
      h('label', { style: { margin: 0 } }, verify, ' Verify after programming'),
      h('label', { style: { margin: 0 } }, reload, ' Reload the FPGA from the PROM afterwards (mode jumper on ROM)')),
    h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
      h('button', { class: 'btn primary', onclick: () => prom('program') }, 'Program PROM'),
      // (every operation shown, in every interface: #1025)
      h('button', { class: 'btn', onclick: () => prom('verify') }, 'Verify'),
      h('button', { class: 'btn', onclick: () => prom('erase') }, 'Erase'),
      h('button', { class: 'btn', onclick: () => prom('read') }, 'Back up PROM'),
      h('button', { class: 'btn', onclick: () => prom('reconfigure') }, 'Reload FPGA from PROM')),
    h('div', { style: { color: 'var(--grey-4)', marginTop: '6px' } },
      'The PROM image is build/<top>_prom.bit (generated with StartUpClk:CCLK by "Generate Programming File"). ',
      'To boot from flash at power-up, set the mode jumper to ROM (Basys2: JP3). ',
      api.standalone ? 'Programmed over the board\'s USB from the browser (WebUSB).' : 'Uses adepttool + scripts/xcf_prog.py over the on-board USB.'));

  page.append(
    h('div', { class: 'form-grid imp-settings', style: { maxWidth: '760px' } },
      h('label', {}, 'Board:'), boardSel,
      ...(api.standalone ? [h('label', {}, 'Programmer:'), h('span', {}, 'the board\'s USB (Digilent Adept), from the browser (WebUSB)')]
        : [h('label', {}, 'Programming tool:'), toolSel, h('label', {}, 'Cable:'), cable]),
      h('label', {}, 'Configuration file (.bit):'), bitRow),
    info, chainHost,
    h('div', { class: 'imp-scan', style: { margin: '6px 0' } }, h('button', { class: 'btn', onclick: scan }, 'Initialize Chain (Scan)')),
    fpgaBox, promBox, spiBox,
    help);
  renderHelp();
  selectDevice(selPos);
  return { onActivate: loadBitInfo, program: programFpga };   // (Program FPGA from Implement's bar too, #1398)
}
