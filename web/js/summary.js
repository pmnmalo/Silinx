// Design Summary page (ISE "Design Summary/Reports").
import { api } from './api.js';
import { PRODUCT, VERSION_LABEL } from '/core/version.js';
import { bitstreamExtOf, deviceFamily, deviceLabel } from '/packages/silinx-fpga/src/parts.js';
import { designUtilization } from '/core/summary-utilization.js';
import { familyProfile } from '/core/family-profile.js';
import { builtTop, psAlone, psAloneName, psTopName } from '/core/project-devices.js';
import { toolOf } from './tool-descriptors.js';
import { h } from './ui.js';
import { S, app } from './app.js';
import { filesState } from './state-files.js';
import { procState } from './state-proc.js';
import { shownSystem } from './design-bench.js';
import { nodeProject } from '/core/bench-fpga-project.js';
import { nodeConstraintsPath } from '/core/bench-constraints.js';
import { bitMadeTime } from '/core/bit-time.js';
import { statusLine } from './status-line.js';

// a System's FPGA node as its build sees it (#5632): an FPGA project, its top the node's module, its board and device the
// node's (core/bench-fpga-project.js nodeProject); null when the System shown has no such node
function nodeView(id) {
  const s = shownSystem(), n = s?.system?.nodes.find(x => x.id === id && x.kind === 'fpga');
  return n ? { ...nodeProject(S.project, n, nodeConstraintsPath(n, filesState.fileTree || [])), system: s.file, alone: psAlone(n), ps: n.ps, psMap: n.psMap, psFn: n.psFn, psEmio: n.psEmio } : null;   // (the top it is built from, #9245)
}

/** The Design Summary in `el`: the project's, or a System's FPGA node's (`of()`, its id now: its build folder's
 *  reports, #5632). */
