// Configure Target Device of an open family's project (#2298): no JTAG chain and no PROM, as iMPACT's; the board programmed
// with the file its flow makes, by the target of its tool's descriptor (web/js/tool-descriptors.js program): an iCE40's .bin
// written into the board's SPI flash, which the FPGA then loads (and at every power-up); an ECP5's .bit, a Gowin's .fs loaded
// into the FPGA's SRAM (until the board is powered off). By openFPGALoader in the local server; through the board's USB
// over WebUSB in the browser edition, where the board's tool says so (webusb: core/usb-program.js).
import { api, followJob } from './api.js';
import { jobLog } from './job-log.js';
import { h, toast, confirmDlg } from './ui.js';
import { S, app } from './app.js';
import { commandError, logError } from './console.js';
import { showCommandLines } from './messages.js';
import { countEvent } from './analytics.js';
import { runImpl } from './implement.js';
import { projectTool } from './processes.js';
import { deviceFamily, familyName } from '/packages/silinx-fpga/src/parts.js';
import { familyProfile } from '/core/family-profile.js';
import { refusedProject, isTrusted } from '/core/trust.js';
import { noWebUsb } from '/core/webusb-support.js';
import { builtTop, flowTop } from '/core/project-devices.js';

export function mountOpenProgram(page, line = null) {
  const pj = S.project;
  const board = S.devices?.boards.find(b => b.id === pj?.board) || null;
  const prog = projectTool().program, flash = prog.target === 'spi-flash';
  const ext = prog.file.replace('{top}', ''), file = flowTop(pj) ? `build/${prog.file.replace('{top}', builtTop(pj))}` : '';
  const info = h('div', { class: 'imp-file', style: { color: 'var(--grey-2)', margin: '6px 0' } });
  const tool = board?.programmer?.tools?.openFPGALoader, usb = tool?.usb || 'USB';
  // (the browser edition programs only the boards whose USB it drives)
  const none = api.standalone && !tool?.webusb;
  let busy = false;

  const loadInfo = async () => {
    if (!pj?.top) { info.textContent = 'No top module: set one in the Design pane first.'; return null; }
    const b = await api.bitinfo(pj.name).catch(() => null);
    info.textContent = b?.available ? `Configuration file: ${file} (${b.size} bytes)` : `No ${ext} yet — run "Generate Programming File" first.`;
    return b;
  };

  const program = async () => {
    if (busy) { logError('Another operation is running'); return null; }
    if (none) { app.log('WARNING: This board is not programmed from the browser yet: the local server programs it (silinx serve), with openFPGALoader.', 'warn'); return null; }
    // (the browser edition: the board's USB asked for now, before any await: Chrome shows its chooser only right after the click, #4593)
    if (isTrusted(pj)) api.usbPick?.({ board: board?.id, device: pj?.device || null, file });
    // (no file: the design implemented first, as iMPACT's Program FPGA, #1024)
    // (the browser edition with no WebUSB: not implemented first, the reason said at once, #4592)
    if (!(api.standalone && noWebUsb()) && !(await loadInfo())?.available) {
      if (!pj?.top || !await confirmDlg(prog.title, `There is no ${file} yet. Implement the design and generate it now?`)) return null;
      if (!await runImpl(pj.top, ['synth', 'translate', 'par', 'bitgen'])) return null;
      await loadInfo();
    }
    // (the flash, non-volatile: asked first; the SRAM, as iMPACT's Program FPGA, not)
    if (flash && !(api.standalone && noWebUsb()) && !await confirmDlg(prog.title, `Write ${file} into the board's SPI flash? The FPGA then loads it, and again at every power-up.`)) return null;
    busy = true;
    // (its lines Implementation's, the board's, said here, not read from their phrasing, #4749)
    const own = { src: 'impl' };
    // (shown whatever the console's filter, a command the viewer ran, #2262: Design's filter otherwise, #8388)
    showCommandLines('impl');
    app.log(flash ? '\nProgramming the SPI flash...' : '\nProgramming the FPGA (SRAM)...', 'hdr', own);
    try {
      const { job } = await api.program({ project: pj.name, board: board?.id, bitfile: file });
      // (the job's error left to the "… failed:" line below, said once, #4597)
      const jl = jobLog((l, o) => app.logLine(l, { ...o, ...own }));
      let r;
      try { r = await followJob(job, jl.line); } finally { jl.end(r); }
      const done = flash ? 'Flash programmed: the FPGA loads the design.' : 'FPGA programmed: the design runs until the board is powered off.';
      if (r.status === 'ok') { app.log(done, 'ok', own); toast(done, 'ok'); countEvent('program'); }
      else logError(`${flash ? 'Programming the SPI flash' : 'Programming the FPGA'} failed: ${r.error || 'see log'}`);
      return r;
    } catch (e) {
      // (an untrusted project's refusal, the server's: in the console, with its Trust Project button, #4583)
      if (refusedProject(e.message)) logError(`${flash ? 'Programming the SPI flash' : 'Programming the FPGA'} failed: ${e.message}`);
      else commandError(prog.title, e.message);
      return null;
    }
    finally { busy = false; }
  };

  // (a Gowin board by its part: the family's name, GW1N, is not the Tang Nano 20K's GW2AR nor the Tang Primer 25K's GW5A, #7188)
  const family = deviceFamily(pj?.device);
  const { programTitle } = familyProfile(family);
  const fam = programTitle && pj?.device?.part ? programTitle(pj.device.part) : familyName(family);
  // (no title: the family and the target in its document's status line, with the board, #8954)
  line?.set([{ text: fam, noI18n: true }, flash ? 'SPI flash' : { text: 'SRAM', noI18n: true }, board && { text: board.name, noI18n: true }].filter(Boolean));
  page.append(
    h('div', { class: 'form-grid imp-settings', style: { maxWidth: '760px' } },
      h('label', {}, 'Board:'), h('span', {}, board?.name || '(no board)'),
      // (a programmer that is not on the board: the STEP-MXO2's module on its JTAG header, #6200)
      h('label', {}, 'Programmer:'), h('span', {}, none ? 'not from the browser yet: the local server\'s openFPGALoader (silinx serve)'
        : tool?.onboard === false ? (api.standalone ? `its programmer (${usb}), from the browser (WebUSB)` : `openFPGALoader, through its programmer (${usb})`)
          : api.standalone ? `the board's USB (${usb}), from the browser (WebUSB)` : `openFPGALoader, through the board's USB (${usb})`),
      h('label', {}, `Configuration file (${ext}):`), h('span', {}, file || '(no top module)')),
    info,
    h('div', { style: { display: 'flex', gap: '8px' } },
      h('button', { class: 'btn primary open-program', onclick: program, disabled: none }, prog.title),
      h('span', { style: { color: 'var(--grey-4)', alignSelf: 'center' } }, flash ? `Writes the ${ext} into the board's SPI flash: the FPGA loads it, and again at every power-up.`
        : `Loads the ${ext} into the FPGA's SRAM: the design runs until the board is powered off.`)),
    h('div', { class: 'note-box' }, tool?.note || 'No board selected: choose one in Design Properties.', ...(tool?.verified === false ? ['\n', 'Not yet tested on a real board.'] : [])));
  loadInfo();
  return { onActivate: loadInfo, program };
}
