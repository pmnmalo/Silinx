// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Circuit example's bench (#7044; Pedro: the examples that start with a circuit keep their schematics and drawings as
// their sources, and on the bench the design's module, a chip, goes on a breadboard with switches, LEDs… to try it,
// test it and emulate it): a full breadboard and its supply (core/circuit-templates.js boards), the project's top module
// as a chip of its own (its module part, #6839: a DIP across the board's middle) and, wired to its pins with jumpers
// (core/circuit-assemblies.js bench), on its left what drives its inputs, on its right what shows its outputs:
//   - a clock on a clock input (clk), a slower one on a tick or a step (an enable that paces the design), through a 7474
//     that makes each of its periods a pulse of one clock cycle (#9276), as an FPGA's clock divider does: the design counts
//     it once (a design with no clock input: the slower clock itself);
//   - a push button on a reset or a command (rst, start, enter, clear, btn…), from + and pulled down: a 1 while pressed;
//   - a logic switch on each bit of the other inputs (sw[0]…);
//   - a 7447 and a common anode display on a 4-bit BCD output (tenths, secs, a digit's count), its segments pulled up;
//   - an LED on each bit of the other outputs (led[0]…), its cathode on −, two rows of them (rows i and c).
// Each part labelled with its port (the circuit's ports, core/circuit-io.js). The Circuit examples with a top module
// (core/examples.js CIRCUIT_ORDER: the crossing, the lock; the others' bench their own) get it when a Circuit project is
// made from one: the server's
// (server/projects.js), the browser edition's (web/js/project-store.js) and so the MCP's. Isomorphic module.
import { circuitTemplate } from './circuit-templates.js';
import { bench, decoder, button } from './circuit-assemblies.js';
import { modulePart } from './circuit-modules.js';
import { projectParts, setModuleParts } from './circuit-parts.js';
import { normalizeCircuit } from './circuit.js';
import { hdlLanguageOf } from './preferred-language.js';

const CLOCK = /^(m?clk|clock|sys_?clk|clk_?in|osc)$/i;
const SLOW = /^(tick|step|pace|slow|en_?tick)$/i;
const PRESS = /^(btn|buttons?|keys?|push|rst|reset|start|stop|enter|clear|clr|go|load)$/i;
const BCD = /^(tenths|hundredths|secs?|seconds|mins?|minutes|hours?|units|tens|digit\d*|bcd\w*|count)$/i;
/** The clocks' frequencies (Hz): a clock input's, a tick's (core/circuit-parts.js CLOCK_HZ). */
export const BENCH_HZ = Object.freeze({ clk: 50, tick: 1 });
const COLS = 63;   // (a full breadboard's)

/**
 * A 7474 in row f from column `col` that makes the slow clock `slow` a pulse of one cycle of `clk` (#9276); the pin of its
 * pulse. While slow is low both flip-flops are cleared (so the pulse is 0 from the start); at clk's first edge with it
 * high 2Q takes 1Q̅, still 1, as 1Q goes to 1; at the next one 2Q takes the 0.
 */
function onePulse(b, col, label, slow, clk) {
  const U = b.put('7474', `f${col}`, { label });
  b.power(U);
  b.link(slow, `${U}.1`, 'yellow'); b.link(`${U}.1`, `${U}.13`, 'yellow');   // (1CLR̅, 2CLR̅)
  b.link(clk, `${U}.3`, 'yellow'); b.link(`${U}.3`, `${U}.11`, 'yellow');   // (1CLK, 2CLK)
  for (const n of [2, 4, 10]) b.link(`${U}.${n}`, '+');   // (1D high; 1PRE̅, 2PRE̅ inactive)
  b.link(`${U}.6`, `${U}.12`);   // (1Q̅ to 2D)
  return `${U}.9`;
}

/**
 * The bench of a Circuit project made from an example: `mod` its top module ({ name, ports: [{ name, dir, width }] },
 * core/schdoc-from-hdl.js modulesFromLibrary's), `file` its source, `lang` the bench's HDL: { model (the circuit),
 * line (the console's), parts (what is around the chip, by kind) }, or { error } (a port neither an input nor an
 * output, no port, more than a full breadboard holds).
 */
export function moduleBenchModel(mod, file = '', { lang = 'vhdl' } = {}) {
  const r = modulePart(mod, file);
  if (r.error) return { error: `${mod.name}: ${r.error}` };
  const def = r.def;
  // (the chip's part known while it is built: the module parts there before, and it)
  const was = projectParts().filter((d) => d.fromModule);
  setModuleParts([...was.filter((d) => d.type !== def.type), def]);
  try {
    return build(mod, def, lang);
  } catch (e) {
    return { error: `${mod.name}: ${e.message}` };
  } finally {
    setModuleParts(was);
  }
}

const fits = (columns) => { if (columns > COLS) throw new Error(`its ports take ${columns} columns, a full breadboard has ${COLS}`); };

