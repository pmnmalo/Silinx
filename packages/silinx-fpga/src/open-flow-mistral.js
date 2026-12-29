// Silinx toolchain - the Cyclone V's back end (#5377), a family of open-flow-backends.js's: Yosys's synth_intel_alm -family
// cyclonev, then nextpnr-mistral's place and route (the Mistral project's database), which writes the bitstream itself, the
// .rbf openFPGALoader loads into the FPGA's SRAM (<top>.rbf, #5379); the constraints are a QSF (qsf.js), read by nextpnr-mistral
// (its pins and I/O standards), a clock's period a comment of it (`# create_clock …`) given to nextpnr in an SDC. nextpnr comes
// through io.nextpnr.cyclone5 { run(args, files, onLine) -> files, data(model) -> { '<die>-r.bin': bytes } } (nextpnr-mistral-io.js:
// Silinx's package, @silinx/nextpnr-mistral, built in nextpnr-spartan's CI with Mistral's routing data of the e50f and the
// sx120f: the DE0-CV's, the DE1-SoC's and the DE10-Nano's devices). Experimental, as nextpnr-mistral is upstream.
import { scriptSynthesis } from './synth-script.js';
import { mlabSynthesis } from './cyclone5-mlab.js';
import { QSF } from './qsf.js';
import { portBits, nextpnrNames } from './nextpnr-ports.js';
import { mountNextpnrTiming } from './nextpnr-timing.js';
import { mistralConstraints } from './mistral-constraints.js';
import { pllOutputErrors } from './cyclone5-pll-pins.js';
import { MISTRAL_PARTS, MISTRAL_STEPS } from './open-flow-steps.js';
export { MISTRAL_PARTS, MISTRAL_STEPS };

// the synthesis's resources, from synth_intel_alm's cells (as scripts/cyclonev-measure.mjs counts them)
const sum = (counts, re) => Object.entries(counts).reduce((n, [t, k]) => n + (re.test(t) ? k : 0), 0);
export const mistralUtilization = counts => ({
  luts: sum(counts, /^MISTRAL_(ALUT\d|ALUT_ARITH|NOT)$/), flipFlops: sum(counts, /^MISTRAL_FF$/), ios: sum(counts, /^MISTRAL_(IB|OB|IO)$/),
  carry: sum(counts, /^MISTRAL_ALUT_ARITH$/), distributedRam: sum(counts, /^MISTRAL_MLAB$/), blockRam: sum(counts, /^MISTRAL_M10K$/),
  multipliers: sum(counts, /^MISTRAL_MUL\w*$/), clockBuffers: sum(counts, /^MISTRAL_CLKBUF$/), dcms: sum(counts, /^altera_pll$/), cells: sum(counts, /./),
});
// (the rows' names its own: the Intel parts' resources have no counts yet, their report names Xilinx's)
const NAMES = { luts: 'Number of ALUTs', ffs: 'Number of flip-flops', iob: 'Number of IOs', ramb16: 'Number of M10K blocks', mult18x18: 'Number of DSP blocks',
  bufgmux: 'Number of global clock buffers', dcm: 'Number of PLLs' };

const text = v => (typeof v === 'string' ? v : new TextDecoder().decode(v));
// (#9219: nextpnr-mistral's refusal of a PLL, the part's or the frequencies': what to do)
export const PLL_HINT = 'The Silinx toolchain makes a Cyclone V PLL on the parts of the DE0-CV, the DE1-SoC and the DE10-Nano only, at the frequencies the Clocking Wizard offers: make it with the wizard, or implement the design with Intel Quartus Prime (Design Properties\' synthesis tool).';
// (#9614: more outputs of a PLL than are routed from its pin, said before the place and route)
export const PLL_OUTPUTS_HINT = 'Take its reference from a clock pin that reaches more outputs (8 from the DE10-Nano\'s fpga_clk2_50, PIN_Y13, and from the DE1-SoC\'s clock2_50, PIN_AA16), share the outputs between two PLLs, or implement the design with Intel Quartus Prime (Design Properties\' synthesis tool).';
// a clock as the report names its net: its input buffer's ($iopadmap$clk) or a global buffer's, or nextpnr-mistral's net out
// of the port's input buffer and its clock buffer (clk_MISTRAL_IB_PAD_O_MISTRAL_CLKBUF_A_Q) -> clk
export const clockName = n => n.replace(/^\$(iopadmap|glbnet|clkbuf)\$/, '').replace(/_MISTRAL_IB_PAD_O(_MISTRAL_CLKBUF_A_Q)?$/, '');

