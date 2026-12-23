// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A circuit's ICs as schematic symbols (#3901, core/circuit-to-sch.js): the ICs with a palette equivalent, by unit (a
// dual flip-flop's two, a quad multiplexer's four), and the others' module: one HDL text each, the IC's core (its digital
// model: no delay, no 'Z', no supply pin), written beside the schematic, which places it as a module symbol. An IC of the
// library with neither gates nor an entry here is a module, from its model: a new one needs no edit. Isomorphic module.
import { pinPort } from './circuit-hdl-ics.js';
import { vhdlEntity } from './hdl-emit.js';
import { translateSource } from './translate.js';

// ------------------------------------------------------------------ the palette's equivalents
const range = (n, f) => Array.from({ length: n }, (_, k) => f(k));
// a flip-flop: its clock [port, its edge's level after], its data (d; or j and k; kn: K̅), its controls [port, active level]
const D = (k, more) => ({ kind: 'ff', d: `d${k}`, q: `q${k}`, qn: `q${k}_n`, ...more });
const JK = (k, more) => ({ kind: 'ff', j: `j${k}`, k: `k${k}`, q: `q${k}`, qn: `q${k}_n`, ...more });
const low = (p) => [p, '0'], high = (p) => [p, '1'];
const dual = (f) => [1, 2].map(f);
const regs = (n, more) => range(n, (i) => D(i + 1, { clk: high('clk'), ...more }));
// a decoder: its address (least significant first), its enables, its outputs in order, active low (`inv`) or high
const DEC = (a, en, y, inv = true) => ({ kind: 'decoder', a, en, y, inv });
// a multiplexer: its select (least significant first), its data, its enable, its output and its inverted one
const MUX = (s, d, en, y, yn) => ({ kind: 'mux', s, d, en, y, yn });
const quadMux = (s, en, inv) => range(4, (i) => MUX([s], [`a${i + 1}`, `b${i + 1}`], en, inv ? null : `y${i + 1}`, inv ? `y${i + 1}` : null));
const dualMux = (d, en, inv) => dual((k) => MUX(['a', 'b'], range(4, (i) => d(i, k)), en ? [low(`g${k}_n`)] : [], inv ? null : `y${k}`, inv ? `y${k}` : null));
const ADDER = [{ kind: 'add', a: range(4, (i) => `a${i + 1}`), b: range(4, (i) => `b${i + 1}`), ci: 'c0', s: range(4, (i) => `s${i + 1}`), co: 'c4' }];
const G138 = [high('g1'), low('g2a_n'), low('g2b_n')];

/** The ICs a palette symbol does the same as, by unit: { type: [unit] }. (Three-state outputs: the unit before them.) */
const PALETTE_ICS = {
  7474: dual((k) => D(k, { clk: high(`clk${k}`), pre: low(`pre${k}_n`), clr: low(`clr${k}_n`) })),
  4013: dual((k) => D(k, { clk: high(`clk${k}`), pre: high(`s${k}`), clr: high(`r${k}`) })),
  7473: dual((k) => JK(k, { clk: low(`clk${k}`), clr: low(`clr${k}_n`) })),
  74107: dual((k) => JK(k, { clk: low(`clk${k}`), clr: low(`clr${k}_n`) })),
  7476: dual((k) => JK(k, { clk: low(`clk${k}`), pre: low(`pre${k}_n`), clr: low(`clr${k}_n`) })),
  74112: dual((k) => JK(k, { clk: low(`clk${k}`), pre: low(`pre${k}_n`), clr: low(`clr${k}_n`) })),
  7478: dual((k) => JK(k, { clk: low('clk'), pre: low(`pre${k}_n`), clr: low('clr_n') })),
  74114: dual((k) => JK(k, { clk: low('clk'), pre: low(`pre${k}_n`), clr: low('clr_n') })),
  74113: dual((k) => JK(k, { clk: low(`clk${k}`), pre: low(`pre${k}_n`) })),
  74109: dual((k) => JK(k, { k: null, kn: `k${k}_n`, clk: high(`clk${k}`), pre: low(`pre${k}_n`), clr: low(`clr${k}_n`) })),
  4027: dual((k) => JK(k, { clk: high(`clk${k}`), pre: high(`s${k}`), clr: high(`r${k}`) })),
  74174: regs(6, { clr: low('clr_n') }), 74175: regs(4, { clr: low('clr_n') }), 74273: regs(8, { clr: low('clr_n') }),
  74377: regs(8, { ce: low('e_n') }), 74378: regs(6, { ce: low('e_n') }), 74379: regs(4, { ce: low('e_n') }),
  74374: regs(8, {}), 74574: regs(8, {}),
  74138: [DEC(['a', 'b', 'c'], G138, range(8, (k) => `y${k}_n`))],
  74238: [DEC(['a', 'b', 'c'], G138, range(8, (k) => `y${k}`), false)],
  74139: dual((u) => DEC([`a${u}`, `b${u}`], [low(`g${u}_n`)], range(4, (k) => `y${k}${u}_n`))),
  74154: [DEC(['a', 'b', 'c', 'd'], [low('g1_n'), low('g2_n')], range(16, (k) => `y${k}_n`))],
  74151: [MUX(['a', 'b', 'c'], range(8, (k) => `d${k}`), [low('g_n')], 'y', 'w')],
  74251: [MUX(['a', 'b', 'c'], range(8, (k) => `d${k}`), [], 'y', 'w')],
  74153: dualMux((i, k) => `c${i}${k}`, true, false), 74253: dualMux((i, k) => `c${k}${i}`, false, false),
  74352: dualMux((i, k) => `c${k}${i}`, true, true), 74353: dualMux((i, k) => `c${k}${i}`, false, true),
  74157: quadMux('s', [low('g_n')], false), 74158: quadMux('sel', [low('g_n')], true),
  74257: quadMux('sel', [], false), 74258: quadMux('sel', [], true),
  7483: ADDER, 74283: ADDER,
};
/** The units of the IC `d` the palette has, or null: a project's KiCad part as the library's it behaves as. */
export const paletteUnits = (d) => { const t = String(d.behaves ?? d.type); return Object.hasOwn(PALETTE_ICS, t) ? PALETTE_ICS[t] : null; };

