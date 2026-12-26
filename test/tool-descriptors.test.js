// core/tool-descriptors.js (#2311; web/js/'s until #4751): a descriptor per back end, the process tree and the task list built from it. The
// trees below are the ones processes.js wrote by hand before: the interface stays as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as TD from '../core/tool-descriptors.js';
import { processSteps, NO_FLOW, DESIGN_ONLY, SILINX, SILINX_ICE40, SILINX_XC7, SILINX_ECP5, SILINX_GOWIN, SILINX_GATEMATE, SILINX_MACHXO2, SILINX_NEXUS, VIVADO, TOOLS, allTasks, barTasks, buildProcesses, hasTask, simModelsOf, toolOf, MESSAGE_LINE, EXTRA_STEPS, IMPL_IDS } from '../core/tool-descriptors.js';
import { XILINX_STEPS, orderSteps } from '../packages/silinx-fpga/src/open-steps.js';
import { ICE40_STEPS } from '../packages/silinx-fpga/src/open-flow-ice40.js';
import { XC7_STEPS } from '../packages/silinx-fpga/src/open-flow-xc7.js';
import { ECP5_STEPS } from '../packages/silinx-fpga/src/open-flow-ecp5.js';
import { GOWIN_STEPS } from '../packages/silinx-fpga/src/open-flow-gowin.js';
import { GATEMATE_STEPS } from '../packages/silinx-fpga/src/open-flow-gatemate.js';
import { NEXUS_STEPS } from '../packages/silinx-fpga/src/open-flow-steps.js';
import { familyProfile } from '../core/family-profile.js';
import { vivadoDevice, openFlowDevice, openOnlyDevice, isIseFamily, noOpenFlowMessage, openFamilyOf, deviceFamily } from '../packages/silinx-fpga/src/parts.js';

const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const ids = t => t.flatMap(n => [n.id, ...ids(n.children || [])]);
const allActions = tool => Object.fromEntries(ids(tool.tree).filter(Boolean).map(id => [id, () => `ran ${id}`]));
const PARTS = { summary: { id: 'summary' }, constraints: { id: 'constraints' } };
const shape = n => (n.children ? { [n.id]: n.children.map(shape) } : n.id);
const built = (tool, more = {}) => buildProcesses(tool, { parts: PARTS, actions: allActions(tool), runFlow: s => s, ...more });
const find = (t, id) => { for (const n of t) { if (n.id === id) return n; const c = find(n.children || [], id); if (c) return c; } return null; };

const XILINX_SHAPE = (extra, config = ['impact']) => [
  'summary', 'constraints',
  { synth: ['rtl', 'tech', 'check', 'cmodel', 'postsynth'] },
  ...extra,
  { impl: [{ translate: ['posttrans'] }, { map: ['postmap'] }, { par: ['trce', 'xpwr', 'postpar', 'pin2ucf', 'fpgaview'] }] },
  'bitgen', { config },
];
// (the Silinx toolchain's Configure Target Device: the logic analyzer too, #3176; not ISE's, Vivado's or the iCE40's)
const SILINX_CONFIG = ['impact', { capture: ['capture-settings', 'capture-view'] }];

test('#6940 no ISE descriptor: XST no toolchain, no open synthesis beside it in any tool\'s tree', () => {
  assert.equal(TD.ISE, undefined);
  assert.equal(TD.SYNTH_OPEN, undefined);
  assert.deepEqual(TOOLS.map(t => t.id), ['silinx', 'silinx-ice40']);
  for (const tool of [...TOOLS, SILINX_XC7, SILINX_ECP5, SILINX_GOWIN, SILINX_GATEMATE, SILINX_MACHXO2, VIVADO, NO_FLOW, DESIGN_ONLY]) {
    assert.ok(!tool.steps.some(s => /XST/.test(s.label)), tool.id);
    assert.equal(find(built(tool, { actions: allActions(tool) }), 'synth-open'), null, tool.id);
  }
});

test('#2311 the Silinx toolchain: the Xilinx flow\'s tree, Synthesize is Yosys, its runs say the toolchain', () => {
  const t = built(SILINX);
  assert.deepEqual(t.map(shape), XILINX_SHAPE([], SILINX_CONFIG));
  assert.deepEqual(['capture', 'capture-settings', 'capture-view'].map(id => find(t, id).label), ['Analyze Design Using the Logic Analyzer', 'Logic Analyzer Settings', 'View the Last Capture']);
  assert.equal(find(t, 'synth').label, 'Synthesize - Yosys');
  for (const id of ['synth', 'impl', 'bitgen']) assert.equal(find(t, id).title, 'Silinx toolchain (no ISE)', id);
  assert.equal(find(t, 'translate').title, undefined);
});

