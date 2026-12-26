// UI: the Design Summary's Device Utilization before an implementation: the target part's resources from
// the device model (packages/silinx-fpga/src/resources.js, #790), the family's own and their counts, in English and Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, writeWs, chromeOnly, tick } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
// (the summary's text as written: its cards' captions are shown in capitals, #1409, now that it is shown in Design, #8388)

// the utilization table's rows: [resource, available]
const UTILIZATION = () => {
  const t = [...document.querySelectorAll('.summary-table')].find((x) => /^(Device Utilization Summary|Resumo da Utilização do Dispositivo)/.test(x.querySelector('caption')?.textContent || ''));
  return t ? [...t.querySelectorAll('tr')].slice(1).map((r) => [r.cells[0].textContent, r.cells[2].textContent]) : null;
};

const shown = async (page, name) => {
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openSummary());   // (not opened with the project since #8388)
  await page.waitFor(() => window.SilinxApp.findDoc('summary') && document.querySelector('.summary-table caption'));
  return page.eval(UTILIZATION);
};

uiTest('Design Summary, not yet implemented: a Spartan-3E part\'s resources, its 24 global clock buffers, in Portuguese too (#790)', E, async (page) => {
  await makeProject(env, { name: 'ResS3e', template: 'blinky-fpga', board: 'basys2', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' } });
  assert.deepEqual(await shown(page, 'ResS3e'), [['Number of Slice Flip Flops', '4896'], ['Number of 4 input LUTs', '4896'], ['Number of occupied Slices', '2448'],
    ['Number of bonded IOBs', '92'], ['Number of RAMB16s', '12'], ['Number of MULT18X18SIOs', '12'], ['Number of BUFGMUXs', '24'], ['Number of DCMs', '4']]);
  assert.ok(await page.eval(() => [...document.querySelectorAll('.summary-table caption')].some((c) => c.textContent === 'Device Utilization Summary (not yet implemented)')));
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.waitFor(() => /Número de BUFGMUXs/.test(document.querySelector('.doc:not([hidden])')?.textContent || ''), [], { what: 'the summary in Portuguese' });
    const pt = await page.eval(UTILIZATION);
    assert.deepEqual(pt.map((r) => r[0]), ['Número de Flip Flops de Slice', 'Número de LUTs de 4 entradas', 'Número de Slices ocupadas', 'Número de IOBs ligados a pinos',
      'Número de RAMB16s', 'Número de MULT18X18SIOs', 'Número de BUFGMUXs', 'Número de DCMs']);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
});

uiTest('Design Summary, not yet implemented: a Spartan-6 part\'s own resources (block RAM halves, DSP, PLL, BUFIO2, BUFH, MCB), none of the Spartan-3E\'s (#790)', E, async (page) => {
  await makeProject(env, { name: 'ResS6', template: 'blinky-fpga', board: 'nexys3' });
  assert.deepEqual(await shown(page, 'ResS6'), [['Number of Slice Registers', '18224'], ['Number of Slice LUTs', '9112'], ['Number of occupied Slices', '2278'],
    ['Number of bonded IOBs', '232'], ['Number of RAMB16BWERs', '32'], ['Number of RAMB8BWERs', '64'], ['Number of DSP48A1s', '32'],
    ['Number of BUFG/BUFGMUXs', '16'], ['Number of BUFIO2/BUFIO2_2CLKs', '32'], ['Number of BUFHs', '128'], ['Number of DCM/DCM_CLKGENs', '4'],
    ['Number of PLL_ADVs', '2'], ['Number of MCBs', '2']]);
});

// the table's rows with their used and percent: [resource, used, available, percent, over 100 % (status-bad)]
const ROWS = () => {
  const t = [...document.querySelectorAll('.summary-table')].find((x) => /^(Device Utilization Summary|Resumo da Utilização do Dispositivo)/.test(x.querySelector('caption')?.textContent || ''));
  return [...t.querySelectorAll('tr')].slice(1).map((r) => [r.cells[0].textContent, r.cells[1].textContent, r.cells[2].textContent, r.cells[3].textContent, r.cells[3].classList.contains('status-bad')]);
};
const CAPTION = () => [...document.querySelectorAll('.summary-table caption')].map((c) => c.textContent).find((c) => /^(Device Utilization|Resumo da Utilização)/.test(c));
// a Silinx toolchain run's reports (build/reports.json, server/open-flow.js openReports): the synthesis of 5 block RAMs on
// the XC3S100E (test/resource-check.test.js), failed there; and with a MAP of 5 block RAMs and 5 multipliers, failed at MAP
const SYNTH = { tool: 'Yosys', cells: 47, warnings: 0, errors: 1, utilization: [
  { id: 'luts', name: 'Number of 4 input LUTs', used: 15, total: 1920, percent: 1 }, { id: 'ramb16', name: 'Number of RAMB16s', used: 5, total: 4, percent: 125 },
  { id: 'bufgmux', name: 'Number of GCLKs', used: 1, total: 24, percent: 4 }, { id: 'iob', name: 'Number of IOs', used: 26, total: 83, percent: 31 }] };
const MAP = { errors: 2, warnings: 0, utilization: [['ffs', 'Number of Slice Flip Flops', 0, 1920], ['luts', 'Number of 4 input LUTs', 20, 1920], ['slices', 'Number of occupied Slices', 10, 960],
  ['iob', 'Number of bonded IOBs', 47, 83], ['ramb16', 'Number of RAMB16s', 5, 4], ['mult18x18', 'Number of MULT18X18SIOs', 5, 4], ['bufgmux', 'Number of BUFGMUXs', 1, 24], ['dcm', 'Number of DCMs', 0, 2]]
  .map(([id, name, used, total]) => ({ id, name, used, total, percent: Math.round((100 * used) / total) })) };
const reports = (extra) => JSON.stringify({ source: 'open', top: 'top', synthesis: SYNTH, ...extra, simModels: {}, files: {}, summary: { synthesized: true, mapped: !!extra.map } });

uiTest('Design Summary after a synthesis over the XC3S100E\'s block RAMs: every resource used of available, the block RAMs over 100 % in red; in Portuguese too (#795)', E, async (page) => {
  await makeProject(env, { name: 'ResOver', template: 'blinky-fpga', board: 'basys2', device: { family: 'spartan3e', part: 'xc3s100e', package: 'cp132', speed: '-4' } });
  await writeWs(env, 'ResOver', 'build/reports.json', reports({}));
  await page.openProject('ResOver');
  await page.eval(() => window.SilinxApp.openSummary());   // (not opened with the project since #8388)
  await page.waitFor(() => window.SilinxApp.findDoc('summary') && /after synthesis/.test(document.querySelector('.doc:not([hidden])')?.textContent || ''), [], { what: 'the summary after synthesis' });
  assert.equal(await page.eval(CAPTION), 'Device Utilization Summary (after synthesis)');
  assert.deepEqual(await page.eval(ROWS), [['Number of Slice Flip Flops', '0', '1920', '0%', false], ['Number of 4 input LUTs', '15', '1920', '1%', false], ['Number of occupied Slices', '-', '960', '', false],
    ['Number of bonded IOBs', '26', '83', '31%', false], ['Number of RAMB16s', '5', '4', '125%', true], ['Number of MULT18X18SIOs', '0', '4', '0%', false],
    ['Number of BUFGMUXs', '1', '24', '4%', false], ['Number of DCMs', '0', '2', '0%', false]]);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.waitFor(() => /após a síntese/.test(document.querySelector('.doc:not([hidden])')?.textContent || ''), [], { what: 'the summary in Portuguese' });
    assert.equal(await page.eval(CAPTION), 'Resumo da Utilização do Dispositivo (após a síntese)');
    assert.deepEqual((await page.eval(ROWS)).find((r) => r[0] === 'Número de RAMB16s'), ['Número de RAMB16s', '5', '4', '125%', true]);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
});

uiTest('Design Summary after a MAP over the XC3S100E\'s block RAMs and multipliers: MAP\'s rows, both over 100 % in red (#795)', E, async (page) => {
  await makeProject(env, { name: 'ResOverMap', template: 'blinky-fpga', board: 'basys2', device: { family: 'spartan3e', part: 'xc3s100e', package: 'cp132', speed: '-4' } });
  await writeWs(env, 'ResOverMap', 'build/reports.json', reports({ map: MAP }));
  await page.openProject('ResOverMap');
  await page.eval(() => window.SilinxApp.openSummary());   // (not opened with the project since #8388)
  await page.waitFor(() => window.SilinxApp.findDoc('summary') && /Silinx toolchain\)/.test(document.querySelector('.doc:not([hidden])')?.textContent || ''), [], { what: 'the summary after MAP' });
  assert.equal(await page.eval(CAPTION), 'Device Utilization Summary (Silinx toolchain)');
  assert.deepEqual(await page.eval(ROWS), [['Number of Slice Flip Flops', '0', '1920', '0%', false], ['Number of 4 input LUTs', '20', '1920', '1%', false], ['Number of occupied Slices', '10', '960', '1%', false],
    ['Number of bonded IOBs', '47', '83', '57%', false], ['Number of RAMB16s', '5', '4', '125%', true], ['Number of MULT18X18SIOs', '5', '4', '125%', true],
    ['Number of BUFGMUXs', '1', '24', '4%', false], ['Number of DCMs', '0', '2', '0%', false]]);
});

uiTest('Design Summary, not yet implemented: a Spartan-3 part\'s 8 global clock buffers (#821)', E, async (page) => {
  await makeProject(env, { name: 'ResS3', template: 'blinky-fpga', board: 's3-starter' });
  assert.deepEqual(await shown(page, 'ResS3'), [['Number of Slice Flip Flops', '3840'], ['Number of 4 input LUTs', '3840'], ['Number of occupied Slices', '1920'],
    ['Number of bonded IOBs', '173'], ['Number of BUFGMUXs', '8']]);
});

uiTest('#1103 Design Summary: a PERIOD on a clock with no path between two flip-flops: met, "no path between flip-flops to time", no period of 0 ns', E, async (page) => {
  await makeProject(env, { name: 'NoPaths', template: 'blinky-fpga' });
  const timing = { met: true, timingErrors: 0, score: null, minPeriodNs: null, maxFreqMHz: null, clocks: [],
    constraints: [{ name: 'PERIOD clk', constraint: 'PERIOD 20 ns on clk', required: 20, minPeriodNs: null, maxFreqMHz: null, timingErrors: 0, slackNs: 20 }] };
  await writeWs(env, 'NoPaths', 'build/reports.json', JSON.stringify({ source: 'open', top: 'top', synthesis: SYNTH, map: MAP, timing, simModels: {}, files: {}, summary: { synthesized: true, mapped: true, routed: true } }));
  await page.openProject('NoPaths');
  await page.eval(() => window.SilinxApp.openSummary());   // (not opened with the project since #8388)
  await page.waitFor(() => /Timing \(post Place & Route/.test(document.querySelector('.doc:not([hidden])')?.textContent || ''), [], { what: 'the summary\'s timing' });
  const rows = await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .summary-table')].find((t) => /^Timing/.test(t.caption?.textContent || ''))
    .querySelectorAll('tr').values().map((r) => [...r.children].map((c) => c.textContent)).toArray());
  assert.deepEqual(rows, [['Timing Constraints', 'All constraints met'], ['PERIOD clk', 'PERIOD 20 ns on clk — met, no path between flip-flops to time']]);
});

// an AMD Vivado run's reports (#1649, server/vivado.js collectVivadoReports) on the Nexys A7's XC7A100T: Vivado's rows, its
// timing summary, its DRC and its reports' names
const VIVADO_UTIL = [['Slice LUTs', 85, 63400], ['Slice Registers', 130, 126800], ['Slice', 51, 15850], ['Bonded IOB', 29, 210], ['BUFGCTRL', 1, 32]]
  .map(([name, used, total]) => ({ name, used, total, percent: +(100 * used / total).toFixed(2), level: 0 }));
const vivadoReports = (drc) => JSON.stringify({ source: 'vivado', top: 'top', synthesis: { utilization: [...VIVADO_UTIL, { name: 'LUT as Logic', used: 85, total: 63400, percent: 0.13, level: 1 }], warnings: 0, errors: 0 },
  map: { utilization: VIVADO_UTIL }, par: { routed: true, unroutedSignals: 0 }, drc,
  timing: { met: false, timingErrors: 3, minPeriodNs: 10.62, maxFreqMHz: 94.162, constraints: [{ name: 'sys_clk_pin', constraint: 'create_clock sys_clk_pin period 10 ns', timingErrors: 3, minPeriodNs: 10.62 }] },
  summary: { synthesized: true, mapped: true, routed: true } });
const TABLE = (title) => [...document.querySelectorAll('.doc:not([hidden]) .summary-table')].find((t) => t.caption?.textContent === title)
  ?.querySelectorAll('tr').values().map((r) => [...r.children].map((c) => c.textContent)).toArray();

uiTest('#1649 Design Summary of an AMD Vivado run (a 7-series device): Vivado\'s rows, its timing, its DRC, its reports; in Portuguese too', E, async (page) => {
  await makeProject(env, { name: 'Viv7', template: 'blinky-fpga', device: { family: 'artix7', part: 'xc7a100t', package: 'csg324', speed: '-1' } });
  await writeWs(env, 'Viv7', 'build/reports.json', vivadoReports({ checks: 1, rules: [{ rule: 'CFGBVS-1', severity: 'Warning', description: 'Missing CFGBVS and CONFIG_VOLTAGE Design Properties', checks: 1 }] }));
  await page.openProject('Viv7');
  await page.eval(() => window.SilinxApp.openSummary());   // (not opened with the project since #8388)
  await page.waitFor(() => window.SilinxApp.findDoc('summary') && /AMD Vivado\)/.test(document.querySelector('.doc:not([hidden])')?.textContent || ''), [], { what: 'the summary of the Vivado run' });
  assert.equal(await page.eval(CAPTION), 'Device Utilization Summary (AMD Vivado)');
  assert.deepEqual(await page.eval(ROWS), [['Slice LUTs', '85', '63400', '0.13%', false], ['Slice Registers', '130', '126800', '0.1%', false], ['Slice', '51', '15850', '0.32%', false],
    ['Bonded IOB', '29', '210', '13.81%', false], ['BUFGCTRL', '1', '32', '3.13%', false]]);
  assert.deepEqual(await page.eval(TABLE, 'Timing (post Place & Route)'), [['Timing Constraints', 'Not met (3 failing endpoints)'], ['Minimum period', '10.62 ns (maximum frequency 94.162 MHz)'],
    ['sys_clk_pin', 'create_clock sys_clk_pin period 10 ns — 3 errors, 10.62 ns']]);
  assert.deepEqual(await page.eval(TABLE, 'Design Rule Check'), [['CFGBVS-1', 'Warning: Missing CFGBVS and CONFIG_VOLTAGE Design Properties (1)']]);
  assert.deepEqual((await page.eval(TABLE, 'Detailed Reports')).map((r) => r[0]), ['Report Name', 'Synthesis Utilization Report', 'Utilization Report', 'Route Status Report', 'Timing Summary Report', 'DRC Report', 'Vivado Log']);
  assert.match(await page.eval(() => document.querySelector('.doc:not([hidden])').textContent), /AMD Vivado 2025\.2 flow[\s\S]*synthesis and implementation of the 7-series use AMD Vivado 2025\.2/);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.waitFor(() => /AMD Vivado\)/.test(document.querySelector('.doc:not([hidden])')?.textContent || '') && /Resumo da Utilização/.test(document.querySelector('.doc:not([hidden])')?.textContent || ''), [], { what: 'the summary in Portuguese' });
    assert.equal(await page.eval(CAPTION), 'Resumo da Utilização do Dispositivo (AMD Vivado)');
    assert.deepEqual(await page.eval(TABLE, 'Verificação das Regras de Projeto'), [['CFGBVS-1', 'Warning: Missing CFGBVS and CONFIG_VOLTAGE Design Properties (1)']]);
    const text = await page.eval(() => document.querySelector('.doc:not([hidden])').textContent);
    for (const s of ['Não cumpridas (3 terminais em falha)', 'Relatório de Utilização da Síntese', 'Relatório do Estado do Encaminhamento', 'Relatório Resumo da Temporização', 'Relatório de DRC', 'Registo do Vivado', 'a síntese e a implementação da série 7 usam o AMD Vivado 2025.2'])
      assert.ok(text.includes(s), s);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
  // a DRC with nothing found
  await writeWs(env, 'Viv7', 'build/reports.json', vivadoReports({ checks: 0, rules: [] }));
  await page.openProject('Viv7');
  await page.eval(() => window.SilinxApp.openSummary());   // (not opened with the project since #8388)
  await page.waitFor((t) => /No violations/.test(document.querySelector('.doc:not([hidden])')?.textContent || ''), [], { what: 'the DRC with no violation' });
  assert.deepEqual(await page.eval(TABLE, 'Design Rule Check'), [['DRC', 'No violations']]);
});