// ------------------------------------------------------------------ the others' modules
const isOut = (p) => p.dir === 'out' || p.dir === 'oc';
/** The three-state outputs of `d`: null, or a function giving an output port's enables [port, level] (none: always on). */
export function threeState(d) {
  const t = d.threeState ?? (d.seq?.threeState ? { outs: d.seq.threeState.outs, enable: [[d.seq.threeState.enable, d.seq.threeState.active]] } : null);
  return t && ((port) => (!t.outs.includes(port) ? [] : (t.sections?.find((s) => s.outs.includes(port)) ?? t).enable));
}
/** The ports of an IC's module: [{ name, dir, width }], the inputs, then the outputs, each in their names' order. An input
 *  that only enables the three-state outputs is none: the schematic does that at the outputs (one its core reads too, the
 *  74LV8154's, whose outputs are on while any of theirs is, `any`, is one). */
export function moduleIcPorts(d) {
  const ts = d.threeState ?? (d.seq?.threeState && { enable: [[d.seq.threeState.enable]] });
  const off = new Set((ts?.any ? [] : ts?.enable ?? []).map(([e]) => e));
  const of = (f, dir) => d.pins.filter(f).map(pinPort).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((name) => ({ name, dir, width: 1 }));
  return [...of((p) => p.dir === 'in' && !off.has(pinPort(p)), 'in'), ...of(isOut, 'out')];
}
/** An IC's module's name before it is made free: its chip's, sn74ls161, cd4017b. */
export const moduleIcName = (d) => String(d.chip).toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^(?=\d)/, 'ic_');

/** The HDL of an IC's module `name` in `lang`: its digital model, without its supply, its delay and its outputs' enables. */
export function moduleIcHdl(d, name, lang) {
  const ports = moduleIcPorts(d), entity = vhdlEntity(name, { ports: ports.map((p) => ({ name: p.name, dir: p.dir, type: 'std_logic' })) }).join('\n');
  let body;
  if (d.core) {
    // (an IC written once in VHDL: its core as it is, its entity's ports in order)
    const e = d.core.entity;
    body = d.core.vhdl.replace(new RegExp(`entity\\s+${e}\\s+is[\\s\\S]*?end\\s+(?:entity\\s+)?${e}\\s*;`, 'i'), '\u0001').replace(new RegExp(`\\b${e}\\b`, 'gi'), name).replace('\u0001', () => entity);
  } else body = ['library ieee;', 'use ieee.std_logic_1164.all;', 'use ieee.numeric_std.all;', '', entity, '', ...msiArchitecture(d, name)].join('\n');
  const c = lang === 'verilog' ? '//' : '--';
  const head = [`${c} ${d.chip}: ${d.title}`, `${c} The digital model of the IC, for the schematics converted from a circuit (Silinx's)`, ''].join('\n');
  if (lang !== 'verilog') return `${head}${body.trim()}\n`;
  const r = translateSource(body, { path: `${name}.vhd`, to: 'verilog' });
  if (!r.ok) throw new Error(`${d.chip}'s model cannot be written in Verilog: ${r.errors.map((e) => e.message).join('; ')}`);
  return `${head}${r.text.split('\n').filter((l) => !/^\/\//.test(l)).join('\n').trim()}\n`;
}
// the architecture of an IC described with its VHDL's statements (core/circuit-msi.js, core/circuit-seq.js): its inputs
// read as the ports themselves, its outputs driven, a register never unknown (`anyx` false, as its digital architecture's)
function msiArchitecture(d, name) {
  const ins = d.pins.filter((p) => p.dir === 'in').map(pinPort), outs = d.pins.filter(isOut).map(pinPort);
  const e = d.seq?.threeState?.enable;
  const own = (l) => {
    if (e) l = l.replace(new RegExp(` when i_${e} = '[01]' else 'Z' when i_${e} = '[01]' else 'X';$`), ';');
    return ins.reduce((s, p) => s.replace(new RegExp(`\\bi_${p}\\b`, 'g'), p), l);
  };
  const body = (d.seq ? d.vhdl.body : d.vhdl).map(own), decl = (d.seq ? d.vhdl.decl : []).map(own);
  const subtypes = [...new Set([...body.join('\n').matchAll(/\bslv(\d+)'/g)].map((m) => +m[1]))].sort((a, b) => a - b);
  const anyx = /\banyx\(/.test(body.join('\n'));
  return [`architecture rtl of ${name} is`,
    ...(anyx ? ['  function anyx(v : std_logic_vector) return boolean is', '  begin', '    return false;', '  end function anyx;'] : []),
    ...subtypes.map((w) => `  subtype slv${w} is std_logic_vector(${w - 1} downto 0);`),
    `  signal ${outs.map((p) => `o_${p}`).join(', ')} : std_logic;`, ...decl.map((l) => `  ${l}`), 'begin',
    ...(d.seq ? body.map((l) => `  ${l}`) : [`  process (${ins.join(', ')})`, ...(d.vars?.vhdl || []).map((v) => `    ${own(v)}`), '  begin', ...body.map((l) => `    ${l}`), '  end process;']),
    ...outs.map((p) => `  ${p} <= o_${p};`), 'end architecture rtl;'];
}