test('#2302 the ECP5: the iCE40\'s tree (Emulate there, #3704; its simulation models, #2299); its steps, reports, LPF; its .bit loaded into the SRAM (#2298)', () => {
  const t = built(SILINX_ECP5);
  assert.deepEqual(t.map(shape), ['summary', 'constraints', { synth: ['rtl', 'check', 'cmodel', 'postsynth'] }, { impl: [{ translate: [] }, { par: ['trce', 'postpar'] }] }, 'bitgen', { config: ['impact'] }]);
  assert.equal(toolOf({ part: 'lfe5u-85f' }, true), SILINX_ECP5);
  assert.equal(toolOf({ part: 'lfe5um5g-45f' }, false), SILINX_ECP5, 'its back end whatever the open mode (ISE\'s no more, #6940)');
  assert.deepEqual(SILINX_ECP5.steps.map(({ produces, ...s }) => s), ECP5_STEPS);
  assert.deepEqual(SILINX_ECP5.steps.find(s => s.id === 'bitgen').produces, ['{top}.bit']);
  assert.deepEqual(SILINX_ECP5.steps.find(s => s.id === 'par').produces, ['open/routed.config', 'open/routed.json', 'open/nextpnr-report.json']);
  // (the simulation models, #2299: Verilog, core/flow-models-nextpnr.js)
  assert.deepEqual(['postsynth', 'postpar'].map(id => SILINX_ECP5.steps.find(s => s.id === id).produces), [['netgen/synthesis/{top}_synthesis.v'], ['netgen/par/{top}_timesim.v']]);
  assert.deepEqual(SILINX_ECP5.steps.find(s => s.id === 'trce').produces, ['open/timing.txt', 'open/paths.json']);   // (#2300: nextpnr's timing)
  assert.deepEqual(SILINX_ECP5.reports.map(r => r.id), ['synthesis', 'routed', 'timing']);
  assert.ok(read('packages/silinx-fpga/src/open-flow-ecp5.js').includes("io.write('open/routed.config'") && read('packages/silinx-fpga/src/open-flow-ecp5.js').includes("io.write('open/routed.json'"));
  for (const r of SILINX_ECP5.reports) assert.ok(SILINX_ECP5.steps.find(s => s.id === r.step).produces.includes(r.file), r.id);
  assert.deepEqual(SILINX_ECP5.constraints, { format: 'lpf', ext: '.lpf', label: 'LPF' });
  assert.deepEqual(SILINX_ECP5.program, { process: 'config', page: 'program-open', title: 'Program FPGA', target: 'sram', file: '{top}.bit' });
  assert.deepEqual(SILINX_ECP5.tasks.map(t => t.id), ['edit', 'sim', 'impl']);
  assert.ok(!TOOLS.includes(SILINX_ECP5) && SILINX_ECP5.tasks.every(t => allTasks().includes(t)), 'its tasks the others\'');
  assert.equal(SILINX_ECP5.messages.line, MESSAGE_LINE);
});

test('#2303 the Gowin: the ECP5\'s tree, its post-synthesis and post-place & route models (#2299, #4362); its steps (gowin_pack\'s .fs), reports, CST; its .fs loaded into the SRAM (#2298)', () => {
  const t = built(SILINX_GOWIN);
  assert.deepEqual(t.map(shape), ['summary', 'constraints', { synth: ['rtl', 'check', 'cmodel', 'postsynth'] }, { impl: [{ translate: [] }, { par: ['trce', 'postpar'] }] }, 'bitgen', { config: ['impact'] }]);
  assert.deepEqual(['postsynth', 'postpar'].map(id => SILINX_GOWIN.steps.find(s => s.id === id).produces), [['netgen/synthesis/{top}_synthesis.v'], ['netgen/par/{top}_timesim.v']]);
  assert.equal(find(t, 'postpar').label, 'Generate Post-Place & Route Simulation Model');
  assert.equal(toolOf({ part: 'gw1nr-9c' }, true), SILINX_GOWIN);
  assert.deepEqual(SILINX_GOWIN.steps.find(s => s.id === 'bitgen').produces, ['{top}.fs']);
  assert.deepEqual(SILINX_GOWIN.steps.map(({ produces, ...s }) => s), GOWIN_STEPS);
  assert.deepEqual(SILINX_GOWIN.steps.find(s => s.id === 'par').produces, ['open/routed.json', 'open/nextpnr-report.json']);
  assert.deepEqual(SILINX_GOWIN.steps.find(s => s.id === 'trce').produces, ['open/timing.txt', 'open/paths.json']);
  assert.deepEqual(SILINX_GOWIN.reports.map(r => r.id), ['synthesis', 'routed', 'timing']);
  assert.ok(read('packages/silinx-fpga/src/open-flow-gowin.js').includes("io.write('open/routed.json'"));
  for (const r of SILINX_GOWIN.reports) assert.ok(SILINX_GOWIN.steps.find(s => s.id === r.step).produces.includes(r.file), r.id);
  assert.deepEqual(SILINX_GOWIN.constraints, { format: 'cst', ext: '.cst', label: 'CST' });
  assert.deepEqual(SILINX_GOWIN.program, { process: 'config', page: 'program-open', title: 'Program FPGA', target: 'sram', file: '{top}.fs' });
  assert.deepEqual(SILINX_GOWIN.tasks.map(t => t.id), ['edit', 'sim', 'impl']);
});