// the logic analyzer inserted at Implement (#3176): its table, from the report's capture (core/flow-ide.js captureReport)
const CAPTURE = { probes: [{ path: 'u_knight.count', width: 8 }, { path: 'u_knight.dir', width: 1 }], clock: 'clk', width: 9, depth: 1024, pre: 64,
  trigger: 'u_knight.dir rises and u_knight.count = 20', combine: 'and', conditions: [{ path: 'u_knight.dir', op: 'rise' }, { path: 'u_knight.count', op: '=', value: '20' }],
  blocks: 1, link: 'JTAG USER1 (BSCAN_SPARTAN3)' };
const CAPTURE_ROWS = () => {
  const t = document.querySelector('.summary-capture');
  return t && [t.querySelector('caption').textContent, ...[...t.querySelectorAll('tr')].map((r) => [r.cells[0].textContent, r.cells[1].textContent])];
};

uiTest('#3176 Design Summary: the logic analyzer inserted at Implement, its probes, samples, trigger, block RAMs and link; in Portuguese too; none without a capture', E, async (page) => {
  await makeProject(env, { name: 'Capture', template: 'blinky-fpga', board: 'basys2' });
  await writeWs(env, 'Capture', 'build/reports.json', reports({ map: MAP, capture: CAPTURE }));
  await page.openProject('Capture');
  await page.eval(() => window.SilinxApp.openSummary());   // (not opened with the project since #8388)
  await page.waitFor(() => window.SilinxApp.findDoc('summary') && document.querySelector('.summary-capture'), [], { what: 'the logic analyzer\'s table' });
  assert.deepEqual(await page.eval(CAPTURE_ROWS), ['Logic Analyzer', ['Probes', 'u_knight.count [8], u_knight.dir'], ['Samples', '9 bits × 1024 samples on clk, 64 before the trigger'],
    ['Trigger', 'u_knight.dir rises and u_knight.count = 20'], ['Block RAMs', '1 block RAM(s), in the utilization above'], ['Link', 'JTAG USER1 (BSCAN_SPARTAN3)']]);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.waitFor(() => /Analisador Lógico/.test(document.querySelector('.doc:not([hidden])')?.textContent || ''), [], { what: 'the table in Portuguese' });
    assert.deepEqual(await page.eval(CAPTURE_ROWS), ['Analisador Lógico', ['Sondas', 'u_knight.count [8], u_knight.dir'], ['Amostras', '9 bits × 1024 amostras em clk, 64 antes do disparo'],
      ['Disparo', 'u_knight.dir sobe e u_knight.count = 20'], ['Block RAMs (memórias)', '1 RAM(s) de bloco, na utilização acima'], ['Ligação', 'JTAG USER1 (BSCAN_SPARTAN3)']]);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
  // (#9994: a small capture, its samples in distributed RAM)
  await makeProject(env, { name: 'SmallCapture', template: 'blinky-fpga', board: 'basys2' });
  await writeWs(env, 'SmallCapture', 'build/reports.json', reports({ map: MAP, capture: { ...CAPTURE, depth: 16, pre: 2, blocks: 0 } }));
  await page.openProject('SmallCapture');
  await page.eval(() => window.SilinxApp.openSummary());
  const small = text => page.waitFor((t) => document.querySelector('.doc:not([hidden]) .summary-capture')?.textContent.includes(t), [text], { what: text });
  await small('None: the samples are in distributed RAM');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try { await small('Nenhuma: as amostras estão em RAM distribuída'); } finally { await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); }); }
  // (a run with no capture: no table)
  await makeProject(env, { name: 'NoCapture', template: 'blinky-fpga', board: 'basys2' });
  await writeWs(env, 'NoCapture', 'build/reports.json', reports({ map: MAP }));
  await page.openProject('NoCapture');
  await page.eval(() => window.SilinxApp.openSummary());   // (not opened with the project since #8388)
  await page.waitFor(() => window.SilinxApp.findDoc('summary') && /Silinx toolchain\)/.test(document.querySelector('.doc:not([hidden])')?.textContent || ''), [], { what: 'the summary' });
  assert.equal(await page.eval(() => document.querySelector('.summary-capture')), null);
});

