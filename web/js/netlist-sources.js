// The netlists behind the simulation of a model and the Technology Schematic (out of viewers.js, #9683), loaded on their first
// use, not at the page's start-up: a step's simulation model with the dialog that offers to generate it, and the netlist of the
// Silinx toolchain's synthesis drawn as the Technology Schematic.
import { api } from './api.js';
import { h, dialog } from './ui.js';
import { compile, elaborate } from '/core/compile.js';
import { primitiveSources, loadPrimitives } from '/core/unisim-lazy.js';
import { S } from './app.js';
import { log, uiLog } from './console.js';
import { generateSimModel, readBuildFile, runImpl } from './implement.js';
import { EXTRA_STEPS, SIM_MODEL_NAMES, markId, setStatus } from './processes.js';
import { inView } from './design.js';
import { designState } from './state-design.js';
import { procState } from './state-proc.js';
import { openSchematic } from './viewers.js';
import { topSources } from './top-sources.js';

// ---- schematic
// Netlist written by netgen for `step` (postsynth / posttrans / postmap / postpar) with the
// Silinx primitive models, ready to compile. When it is not generated yet, the user is offered to
// generate it (the process of the Processes pane, with the steps before it) and the caller goes on
// with it (#490); null when it is not generated (cancelled, failed, or it cannot run here).
// `action`: what the caller does with it ('Simulate', 'Show'), `title` its dialog's title.
export async function netlistSources(step, { hier = false, action = 'Simulate', title = `${action} ${SIM_MODEL_NAMES[step]} Model` } = {}) {
  await loadPrimitives();   // (the primitives' libraries, loaded on first use, #7107)
  const name = SIM_MODEL_NAMES[step];
  const modelOf = async () => {
    const rep = await api.reports(S.project.name).catch(() => null);
    return rep?.simModels?.[step] && rep.top === S.project.top ? rep.simModels[step] : null;
  };
  let m = await modelOf();
  if (!m) {
    if (!await offerSimModel(step, action, title)) return null;
    m = await modelOf();
    if (!m) return null;
  }
  const stage = { postsynth: 'synth', posttrans: 'translate', postmap: 'map', postpar: 'par' }[step];
  if (procState.status[stage] === 'stale' || procState.status[step] === 'stale') uiLog(`WARNING: the ${name.toLowerCase()} model is older than the sources (run "${EXTRA_STEPS[step]}" again to update it).`, 'warn');
  let raw = await api.readFile(S.project.name, m.path);
  // the post-place & route model simulated with its timing (#122; ISE's, with netgen's SDF: #558): the delays and
  // setup checks of its SDF built in (core/sdf.js); the emulator runs it without
  if (m.sdf && action === 'Simulate') {
    try {
      const { parseSdf, annotateSdf } = await import('/core/sdf.js');
      const a = annotateSdf(raw, 'vhdl', parseSdf(await api.readFile(S.project.name, m.sdf)));
      raw = a.text;
      uiLog(`Timing: ${m.sdf} (${a.annotated} instances with their delays).`);
    } catch (e) { uiLog(`WARNING: the model is simulated without its timing (${m.sdf}: ${e.message}).`, 'warn'); }
  }
  const { scalarizeNetlist, regroupNetlist } = await import('/core/netlist-hier.js');
  // single-bit nets simulate several times faster than netgen's vector signals (same behaviour);
  // the technology schematic regroups the flat netlist by the design's own instances; a Verilog model (the iCE40's, ECP5's,
  // Gowin's: Yosys's netlists, #2299) as it is
  const verilog = /\.v$/i.test(m.path);
  let text = verilog ? raw : scalarizeNetlist(raw);
  if (hier && !verilog) {
    try {
      const design = elaborate(compile(designState.sources.filter(x => inView(x.role, false) && (x.lang === 'vhdl' || x.lang === 'verilog'))), S.project.top);
      text = regroupNetlist(raw, (design.top?.children || []).map(c => c.name)).text;
    } catch (e) { uiLog(`WARNING: technology schematic shown flat (${e.message})`, 'warn'); }
  }
  const net = { path: m.path, lang: verilog ? 'verilog' : 'vhdl', text, role: 'design', netlist: step };
  return [...primitiveSources([net]), net];
}
// The dialog of a model not generated yet (#490): "Generate and <action>" runs its process (the Silinx toolchain's, or
// AMD Vivado's or Intel Quartus Prime's, which says itself when its tool is not available; the ISE mode with no ISE, which
// said why here, is gone with XST, #6940). true when the process ran and ended without errors.
const SIM_MODEL_THEN = { Simulate: 'the simulation starts', Show: 'the technology schematic opens' };
async function offerSimModel(step, action, title) {
  const proc = EXTRA_STEPS[step];
  const p = (text, first) => h('div', { style: first ? {} : { marginTop: '8px' } }, text);
  const text = h('div', { class: 'msg-text' }, p(`There is no ${SIM_MODEL_NAMES[step].toLowerCase()} simulation model of '${S.project.top}' yet.`, true),
    p(`Generate it now with "${proc}"? When it ends without errors, ${SIM_MODEL_THEN[action]}.`));
  const go = await dialog({
    title, width: 440, className: 'sim-model-dlg',
    body: h('div', { class: 'msg msg-question' }, h('div', { class: 'msg-icon' }, '?'), text),
    buttons: [{ label: `Generate and ${action}`, value: true, primary: true }, { label: 'Cancel', value: null }],
  });
  if (!go) return false;
  return !!await generateSimModel(S.project.top, step);
}