test('#2431 the GateMate: the Gowin\'s tree, its post-synthesis model only, no Configure Target Device (its board openFPGALoader\'s, outside Silinx); its steps (gmpack\'s .bit), reports, CCF', () => {
  const t = built(SILINX_GATEMATE);
  assert.deepEqual(t.map(shape), ['summary', 'constraints', { synth: ['rtl', 'check', 'cmodel', 'postsynth'] }, { impl: [{ translate: [] }, { par: ['trce'] }] }, 'bitgen']);
  assert.deepEqual(SILINX_GATEMATE.steps.find(s => s.id === 'postsynth').produces, ['netgen/synthesis/{top}_synthesis.v']);
  assert.equal(toolOf({ part: 'ccgm1a1' }, true), SILINX_GATEMATE);
  assert.deepEqual(SILINX_GATEMATE.steps.map(({ produces, ...s }) => s), GATEMATE_STEPS);
  assert.deepEqual(SILINX_GATEMATE.steps.find(s => s.id === 'bitgen').produces, ['{top}.bit']);
  assert.deepEqual(SILINX_GATEMATE.steps.find(s => s.id === 'par').produces, ['open/routed.cfg', 'open/routed.json', 'open/nextpnr-report.json']);
  assert.deepEqual(SILINX_GATEMATE.steps.find(s => s.id === 'trce').produces, ['open/timing.txt', 'open/paths.json']);
  assert.deepEqual(SILINX_GATEMATE.reports.map(r => [r.id, r.label]), [['synthesis', 'Synthesis Report (Yosys)'], ['routed', 'Routed Design (Peppercorn configuration)'], ['timing', 'Static Timing Report']]);
  assert.ok(read('packages/silinx-fpga/src/open-flow-gatemate.js').includes("io.write('open/routed.cfg'"));
  for (const r of SILINX_GATEMATE.reports) assert.ok(SILINX_GATEMATE.steps.find(s => s.id === r.step).produces.includes(r.file), r.id);
  assert.deepEqual(SILINX_GATEMATE.constraints, { format: 'ccf', ext: '.ccf', label: 'CCF' });
  assert.equal(SILINX_GATEMATE.program, null);
  assert.deepEqual(SILINX_GATEMATE.tasks.map(t => t.id), ['edit', 'sim', 'impl']);
});

test('#9212 the CrossLink-NX and the Certus-NX: their post-synthesis model only, Configure Target Device their SRAM\'s; their steps are the back end\'s', () => {
  assert.deepEqual(built(SILINX_NEXUS).map(shape), ['summary', 'constraints', { synth: ['rtl', 'check', 'cmodel', 'postsynth'] }, { impl: [{ translate: [] }, { par: ['trce'] }] }, 'bitgen', { config: ['impact'] }]);
  for (const part of ['lifcl-40', 'lfd2nx-40']) assert.equal(toolOf({ part }, true), SILINX_NEXUS, part);
  assert.deepEqual(SILINX_NEXUS.steps.map(({ produces, ...s }) => s), NEXUS_STEPS);
  assert.deepEqual(SILINX_NEXUS.steps.find(s => s.id === 'postsynth').produces, ['netgen/synthesis/{top}_synthesis.v']);
  assert.deepEqual(simModelsOf(SILINX_NEXUS), ['postsynth']);
});

test('#6184 #6200 the MachXO2 and MachXO3: no simulation models, Configure Target Device its SRAM\'s; its steps (ecppack\'s .bit), reports, LPF', () => {
  const t = built(SILINX_MACHXO2);
  assert.deepEqual(t.map(shape), ['summary', 'constraints', { synth: ['rtl', 'check', 'cmodel'] }, { impl: [{ translate: [] }, { par: ['trce'] }] }, 'bitgen', { config: ['impact'] }]);
  for (const part of ['lcmxo2-1200hc', 'lcmxo3lf-6900c']) assert.equal(toolOf({ part }, true), SILINX_MACHXO2, part);
  assert.deepEqual(SILINX_MACHXO2.steps.map(s => [s.id, s.produces]), [['synth', ['open/{top}.json', 'open/{top}_stat.txt']], ['translate', []],
    ['par', ['open/routed.config', 'open/nextpnr-report.json']], ['trce', ['open/timing.txt', 'open/paths.json']], ['bitgen', ['{top}.bit']]]);
  assert.deepEqual(SILINX_MACHXO2.reports.map(r => [r.id, r.label]), [['synthesis', 'Synthesis Report (Yosys)'], ['routed', 'Routed Design (Trellis configuration)'], ['timing', 'Static Timing Report']]);
  for (const r of SILINX_MACHXO2.reports) assert.ok(SILINX_MACHXO2.steps.find(s => s.id === r.step).produces.includes(r.file), r.id);
  assert.deepEqual(SILINX_MACHXO2.constraints, { format: 'lpf', ext: '.lpf', label: 'LPF' });
  assert.deepEqual(SILINX_MACHXO2.program, { process: 'config', page: 'program-open', title: 'Program FPGA', target: 'sram', file: '{top}.bit' });
  assert.deepEqual(simModelsOf(SILINX_MACHXO2), []);
});

test('#2311 the iCE40: what it does not have is absent, not disabled (its post-synthesis and post-place & route models, #2299)', () => {
  const t = built(SILINX_ICE40);
  assert.deepEqual(t.map(shape), ['summary', 'constraints', { synth: ['rtl', 'check', 'cmodel', 'postsynth'] }, { impl: [{ translate: [] }, { par: ['trce', 'postpar'] }] }, 'bitgen', { config: ['impact'] }]);
  assert.deepEqual(['postsynth', 'postpar'].map(id => SILINX_ICE40.steps.find(s => s.id === id).produces), [['netgen/synthesis/{top}_synthesis.v'], ['netgen/par/{top}_timesim.v']]);
  for (const id of ids(t)) assert.equal(find(t, id).disabled, undefined, id);
  assert.equal(find(t, 'synth').label, 'Synthesize - Yosys');
  assert.equal(find(t, 'par').label, 'Place & Route');
});

