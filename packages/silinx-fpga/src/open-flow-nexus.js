// Silinx toolchain - the Lattice Nexus's back end (#9212), a family of open-flow-backends.js's, as the MachXO2's
// (open-flow-machxo2.js): Yosys's synth_lattice -family lifcl (lfd2nx), nextpnr-nexus's place and route into its FASM
// (open/routed.fasm), Project Oxide's prjoxide pack its bitstream (<top>.bit, Lattice's); the constraints are Lattice Radiant's
// PDC (pdc.js). nextpnr and prjoxide come through io.nextpnr.crosslinknx { run(args, files, onLine) -> files, pack(fasm) -> bytes }
// (nextpnr-nexus-io.js: YoWASP's package, @yowasp/nextpnr-nexus), the same for both families (io.nextpnr.certusnx the browser's
// flow worker's, by the project's family). What the measurement found (scripts/nexus-measure.mjs, docs/TOOLCHAIN.md):
// nextpnr-nexus places no port itself (every port needs its pin: an error here first, naming them); it keeps a PDC's clock on
// the port's net, not past its input buffer, and times the design at 12 MHz (the clocks asked given as --freq too); and a
// carry chain's feed-in CIN Yosys ties low is cut, as upstream nextpnr does since 2026-08 (nexusCarryIn). It routes by router1,
// as the GateMate's CCGM1A2 (open-flow-gatemate.js): router2 fails the clock's arc from the CrossLink-NX Evaluation Board's
// 12 MHz pad (L13, PCLKT1_2) to its DCC in the examples, whatever the seed ('Failed to route arc 0.0 of net clk_IB_I_O').
import { scriptSynthesis } from './synth-script.js';
import { PAD_CELLS } from './pad-cells.js';
import { PDC } from './pdc.js';
import { portBits, bitConstraints, portClocks, clockPortsOf } from './nextpnr-ports.js';
import { mountNextpnrTiming, nextpnrClocks, clockLine, clocksMet } from './nextpnr-timing.js';
import { CROSSLINKNX_PARTS, CERTUSNX_PARTS, NEXUS_SPEEDS, NEXUS_STEPS } from './open-flow-steps.js';
export { CROSSLINKNX_PARTS, CERTUSNX_PARTS, NEXUS_SPEEDS, NEXUS_STEPS };

// the synthesis's resources, from synth_lattice's Nexus cells (its I/O buffers IB, OB, OBZ and BB)
const sum = (counts, re) => Object.entries(counts).reduce((n, [t, k]) => n + (re.test(t) ? k : 0), 0);
export const nexusUtilization = counts => ({
  luts: sum(counts, /^(LUT4|INV)$/), flipFlops: sum(counts, /^FD1[PS]3[BDIJ]X$/), latches: 0, ios: sum(counts, /^(IB|OB|OBZ|BB)$/), carry: sum(counts, /^CCU2$/),
  muxes: sum(counts, /^WIDEFN9$/), distributedRam: sum(counts, /^DPR16X4$/), blockRam: sum(counts, /^(DP16K|PDP16K|PDPSC16K|SP16K)$/),
  multipliers: sum(counts, /^MULT/), clockBuffers: sum(counts, /^DCC$/), dcms: sum(counts, /^PLL$/), cells: sum(counts, /./),
});
const NAMES = { luts: 'Number of LUT4s', ffs: 'Number of flip-flops', iob: 'Number of IOs' };

const text = v => (typeof v === 'string' ? v : new TextDecoder().decode(v));
// (#9401) what nextpnr-nexus writes of a port besides its IO_TYPE, PULLMODE and SLEWRATE; no drive strength, open drain or clamp (measured on the LIFCL-40)
const WRITTEN = new Set(['GLITCHFILTER', 'DIFFRESISTOR', 'DIFFDRIVE', 'VREF']);
/** The attributes of the ports (pins: the PDC's, by port bit) that nextpnr-nexus takes and does not write, said port by port. */
export function nexusUnwritten(pins, bits) {
  return bits.flatMap(({ name }) => [...(pins[name]?.drive ? [['DRIVE', pins[name].drive]] : []), ...Object.entries(pins[name]?.pdc || {}).filter(([k]) => !WRITTEN.has(k))]
    .map(([k, v]) => `the port ${name}'s ${k}=${v} is not applied: nextpnr-nexus does not write it.`));
}