// an iCE40 run's reports (#2300: nextpnr's own, open-flow-ice40.js, nextpnr-timing.js): nextpnr's resources, its timing (a clock
// its PCF constrains, another no constraint asks for), its Static Timing Report among the reports
const ICE40_REPORTS = JSON.stringify({ source: 'open', top: 'blinky', synthesis: { tool: 'Yosys', cells: 70, warnings: 0, errors: 0, utilization: [] },
  map: { utilization: [['ICESTORM_LC', 29, 5280], ['SB_GB', 2, 8], ['SB_IO', 4, 39]].map(([name, used, total]) => ({ name, used, total, percent: Math.round((100 * used) / total) })), warnings: 0, errors: 0 },
  par: { routed: true, unroutedSignals: 0, done: true, engine: 'nextpnr', fmax: [{ clock: 'clk', achieved: 79.74, constraint: 12 }, { clock: 'slow', achieved: 120.5, constraint: 12 }], constraintsMet: true },
  timing: { met: true, timingErrors: 0, score: null, minPeriodNs: 12.541, maxFreqMHz: 79.74, engine: 'nextpnr',
    clocks: [{ clock: 'clk', minPeriodNs: 12.541, maxFreqMHz: 79.74, constraintMHz: 12 }, { clock: 'slow', minPeriodNs: 8.299, maxFreqMHz: 120.5, constraintMHz: null }],
    constraints: [{ name: 'clock clk', constraint: 'clk at 12 MHz (83.333 ns)', required: 83.333, constraintMHz: 12, minPeriodNs: 12.541, maxFreqMHz: 79.74, timingErrors: 0, slackNs: 70.792 }] },
  bit: { path: 'build/blinky.bin', size: 104090 }, simModels: {}, files: { routed: 'build/open/routed.asc', timing: 'build/open/timing.txt', paths: 'build/open/paths.json' },
  summary: { synthesized: true, mapped: true, routed: true, bitstream: true } });

