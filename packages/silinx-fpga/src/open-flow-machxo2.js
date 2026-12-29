// Silinx toolchain - the MachXO2's and MachXO3's back end (#6184), a family of open-flow-backends.js's, as the ECP5's
// (open-flow-ecp5.js): Yosys's synth_lattice -family xo2 (xo3), nextpnr-machxo2's place and route into Project Trellis's
// text configuration (open/routed.config), ecppack's bitstream (<top>.bit, Lattice's); the constraints are LPF (lpf.js).
// nextpnr and ecppack come through io.nextpnr.machxo2 { run(args, files, onLine) -> files, pack(config) -> bytes }
// (nextpnr-machxo2-io.js: YoWASP's package, @yowasp/nextpnr-machxo2), the same for both families (io.nextpnr.machxo3 the
// browser's flow worker's, by the project's family).
import { scriptSynthesis } from './synth-script.js';
import { PAD_CELLS } from './pad-cells.js';
import { LPF } from './lpf.js';
import { portBits, padsOfNoPort, bitConstraints } from './nextpnr-ports.js';
import { mountNextpnrTiming, nextpnrClocks, clockLine, clocksMet } from './nextpnr-timing.js';
import { MACHXO2_PARTS, MACHXO3_PARTS, MACHXO2_STEPS } from './open-flow-steps.js';
export { MACHXO2_PARTS, MACHXO3_PARTS, MACHXO2_STEPS };

// the synthesis's resources, from synth_lattice's cells (it leaves the I/O buffers to nextpnr: none counted)
const sum = (counts, re) => Object.entries(counts).reduce((n, [t, k]) => n + (re.test(t) ? k : 0), 0);
export const machxo2Utilization = counts => ({
  luts: sum(counts, /^LUT4$/), flipFlops: sum(counts, /^TRELLIS_FF$/), latches: 0, ios: sum(counts, /^TRELLIS_IO$/), carry: sum(counts, /^CCU2D$/),
  muxes: sum(counts, /^(PFUMX|L6MUX21)$/), distributedRam: sum(counts, /^TRELLIS_DPR16X4$/),
  blockRam: sum(counts, /^(DP8KC|PDPW8KC|SP8KC)$/), multipliers: 0, clockBuffers: sum(counts, /^DCCA$/), dcms: sum(counts, /^EHXPLLJ$/),
  cells: sum(counts, /./),
});
const NAMES = { luts: 'Number of LUT4s', ffs: 'Number of flip-flops', iob: 'Number of IOs' };

const text = v => (typeof v === 'string' ? v : new TextDecoder().decode(v));
// a clock as the report names its net: clk$TRELLIS_IO_IN$glb_clk (nextpnr-machxo2's global net from an input; the ECP5's
// $glbnet$clk$TRELLIS_IO_IN) -> clk
const clockName = n => n.replace(/^\$glbnet\$/, '').replace(/(\$TRELLIS_IO_IN)?(\$glb_clk)?$/, '');

/** nextpnr-machxo2's --device of a part, its package and its speed: lcmxo2-1200hc, tg100, -4 -> LCMXO2-1200HC-4TG100C. */
export const machxo2Device = (part, pkg, speed) => `${part}-${String(speed || '').replace(/^-/, '')}${pkg}c`.toUpperCase();