/** The nets of a netlist's PLLs' outputs as nextpnr names them (#9219): each altera_pll's outclk bits' netnames, and
 *  those past the clock buffer Yosys puts on each, a bus's bit by its index (u_clk.outclk[0]). nextpnr-mistral's packer asks of each the frequency the PLL makes. */
export function pllClocks(netlist, top) {
  const m = JSON.parse(netlist).modules?.[top];
  const outs = new Set(Object.values(m?.cells || {}).filter(c => c.type === 'altera_pll').flatMap(c => c.connections?.outclk || []).filter(b => typeof b === 'number'));
  for (const c of Object.values(m?.cells || {})) if (c.type === 'MISTRAL_CLKBUF' && outs.has(c.connections?.A?.[0])) outs.add(c.connections.Q[0]);
  const names = new Set();
  if (outs.size) for (const [n, { bits }] of Object.entries(m.netnames || {})) bits.forEach((b, i) => { if (outs.has(b)) names.add(bits.length > 1 ? `${n}[${i}]` : n); });
  return names;
}

/** The ports of a netlist that a tri-state drives (#10756), `io[1]`: Yosys leaves its own $_TBUF_ before the pin's output buffer, or on the pin itself. */
export function enabledPorts(netlist, top) {
  const m = JSON.parse(netlist).modules?.[top], cells = Object.values(m?.cells || {});
  const nets = new Set(cells.filter(c => c.type === '$_TBUF_').flatMap(c => c.connections?.Y || []).filter(b => typeof b === 'number'));
  // (a net on the pad of an inout: an output that copies it reads the pin)
  const pads = type => cells.filter(c => c.type === type && nets.has(c.connections?.I?.[0])), both = pads('MISTRAL_IO'), read = new Set(both.map(c => c.connections.I[0]));
  for (const c of [...both, ...pads('MISTRAL_OB').filter(x => !read.has(x.connections.I[0]))]) nets.add(c.connections.PAD[0]);
  // (a bit by the port's own index: from its last one down when it is declared [0:3], Yosys's upto)
  const bitOf = (n, p, i) => (p.bits.length > 1 || p.offset ? `${n}[${(p.offset || 0) + (p.upto ? p.bits.length - 1 - i : i)}]` : n);
  return Object.entries(m?.ports || {}).filter(([, p]) => p.direction !== 'input').flatMap(([n, p]) => p.bits.flatMap((b, i) => (nets.has(b) ? [bitOf(n, p, i)] : [])));
}

/** The resources a design takes, of nextpnr's report's utilization: [[bel, { used, available }]]. */
export const mistralPlaced = r => Object.entries(r.utilization || {}).filter(([, u]) => u.used && u.available);

/** A QSF's model with its bits as nextpnr names them: led<0> (the model's, as the UCF's) -> led[0]. */
const bitNames = m => {
  const to = n => n.replace(/<(\d+)>$/, '[$1]');
  return { ...m, assignments: Object.fromEntries(Object.entries(m.assignments || {}).map(([n, a]) => [to(n), a])), clocks: (m.clocks || []).map(c => ({ ...c, net: to(c.net) })) };
};

/** The clocks of a QSF's model as nextpnr's SDC: '' with none. */
export const mistralSdc = clocks => clocks.map(c => `create_clock -period ${c.period.toFixed(6)} [get_ports {${c.net}}]\n`).join('');

/** The Cyclone V's model of a spec, as nextpnr-mistral's --device names it (5ceba4, f23, c7 -> 5CEBA4F23C7), or null when the
 *  package has no routing data of its part. */