uiTest('#2300 Design Summary of an iCE40 run: nextpnr\'s resources, its timing (a clock constrained, one with none), its Static Timing Report; in Portuguese too', E, async (page) => {
  await makeProject(env, { name: 'Ice40Sum', template: 'blinky-fpga', device: { family: 'ice40', part: 'ice40up5k', package: 'sg48', speed: '' }, synthTool: 'silinx' });
  await writeWs(env, 'Ice40Sum', 'build/reports.json', ICE40_REPORTS);
  await page.openProject('Ice40Sum');
  await page.eval(() => window.SilinxApp.openSummary());   // (not opened with the project since #8388)
  const title = 'Timing (post Place & Route, nextpnr\'s analysis)';
  await page.waitFor((x) => window.SilinxApp.findDoc('summary') && (document.querySelector('.doc:not([hidden])')?.textContent || '').includes(x), [title], { what: 'the summary\'s timing' });
  assert.equal(await page.eval(CAPTION), 'Device Utilization Summary (Silinx toolchain)');
  assert.deepEqual(await page.eval(ROWS), [['ICESTORM_LC', '29', '5280', '1%', false], ['SB_GB', '2', '8', '25%', false], ['SB_IO', '4', '39', '10%', false]]);
  assert.deepEqual(await page.eval(TABLE, title), [['Timing Constraints', 'All constraints met'], ['Minimum period', '12.541 ns (maximum frequency 79.74 MHz)'],
    ['clock clk', 'clk at 12 MHz (83.333 ns) — met, 12.541 ns'], ['clock slow', '120.5 MHz (8.299 ns) — no constraint']]);
  assert.deepEqual(await page.eval(TABLE, 'Detailed Reports'), [['Report Name', 'Status'], ['Synthesis Report (Yosys)', 'Current'], ['Routed Design (ASC)', 'Current'], ['Static Timing Report', 'Current']]);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    const pt = 'Temporização (após Posicionar e Encaminhar, análise do nextpnr)';
    await page.waitFor((x) => (document.querySelector('.doc:not([hidden])')?.textContent || '').includes(x), [pt], { what: 'the summary in Portuguese' });
    const rows = await page.eval(TABLE, pt);
    assert.deepEqual(rows, [['Restrições de Temporização', 'Todas as restrições cumpridas'], ['Período mínimo', '12.541 ns (frequência máxima 79.74 MHz)'],
      ['relógio clk', 'clk a 12 MHz (83.333 ns) — cumprida, 12.541 ns'], ['relógio slow', '120.5 MHz (8.299 ns) — sem restrição']]);
    assert.ok((await page.eval(TABLE, 'Relatórios Detalhados')).some((r) => r[0] === 'Relatório de Temporização Estática'));
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
});