// …in the Silinx toolchain: the netlist of its synthesis (Yosys's JSON, build/open/<top>.json; Synthesize
// runs first when there is none or the sources changed since), drawn by core/fpga/techview.js
export async function openSilinxTechSchematic(mod) {
  await loadPrimitives();   // (the primitives' libraries, loaded on first use, #7107)
  let top = S.project.top;
  const netlistOf = async () => {
    const rep = await api.reports(S.project.name).catch(() => null);
    return rep && rep.top === top && rep.files?.netlist ? rep.files.netlist : null;
  };
  let file = ['ok', 'warn'].includes(procState.status.synth) && mod === top ? await netlistOf() : null;
  if (!file) {
    if (!await runImpl(mod, ['synth'])) return;
    top = S.project.top;
    file = await netlistOf();
  }
  return showTechNetlist(top, file || `build/open/${top}.json`);
}

/** The netlist `file` of the synthesis of `top` drawn as its Technology Schematic; `device`: a bench's device's, from its
 *  own build (#11281). */
export async function showTechNetlist(top, file, { device = null } = {}) {
  await loadPrimitives();
  const mark = markId('tech', device);
  let json;
  try { json = await readBuildFile(file); } catch (e) { uiLog(`ERROR: Technology Schematic: no netlist of '${top}' (${e.message}): run Synthesize.`, 'err'); return; }
  setStatus(mark, 'running');
  let groups;
  try {
    const design = elaborate(compile(topSources(designState.sources.filter(x => inView(x.role, false) && (x.lang === 'vhdl' || x.lang === 'verilog')), top, device)), top);
    groups = (design.top?.children || []).map(c => c.name);
  } catch { /* the instances from the netlist's names */ }
  const { technologyNetlist } = await import('/core/fpga/techview.js');
  let r;
  try { r = technologyNetlist(json, { groups }); } catch (e) { setStatus(mark, 'err'); uiLog(`ERROR: Technology Schematic: ${e.message}`, 'err'); return; }
  const blocks = Object.entries(r.groups);
  log(`Technology Schematic of '${top}': the netlist of the Silinx toolchain's synthesis (${file}), ${r.cells} cells${blocks.length ? ` in ${blocks.length} block(s): ${blocks.map(([g, n]) => `${g} (${n})`).join(', ')}` : ''}.`, 'info');
  const net = { path: file.replace(/\.json$/, '_tech.vhd'), lang: 'vhdl', text: r.text, role: 'design', netlist: 'open' };
  return openSchematic(r.name, { netlist: [...primitiveSources([net]), net], device });
}
