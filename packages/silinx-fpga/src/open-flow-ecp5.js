// Silinx toolchain - the ECP5's back end (#2302), a family of open-flow-backends.js's: Yosys's synth_ecp5, nextpnr-ecp5's
// place and route into Project Trellis's text configuration (open/routed.config), ecppack's bitstream (<top>.bit, Lattice's:
// no Xilinx header); the constraints are LPF (lpf.js). nextpnr and ecppack come through io.nextpnr.ecp5 { run(args, files,
// onLine) -> files, pack(config) -> bytes } (nextpnr-ecp5-io.js: YoWASP's package, @yowasp/nextpnr-ecp5).
import { scriptSynthesis } from './synth-script.js';
import { PAD_CELLS } from './pad-cells.js';
import { LPF } from './lpf.js';
import { portBits, padsOfNoPort, bitConstraints } from './nextpnr-ports.js';
import { mountNextpnrTiming, nextpnrClocks, clockLine, clocksMet } from './nextpnr-timing.js';
import { otherNetlist } from './nextpnr-netlist.js';
import { bestOfSeeds, netlistCells, seedPlan } from './nextpnr-seeds.js';
import { ECP5_PARTS, ECP5_STEPS } from './open-flow-steps.js';
export { ECP5_PARTS, ECP5_STEPS };

// the synthesis's resources, from synth_ecp5's cells (it leaves the I/O buffers to nextpnr: none counted)
const sum = (counts, re) => Object.entries(counts).reduce((n, [t, k]) => n + (re.test(t) ? k : 0), 0);
export const ecp5Utilization = counts => ({
  luts: sum(counts, /^LUT4$/), flipFlops: sum(counts, /^TRELLIS_FF$/), latches: 0, ios: sum(counts, /^TRELLIS_IO$/), carry: sum(counts, /^CCU2C$/),
  muxes: sum(counts, /^(PFUMX|L6MUX21)$/), distributedRam: sum(counts, /^TRELLIS_DPR16X4$/),
  blockRam: sum(counts, /^(DP16KD|PDPW16KD)$/), multipliers: sum(counts, /^MULT18X18D$/), clockBuffers: sum(counts, /^DCCA$/), dcms: sum(counts, /^EHXPLLL$/),
  cells: sum(counts, /./),
});
const NAMES = { luts: 'Number of LUT4s', ffs: 'Number of flip-flops', iob: 'Number of IOs' };

const text = v => (typeof v === 'string' ? v : new TextDecoder().decode(v));
// a clock as the report names its net: $glbnet$clk$TRELLIS_IO_IN (a global net from an input) -> clk
const clockName = n => n.replace(/^\$glbnet\$/, '').replace(/\$TRELLIS_IO_IN$/, '');

/** nextpnr-ecp5's speed grade of a device: its speed ('-6') or 6. */
const speedOf = spec => String(spec.speed || '').replace(/^-/, '') || '6';