export const mistralModel = spec => (MISTRAL_PARTS.test(String(spec.device || '').toLowerCase())
  ? `${spec.device}${spec.pkg || ''}${String(spec.speed || '').replace(/^-/, '')}`.toUpperCase() : null);

// the routed design's .rbf kept between the steps as text (io.read reads text): base64
const toBase64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const fromBase64 = b64 => Uint8Array.from(atob(b64.trim()), c => c.charCodeAt(0));

function mountMistral(ctx) {
  const { io, spec, log, report, top, ms, now, constraints, netlistText, StepError } = ctx;
  const timing = mountNextpnrTiming(ctx, { tool: 'nextpnr-mistral', clockName });
  const tool = () => {
    if (!io.nextpnr?.cyclone5) throw new StepError('nextpnr-mistral is not in this installation (io.nextpnr.cyclone5)', [], 'Install it: npm install @silinx/nextpnr-mistral');
    return io.nextpnr.cyclone5;
  };

  async function runPar() {
    const model = mistralModel(spec);
    if (!model) throw new StepError(`${spec.device}: not a Cyclone V part of nextpnr-mistral here (the 5CEBA2 / A4, the 5CSEMA5 / A6 and their kin: Mistral's e50f and sx120f)`, [], 'Implement it with Intel Quartus Prime.');
    // (#10756: nextpnr-mistral has a pad with an enable, but the bitstream's polarity of it is not checked against Quartus's: a pin that drives
    // when it should not may harm what is on it)
    const enabled = enabledPorts(netlistText(), top);
    if (enabled.length) {
      throw new StepError(`the Silinx toolchain makes no output with an enable on the Cyclone V: ${enabled.length === 1 ? 'the port' : 'the ports'} ${enabled.join(', ')} ${enabled.length === 1 ? 'is' : 'are'} not always driven ('Z' at times)`,
        [], 'Drive each of them always, its enable inside the device, or implement the design with Intel Quartus Prime.');
    }
    const t = now();
    const bits = portBits(netlistText(), top);
    // (what nextpnr-mistral does not apply said, a bus's assignments given to its bits, a clock of no port left out: #9310-#9314)
    const read = constraints(), checked = read && mistralConstraints(nextpnrNames(bitNames(read), bits), bits, io.ucfName);
    const qsf = checked?.model;
    for (const w of checked?.warnings || []) log(`WARNING:Place - ${w}`);
    const pins = qsf?.assignments || {};
    // (#9652: nextpnr-mistral stops on any port with no pin, one the design does not use too, naming its buffer and only the first)
    const free = bits.map(b => b.name).filter(n => !pins[n]?.loc);
    if (free.length) {
      throw new StepError(`nextpnr-mistral places no port itself: ${free.length === 1 ? 'the port' : 'the ports'} ${free.join(', ')} ${free.length === 1 ? 'has' : 'have'} no pin`,
        [], 'Give each port its pin in the QSF (set_location_assignment PIN_<pin> -to <port>, or I/O Pin Planning), a port the design does not use too, or remove it from the top.');
    }
    const tooMany = pllOutputErrors(netlistText(), top, model, pins);
    if (tooMany.length) throw new StepError(tooMany[0], tooMany.slice(1), PLL_OUTPUTS_HINT);
    const sdc = mistralSdc(qsf?.clocks || []);
    const np = tool();
    let data;
    try { data = await np.data(model); } catch (e) {
      throw new StepError(`nextpnr-mistral's routing data of ${model} could not be loaded (${e.message})`, [], 'Implement again when this computer is online: the data are downloaded once, then kept.');
    }
    const args = ['--device', model, '--json', 'netlist.json', '--rbf', 'design.rbf', '--write', 'routed.json', '--report', 'report.json',
      '--seed', String(spec.seed || 1), '--timing-allow-fail', ...(qsf ? ['--qsf', 'design.qsf'] : []), ...(sdc ? ['--sdc', 'design.sdc'] : []),
      // (nextpnr-mistral leaves the SDC's clock on the port's net, not past its clock buffer: the fastest clock asked is its target)
      ...(qsf?.clocks?.length ? ['--freq', String(Math.max(...qsf.clocks.map(c => 1000 / c.period)))] : [])];
    const files = { ...data, 'netlist.json': netlistText(), ...(qsf && { 'design.qsf': QSF.write(qsf) }), ...(sdc && { 'design.sdc': sdc }) };
    const lines = [];
    let out;
    try { out = await np.run(args, files, l => lines.push(l)); } catch (e) {
      const errors = lines.filter(l => /^ERROR:/.test(l));
      throw new StepError(`nextpnr-mistral failed: ${e.message}`, errors, errors.some(l => /^ERROR: PLL '.*no FPLL left/.test(l)) ? PLL_OUTPUTS_HINT : errors.some(l => /^ERROR: PLL '/.test(l)) ? PLL_HINT : '');
    }
    for (const l of lines.filter(l => /^Warning:/.test(l))) log(`WARNING:Place - ${l.replace(/^Warning:\s*/, '')}`);
    const r = JSON.parse(text(out['report.json']));
    report.files.routed = io.write('open/routed.rbf.b64', toBase64(out['design.rbf']));
    ctx.setRouted?.(text(out['routed.json']));
    io.write('open/routed.json', text(out['routed.json']));
    const items = mistralPlaced(r).map(([name, u]) => ctx.util(name, u.used, u.available));
    report.map = { utilization: items, warnings: 0, errors: 0 };
    log('Device utilization (nextpnr-mistral):');
    for (const i of items) log(`  ${i.name}: ${i.used} out of ${i.total} ${i.percent}%`);
    // (each clock against its own period, not nextpnr's target, the fastest's: #9313; a PLL's output against the frequency the PLL
    // makes, which nextpnr-mistral asks of it: #9219)
    const pll = pllClocks(netlistText(), top);
    const asked = new Map((qsf?.clocks || []).map(c => [c.net, +(1000 / c.period).toFixed(2)]));
    const fmax = Object.entries(r.fmax || {}).map(([clock, f]) => ({ clock: clockName(clock), achieved: +f.achieved.toFixed(2),
      constraint: asked.get(clockName(clock)) ?? (pll.has(clock) ? +f.constraint.toFixed(2) : null) }));
    for (const f of fmax) log(`Clock ${f.clock}: ${f.achieved} MHz (${f.constraint == null ? 'no constraint' : `${f.achieved >= f.constraint ? 'met' : 'NOT met'}, ${f.constraint} MHz asked`})`);
    report.par = { routed: true, unroutedSignals: 0, done: true, engine: 'nextpnr', fmax, constraintsMet: fmax.every(f => f.constraint == null || f.achieved >= f.constraint) };
    timing.record(r, fmax);
    log(`Placed and routed by nextpnr-mistral in ${ms(t)}`);
  }

  async function runBitgen() {
    const b64 = io.read('open/routed.rbf.b64');
    if (b64 == null) throw new StepError('no routed design: run Place & Route first', [], '');
    const bytes = fromBase64(b64);
    report.bit = { path: io.write(`${top}.rbf`, bytes), size: bytes.length };
    log(`Bitstream: build/${top}.rbf (${bytes.length} bytes, nextpnr-mistral's)`);
  }

  return { steps: { translate: ctx.readNetlist, par: runPar, trce: timing.runTiming, bitgen: runBitgen } };
}

export const MISTRAL = {
  id: 'cyclone5', mount: mountMistral, steps: MISTRAL_STEPS, constraints: QSF,
  // (-nodsp: nextpnr-mistral has no place for the DSP blocks' MISTRAL_MUL18X18 yet: the multipliers in the logic)
  synth: mlabSynthesis(o => scriptSynthesis({ ...o, utilization: mistralUtilization }), top => `synth_intel_alm -family cyclonev -nodsp -top ${top}`),
  synthName: (id, resource) => NAMES[id] || resource?.report || id,
};