export function mountSummary(el, { of = () => null } = {}) {
  // (a document as the others, #8954: no title, its name the tab's; its status line last, the implementation's state and
  // the target device)
  const page = h('div', { class: 'page' }), line = statusLine();
  el.append(h('div', { class: 'page-doc' }, page, line.el));
  // each refresh numbered: only the latest draws, one answered after it (asked earlier: older reports) dropped, its caller
  // then waiting for the latest's drawing (#4287: the summary drawn with no reports over the run's just drawn)
  let asked = 0, latest = null;
  const refresh = () => (latest = draw(++asked));
  const draw = async (n) => {
    const node = of(), pj = node ? nodeView(node) : S.project;
    if (!pj) return;
    const built = pj.alone ? psTopName(psAloneName(pj)) : builtTop(pj);   // (a Zynq with no module of its own, #9657)
    let rep = null;
    try { rep = await api.reports(S.project.name, node); } catch { /* none */ }
    const base = node ? `build/nodes/${node}/build/` : 'build/';
    if (n !== asked) return latest;
    const part = S.devices?.parts.find(p => p.part === pj.device.part);
    const errs = procState.diags.filter(d => d.severity === 'error').length, warns = procState.diags.length - errs;
    page.replaceChildren();
    const row = (a, b, c, d) => h('tr', {}, h('th', {}, a), h('td', {}, b ?? ''), h('th', {}, c ?? ''), h('td', {}, d ?? ''));
    const sum = rep?.summary || {};
    const implState = sum.bitstream ? 'Programming File Generated' : sum.routed ? 'Placed and Routed' : sum.mapped ? 'Mapped' : sum.synthesized ? 'Synthesized' : 'New';
    const board = S.devices?.boards.find(b => b.id === pj.board);
    line.set([implState, { text: deviceLabel(pj.device), noI18n: true }]);
    // made by the Silinx toolchain (no ISE): its reports are in build/open/
    const open = rep?.source === 'open';
    // made by AMD Vivado (a 7-series device, #1649): its reports are build/<top>_*.rpt
    const vivado = rep?.source === 'vivado', quartus = rep?.source === 'quartus';   // (Intel Quartus Prime: an Intel device, #5378)
    // (the flow of its reports; with none yet its tool's: Xilinx ISE's only for an old build's reports, XST no more, #6940)
    const toolId = rep?.source ? '' : app.projectTool?.()?.id || '';
    const flowName = open ? 'Silinx toolchain, no ISE' : vivado || toolId === 'vivado' ? 'AMD Vivado 2025.2 flow'
      : quartus || /^quartus/.test(toolId) ? 'Intel Quartus Prime flow' : rep?.source ? 'Xilinx ISE 14.7 flow' : 'Silinx toolchain, no ISE';
    // (its caption the Tasks interface's only, where the tables are cards side by side: their tops in line, #1409)
    page.append(h('table', { class: 'summary-table' }, h('caption', { class: 'summary-status' }, 'Project Status'),
      row(node ? 'Bench File:' : 'Project File:', node ? `${S.project.name}/${pj.system}` : `${pj.name}/silinx.json`, 'Parser Errors:', h('span', { class: errs ? 'status-bad' : 'status-good' }, errs ? `${errs} Errors` : 'No Errors')),
      row('Module Name:', pj.top || built || '(not set)', 'Implementation State:', implState),
      row('Target Device:', deviceLabel(pj.device), 'Warnings:', warns ? `${warns} Warnings` : 'No Warnings'),
      row('Board:', board ? board.name : 'None Specified', 'Test Benches:', String((pj.files || []).filter(f => f.role === 'sim').length)),
      row('Product Version:', `${PRODUCT} ${VERSION_LABEL} (${flowName})`, 'Constraints:', pj.constraints || '(none)'),
      row('Design Goal:', `Balanced (${pj.impl?.optMode || 'Speed'})`, 'Sources:', `${pj.files.length} HDL files`),
    ));
    // utilization: every resource of the part used of available, the family's own rows (core/summary-utilization.js, #790, #795, #4512)
    const util = designUtilization(rep, part, pj.device.package);
    const tbl = h('table', { class: 'summary-table' }, h('caption', {}, util.caption),
      h('tr', {}, h('th', {}, 'Logic Utilization'), h('th', {}, 'Used'), h('th', {}, 'Available'), h('th', {}, 'Utilization'), h('th', {}, '')));
    for (const { name: k, used, total: avail, percent: p } of util.rows) {
      tbl.append(h('tr', {}, h('td', {}, k), h('td', { class: 'num' }, used), h('td', { class: 'num' }, avail ?? ''), h('td', { class: p > 100 ? 'num status-bad' : 'num' }, p === null ? '' : `${p}%`),
        h('td', {}, p === null ? '' : h('span', { class: 'util-bar' }, h('div', { style: { width: `${Math.min(100, p)}%` } })))));
    }
    page.append(tbl);
    // the logic analyzer inserted at Implement (#3176): its probes, samples, trigger, block RAMs and link
    const cap = open && rep?.capture;
    if (cap) {
      const words = { rise: 'rises', fall: 'falls', change: 'changes' };
      const cond = c => (words[c.op] ? [h('code', {}, c.path), ' ', h('span', {}, words[c.op])] : [h('code', {}, c.path), ` ${c.op} ${c.value}`]);
      const trigger = cap.conditions.length ? cap.conditions.flatMap((c, i) => [...(i ? [' ', h('span', {}, cap.combine === 'or' ? 'or' : 'and'), ' '] : []), ...cond(c)]) : [h('span', {}, 'the first sample')];
      page.append(h('table', { class: 'summary-table summary-capture' }, h('caption', {}, 'Logic Analyzer'),
        h('tr', {}, h('th', {}, 'Probes'), h('td', {}, ...cap.probes.flatMap((p, i) => [...(i ? [', '] : []), h('code', {}, p.path), p.width > 1 ? ` [${p.width}]` : '']))),
        h('tr', {}, h('th', {}, 'Samples'), h('td', {}, `${cap.width} bits × ${cap.depth} samples on ${cap.clock}, ${cap.pre} before the trigger`)),
        h('tr', {}, h('th', {}, 'Trigger'), h('td', {}, ...trigger)),
        h('tr', {}, h('th', {}, 'Block RAMs'), h('td', {}, cap.blocks ? `${cap.blocks} block RAM(s), in the utilization above` : 'None: the samples are in distributed RAM')),
        h('tr', {}, h('th', {}, 'Link'), h('td', {}, cap.link))));
    }
    // timing
    const tm = rep?.timing;
    if (tm) {
      // (#2300: the iCE40's, the ECP5's and the Gowin's timing nextpnr's own analysis)
      const timingCaption = !open ? 'Timing (post Place & Route)' : tm.model ? 'Timing (post Place & Route, nextpnr\'s estimate: conservative against Vivado)'
        : tm.engine === 'nextpnr' ? 'Timing (post Place & Route, nextpnr\'s analysis)' : 'Timing (post Place & Route, Silinx toolchain estimate)';
      page.append(h('table', { class: 'summary-table' }, h('caption', {}, timingCaption),
        h('tr', {}, h('th', {}, 'Timing Constraints'), h('td', { class: tm.met === false ? 'status-bad' : tm.met == null || tm.untimed || tm.untimedBlocks || tm.unmeasured?.constraints ? '' : 'status-good' }, tm.met == null ? (tm.untimedBlocks && !tm.minPeriodNs ? 'No path timed' : 'No clock constraint') : tm.met === false ? (open ? `Not met (${tm.timingErrors} constraints)` : vivado ? `Not met (${tm.timingErrors} failing endpoints)` : `Not met (${tm.timingErrors} errors, score ${tm.score})`) : tm.untimed || tm.untimedBlocks ? 'Met on the paths timed' : tm.unmeasured?.constraints ? 'Met, with pads whose delay was not measured' : 'All constraints met')),
        // (#9903: the pairs of clocks with paths between them no check timed)
        tm.untimed ? h('tr', {}, h('th', {}, 'Paths not timed'), h('td', {}, ...tm.untimed.flatMap(([a, b], i) => [...(i ? [', '] : []), `${a} ↔ ${b}`]))) : null,
        // (#10898: the pads timed with LVCMOS25's delay, their I/O standard's never measured)
        ...(tm.unmeasured?.pads || []).map(p => h('tr', {}, h('th', {}, 'Pad delays not measured'), h('td', {}, `${p.standard}: ${p.pads.join(', ')}`))),
        // (#9916: the blocks nextpnr's 7-series timing does not time in full)
        ...(tm.untimedBlocks ? [[tm.untimedBlocks.shiftRegisters, n => `some of ${n} shift register(s) made of LUTs`], [tm.untimedBlocks.lutRams, n => `some of ${n} LUT RAM(s)`],
          [tm.untimedBlocks.blockRams, n => `some of ${n} RAMB36E1(s)`], [tm.untimedBlocks.dsps, n => `some of ${n} DSP48E1(s) with registers`], [tm.untimedBlocks.ioRegisters, n => `some of ${n} DDR register(s) or SERDES of the pins`]]
          .filter(([n]) => n).map(([n, text]) => h('tr', {}, h('th', {}, 'Paths not timed'), h('td', {}, text(n)))) : []),
        tm.minPeriodNs ? h('tr', {}, h('th', {}, 'Minimum period'), h('td', {}, `${tm.minPeriodNs} ns (maximum frequency ${tm.maxFreqMHz} MHz)`)) : null,
        ...(tm.constraints || []).map(c => h('tr', {}, h('th', {}, c.name), h('td', {}, `${c.constraint} — ${c.timingErrors ? `${c.timingErrors} errors` : 'met'}, ${c.minPeriodNs == null ? 'no path between flip-flops to time' : `${c.minPeriodNs} ns`}`))),
        // (a clock no constraint asks for: nextpnr's, its frequency alone)
        ...(tm.engine === 'nextpnr' ? tm.clocks || [] : []).filter(c => c.constraintMHz == null).map(c => h('tr', {}, h('th', {}, `clock ${c.clock}`), h('td', {}, `${c.maxFreqMHz} MHz (${c.minPeriodNs} ns) — no constraint`)))));
    }
    // Vivado's design rule check (report_drc): its rules found, or none
    const drc = vivado && rep?.drc;
    if (drc) {
      page.append(h('table', { class: 'summary-table' }, h('caption', {}, 'Design Rule Check'),
        ...(drc.rules.length ? drc.rules.map(r => h('tr', {}, h('th', {}, r.rule), h('td', { class: /error/i.test(r.severity) ? 'status-bad' : '' }, `${r.severity}: ${r.description} (${r.checks})`)))
          : [h('tr', {}, h('th', {}, 'DRC'), h('td', { class: 'status-good' }, 'No violations'))])));
    }
    const bh = rep?.bit?.header;
    // (a family of YoWASP's tools, the iCE40's and the ECP5's, #2302: their own reports, a bitstream with no Xilinx header)
    const own = familyProfile(deviceFamily(pj.device)).openFlow?.package ? toolOf(pj.device, true) : null;
    if (own && rep?.bit) {
      page.append(h('table', { class: 'summary-table' }, h('caption', {}, 'Programming File'),
        h('tr', {}, h('th', {}, 'Bitstream'), h('td', {}, `build/${built}${bitstreamExtOf(pj.device)} (${Math.round(rep.bit.size / 1024)} KB)`))));
    }
    if (bh) {
      page.append(h('table', { class: 'summary-table' }, h('caption', {}, 'Programming File'),
        h('tr', {}, h('th', {}, 'Bitstream'), h('td', {}, `build/${built}.bit (${Math.round(rep.bit.size / 1024)} KB)`)),
        h('tr', {}, h('th', {}, 'Part'), h('td', {}, bh.part || '')),
        // (the Silinx toolchain's fixed header date: when the file was made, #7538)
        h('tr', {}, h('th', {}, 'Generated'), h('td', {}, (({ date, time }) => `${date} ${time}`)(bitMadeTime(bh, rep.bit.mtime)))),
        // (the Tasks interface: the next task, Program, from here: #802; hidden in the others, web/css/tasks.css)
        h('tr', { class: 'task-program' }, h('td', { colspan: 2 }, h('button', { class: 'btn', type: 'button', onclick: () => app.openImpact() }, 'Program the board…')))));
    }
    // reports list
    page.append(h('table', { class: 'summary-table' }, h('caption', {}, 'Detailed Reports'),
      h('tr', {}, h('th', {}, 'Report Name'), h('th', {}, 'Status')),
      ...(vivado ? [['Synthesis Utilization Report', `${built}_synth_util.rpt`, rep?.synthesis], ['Utilization Report', `${built}_util.rpt`, rep?.map], ['Route Status Report', `${built}_route.rpt`, rep?.par],
        ['Timing Summary Report', `${built}_timing.rpt`, rep?.timing], ['DRC Report', `${built}_drc.rpt`, rep?.drc], ['Vivado Log', 'vivado.log', rep?.synthesis]]
        : own ? own.reports.map(r => [r.label, r.file.replace('{top}', built), r.step === 'synth' ? rep?.synthesis : rep?.files?.[r.id]])
        // (the 7-series' routed design is nextpnr's FASM, #3146)
        : open && /\.fasm$/.test(rep?.files?.routed || '') ? [['Synthesis Report (Yosys)', `open/${built}_stat.txt`, rep?.synthesis], ['Routed Design (FASM)', 'open/routed.fasm', rep?.files?.routed], ['Static Timing Report', 'open/timing.txt', rep?.timing]]
        : open ? [['Synthesis Report (Yosys)', `open/${built}_stat.txt`, rep?.synthesis], ['Placed Design (XDL)', 'open/placed.xdl', rep?.files?.placed], ['Routed Design (XDL)', 'open/routed.xdl', rep?.files?.routed], ['Static Timing Report', 'open/timing.txt', rep?.timing]]
        : [['Synthesis Report', `${built}.syr`, rep?.synthesis], ['Map Report', `${built}_map.mrp`, rep?.map], ['Place and Route Report', `${built}.par`, rep?.par], ['Post-PAR Static Timing Report', `${built}.twr`, rep?.timing], ['Bitgen Report', `${built}.bgn`, rep?.bit]])
        .map(([n, f, r]) => h('tr', {}, h('td', {}, n), h('td', {}, r ? h('a', { onclick: () => app.openFile(`${base}${f}`) }, 'Current') : '')))));
    // quick links (ISE sidebar style): the processes the Implementation tab's (#8388, #8954)
    page.append(h('div', { style: { color: 'var(--grey-3)', marginTop: '8px' } },
      // (a 7-series device: AMD Vivado's, #1649)
      vivado || (/^xc7/i.test(pj.device?.part || '') && !open && !app.openMode?.()) ? 'Tip: double-click a process of the Implementation tab to run it. Simulation runs entirely inside Silinx; synthesis and implementation of the 7-series use AMD Vivado 2025.2 (Toolchain Settings (the gear in the toolbar)).'
      // (the browser edition's: no Toolchain Settings there, the Silinx toolchain its only one, #8556)
      : api.standalone ? 'Tip: double-click a process of the Implementation tab to run it. Simulation and the Silinx toolchain\'s synthesis and implementation run entirely in this browser.'
      : app.openMode?.() ? 'Tip: double-click a process of the Implementation tab to run it. Simulation runs entirely inside Silinx; synthesis and implementation use the Silinx toolchain (no ISE): Toolchain Settings (the gear in the toolbar).'
        // (the others, Xilinx ISE's until #6940: an Intel device's on the local server, Quartus's, #5378)
        : 'Tip: double-click a process of the Implementation tab to run it. Simulation runs entirely inside Silinx; synthesis and implementation of the Intel FPGAs use Intel Quartus Prime Lite (Toolchain Settings (the gear in the toolbar)).'));
  };
  return { refresh, onActivate: refresh };
}