test('#2311 a node\'s labels and icons, as they were (nothing said to the top since #8467: #223\'s question gone)', () => {
  const t = built(SILINX);
  const f = id => { const { label, ico } = find(t, id); return [label, ico]; };
  assert.deepEqual(f('rtl'), ['View RTL Schematic', 'schematic']);
  assert.deepEqual(f('tech'), ['View Technology Schematic', 'schematic']);
  assert.deepEqual(f('check'), ['Check Syntax', 'process']);
  assert.deepEqual(f('synth'), ['Synthesize - Yosys', 'process']);
  assert.deepEqual(f('impl'), ['Implement Design', 'process']);
  assert.deepEqual(f('fpgaview'), [EXTRA_STEPS.fpgaview, 'chip']);
  assert.deepEqual(f('config'), ['Configure Target Device', 'impact']);
  assert.deepEqual(f('bitgen'), ['Generate Programming File', 'process']);
  for (const id of ids(t)) assert.equal(find(t, id).onTop, undefined, id);
  for (const id of Object.keys(EXTRA_STEPS)) assert.equal(find(t, id).label, EXTRA_STEPS[id], id);
});

test('#2311 what a node runs: a run is the chain up to its step, the same on every tool; the others their action', () => {
  for (const tool of TOOLS) {
    const t = built(tool);
    const chain = { synth: ['synth'], translate: ['synth', 'translate'], impl: ['synth', 'translate', 'map', 'par'], par: ['synth', 'translate', 'map', 'par'], bitgen: ['synth', 'translate', 'map', 'par', 'bitgen'], map: ['synth', 'translate', 'map'] };
    for (const [id, steps] of Object.entries(chain)) if (find(t, id)) assert.deepEqual(find(t, id).run(), steps, `${tool.id} ${id}`);
    assert.equal(find(t, 'check').run(), 'ran check');
    // (the node's own fields are not in the interface's process)
    for (const id of ids(t)) for (const f of ['flow', 'optional', 'part']) assert.ok(!(f in find(t, id)), `${tool.id} ${id} ${f}`);
  }
});

test('#2311 an optional process with no action is left out (a C source, the Tasks interface\'s models); another one throws', () => {
  const { cmodel, postsynth, posttrans, postmap, postpar, ...actions } = allActions(SILINX);
  const t = built(SILINX, { actions });
  for (const id of ['cmodel', 'postsynth', 'posttrans', 'postmap', 'postpar']) assert.equal(find(t, id), null, id);
  assert.deepEqual(find(t, 'translate').children, []);
  const { rtl, ...noRtl } = allActions(SILINX);
  assert.throws(() => built(SILINX, { actions: noRtl }), /silinx: no action for the process rtl/);
});

test('#2311 the tool of a project: the Silinx toolchain, its back end by the family (ISE\'s no more, #6940)', () => {
  assert.equal(toolOf({ part: 'xc3s250e' }, false), SILINX);
  assert.equal(toolOf({ part: 'xc3s250e' }, true), SILINX);
  assert.equal(toolOf({ part: 'xc6slx16' }, true), SILINX);
  assert.equal(toolOf({ part: 'ice40up5k' }, true), SILINX_ICE40);
  assert.equal(toolOf(undefined, true), SILINX);
  assert.equal(toolOf(undefined, false), SILINX);
  // (an ISE family's device the Silinx toolchain does not implement, #6940: none)
  assert.equal(toolOf({ part: 'xc3s200' }, true, { iseOnly: true }).id, 'no-flow');
  assert.equal(toolOf({ part: 'nonsense' }, true), SILINX);
});

test('#2311 each descriptor\'s steps: its back end\'s list, in its order, each with what it produces', () => {
  assert.deepEqual(SILINX.steps.map(({ produces, ...s }) => s), XILINX_STEPS);
  assert.deepEqual(SILINX_ICE40.steps.map(({ produces, ...s }) => s), ICE40_STEPS);
  assert.deepEqual(SILINX_XC7.steps.map(({ produces, ...s }) => s), XC7_STEPS);
  for (const tool of TOOLS) {
    for (const s of tool.steps) assert.ok(Array.isArray(s.produces), `${tool.id} ${s.id}`);
    assert.ok(orderSteps(tool.steps, ['bitgen']).includes('par'), tool.id);
    assert.ok(tool.steps.find(s => s.id === 'bitgen').produces.includes(tool.program.file), `${tool.id}: what it programs`);
  }
  assert.deepEqual(SILINX_ICE40.steps.find(s => s.id === 'bitgen').produces, ['{top}.bin']);
  assert.ok(read('packages/silinx-fpga/src/open-flow-ice40.js').includes('open/routed.asc'));
});

test('#2311 each descriptor\'s reports: of a step it has, a file that step produces', () => {
  for (const tool of TOOLS) {
    assert.ok(tool.reports.length, tool.id);
    for (const r of tool.reports) {
      const s = tool.steps.find(x => x.id === r.step);
      assert.ok(s, `${tool.id} ${r.id}: step ${r.step}`);
      assert.ok(s.produces.includes(r.file), `${tool.id} ${r.id}: ${r.file}`);
    }
  }
  // (#2300: nextpnr's timing, its report's clocks and critical paths, as the Static Timing Report)
  assert.deepEqual(SILINX_ICE40.reports.find(r => r.id === 'timing'), { id: 'timing', label: 'Static Timing Report', step: 'trce', file: 'open/timing.txt' });
});

test('#2311 each descriptor\'s constraints: UCF, or PCF on the iCE40, as a new project of its device', async () => {
  assert.deepEqual([SILINX, SILINX_ICE40].map(t => t.constraints.format), ['ucf', 'pcf']);
  assert.deepEqual([SILINX, SILINX_ICE40].map(t => t.constraints.ext), ['.ucf', '.pcf']);
  const src = read('web/js/constraints-format.js');
  assert.match(src, /export const constraintsExt = device => constraintsExtOf\(device\);/);
  // (the experimental family's descriptor: its constraints XDC, #3142)
  assert.deepEqual(NO_FLOW.constraints, { format: 'xdc', ext: '.xdc', label: 'XDC' });
});