function mountMachxo2(ctx, id, parts) {
  const { io, spec, log, report, top, ms, now, constraints, netlistText, StepError } = ctx;
  const device = String(spec.device || '').toLowerCase(), pkg = String(spec.pkg || '').toLowerCase();
  const timing = mountNextpnrTiming(ctx, { tool: 'nextpnr-machxo2', clockName });
  let config = null;
  const configOrEarlier = () => {
    if (config == null) config = io.read('open/routed.config');
    if (config == null) throw new StepError('no routed design: run Place & Route first', [], '');
    return config;
  };
  // (the family's own, the browser's flow worker's; else the MachXO2's, the local server's for both: one package)
  const tool = () => {
    const np = io.nextpnr?.[id] || io.nextpnr?.machxo2;
    if (!np) throw new StepError('nextpnr-machxo2 is not in this installation (io.nextpnr.machxo2)', [], 'Install it: npm install @yowasp/nextpnr-machxo2');
    return np;
  };

  async function runPar() {
    if (!parts[device]) throw new StepError(`${spec.device}: not a part of nextpnr-machxo2 (${Object.keys(parts).join(', ')})`, [], '');
    if (!parts[device].includes(pkg)) throw new StepError(`${spec.device}: nextpnr-machxo2 has no ${String(spec.pkg).toUpperCase()} package of it (${parts[device].join(', ').toUpperCase()})`, [], '');
    if (!spec.speed) throw new StepError(`${spec.device}: no speed grade`, [], '');
    const t = now();
    const bits = portBits(netlistText(), top);
    const lost = padsOfNoPort(netlistText(), top);
    if (lost) throw new StepError(lost, [], '');
    const read = constraints(), each = read && bitConstraints(read, bits, io.ucfName || 'the LPF'), lpf = each && each.model;
    for (const w of each?.warnings || []) log(`WARNING:Place - ${w}`);
    const pins = lpf?.assignments || {};
    const free = bits.map(b => b.name).filter(p => !pins[p]?.loc);
    for (const p of free) log(`WARNING:Place - the port ${p} has no pin (LOCATE in the LPF): nextpnr places it anywhere.`);
    const args = ['--device', machxo2Device(device, pkg, spec.speed),
      '--json', 'netlist.json', '--textcfg', 'routed.config', '--report', 'report.json', '--seed', String(spec.seed || 1), '--timing-allow-fail',
      ...(lpf ? ['--lpf', 'design.lpf'] : []), ...(free.length ? ['--lpf-allow-unconstrained'] : [])];
    const nextpnr = tool(), lines = [];
    let out;
    try {
      out = await nextpnr.run(args, { 'netlist.json': netlistText(), ...(lpf && { 'design.lpf': LPF.write(lpf) }) }, l => lines.push(l));
    } catch (e) {
      throw new StepError(`nextpnr-machxo2 failed: ${e.message}`, lines.filter(l => /^ERROR:/.test(l)), '');
    }
    // (nextpnr-machxo2's own of a port with no pin, 'IO … is unconstrained in LPF', said above once)
    for (const l of lines.filter(l => /^Warning:/.test(l) && !/is unconstrained in LPF and will be automatically placed/.test(l))) log(`WARNING:Place - ${l.replace(/^Warning:\s*/, '')}`);
    const r = JSON.parse(text(out['report.json']));
    config = text(out['routed.config']);
    report.files.routed = io.write('open/routed.config', config);
    const items = Object.entries(r.utilization || {}).filter(([, u]) => u.used).map(([name, u]) => ctx.util(name, u.used, u.available));
    report.map = { utilization: items, warnings: 0, errors: 0 };
    log('Device utilization (nextpnr-machxo2):');
    for (const i of items) log(`  ${i.name}: ${i.used} out of ${i.total} ${i.percent}%`);
    const fmax = nextpnrClocks(r, lines, clockName);
    for (const f of fmax) log(clockLine(f));
    report.par = { routed: true, unroutedSignals: 0, done: true, engine: 'nextpnr', fmax, constraintsMet: clocksMet(fmax) };
    timing.record(r, fmax);
    log(`Placed and routed by nextpnr-machxo2 in ${ms(t)}: ${report.files.routed}`);
  }

  async function runBitgen() {
    const bytes = await tool().pack(configOrEarlier());
    report.bit = { path: io.write(`${top}.bit`, bytes), size: bytes.length };
    log(`Bitstream: build/${top}.bit (${bytes.length} bytes, ecppack)`);
  }

  return { steps: { translate: ctx.readNetlist, par: runPar, trce: timing.runTiming, bitgen: runBitgen } };
}

const backEnd = (id, parts, family) => ({
  id, mount: ctx => mountMachxo2(ctx, id, parts), steps: MACHXO2_STEPS, constraints: LPF,
  synth: scriptSynthesis({ script: top => `synth_lattice -family ${family} -top ${top}`, utilization: machxo2Utilization, pads: PAD_CELLS.trellis, offBuffers: true }),
  synthName: (rid, resource) => resource?.report || NAMES[rid] || rid,
});
export const MACHXO2 = backEnd('machxo2', MACHXO2_PARTS, 'xo2');
export const MACHXO3 = backEnd('machxo3', MACHXO3_PARTS, 'xo3');