// #9903: paths between two clocks no check timed: not 'All constraints met', the pairs named
uiTest('#9903 Design Summary: the constraints met on the paths timed, the clocks not timed against each other; in Portuguese too', E, async (page) => {
  await makeProject(env, { name: 'UntimedSum', template: 'blinky-fpga', device: { family: 'ice40', part: 'ice40up5k', package: 'sg48', speed: '' }, synthTool: 'silinx' });
  const rep = JSON.parse(ICE40_REPORTS);
  rep.timing.untimed = [['clk', 'slow'], ['clk', 'rx']];
  rep.timing.untimedBlocks = { shiftRegisters: 2, lutRams: 1, blockRams: 3, dsps: 4, ioRegisters: 5 };   // (#9916: the 7-series' alone)
  await writeWs(env, 'UntimedSum', 'build/reports.json', JSON.stringify(rep));
  await page.openProject('UntimedSum');
  await page.eval(() => window.SilinxApp.openSummary());
  const title = 'Timing (post Place & Route, nextpnr\'s analysis)';
  await page.waitFor((x) => window.SilinxApp.findDoc('summary') && (document.querySelector('.doc:not([hidden])')?.textContent || '').includes(x), [title], { what: 'the summary\'s timing' });
  assert.deepEqual((await page.eval(TABLE, title)).slice(0, 7), [['Timing Constraints', 'Met on the paths timed'], ['Paths not timed', 'clk ↔ slow, clk ↔ rx'],
    ['Paths not timed', 'some of 2 shift register(s) made of LUTs'], ['Paths not timed', 'some of 1 LUT RAM(s)'], ['Paths not timed', 'some of 3 RAMB36E1(s)'],
    ['Paths not timed', 'some of 4 DSP48E1(s) with registers'], ['Paths not timed', 'some of 5 DDR register(s) or SERDES of the pins']]);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    const pt = 'Temporização (após Posicionar e Encaminhar, análise do nextpnr)';
    await page.waitFor((x) => (document.querySelector('.doc:not([hidden])')?.textContent || '').includes(x), [pt], { what: 'the summary in Portuguese' });
    assert.deepEqual((await page.eval(TABLE, pt)).slice(0, 7), [['Restrições de Temporização', 'Cumpridas nos caminhos analisados'], ['Caminhos não analisados', 'clk ↔ slow, clk ↔ rx'],
      ['Caminhos não analisados', 'alguns de 2 registo(s) de deslocamento feito(s) de LUTs'], ['Caminhos não analisados', 'alguns de 1 RAM(s) de LUTs'], ['Caminhos não analisados', 'alguns de 3 RAMB36E1'],
      ['Caminhos não analisados', 'alguns de 4 DSP48E1 com registos'], ['Caminhos não analisados', 'alguns de 5 registo(s) DDR ou SERDES dos pinos']]);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
});