test('#3142 an experimental family\'s tool: no step, no report, nothing to program; its tree the constraints and the checks', () => {
  // (the Artix-7's in the browser edition: the Silinx toolchain's since #3143, whatever the project's synthesis tool; on the local
  // server it is Vivado's, #1649: no family is left with NO_FLOW, kept for the next experimental one)
  for (const part of ['xc7a35t', 'xc7a100t']) for (const open of [false, true]) assert.equal(toolOf({ part }, open, { standalone: true }), SILINX_XC7, part);
  // (the Virtex-7: no free edition of Vivado has it, #3895; ISE's before, none since #6940, processes.js's iseOnly)
  assert.equal(toolOf({ part: 'xc7v585t' }, false, { iseOnly: true }).id, 'no-flow');
  assert.deepEqual([NO_FLOW.steps, NO_FLOW.reports, NO_FLOW.program, NO_FLOW.open], [[], [], null, false]);
  assert.deepEqual(built(NO_FLOW).map(shape), ['summary', 'constraints', 'rtl', 'check']);   // (#3704: Try it needs no flow, the device's menu's, no row of the tree, #8444)
  assert.deepEqual(NO_FLOW.tasks.map(t => t.id), ['edit', 'sim']);
  assert.ok(!TOOLS.includes(NO_FLOW) && NO_FLOW.tasks.every(t => allTasks().includes(t)), 'its tasks the others\'');
  assert.equal(hasTask(NO_FLOW, 'impl'), false);
  assert.equal(NO_FLOW.messages.line, MESSAGE_LINE);
});

test('#3780 a design and simulation project\'s tool: Check Syntax alone (#7892), every task (#8129: nothing hidden by what the bench holds), whatever its device', () => {
  for (const part of ['xc3s250e', 'xc7a35t', 'ice40up5k']) for (const open of [false, true]) assert.equal(toolOf({ part }, open, { noDevice: true }), DESIGN_ONLY, part);
  assert.deepEqual([DESIGN_ONLY.steps, DESIGN_ONLY.reports, DESIGN_ONLY.program, DESIGN_ONLY.constraints, DESIGN_ONLY.open], [[], [], null, null, false]);
  assert.deepEqual(built(DESIGN_ONLY).map(shape), ['check']);
  assert.equal(DESIGN_ONLY.tree[0].label, 'Check Syntax');
  assert.deepEqual(DESIGN_ONLY.tasks.map(t => t.id), allTasks().map(t => t.id));
  assert.ok(!TOOLS.includes(DESIGN_ONLY) && DESIGN_ONLY.tasks.every(t => allTasks().includes(t)), 'its tasks the others\'');
  assert.deepEqual(['sim', 'impl'].map(id => hasTask(DESIGN_ONLY, id)), [true, true]);   // (#8129 regression: Implement hidden before)
  assert.ok(!DESIGN_ONLY.tree.some(n => n.part === 'emulate'), 'no Try it');
  assert.equal(DESIGN_ONLY.messages.line, MESSAGE_LINE);
});

test('#2311 each descriptor\'s messages: the log\'s lines read, the markers the step tracker reads', () => {
  const m = l => { const r = MESSAGE_LINE.exec(l); return r && [r[1], r[2], r[3]]; };
  assert.deepEqual(m('ERROR:Xst:528 - "a.vhd" line 1'), ['ERROR', 'Xst:528', '"a.vhd" line 1']);
  assert.deepEqual(m('WARNING:Par - no timing'), ['WARNING', 'Par', 'no timing']);
  assert.deepEqual(m('ERROR: plain'), ['ERROR', undefined, 'plain']);
  assert.deepEqual(m('CRITICAL WARNING: x'), ['CRITICAL WARNING', undefined, 'x']);
  assert.equal(m('Info: nothing'), null);
  // (read once, where a line's message is made, #4749: core/message.js; the console reads no line again)
  assert.match(read('core/message.js'), /const m = MESSAGE_LINE\.exec\(text\);/);
  assert.doesNotMatch(read('web/js/console.js'), /MESSAGE_LINE/);
  const tracker = read('web/js/implement.js');
  for (const tool of TOOLS) {
    assert.equal(tool.messages.line, MESSAGE_LINE, tool.id);
    for (const k of ['stepFailed', 'done']) assert.ok(tracker.includes(tool.messages[k]), `${tool.id} ${k}`);
    assert.ok(tracker.includes(tool.messages.stepStart.replace('STEP', '')) || read('server/ise-scripts.js').includes(tool.messages.stepStart), `${tool.id} stepStart`);
  }
});

test('#2311 each descriptor\'s programming: its process in its tree, the file its board is given', () => {
  for (const tool of TOOLS) assert.ok(find(tool.tree, tool.program.process), tool.id);
  assert.deepEqual([SILINX, SILINX_ICE40].map(t => t.program.file), ['{top}.bit', '{top}.bin']);
  assert.equal(SILINX_ICE40.program.prom, undefined);
  assert.equal(SILINX.program.prom, '{top}_prom.bit');
  // (#2298: the open families' page, its tab's title its programming's, and the others' iMPACT; each open family's target
  // its profile's)
  assert.deepEqual([SILINX, SILINX_ICE40, SILINX_ECP5, SILINX_GOWIN].map(t => [t.program.page, t.program.title, t.program.target]),
    [['impact', 'iMPACT', 'jtag'], ['program-open', 'Program Flash', 'spi-flash'], ['program-open', 'Program FPGA', 'sram'], ['program-open', 'Program FPGA', 'sram']]);
  assert.deepEqual(['ice40', 'ecp5', 'gowin'].map(f => familyProfile(f).program), ['spi-flash', 'sram', 'sram']);
  for (const tool of [SILINX_ECP5, SILINX_GOWIN]) assert.ok(tool.steps.find(s => s.id === 'bitgen').produces.includes(tool.program.file), tool.id);
  assert.ok(fs.existsSync(new URL('../web/js/program-open.js', import.meta.url)));
  assert.match(read('web/js/impl-views.js'), /projectTool\(\)\.program\?\.title \|\| 'iMPACT' : 'iMPACT'/);
});