// a clock as the report names its net: the net out of the port's input buffer (clk_IB_I_O), or a global one -> clk
export const clockName = n => n.replace(/^\$glbnet\$/, '').replace(/\$.*$/, '').replace(/_IB_I_O$/, '');

/** nextpnr-nexus's --device of a part, its package and its speed: lifcl-40, bg400, -9 -> LIFCL-40-9BG400C. */
export const nexusDevice = (part, pkg, speed) => `${part}-${String(speed || '').replace(/^-/, '')}${pkg}c`.toUpperCase();

/** The carry chains' feed-in CCU2s (INIT0 0xFFFF: their CIN a don't care) with their CIN cut, as nextpnr-nexus does since
 *  YosysHQ/nextpnr's 'nexus: Disconnect CCU2 CIN when it's a don't care' (2026-08-11), after YoWASP's 0.11.825: Yosys's
 *  synth_lattice ties the feed-in's undriven CIN to 0, which 0.11.825 refuses ('CCU2 … CIN net … driven by non-CCU2 cell'). */
export function nexusCarryIn(netlist) {
  const d = JSON.parse(netlist);
  let cut = 0;
  for (const m of Object.values(d.modules || {})) {
    for (const c of Object.values(m.cells || {})) {
      if (c.type === 'CCU2' && c.parameters?.INIT0 === '0xFFFF' && c.connections?.CIN) { delete c.connections.CIN; cut++; }
    }
  }
  return cut ? JSON.stringify(d) : netlist;
}

