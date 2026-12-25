// Stage S6-G (#731, #732): the Spartan-6's timing model for the Silinx toolchain, fitted on routed designs: the arcs
// by trce's types and by site class, the wires by class, load pin, fanout and wire type, the clock's arrival through
// its global buffer and from its pad, the pads' Tiopi and Tioop (sta6.mjs's fitTiming), written as
// packages/silinx-fpga/src/fpga/s6/timing-model.js (S6_SPEED_3), which fpga/s6/timing.js's analyzeTimingS6 reads.
//   node research/s6/fit-model6.mjs <dir> …   (each with top.xdl, top.twr and top.dly: night 1's impl-* and edif-*)
// Another speed grade (#7066's phase 4: the Mimas V2's -2), on designs routed by ISE at that grade with no reportgen
// report: its arcs, pads and clock from its pad fitted to its trce as -3's; its wires and clock net -3's scaled by one
// factor, the least squares fit of trce's net delays on -3's model (wireScale), written as timing-model-<grade>.js
// (S6_SPEED_<grade>); each design's minimum period by the model against trce's, -3's model's beside it.
// Either run writes the wires without the terms of the hard columns: wire-columns6.mjs adds them after (#10540).
//   node research/s6/fit-model6.mjs --grade=2 <dir> …   (each with top.xdl and top.twr: night 1's impl-mimas-v2/* and edif-mimas-v2/*)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDesigns, fitTiming } from './sta6.mjs';
import { connections } from './timing-fit6.mjs';
import { MEM_ARCS } from './mem-arcs6.mjs';
import { PAD_ARCS } from './pad-arcs6.mjs';
import { withCarry } from './carry-arcs6.mjs';
import { DSP_ARCS } from './dsp-arcs6.mjs';
import { CLASSES6, PIN_KINDS, wireDelay, analyzeTimingS6 } from '../../src/fpga/s6/timing.js';
import { S6_SPEED_3 } from '../../src/fpga/s6/timing-model.js';

const r4 = v => Math.round(v * 1e4) / 1e4;
const round = o => (typeof o === 'number' ? r4(o) : Array.isArray(o) ? o.map(round) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v)])) : o);
const mapValues = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));
const median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

/** The model (S6_SPEED_3's shape) from fitTiming's result: { arcs, pad, wires, clock }. */
export function speedModel({ T, model, cw, cin, cout, tiopi, tioop }) {
  const w = model.weights, n = 1 + CLASSES6.length + 1;
  const wires = {
    base: w[0], classes: Object.fromEntries(CLASSES6.map((c, j) => [c, w[1 + j]])), fanout: w[1 + CLASSES6.length],
    pins: Object.fromEntries(PIN_KINDS.map((k, j) => [k, w[n + j]])),
    types: Object.fromEntries(model.vocab.map((t, j) => [t, w[n + PIN_KINDS.length + j]])), other: w.at(-1),
  };
  const { Tiopi, Tioop, ...arcs } = T;
  const { types, classes, ...own } = arcs;   // (the memories', the chain's and the DSP48A1s' arcs, measured apart: mem-arcs6.mjs, carry-arcs6.mjs, dsp-arcs6.mjs)
  return round({ arcs: withCarry({ ...own, ...MEM_ARCS[3], dsp: DSP_ARCS[3], types, classes }, 3), pad: { Tiopi: tiopi ?? Tiopi, Tioop: tioop ?? Tioop, std: PAD_ARCS[3] }, wires, clock: { net: cw, early: cin, late: cout, minScale: 1, hold: 0, uncertainty: UNCERTAINTY } });
}

// the clock's uncertainty trce adds (#10699): to a path between registers, a system jitter of 0.070 ns halved; at a pad, 0.050 halved
const UNCERTAINTY = { path: 0.035, pad: 0.025 };

/** The factor of a grade's wires over a model's: the least squares fit (through 0) of trce's net delays (the designs'
 *  paths, loadDesigns's) on the model's; { k, conns, error: the median relative error once scaled }. */
function wireScale(designs, wires) {
  const pr = designs.flatMap(x => connections(x.xdl, null, x.device, x.paths).conns).map(c => [wireDelay(wires, c), c.delay]);
  const k = pr.reduce((s, [p, m]) => s + p * m, 0) / pr.reduce((s, [p]) => s + p * p, 0);
  return { k, conns: pr.length, error: median(pr.map(([p, m]) => Math.abs(k * p - m) / m)) };
}

/** A wire model scaled by k (every weight). */
export const scaledWires = (w, k) => ({ base: w.base * k, classes: mapValues(w.classes, v => v * k), fanout: w.fanout * k,
  pins: mapValues(w.pins, v => v * k), types: mapValues(w.types, v => v * k), other: w.other * k, ...(w.columns ? { columns: mapValues(w.columns, o => mapValues(o, v => v * k)) } : {}) });

/**
 * Another grade's model from designs routed by ISE at that grade (loadDesigns's, no .dly) and -3's (base): the arcs
 * trce's (fitTiming's: its types' medians and its site classes'; an arc it has not, -3's scaled by the median ratio of
 * the arc types both have), the pads' and the clock from its pad (OFFSETs) trce's, the wires and the clock net base's
 * scaled by wireScale's k. { model, k, ratio, scale }.
 */