// (#8051: no Emulate task, Try it the Design pane's, the bench's and the toolbar's; #8388: Implement a page of Design, its
// Implementation tab, not a task of the task bar)
test('#2311 the task list: every tool has the three tasks of a lab session, each with its button and its dot', () => {
  assert.deepEqual(allTasks().map(t => t.id), ['edit', 'sim', 'impl']);
  assert.deepEqual(barTasks().map(t => t.id), ['edit']);   // (#8545: Simulate a page of the side panel, as Implement)
  assert.deepEqual(allTasks().filter(t => t.page).map(t => t.id), ['sim', 'impl']);
  assert.deepEqual(barTasks([NO_FLOW]).map(t => t.id), ['edit']);
  for (const tool of TOOLS) {
    assert.deepEqual(tool.tasks.map(t => [t.id, t.label, t.step]), [['edit', 'Design', 'check'], ['sim', 'Simulate', 'simulate'], ['impl', 'Implement', 'implement']], tool.id);
    for (const id of ['edit', 'sim', 'impl']) assert.ok(hasTask(tool, id), `${tool.id} ${id}`);
    for (const id of ['prog', 'emu']) assert.equal(hasTask(tool, id), false, `${tool.id} ${id}`);
  }
});

test('#2311 a tool without a task does not have it; the list of all keeps every tool\'s, in their order', async () => {
  const noSim = { ...SILINX, id: 'no-sim', tasks: SILINX.tasks.filter(t => t.id !== 'sim') };
  assert.equal(hasTask(noSim, 'sim'), false);
  assert.deepEqual(allTasks([noSim]).map(t => t.id), ['edit', 'impl']);
  assert.deepEqual(allTasks([noSim, SILINX]).map(t => t.id), ['edit', 'impl', 'sim']);
  globalThis.addEventListener ??= () => {};
  globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
  const T = await import('../web/js/tasks.js');
  assert.deepEqual(T.TASKS, barTasks().map(t => t.id));
  // the dot: the tool's list
  assert.equal(T.taskDot('impl', { map: 'err' }, SILINX), 'err');
  const noMap = { ...SILINX, tasks: SILINX.tasks.map(t => (t.id === 'impl' ? { ...t, dots: ['par'] } : t)) };
  assert.equal(T.taskDot('impl', { map: 'err' }, noMap), null);
  assert.equal(T.taskDot('sim', { 'sim-check': 'err' }, noSim), null);
});

test('#2311 the marks kept: every process of a run in IMPL_IDS, for every tool', () => {
  for (const tool of TOOLS) for (const id of ids(tool.tree).filter(id => id && EXTRA_STEPS[id])) assert.ok(IMPL_IDS.includes(id), `${tool.id} ${id}`);
});