function mountNexus(ctx, id, parts) {
  const { io, spec, log, report, top, ms, now, constraints, netlistText, StepError } = ctx;
  const device = String(spec.device || '').toLowerCase(), pkg = String(spec.pkg || '').toLowerCase();
  const timing = mountNextpnrTiming(ctx, { tool: 'nextpnr-nexus', clockName });
  let fasm = null;
  const fasmOrEarlier = () => {
    if (fasm == null) fasm = io.read('open/routed.fasm');
    if (fasm == null) throw new StepError('no routed design: run Place & Route first', [], '');
    return fasm;
  };
  // (the family's own, the browser's flow worker's; else the CrossLink-NX's, the local server's for both: one package)
  const tool = () => {
    const np = io.nextpnr?.[id] || io.nextpnr?.crosslinknx;
    if (!np) throw new StepError('nextpnr-nexus is not in this installation (io.nextpnr.crosslinknx)', [], 'Install it: npm install @yowasp/nextpnr-nexus');
    return np;
  };

  async function runPar() {
    if (!parts[device]) throw new StepError(`${spec.device}: not a part of nextpnr-nexus (${Object.keys(parts).join(', ')})`, [], '');
    if (!parts[device].includes(pkg)) throw new StepError(`${spec.device}: nextpnr-nexus has no ${String(spec.pkg).toUpperCase()} package of it (${parts[device].join(', ').toUpperCase()})`, [], '');
    if (!NEXUS_SPEEDS.includes(spec.speed)) throw new StepError(`${spec.device}: no speed grade of nextpnr-nexus (${NEXUS_SPEEDS.join(', ')})`, [], '');
    const t = now();
    const bits = portBits(netlistText(), top);
    const read = constraints(), each = read && bitConstraints(read, bits, io.ucfName || 'the PDC'), pdc = each && each.model;
    for (const w of each?.warnings || []) log(`WARNING:Place - ${w}`);
    const pins = pdc?.assignments || {};
    const free = bits.map(b => b.name).filter(p => !pins[p]?.loc);
    if (free.length) {
      throw new StepError(`nextpnr-nexus places no port itself: ${free.length === 1 ? 'the port' : 'the ports'} ${free.join(', ')} ${free.length === 1 ? 'has' : 'have'} no pin`,
        [], 'Give each port its pin in the PDC (ldc_set_location -site {<pin>} [get_ports {<port>}]), or remove it from the top.');
    }
    const { clocks: asked, warnings: lost } = portClocks(pdc?.clocks || [], bits, io.ucfName || 'the PDC');
    for (const w of [...lost, ...nexusUnwritten(pins, bits)]) log(`WARNING:Place - ${w}`);
    // (nextpnr-nexus keeps the PDC's clock on the port's net: the fastest clock asked is its target)
    const target = asked.length ? +Math.max(...asked.map(c => 1000 / c.period)).toFixed(6) : undefined;
    const args = ['--device', nexusDevice(device, pkg, spec.speed), '--json', 'netlist.json', '--pdc', 'design.pdc', '--fasm', 'routed.fasm',
      '--report', 'report.json', '--seed', String(spec.seed || 1), '--router', 'router1', '--timing-allow-fail',
      ...(target ? ['--freq', String(target)] : [])];
    const nextpnr = tool(), lines = [];
    let out;
    try {
      out = await nextpnr.run(args, { 'netlist.json': nexusCarryIn(netlistText()), 'design.pdc': PDC.write({ ...pdc, clocks: asked }) }, l => lines.push(l));
    } catch (e) {
      throw new StepError(`nextpnr-nexus failed: ${e.message}`, lines.filter(l => /^ERROR:/.test(l)), '');
    }
    const r = JSON.parse(text(out['report.json']));
    // (each port's clock against its own period, not nextpnr's target, the fastest's: #9402)
    const portOf = clockPortsOf(netlistText(), top, { type: 'IB', i: 'I', o: 'O' }), own = new Map(asked.map(c => [c.net, +(1000 / c.period).toFixed(2)]));
    const fmax = nextpnrClocks(r, lines, clockName, target).map(f => {
      const port = portOf.get(f.clock) ?? f.clock;
      return bits.some(b => b.name === port) ? { ...f, constraint: own.get(port) ?? null } : f;
    });
    // (nextpnr's own warning of a clock below its one target, not when the clock has no such constraint or meets its own)
    const failing = new Set(fmax.filter(f => f.constraint != null && f.achieved < f.constraint).map(f => f.clock));
    const falseFail = l => { const m = /^Warning: Max frequency for clock\s+'(.*)': .*\(FAIL at /.exec(l); return m && !failing.has(clockName(m[1])); };
    for (const l of lines.filter(l => /^Warning:/.test(l) && !falseFail(l))) log(`WARNING:Place - ${l.replace(/^Warning:\s*/, '')}`);
    fasm = text(out['routed.fasm']);
    report.files.routed = io.write('open/routed.fasm', fasm);
    const items = Object.entries(r.utilization || {}).filter(([, u]) => u.used).map(([name, u]) => ctx.util(name, u.used, u.available));
    report.map = { utilization: items, warnings: 0, errors: 0 };
    log('Device utilization (nextpnr-nexus):');
    for (const i of items) log(`  ${i.name}: ${i.used} out of ${i.total} ${i.percent}%`);
    for (const f of fmax) log(clockLine(f));
    report.par = { routed: true, unroutedSignals: 0, done: true, engine: 'nextpnr', fmax, constraintsMet: clocksMet(fmax) };
    timing.record(r, fmax);
    log(`Placed and routed by nextpnr-nexus in ${ms(t)}: ${report.files.routed}`);
  }

  async function runBitgen() {
    const bytes = await tool().pack(fasmOrEarlier());
    report.bit = { path: io.write(`${top}.bit`, bytes), size: bytes.length };
    log(`Bitstream: build/${top}.bit (${bytes.length} bytes, prjoxide)`);
  }

  return { steps: { translate: ctx.readNetlist, par: runPar, trce: timing.runTiming, bitgen: runBitgen } };
}

const backEnd = (id, parts, family) => ({
  id, mount: ctx => mountNexus(ctx, id, parts), steps: NEXUS_STEPS, constraints: PDC,
  synth: scriptSynthesis({ script: top => `synth_lattice -family ${family} -top ${top}`, utilization: nexusUtilization, pads: PAD_CELLS.nexus }),
  synthName: (rid, resource) => resource?.report || NAMES[rid] || rid,
});
export const CROSSLINKNX = backEnd('crosslinknx', CROSSLINKNX_PARTS, 'lifcl');
export const CERTUSNX = backEnd('certusnx', CERTUSNX_PARTS, 'lfd2nx');