function build(mod, def, lang) {
  // (a port's bits, its pins' names, lsb first: sw[0], sw[1]…)
  const bitsOf = (p) => def.pins.filter((q) => q.port === p.name).sort((x, y) => (x.bit ?? 0) - (y.bit ?? 0)).map((q) => q.name);
  const b = bench(circuitTemplate('boards', { n: 1, size: 'full' }, { name: 'bench', lang }));
  const ins = mod.ports.filter((p) => p.dir === 'in'), outs = mod.ports.filter((p) => p.dir === 'out');
  const kinds = { clock: 0, button: 0, switch: 0, display: 0, led: 0 };
  // the inputs, in row a from the left: their signals, by the chip's pin each drives
  let col = 2;
  const drive = [], slow = [];
  const clocked = ins.some((p) => (p.width ?? 1) === 1 && CLOCK.test(p.name));
  for (const p of ins) {
    for (const bit of bitsOf(p)) {
      const one = (p.width ?? 1) === 1;
      if (one && (CLOCK.test(p.name) || SLOW.test(p.name))) {
        const id = b.put('clock', `a${col}`, { label: bit, hz: CLOCK.test(p.name) ? BENCH_HZ.clk : BENCH_HZ.tick });
        (clocked && !CLOCK.test(p.name) ? slow : drive).push([`${id}.out`, bit]); kinds.clock++; col += 2;
      } else if (one && PRESS.test(p.name)) {
        drive.push([button(b, col, bit, true), bit]); kinds.button++; col += 5;
      } else {
        drive.push([`${b.switch(col, bit)}.out`, bit]); kinds.switch++; col += 2;
      }
    }
  }
  // the chip, across the board's middle, its pin 1 (its first input) in row f (after the 7474s of its ticks, 7 columns
  // each and a free one)
  const pulseAt = col, at = slow.length ? col + 8 * slow.length : col + 1, U = b.put(def.type, `f${at}`, { label: mod.name });
  const pinOf = (name) => `${U}.${def.pins.find((q) => q.name === name).n}`;
  const clk = drive.find(([, bit]) => CLOCK.test(bit))?.[0];
  slow.forEach(([from, bit], k) => drive.push([onePulse(b, pulseAt + 8 * k, `${bit}_pulse`, from, clk), bit]));
  for (const [from, bit] of drive) b.link(from, pinOf(bit), CLOCK.test(bit) || SLOW.test(bit) ? 'yellow' : 'blue');
  // the outputs, on its right: a 4-bit BCD output's display, then the LEDs
  col = at + def.dip / 2 + 1;
  const bcd = outs.filter((p) => (p.width ?? 1) === 4 && BCD.test(p.name)), leds = outs.filter((p) => !bcd.includes(p));
  // (two rows of them, the board's bottom half's row i and its top half's row c, the same columns: a column pair each two)
  leds.flatMap(bitsOf).forEach((bit, k) => {
    if (k % 2) { const id = b.put('led', `c${col}`, { label: bit }); b.link(pinOf(bit), `${id}.A`); b.link(`${id}.K`, '-'); col += 3; } else b.led(col, bit, pinOf(bit));
    kinds.led++;
  });
  if (kinds.led % 2) col += 3;
  for (const p of bcd) {
    fits(col + 13);
    const D = b.put('7447', `f${col}`);
    decoder(b, D, bitsOf(p).map(pinOf), b.put('seg7-ca', `i${col + 9}`, { label: p.name }), true);
    kinds.display++; col += 14;
  }
  fits(col - 1);   // (`col` the first column free after them)
  const model = normalizeCircuit(b.model);
  return { model, parts: kinds, line: moduleBenchText(model) };
}

/** What a Circuit example's bench `m` holds, said (the console's line, the MCP's): its module's chip and the parts on its
 *  ports; null for a bench with no module's chip. */
export function moduleBenchText(m) {
  const chip = m?.parts?.find((p) => /^module:/.test(p.type));
  if (!chip) return null;
  const count = (...types) => m.parts.filter((p) => types.includes(p.type)).length;
  const n = (x, one, many) => (x ? `${x} ${x === 1 ? one : many}` : null);
  const what = [n(count('clock'), 'clock', 'clocks'), n(count('button'), 'button', 'buttons'), n(count('logic-switch'), 'switch', 'switches'),
    n(count('led'), 'LED', 'LEDs'), n(count('seg7-ca'), 'display', 'displays')].filter(Boolean);
  return `its bench bench.circ.json: the module ${chip.label ?? chip.type.slice(7)} as a chip on a breadboard, ${what.join(', ')} on its ports`;
}

/**
 * The bench of a Circuit project `pj` (its silinx.json: no board, its top) made from an example, of these files ({ path:
 * text }): its HDL, its drawings' made in memory (#8219), compiled for its top's ports: { text, line }, or null (no top, a top that does not compile, or
 * one whose bench cannot be made: its parts too many for a breadboard).
 */
export async function exampleModuleBench(pj, files) {
  if (!pj?.top || pj.board) return null;
  const hdl = (pj.files || []).filter((f) => f.role !== 'sim' && /^(vhdl|verilog)$/.test(f.lang) && typeof files[f.path] === 'string')
    .map((f) => ({ path: f.path, lang: f.lang, text: files[f.path] }));
  // (its drawings' HDL made in memory, #8219: the bench's drawings have no HDL file)
  const read = async (_, f) => { if (typeof files[f] !== 'string') throw new Error(`${f}: no such file`); return files[f]; };
  const store = { readProject: async () => pj, fileTree: async () => Object.keys(files), readFile: read, readSources: async () => hdl };
  const sources = [...hdl, ...await (await import('./drawn-sources.js')).drawnSources(store, pj.name ?? '', hdl).catch(() => [])];
  const [{ compile }, { modulesFromLibrary }] = await Promise.all([import('./compile.js'), import('./schdoc-from-hdl.js')]);
  let mods;
  try { mods = modulesFromLibrary(compile(sources), { sources: Object.fromEntries(sources.map((s) => [s.path, s.text])) }); } catch { return null; }
  const key = Object.keys(mods).find((k) => k.toLowerCase() === String(pj.top).toLowerCase());
  if (!key) return null;
  const r = moduleBenchModel({ ...mods[key], name: mods[key].name ?? key }, mods[key].file ?? '', { lang: hdlLanguageOf(pj) });
  return r.error ? null : { text: `${JSON.stringify(r.model, null, 2)}\n`, line: r.line };
}