// #10898: pads timed with another I/O standard's delay: not 'All constraints met' over an OFFSET that counts one, the pads named
uiTest('#10898 Design Summary: the constraints met with pads whose delay was not measured, those pads by I/O standard; in Portuguese too', E, async (page) => {
  await makeProject(env, { name: 'UnmeasuredSum', template: 'blinky-fpga', device: { family: 'ice40', part: 'ice40up5k', package: 'sg48', speed: '' }, synthTool: 'silinx' });
  const rep = JSON.parse(ICE40_REPORTS);
  rep.timing.unmeasured = { pads: [{ dir: 'out', standard: 'SSTL18_I', pads: ['q', 'r'] }, { dir: 'in', standard: 'HSTL_I', pads: ['d'] }], constraints: 1 };
  await writeWs(env, 'UnmeasuredSum', 'build/reports.json', JSON.stringify(rep));
  await page.openProject('UnmeasuredSum');
  await page.eval(() => window.SilinxApp.openSummary());
  const title = 'Timing (post Place & Route, nextpnr\'s analysis)';
  await page.waitFor((x) => window.SilinxApp.findDoc('summary') && (document.querySelector('.doc:not([hidden])')?.textContent || '').includes(x), [title], { what: 'the summary\'s timing' });
  assert.deepEqual((await page.eval(TABLE, title)).slice(0, 3), [['Timing Constraints', 'Met, with pads whose delay was not measured'], ['Pad delays not measured', 'SSTL18_I: q, r'], ['Pad delays not measured', 'HSTL_I: d']]);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    const pt = 'Temporização (após Posicionar e Encaminhar, análise do nextpnr)';
    await page.waitFor((x) => (document.querySelector('.doc:not([hidden])')?.textContent || '').includes(x), [pt], { what: 'the summary in Portuguese' });
    assert.deepEqual((await page.eval(TABLE, pt)).slice(0, 2), [['Restrições de Temporização', 'Cumpridas, com pinos cujo atraso não foi medido'], ['Atrasos de pinos não medidos', 'SSTL18_I: q, r']]);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
});

// #9372, #9373: no constraint asks for any clock (the timing's met null): said so, not 'All constraints met'
uiTest('#9372 Design Summary of a run with no clock constraint: No clock constraint, the clock\'s frequency alone; in Portuguese too', E, async (page) => {
  const rep = JSON.parse(ICE40_REPORTS);
  Object.assign(rep.timing, { met: null, constraints: [], clocks: [{ clock: 'clk', minPeriodNs: 12.541, maxFreqMHz: 79.74, constraintMHz: null }] });
  await makeProject(env, { name: 'Ice40Free', template: 'blinky-fpga', device: { family: 'ice40', part: 'ice40up5k', package: 'sg48', speed: '' }, synthTool: 'silinx' });
  await writeWs(env, 'Ice40Free', 'build/reports.json', JSON.stringify(rep));
  await page.openProject('Ice40Free');
  await page.eval(() => window.SilinxApp.openSummary());
  const title = 'Timing (post Place & Route, nextpnr\'s analysis)';
  await page.waitFor((x) => window.SilinxApp.findDoc('summary') && (document.querySelector('.doc:not([hidden])')?.textContent || '').includes(x), [title], { what: 'the summary\'s timing' });
  assert.deepEqual(await page.eval(TABLE, title), [['Timing Constraints', 'No clock constraint'], ['Minimum period', '12.541 ns (maximum frequency 79.74 MHz)'], ['clock clk', '79.74 MHz (12.541 ns) — no constraint']]);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    const pt = 'Temporização (após Posicionar e Encaminhar, análise do nextpnr)';
    await page.waitFor((x) => (document.querySelector('.doc:not([hidden])')?.textContent || '').includes(x), [pt], { what: 'the summary in Portuguese' });
    assert.deepEqual((await page.eval(TABLE, pt))[0], ['Restrições de Temporização', 'Sem restrição de relógio']);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
});

// #4512, #4518: a Silinx toolchain run on a board of each family: the Device Utilization Summary's rows the family's own (the
// iCE40's and the Gowin's nextpnr cells alone, no Spartan row at 0 after them; the Spartan-3E's MAP rows and the part's
// resources MAP leaves out), and on the Nexys2 every value of the summary in Portuguese
const runOf = (map, timing) => JSON.stringify({ source: 'open', top: 'blinky', synthesis: { tool: 'Yosys', cells: 70, warnings: 0, errors: 0, utilization: [] },
  map: { utilization: map.map(([name, used, total]) => ({ name, used, total, percent: Math.round((100 * used) / total) })), warnings: 0, errors: 0 },
  par: { routed: true, unroutedSignals: 0 }, timing, simModels: {}, files: {}, summary: { synthesized: true, mapped: true, routed: true } });