function gradeModel(designs, base = S6_SPEED_3, grade = 2) {
  const scale = wireScale(designs, base.wires), k = scale.k;
  const cw = base.clock.net.map(v => v * k);
  const { T, cin, cout, tiopi, tioop } = fitTiming(designs, { cw });
  const { Tiopi, Tioop, classes, types, ...arcs } = T;
  const shared = Object.keys(types).filter(t => base.arcs.types[t]);
  const ratio = median(shared.map(t => types[t] / base.arcs.types[t]));
  const { classes: _c, types: baseTypes, carry: _chain, dsp: _dsp, ...baseArcs } = base.arcs;
  // (the top-level arcs: trce's where it has the type, else -3's scaled; arcDelays's defaults are -3's)
  const measured = Object.fromEntries(Object.keys(baseArcs).filter(a => types[a] !== undefined || (a === 'Tito' && types.Tito_logic !== undefined) || (/^Tas/.test(a) && types.Tas !== undefined)).map(a => [a, arcs[a]]));
  const model = round({
    arcs: withCarry({ ...mapValues(baseArcs, v => v * ratio), ...measured, ...MEM_ARCS[grade], dsp: DSP_ARCS[grade], types: { ...mapValues(baseTypes, v => v * ratio), ...types }, classes }, grade),
    pad: { Tiopi: tiopi ?? base.pad.Tiopi * ratio, Tioop: tioop ?? base.pad.Tioop * ratio, ...(PAD_ARCS[grade] ? { std: PAD_ARCS[grade] } : {}) },
    wires: scaledWires(base.wires, k),
    clock: { net: cw, early: cin, late: cout, minScale: 1, hold: 0, uncertainty: UNCERTAINTY },
  });
  return { model, k, ratio, scale };
}

// a design's minimum period by trce (its report's "Minimum period is …") and by a model (analyzeTimingS6's worst clock)
const trcePeriod = dir => +(fs.readFileSync(path.join(dir, 'top.twr'), 'utf8').match(/Minimum period is\s+([\d.]+)ns/)?.[1] ?? NaN);
const modelPeriod = (x, model) => analyzeTimingS6(x.xdl, x.device, { model }).clocks.reduce((a, c) => Math.max(a, c.period), 0);

/** Each design's minimum period by trce and by the models: [{ name, trce, [model name]: ns }] (a design with no period left out). */
function periodCheck(designs, models) {
  return designs.map(x => ({ name: `${path.basename(path.dirname(x.name))}/${path.basename(x.name)}`, trce: trcePeriod(x.name),
    ...mapValues(models, m => modelPeriod(x, m)) })).filter(r => r.trce > 0);
}

const header = (grade, n, what) => `// Silinx toolchain - the Spartan-6's timing model (-${grade} speed grade, ${what}): generated by research/s6/fit-model6.mjs
// from ${n} designs routed by ISE`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), dirs = args.filter(a => !a.startsWith('--')), grade = args.find(a => a.startsWith('--grade='))?.slice(8);
  if (!dirs.length) { console.error('usage: node research/s6/fit-model6.mjs [--grade=<n>] <dir> …'); process.exit(1); }
  if (grade && grade !== '3') {
    const designs = loadDesigns(dirs), { model, k, ratio, scale } = gradeModel(designs, S6_SPEED_3, +grade);
    const text = `${header(grade, dirs.length, '#7066')} at -${grade} (night 1's examples on the Mimas V2), with no reportgen report:
// arcs: trce's arc types (ns; types: each type's median, classes: by site class; one it has not: -3's × ${r4(ratio)}, the median
// ratio of the types both have); pad: trce's Tiopi and Tioop; wires and the clock net: -3's (timing-model.js) × ${r4(k)}, the
// least squares fit of trce's ${scale.conns} net delays on -3's model; clock: from its pad (OFFSETs) fitted to trce's as -3's.
// Not edited by hand.
export const S6_SPEED_${grade} = ${JSON.stringify(model, null, 2)};
`;
    fs.writeFileSync(new URL(`../../src/fpga/s6/timing-model-${grade}.js`, import.meta.url), text);
    console.log(`${dirs.length} designs: wires -3's × ${k.toFixed(4)} (${scale.conns} nets, median error ${(100 * scale.error).toFixed(1)}%), arcs not measured -3's × ${ratio.toFixed(3)}`);
    const rows = periodCheck(designs, { [`-${grade}`]: model, '-3': S6_SPEED_3 }), err = m => rows.map(r => (r[m] - r.trce) / r.trce);
    for (const m of [`-${grade}`, '-3']) { const e = err(m).map(Math.abs).sort((a, b) => a - b); console.log(`  ${m}'s model: ${rows.length} periods, median error ${(100 * e[e.length >> 1]).toFixed(1)}%, worst ${(100 * e.at(-1)).toFixed(1)}%, mean ${(100 * err(m).reduce((a, b) => a + b, 0) / rows.length).toFixed(1)}%`); }
    for (const r of rows) console.log(`  ${r.name}: trce ${r.trce.toFixed(3)}, -${grade} ${r[`-${grade}`].toFixed(3)}, -3 ${r['-3'].toFixed(3)}`);
  } else {
    const m = speedModel(fitTiming(loadDesigns(dirs)));
    const text = `${header(3, dirs.length, '#731, #732')} (night 1's examples on the Nexys3 and the Atlys), fitted to trce's and reportgen's
// delays. arcs: trce's arc types (ns; types: each type's median, classes: by site class); pad: an input's Tiopi, an
// output's Tioop; wires: a connection's base, per node of each class, per load beyond one, per load pin kind, per
// wire type (other: a type not in the list); clock: the clock net's arrival (a + b × its routed path's nodes), the
// clock from its pad at a flip-flop, earliest and latest (a + b × the net's). Not edited by hand.
export const S6_SPEED_3 = ${JSON.stringify(m, null, 2)};
`;
    fs.writeFileSync(new URL('../../src/fpga/s6/timing-model.js', import.meta.url), text);
    console.log(`${dirs.length} designs: ${Object.keys(m.wires.types).length} wire types, ${Object.keys(m.arcs.types).length} arc types, ${Object.keys(m.arcs.classes).length} site classes; clock net ${m.clock.net.join(' + ')} × nodes`);
  }
}