test('#2311 #1678 the descriptors import the toolchain\'s light entry only', () => {
  const imports = [...read('core/tool-descriptors.js').matchAll(/^import .* from '([^']+)'/gm)].map(m => m[1]);
  assert.deepEqual(imports, ['./device-classes.js', '../packages/silinx-fpga/src/parts.js']);   // (#1649's vivadoDevice too: the light entry's)
  assert.doesNotMatch(read('core/device-classes.js'), /^\s*import\b|\bimport\(/m, 'the classes\' registry, data alone, imports nothing (#7899)');
});

test('#2311 the mechanism of the disabled process is gone: absent, not disabled', () => {
  const src = read('web/js/processes.js');
  assert.doesNotMatch(src, /ISE_ONLY|forOpenMode|OPEN_ONLY_ABSENT/);
  assert.match(src, /buildProcesses\(projectTool\(\)/);
});

test('#1649 AMD Vivado on the Artix-7 (the local server): ISE\'s step names, Vivado\'s products and reports, no simulation model; Emulate (#3704); the other families as before', () => {
  for (const part of ['xc7a35t', 'xc7a100t']) assert.equal(toolOf({ part }, false), VIVADO, part);   // (open: the Silinx toolchain's, #3146)
  assert.equal(toolOf({ part: 'xc3s250e' }, true, { standalone: false }), SILINX);
  const t = built(VIVADO);
  assert.deepEqual(t.map(shape), ['summary', 'constraints', { synth: ['rtl', 'check', 'cmodel'] },
    { impl: [{ translate: [] }, { map: [] }, { par: ['trce', 'xpwr', 'pin2ucf'] }] }, 'bitgen', { config: ['impact'] }]);
  assert.equal(find(t, 'synth').label, 'Synthesize - Vivado');
  for (const id of ['synth', 'impl', 'bitgen']) assert.equal(find(t, id).title, 'AMD Vivado', id);
  assert.deepEqual(VIVADO.steps.map(s => s.id), ['synth', 'translate', 'map', 'par', 'trce', 'pin2ucf', 'xpwr', 'bitgen']);
  assert.ok(orderSteps(VIVADO.steps, ['bitgen']).includes('par'));
  // what each step produces: run.tcl's files (server/vivado.js)
  const tcl = read('server/vivado.js');
  for (const s of VIVADO.steps) for (const f of s.produces) assert.ok(tcl.includes(f.replace(/^\{top\}/, '')), `${s.id}: ${f}`);
  for (const r of VIVADO.reports) assert.ok(VIVADO.steps.find(s => s.id === r.step).produces.includes(r.file), r.id);
  assert.deepEqual([VIVADO.constraints.format, VIVADO.program.file, VIVADO.program.prom, VIVADO.open], ['xdc', '{top}.bit', undefined, false]);
  assert.ok(find(VIVADO.tree, VIVADO.program.process));
  assert.deepEqual(VIVADO.tasks.map(x => x.id), ['edit', 'sim', 'impl']);
  assert.ok(VIVADO.tasks.every(x => allTasks().includes(x)), 'its tasks the others\'');
  assert.equal(VIVADO.messages.line, MESSAGE_LINE);
  // the run of each node: the chain up to its step
  assert.deepEqual(find(t, 'bitgen').run(), ['synth', 'translate', 'map', 'par', 'bitgen']);
});

test('#3895 the Spartan-7\'s, the Kintex-7, the Zynq-7000\'s parts with no bit database: AMD Vivado on the local server whatever the synthesis tool, no flow in the browser edition', () => {
  for (const part of ['xc7s6', 'xc7s25', 'xc7s100', 'xc7k70t', 'xc7k160t', 'xc7z015', 'xc7z030']) {
    for (const open of [false, true]) assert.equal(toolOf({ part }, open), VIVADO, `${part} open=${open}: no Silinx toolchain of theirs`);
    for (const open of [false, true]) assert.equal(toolOf({ part }, open, { standalone: true }), NO_FLOW, `${part}: none in the browser edition`);
    assert.equal(toolOf({ part }, false, { noDevice: true }), DESIGN_ONLY, part);
  }
  // the light entry's helpers: Vivado's families, the Artix-7, the Zynq-7000's XC7Z010 / XC7Z020 (#4680) and XC7Z007S (#4692) and the Spartan-7's
  // XC7S50 (#6842) with a flow of the Silinx toolchain
  for (const [part, vivado, open] of [['xc7a35t', true, true], ['xc7s50', true, true], ['xc7s25', true, false], ['xc7k160t', true, false], ['xc7z020', true, true], ['xc7z010', true, true], ['xc7z007s', true, true], ['xc7z030', true, false], ['xc7v585t', false, true], ['xc3s250e', false, true], ['ice40up5k', false, true]]) {
    assert.equal(vivadoDevice({ part }), vivado, part);
    assert.equal(openFlowDevice({ part }), open, part);
  }
  assert.equal(openOnlyDevice({ part: 'xc7s50' }), false, 'the Spartan-7 is not ISE\'s, nor the Silinx toolchain\'s only');
  assert.equal(isIseFamily('spartan7'), false);
  assert.equal(noOpenFlowMessage({ part: 'xc7s25' }), 'the Silinx toolchain has no back end for the XC7S25 (Spartan-7): AMD Vivado implements it (Synthesis Tool: Vivado, on the local server)');
});

test('#4680 the Zynq-7000\'s XC7Z010 and XC7Z020 (their programmable logic): the Silinx toolchain\'s 7-series back end as the Artix-7\'s, Vivado the local server\'s default', () => {
  for (const part of ['xc7z010', 'xc7z020']) {
    assert.equal(toolOf({ part }, true), SILINX_XC7, part);
    assert.equal(toolOf({ part }, true, { standalone: true }), SILINX_XC7, `${part}: in the browser edition too`);
    assert.equal(toolOf({ part }, false), VIVADO, `${part}: Vivado's on the local server, the project's synthesis tool not Silinx`);
    assert.equal(openFamilyOf(deviceFamily({ part })), 'artix7', part);
  }
  // (the other families their own)
  assert.deepEqual(['zynq', 'artix7', 'spartan7', 'kintex7', 'spartan3e', 'ice40'].map(openFamilyOf), ['artix7', 'artix7', 'artix7', 'kintex7', 'spartan3e', 'ice40']);
});

test('#6842 the Spartan-7\'s XC7S50 (the Arty S7-50, the Boolean, the Urbana): the Silinx toolchain\'s 7-series back end as the Artix-7\'s, Vivado the local server\'s default', () => {
  const part = 'xc7s50';
  assert.equal(toolOf({ part }, true), SILINX_XC7);
  assert.equal(toolOf({ part }, true, { standalone: true }), SILINX_XC7, 'in the browser edition too');
  assert.equal(toolOf({ part }, false), VIVADO, 'Vivado\'s on the local server, the project\'s synthesis tool not Silinx');
  assert.equal(openFamilyOf(deviceFamily({ part })), 'artix7');
});

test('#3146 the Silinx toolchain on the Artix-7 (the project\'s synthesis tool Silinx, the local server): its steps, its reports, the timing nextpnr\'s; its post-synthesis and post-place & route simulation models (#4362), no view; Emulate (#3704)', () => {
  for (const part of ['xc7a35t', 'xc7a100t']) {
    assert.equal(toolOf({ part }, true), SILINX_XC7, part);
    assert.equal(toolOf({ part }, true, { standalone: true }), SILINX_XC7, `${part}: in the browser edition too (#3143)`);
    assert.equal(toolOf({ part }, false), VIVADO, `${part}: Vivado's on the local server, the project's synthesis tool not Silinx`);
  }
  assert.equal(toolOf({ part: 'xc7v585t' }, true), SILINX, 'the Virtex-7: not the 7-series back end\'s');
  const t = built(SILINX_XC7);
  assert.deepEqual(t.map(shape), ['summary', 'constraints', { synth: ['rtl', 'check', 'cmodel', 'postsynth'] },
    { impl: [{ translate: [] }, { par: ['trce', 'postpar'] }] }, 'bitgen', { config: SILINX_CONFIG }]);   // (the logic analyzer, #3767)
  assert.equal(find(t, 'postsynth').label, 'Generate Post-Synthesis Simulation Model');
  assert.equal(find(t, 'postsynth').run(), 'ran postsynth');
  assert.deepEqual(SILINX_XC7.steps.find(s => s.id === 'postsynth').produces, ['netgen/synthesis/{top}_synthesis.v']);
  assert.equal(find(t, 'postpar').label, 'Generate Post-Place & Route Simulation Model');
  assert.deepEqual(SILINX_XC7.steps.find(s => s.id === 'postpar').produces, ['netgen/par/{top}_timesim.v']);
  assert.ok(SILINX_XC7.steps.find(s => s.id === 'par').produces.includes('open/routed.json'));
  assert.equal(find(t, 'synth').label, 'Synthesize - Yosys');
  assert.deepEqual(find(t, 'bitgen').run(), ['synth', 'translate', 'map', 'par', 'bitgen']);   // (the server's list maps in Place & Route)
  assert.deepEqual(orderSteps(XC7_STEPS, ['synth', 'translate', 'map', 'par', 'bitgen']), ['synth', 'translate', 'par', 'bitgen']);
  // what each step produces: the back end's files (open-flow-xc7.js)
  const src = read('packages/silinx-fpga/src/open-flow-xc7.js');
  for (const f of ['open/routed.fasm', 'open/routed.json', 'open/nextpnr-report.json', 'open/timing.txt', '`${top}.bit`']) assert.ok(src.includes(f), f);
  for (const r of SILINX_XC7.reports) assert.ok(SILINX_XC7.steps.find(s => s.id === r.step).produces.includes(r.file), r.id);
  assert.ok(SILINX_XC7.tasks.every(x => allTasks().includes(x)), 'its tasks the others\'');
  assert.deepEqual(SILINX_XC7.reports.map(r => r.label), ['Synthesis Report (Yosys)', 'Routed Design (FASM)', 'Static Timing Report']);
  assert.deepEqual([SILINX_XC7.constraints.format, SILINX_XC7.program.file, SILINX_XC7.program.page, SILINX_XC7.open], ['xdc', '{top}.bit', 'impact', true]);
  assert.deepEqual(SILINX_XC7.tasks.map(x => x.id), ['edit', 'sim', 'impl']);
  assert.equal(SILINX_XC7.messages.line, MESSAGE_LINE);
});

test('#3704 #8444 Try it (Emulate before #8051) no row of any flow\'s tree (the device\'s menu\'s and the toolbar\'s, #8444); the models the ones the tool generates (#2299, #4362: the iCE40\'s, ECP5\'s, Gowin\'s and 7-series\' two)', () => {
  const tryRow = ns => ns.some(n => n.part === 'emulate' || n.id === 'try' || (n.children && tryRow(n.children)));
  for (const tool of [...TOOLS, SILINX_XC7, VIVADO, SILINX_ECP5, SILINX_GOWIN, NO_FLOW]) assert.ok(!tryRow(tool.tree), `${tool.id}: no Try it`);
  assert.deepEqual(simModelsOf(SILINX), ['postsynth', 'posttrans', 'postmap', 'postpar']);
  assert.deepEqual(simModelsOf(SILINX), ['postsynth', 'posttrans', 'postmap', 'postpar']);
  for (const tool of [SILINX_ICE40, SILINX_ECP5, SILINX_GOWIN, SILINX_XC7]) assert.deepEqual(simModelsOf(tool), ['postsynth', 'postpar'], tool.id);
  for (const tool of [VIVADO, NO_FLOW]) assert.deepEqual(simModelsOf(tool), [], tool.id);
});

test('#4751 web/js/tool-descriptors.js re-exports every name of core/tool-descriptors.js, the same values', async () => {
  const core = await import('../core/tool-descriptors.js'), web = await import('../web/js/tool-descriptors.js');
  assert.deepEqual(Object.keys(web).sort(), Object.keys(core).sort());
  for (const k of Object.keys(core)) assert.equal(web[k], core[k], k);
});

test('#4751 processSteps: the steps a process of the tree runs, its flow or its parent\'s and itself; none for the others', () => {
  assert.deepEqual(processSteps(SILINX, 'synth'), ['synth']);
  assert.deepEqual(processSteps(SILINX, 'impl'), ['synth', 'translate', 'map', 'par']);
  assert.deepEqual(processSteps(SILINX, 'bitgen'), ['synth', 'translate', 'map', 'par', 'bitgen']);
  assert.deepEqual(processSteps(SILINX, 'trce'), ['synth', 'translate', 'map', 'par', 'trce']);
  assert.deepEqual(processSteps(SILINX, 'posttrans'), ['synth', 'translate', 'posttrans']);
  assert.deepEqual(processSteps(SILINX, 'postsynth'), ['synth', 'postsynth']);
  // (a process of its own, not a step: none; a process the tree has not: none)
  for (const id of ['check', 'rtl', 'impact', 'no-such']) assert.equal(processSteps(SILINX, id), null, id);
  // (the Silinx toolchain's own tree: its flows, its models)
  assert.deepEqual(processSteps(SILINX_ICE40, 'postpar'), [...processSteps(SILINX_ICE40, 'par'), 'postpar']);
});