const FAMILY_RUNS = [
  ['icebreaker', [['ICESTORM_LC', 184, 5280], ['SB_GB', 2, 8], ['SB_IO', 27, 39]], [['ICESTORM_LC', '184', '5280', '3%', false], ['SB_GB', '2', '8', '25%', false], ['SB_IO', '27', '39', '69%', false]]],
  ['tangnano9k', [['ALU', 26, 6480], ['DFF', 52, 6480], ['IOB', 15, 71], ['LUT4', 61, 8640], ['MUX2_LUT5', 4, 4320]],
    [['ALU', '26', '6480', '0%', false], ['DFF', '52', '6480', '1%', false], ['IOB', '15', '71', '21%', false], ['LUT4', '61', '8640', '1%', false], ['MUX2_LUT5', '4', '4320', '0%', false]]],
  ['nexys2', [['Number of Slice Flip Flops', 52, 9312], ['Number of 4 input LUTs', 110, 9312], ['Number of occupied Slices', 64, 4656], ['Number of bonded IOBs', 27, 232], ['Number of BUFGMUXs', 1, 24]],
    [['Number of Slice Flip Flops', '52', '9312', '1%', false], ['Number of 4 input LUTs', '110', '9312', '1%', false], ['Number of occupied Slices', '64', '4656', '1%', false],
      ['Number of bonded IOBs', '27', '232', '12%', false], ['Number of BUFGMUXs', '1', '24', '4%', false], ['Number of RAMB16s', '0', '20', '0%', false],
      ['Number of MULT18X18SIOs', '0', '20', '0%', false], ['Number of DCMs', '0', '4', '0%', false]]],
];
const S3E_TIMING = { met: true, timingErrors: 0, score: null, minPeriodNs: 6.781, maxFreqMHz: 147.471, clocks: [],
  constraints: [{ name: 'PERIOD clk', constraint: 'PERIOD 20 ns on clk', required: 20, minPeriodNs: 6.781, maxFreqMHz: 147.471, timingErrors: 0, slackNs: 13.219 }] };

uiTest('#4512 #4518 Design Summary of a Silinx toolchain run on the iCEBreaker, the Tang Nano 9K and the Nexys2: the family\'s own rows; on the Nexys2 its values in Portuguese', E, async (page) => {
  for (const [board, map, rows] of FAMILY_RUNS) {
    const name = `Family-${board}`;
    await makeProject(env, { name, template: 'blinky-fpga', board });
    await writeWs(env, name, 'build/reports.json', runOf(map, board === 'nexys2' ? S3E_TIMING : undefined));
    await page.openProject(name);
    await page.eval(() => window.SilinxApp.openSummary());   // (not opened with the project since #8388)
    await page.waitFor(() => window.SilinxApp.findDoc('summary') && /Silinx toolchain\)/.test(document.querySelector('.doc:not([hidden])')?.textContent || ''), [], { what: `the summary of the ${board} run` });
    assert.equal(await page.eval(CAPTION), 'Device Utilization Summary (Silinx toolchain)', board);
    assert.deepEqual(await page.eval(ROWS), rows, board);
  }
  const version = await page.eval(async () => { const v = await import('/core/version.js'); return `${v.PRODUCT} ${v.VERSION_LABEL}`; });
  assert.deepEqual((await page.eval(TABLE, 'Project Status'))[4], ['Product Version:', `${version} (Silinx toolchain, no ISE)`, 'Constraints:', 'nexys2/constraints/top.ucf']);
  assert.deepEqual(await page.eval(TABLE, 'Timing (post Place & Route, Silinx toolchain estimate)'), [['Timing Constraints', 'All constraints met'],
    ['Minimum period', '6.781 ns (maximum frequency 147.471 MHz)'], ['PERIOD clk', 'PERIOD 20 ns on clk — met, 6.781 ns']]);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.waitFor(() => /Resumo da Utilização/.test(document.querySelector('.doc:not([hidden])')?.textContent || ''), [], { what: 'the summary in Portuguese' });
    assert.equal(await page.eval(CAPTION), 'Resumo da Utilização do Dispositivo (toolchain Silinx)');
    assert.deepEqual((await page.eval(ROWS)).map((r) => r[0]), ['Número de Flip Flops de Slice', 'Número de LUTs de 4 entradas', 'Número de Slices ocupadas', 'Número de IOBs ligados a pinos',
      'Número de BUFGMUXs', 'Número de RAMB16s', 'Número de MULT18X18SIOs', 'Número de DCMs']);
    assert.deepEqual((await page.eval(TABLE, 'Estado do Projeto'))[4], ['Versão do Produto:', `${version} (toolchain Silinx, sem ISE)`, 'Restrições:', 'nexys2/constraints/top.ucf']);
    assert.deepEqual(await page.eval(TABLE, 'Temporização (após Posicionar e Encaminhar, estimativa da toolchain Silinx)'), [['Restrições de Temporização', 'Todas as restrições cumpridas'],
      ['Período mínimo', '6.781 ns (frequência máxima 147.471 MHz)'], ['PERIOD clk', 'PERIOD 20 ns em clk — cumprida, 6.781 ns']]);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
  // (no warning: in the browser's console, nor in Silinx's)
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
});