function mountEcp5(ctx) {
  const { io, spec, log, report, top, ms, now, constraints, netlistText, StepError } = ctx;
  const device = String(spec.device || '').toLowerCase();
  const timing = mountNextpnrTiming(ctx, { tool: 'nextpnr-ecp5', clockName });
  let config = null;
  const configOrEarlier = () => {
    if (config == null) config = io.read('open/routed.config');
    if (config == null) throw new StepError('no routed design: run Place & Route first', [], '');
    return config;
  };
  const tool = () => {
    if (!io.nextpnr?.ecp5) throw new StepError('nextpnr-ecp5 is not in this installation (io.nextpnr.ecp5)', [], 'Install it: npm install @yowasp/nextpnr-ecp5');
    return io.nextpnr.ecp5;
  };

  async function runPar() {
    if (!ECP5_PARTS[device]) throw new StepError(`${spec.device}: not an ECP5 part of nextpnr-ecp5 (${Object.keys(ECP5_PARTS).join(', ')})`, [], '');
    const t = now();
    const bits = portBits(netlistText(), top);
    const lost = padsOfNoPort(netlistText(), top);
    if (lost) throw new StepError(lost, [], '');
    const read = constraints(), each = read && bitConstraints(read, bits, io.ucfName || 'the LPF'), lpf = each && each.model;
    for (const w of each?.warnings || []) log(`WARNING:Place - ${w}`);
    const pins = lpf?.assignments || {};
    const free = bits.map(b => b.name).filter(p => !pins[p]?.loc);
    for (const p of free) log(`WARNING:Place - the port ${p} has no pin (LOCATE in the LPF): nextpnr places it anywhere.`);
    const args = seed => [`--${ECP5_PARTS[device]}`, ...(spec.pkg ? ['--package', String(spec.pkg).toUpperCase()] : []), '--speed', speedOf(spec),
      '--json', 'netlist.json', '--textcfg', 'routed.config', '--write', 'routed.json', '--report', 'report.json', '--seed', String(seed), '--timing-allow-fail',
      ...(lpf ? ['--lpf', 'design.lpf'] : []), ...(free.length ? ['--lpf-allow-unconstrained'] : [])];
    const nextpnr = tool(), files = { 'netlist.json': netlistText(), ...(lpf && { 'design.lpf': LPF.write(lpf) }) };
    // (Optimization Speed: several seeds, the fastest routed one kept, #9536; Maximum: up to 40, #9522; else one)
    const { run: { out, lines, clocks: fmax }, seed, seeds } = await bestOfSeeds({
      first: spec.seed || 1, ...seedPlan(spec, netlistCells(netlistText(), top)), now, tool: 'nextpnr-ecp5', top, log,
      async attempt(n) {
        const lines = [];
        let out;
        try {
          out = await nextpnr.run(args(n), files, l => lines.push(l));
        } catch (e) {
          throw new StepError(`nextpnr-ecp5 failed: ${e.message}`, lines.filter(l => /^ERROR:/.test(l)), '');
        }
        return { out, lines, clocks: nextpnrClocks(JSON.parse(text(out['report.json'])), lines, clockName) };
      },
    });
    for (const l of lines.filter(l => /^Warning:/.test(l))) log(`WARNING:Place - ${l.replace(/^Warning:\s*/, '')}`);
    const r = JSON.parse(text(out['report.json']));
    config = text(out['routed.config']);
    report.files.routed = io.write('open/routed.config', config);
    // (nextpnr's routed design, its JSON: the Post-Place & Route model's, #2299)
    ctx.setRouted?.(text(out['routed.json']));
    io.write('open/routed.json', text(out['routed.json']));
    const items = Object.entries(r.utilization || {}).filter(([, u]) => u.used).map(([name, u]) => ctx.util(name, u.used, u.available));
    report.map = { utilization: items, warnings: 0, errors: 0 };
    log('Device utilization (nextpnr-ecp5):');
    for (const i of items) log(`  ${i.name}: ${i.used} out of ${i.total} ${i.percent}%`);
    for (const f of fmax) log(clockLine(f));
    report.par = { routed: true, unroutedSignals: 0, done: true, engine: 'nextpnr', ...(seeds && { seed, seeds }), fmax, constraintsMet: clocksMet(fmax) };
    timing.record(r, fmax, seeds);
    log(`Placed and routed by nextpnr-ecp5 in ${ms(t)}: ${report.files.routed}`);
  }

  async function runBitgen() {
    const bytes = await tool().pack(configOrEarlier());
    report.bit = { path: io.write(`${top}.bit`, bytes), size: bytes.length };
    log(`Bitstream: build/${top}.bit (${bytes.length} bytes, ecppack)`);
  }

  return { steps: { translate: ctx.readNetlist, par: runPar, trce: timing.runTiming, bitgen: runBitgen }, placeRouteNetlist: otherNetlist(mountEcp5, ctx) };
}

export const ECP5 = {
  id: 'ecp5', mount: mountEcp5, steps: ECP5_STEPS, constraints: LPF,
  synth: scriptSynthesis({ script: top => `synth_ecp5 -top ${top}`, utilization: ecp5Utilization, pads: PAD_CELLS.trellis, offBuffers: true }),
  synthName: (id, resource) => resource?.report || NAMES[id] || id,
};