// #4287: the summary drawn as the project opens (no reports yet) is not what Design Summary shows after a run: openSummary
// resolved once the summary is drawn with the reports as they are then, and a refresh asked before it, answered after it
// (its reports older), drawn over nothing. The reports' requests held (CDP Fetch) and answered out of order.
uiTest('#4287 Design Summary: opened, its reports as they are now once it resolves; an older refresh answered later drawn over nothing; in Portuguese too', E, async (page) => {
  await makeProject(env, { name: 'LateReports', template: 'blinky-fpga', device: { family: 'ice40', part: 'ice40up5k', package: 'sg48', speed: '' }, synthTool: 'silinx' });
  await page.openProject('LateReports');
  await page.eval(() => window.SilinxApp.openSummary());   // (not opened with the project since #8388)
  const none = [['Report Name', 'Status'], ['Synthesis Report (Yosys)', ''], ['Routed Design (ASC)', ''], ['Static Timing Report', '']];
  // (a table's rows read until they are `rows`)
  const shows = async (title, rows) => {
    for (let i = 0; i < 400 && JSON.stringify(await page.eval(TABLE, title)) !== JSON.stringify(rows); i++) await tick(25);
    assert.deepEqual(await page.eval(TABLE, title), rows);
  };
  await shows('Detailed Reports', none);
  await tick(300);   // (the opening's refreshes answered)
  const held = [];
  const off = page.cdp.on((m) => { if (m.sessionId === page.sessionId && m.method === 'Fetch.requestPaused') held.push(m.params.requestId); });
  await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/projects/LateReports/reports', requestStage: 'Request' }] });
  const until = async (f, what) => { for (let i = 0; i < 400 && !f(); i++) await tick(25); assert.ok(f(), what); };
  try {
    // a refresh asked before the run's reports are written (as a run's, or a project's watch): its answer held
    await page.eval(() => { window.SilinxApp.findDoc('summary').refresh(); });
    await until(() => held.length === 1, 'the older refresh held');
    await writeWs(env, 'LateReports', 'build/reports.json', ICE40_REPORTS);
    await page.eval(() => { window.opened4287 = false; window.SilinxApp.openSummary().then(() => { window.opened4287 = true; }); });
    await until(() => held.length >= 2, 'Design Summary\'s refresh held');
    await tick(200);
    assert.equal(await page.eval(() => window.opened4287), false, 'openSummary resolved before its reports were read');
    for (const id of held.slice(1)) await page.send('Fetch.continueRequest', { requestId: id });
    await page.waitFor(() => window.opened4287, [], { what: 'openSummary resolved' });
    const current = [['Report Name', 'Status'], ['Synthesis Report (Yosys)', 'Current'], ['Routed Design (ASC)', 'Current'], ['Static Timing Report', 'Current']];
    assert.deepEqual(await page.eval(TABLE, 'Detailed Reports'), current, 'drawn when openSummary resolves');
    // the older refresh answered now, with no reports: dropped
    await page.send('Fetch.fulfillRequest', { requestId: held[0], responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from('{}').toString('base64') });
    await tick(300);
    assert.deepEqual(await page.eval(TABLE, 'Detailed Reports'), current, 'the older refresh not drawn over it');
  } finally {
    off();
    await page.send('Fetch.disable');
  }
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await shows('Relatórios Detalhados', [['Nome do Relatório', 'Estado'], ['Relatório de Síntese (Yosys)', 'Atual'], ['Projeto Encaminhado (ASC)', 'Atual'], ['Relatório de Temporização Estática', 'Atual']]);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
}, { skip: chromeOnly });

// #7538: the Programming File's Generated: the Silinx toolchain's .bit header carries a fixed date (2026/01/01 00:00:00, its
// writers': the same bitstream from one run to the next): the file's own time said, local, as bitgen writes it; an ISE
// bitstream's header date as it is
const GENERATED = () => [...[...document.querySelectorAll('.summary-table')].find((x) => /^(Programming File|Ficheiro de Programação)/.test(x.querySelector('caption')?.textContent || ''))?.querySelectorAll('tr') ?? []]
  .find((r) => /^(Generated|Gerado)/.test(r.cells[0]?.textContent || ''))?.cells[1]?.textContent ?? null;
uiTest('#7538 Design Summary\'s Programming File: Generated the bitstream file\'s time, not the Silinx toolchain\'s fixed header date; ISE\'s header as it is', E, async (page) => {
  await makeProject(env, { name: 'BitTime', template: 'blinky-fpga', board: 'basys2' });
  const at = new Date(2026, 11, 6, 9, 5, 7);
  const bit = (date, time) => ({ path: 'build/top.bit', size: 72000, mtime: at.toISOString(), header: { design: 'top.ncd', part: '3s250ecp132', date, time } });
  await writeWs(env, 'BitTime', 'build/reports.json', reports({ bit: bit('2026/01/01', '00:00:00') }));
  await page.openProject('BitTime');
  await page.eval(() => window.SilinxApp.openSummary());   // (not opened with the project since #8388)
  await page.eval(`window.__generated = ${GENERATED}`);
  await page.waitFor(() => window.SilinxApp.findDoc('summary') && window.__generated() !== null, [], { what: 'the Programming File' });
  assert.equal(await page.eval(GENERATED), '2026/12/06 09:05:07');
  // (an ISE run's: its header's own date)
  await makeProject(env, { name: 'BitTimeIse', template: 'blinky-fpga', board: 'basys2' });
  await writeWs(env, 'BitTimeIse', 'build/reports.json', JSON.stringify({ ...JSON.parse(reports({ bit: bit('2025/10/01', '10:11:20') })), source: 'ise' }));
  await page.openProject('BitTimeIse');
  await page.eval(() => window.SilinxApp.openSummary());   // (not opened with the project since #8388)
  await page.waitFor(() => window.SilinxApp.findDoc('summary') && window.__generated() === '2025/10/01 10:11:20', [], { what: 'ISE\'s date' });
});
