// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A design's Tiny Tapeout project (#11129): the wrapper with its fixed ports, the design's ports on its pins, one reset pin for
// every reset, and the files of Tiny Tapeout's own template (core/tiny-tapeout-template.js). Silinx submits nothing.
//
//   tinyTapeoutPlan({ design, ... }) (core/chip-export.js): what a design's project is made from, once it is checked; plain data
//   defaultPins(plan) = { pins: { 'btn[0]': 'ui[0]', … }, ask: [{ name, high }] the resets with no default pin (the level the design shows, high,
//     is not the one the name suggests, or, against, the one the check took: the user chooses, #12265), guessed: [name] those on a pin whose level it does not show }, or { error } a design with more ports than there are pins
//   projectOf(plan, { title, author, description, name, tiles, licence, pins }) = { errors: [message], notes: [message], warnings, files: [{ path, text }] }
//     warnings: the notes that say what may not work
//     name: the wrapper's module, tt_um_…; licence: LICENCES' id; pins: a bit of a port -> its pin (the default's for those left out)
//     the pins: ui[0..7] (in), uo[0..7] (out), uio[0..7] (either), and, for an input, rst_n and !rst_n (its inverse): the reset pin
// The interface's window (web/js/chip-tiny-tapeout.js) and the MCP's export_chip call both. Isomorphic (no DOM, no Node APIs).
import { TEMPLATE, TEMPLATE_COMMIT, TEMPLATE_REPO } from './tiny-tapeout-template.js';
import { code } from './chip-text.js';
import { MARK, UNCHECKED_NOTE, uncheckedComment, uncheckedSection } from './chip-unchecked.js';
import { isApache } from './source-licence.js';
import { PERIOD, periodNote } from './chip-process.js';
import { LICENCES, TILES } from './tiny-tapeout-fields.js';
export { LICENCES, TILES };

const RESET_PINS = Object.freeze(['rst_n', '!rst_n']);
const eight = p => Array.from({ length: 8 }, (_, i) => `${p}[${i}]`);
const UI = eight('ui'), UO = eight('uo'), UIO = eight('uio');
/** The pins a port's bit may be on, by its direction. */
export const pinsFor = dir => (dir === 'in' ? [...UI, ...UIO, ...RESET_PINS] : [...UO, ...UIO]);
const NAME = /^tt_um_[A-Za-z0-9_]+$/;
export const PUBLIC_NOTE = 'A design submitted to Tiny Tapeout is published, and the licence given to Tiny Tapeout cannot be withdrawn.';

/** The bits placed: every port's but the clock's. */
export const bitsOf = plan => plan.ports.filter(p => p.name !== plan.clock).flatMap(p => p.bits.map((name, bit) => ({ name, bit, port: p, dir: p.dir })));

const RESET_NAME = /^(n_?)?a?(rst|reset|clr|clear)(_?n)?(_i)?$/i;
/** What a reset's name says of its level: rst_n, resetn, nreset are active low. */
const lowByName = n => /(_n|rstn|resetn|clrn)$|^n_?(rst|reset|clr)/i.test(n);
/** The resets whose level the design shows, high (not always the one the check took, `against`). */
const shownLevels = plan => [...plan.resets.filter(r => r.sure || r.looks != null).map(r => ({ name: r.name, high: r.looks ?? r.high, against: r.looks != null })), ...plan.levels];
const AGAINST = high => `more registers are set with it active ${high ? 'low' : 'high'}`;
/** The pins filled in order: the inputs on ui, the outputs on uo, what is left of each on uio; the resets the check found on
 *  rst_n. With none found (a design whose registers need no initial value), a one-bit input named as a reset, at the level the
 *  design shows (plan.levels, #12265), else its name's, which is a guess and is said, as the
 *  check's is when the design does not show it (the input named as a reset is then on rst_n too, when the check took another). Where the name disagrees with a level shown, none: it is asked. */
export function defaultPins(plan) {
  const pins = {}, bits = bitsOf(plan), found = new Map(plan.resets.map(r => [r.name, r.high]));
  const ask = shownLevels(plan).map(r => ({ name: r.name, high: r.high, byName: RESET_NAME.test(r.name) && lowByName(r.name) === r.high, against: !!r.against })).filter(r => r.byName || r.against)
    .map(({ name, high, byName }) => (byName ? { name, high } : { name, high, against: true }));
  if (!plan.resets.some(r => r.sure || RESET_NAME.test(r.name)) && plan.clock) for (const b of bits) if (b.dir === 'in' && b.port.bits.length === 1 && RESET_NAME.test(b.name)) found.set(b.name, plan.levels.find(l => l.name === b.name)?.high ?? !lowByName(b.name));
  const ins = bits.filter(b => b.dir === 'in' && !found.has(b.name)), outs = bits.filter(b => b.dir !== 'in');
  const spare = Math.max(0, ins.length - 8) + Math.max(0, outs.length - 8);
  if (spare > 8) return { error: `The design has ${ins.length} input bits and ${outs.length} output bits besides its clock and its reset: Tiny Tapeout has 8 input pins, 8 output pins and 8 of either.` };
  for (const b of bits) if (found.has(b.name) && !ask.some(r => r.name === b.name)) pins[b.name] = found.get(b.name) ? '!rst_n' : 'rst_n';
  const uio = [...UIO];
  ins.forEach((b, i) => { pins[b.name] = UI[i] ?? uio.shift(); });
  outs.forEach((b, i) => { pins[b.name] = UO[i] ?? uio.shift(); });
  return { pins, ask, guessed: bits.filter(b => RESET_PINS.includes(pins[b.name]) && !shownLevels(plan).some(r => r.name === b.name)).map(b => b.name) };
}

const line = s => String(s ?? '').replace(/\s+/g, ' ').trim();
/** What is wrong with the fields, each with its message. */
function wrong(plan, f, pins, ask) {
  const out = [];
  for (const k of ['title', 'author', 'description']) if (!line(f[k])) out.push(`Give the project's ${k}.`);
  if (!NAME.test(f.name)) out.push('The top module is named tt_um_ and letters, digits or _.');
  else if (/^tt_um_(microtile_group_|wokwi_)/.test(f.name)) out.push(`Tiny Tapeout keeps the names that begin with ${/^tt_um_[a-z]+_/.exec(f.name)[0]} for itself.`);
  else if (f.name.toLowerCase() === plan.top.toLowerCase()) out.push(`The design's own module is named ${f.name}: give the project's top module another name.`);
  if (!TILES.includes(f.tiles)) out.push(`The tiles are one of ${TILES.join(', ')}.`);
  if (!LICENCES.some(l => l.id === f.licence)) out.push(`The licence is one of ${LICENCES.map(l => l.id).join(', ')}.`);
  const bits = bitsOf(plan), on = new Map();
  for (const n of Object.keys(f.pins || {})) if (!bits.some(b => b.name === n)) out.push(`The design has no port ${n} to place.`);
  for (const b of bits) {
    const pin = pins[b.name], asked = !pin && ask.find(r => r.name === b.name);
    if (asked) out.push(`Choose the pin of ${b.name}: in the design it looks like a reset active ${asked.high ? 'high' : 'low'}, and ${asked.against ? AGAINST(asked.high) : `its name suggests active ${asked.high ? 'low' : 'high'}`}. Look in the source: active low, it goes on rst_n; active high, on rst_n, inverted. Connected wrongly, the design stays in reset for ever.`);
    else if (!pinsFor(b.dir).includes(pin)) out.push(`${b.name} is an ${b.dir === 'in' ? 'input' : 'output'}: ${pin} is not a pin for it.`);
    else if (RESET_PINS.includes(pin)) { if (b.port.dir !== 'in') out.push(`${b.name} is not an input.`); }
    else if (on.has(pin)) out.push(`${on.get(pin)} and ${b.name} are both on ${pin}.`);
    else on.set(pin, b.name);
  }
  return out;
}

/** The ports on the reset pin that may hold the chip in reset for ever, each with why: a level the design does not show, its name's or
 *  the check's guess; the other one than it shows (a pin chosen by hand, or kept from another export). */
const doubtfulLevels = (plan, pins) => bitsOf(plan).filter(b => RESET_PINS.includes(pins[b.name])).flatMap(b => {
  const high = pins[b.name] === '!rst_n', at = h => (h ? 'high' : 'low'), known = shownLevels(plan).find(r => r.name === b.name);
  const why = !known ? 'which the design does not show' : known.high !== high ? 'but in the design it looks like the other level' : known.against ? `but ${AGAINST(high)}` : null;
  return why ? [{ name: b.name, rest: `is taken as a reset active ${at(high)}, ${why}. If it is active ${at(!high)}, put it on ${high ? 'rst_n' : 'rst_n, inverted'}; if it is no reset, on another pin. Connected wrongly, the design stays in reset for ever.` }] : [];
});

export function projectOf(plan, fields) {
  const f = { tiles: '1x1', licence: LICENCES[0].id, name: `tt_um_${plan.top}`, ...fields };
  const first = defaultPins(plan);
  if (first.error) return { errors: [first.error], notes: [], files: [] };
  const pins = { ...first.pins, ...f.pins }, errors = wrong(plan, f, pins, first.ask);
  if (errors.length) return { errors, notes: [], files: [] };
  for (const k of ['title', 'author', 'description']) f[k] = line(f[k]);
  const foreign = plan.licences.filter(l => !isApache(l.licence)), apache = f.licence === 'apache-2.0' && !foreign.length;
  const levels = doubtfulLevels(plan, pins), warnings = [...(plan.unchecked ? [UNCHECKED_NOTE] : []), ...levels.map(l => `Port <${l.name}> ${l.rest}`)];
  const shown = plan.levels.filter(l => pins[l.name] === (l.high ? '!rst_n' : 'rst_n') && !levels.some(d => d.name === l.name)).map(l => ({ name: l.name, rest: `looks like a reset active ${l.high ? 'high' : 'low'}: at that level it sets registers that it does not set at the other. Look in the source.` }));
  const notes = [
    ...warnings, ...shown.map(l => `Port <${l.name}> ${l.rest}`),
    ...foreign.map(l => `"${l.file}" Line ${l.line}: the file names a licence of its own (${l.licence}): the project has no LICENSE file. Tiny Tapeout asks for terms compatible with Apache-2.0; whether they are is for you to find out.`),
    ...(!foreign.length && !apache ? ['The project has no LICENSE file: add one before you submit it. Tiny Tapeout asks for terms compatible with Apache-2.0.'] : []),
    ...(plan.clock && !Object.values(pins).some(p => RESET_PINS.includes(p)) ? ['No port of the design is on rst_n: nothing resets it when the chip starts.'] : []),
    PUBLIC_NOTE, ...(plan.clock ? [periodNote(plan.period)] : []),
  ];
  return { errors: [], notes, warnings, files: [
    { path: 'src/project.v', text: `${uncheckedComment(plan.unchecked)}${wrapper(plan, f, pins, apache)}\n${plan.text}` },
    { path: 'src/config.json', text: +plan.period === PERIOD ? TEMPLATE['src/config.json'] : put(TEMPLATE['src/config.json'], '"CLOCK_PERIOD": 20,', `"CLOCK_PERIOD": ${+plan.period},`) },
    { path: 'info.yaml', text: info(plan, f, pins) },
    { path: 'docs/info.md', text: '<!-- Your project\'s datasheet: write each part yourself. Silinx leaves them empty. -->\n\n## How it works\n\n## How to test\n\n## External hardware\n' },
    { path: 'test/tb.v', text: `// ${CHANGED}: the top module's name.\n${put(TEMPLATE['test/tb.v'], 'tt_um_example user_project', `${f.name} user_project`)}` },
    { path: 'test/test.py', text: cocotb(plan) },
    ...['test/Makefile', 'test/requirements.txt', '.github/workflows/gds.yaml', '.github/workflows/docs.yaml', '.github/workflows/test.yaml'].map(path => ({ path, text: TEMPLATE[path] })),
    { path: '.gitignore', text: 'runs/\ntt_submission/\nsrc/user_config.json\nsrc/config_merged.json\ntest/sim_build/\ntest/__pycache__/\ntest/results.xml\ntest/gate_level_netlist.v\n*.fst\n*.vcd\n' },
    // (the template's files keep their licence, and its text goes with them: the project's own, or beside it)
    { path: apache ? 'LICENSE' : 'LICENSES/Apache-2.0.txt', text: TEMPLATE.LICENSE },
    { path: 'README.md', text: readme(plan, f, pins, { apache, foreign, levels, shown }) },
  ] };
}

const CHANGED = `Changed by Silinx from ${TEMPLATE_REPO} (commit ${TEMPLATE_COMMIT.slice(0, 10)}, Apache-2.0)`;
/** `text` with `from`, which it has once, replaced: a template that changed is found here. */
function put(text, from, to) {
  if (text.split(from).length !== 2) throw new Error(`Tiny Tapeout's template has no '${from.trim()}'`);
  return text.replace(from, () => to);
}

function info(plan, f, pins) {
  const q = s => JSON.stringify(s), at = new Map(Object.entries(pins).map(([b, p]) => [p, b]));
  let y = TEMPLATE['info.yaml'];
  y = put(y, 'title:        ""', `title:        ${q(f.title)}`);
  y = put(y, 'author:       ""', `author:       ${q(f.author)}`);
  y = put(y, 'description:  ""', `description:  ${q(f.description)}`);
  y = put(y, 'clock_hz:     0 ', `clock_hz:     ${plan.clock ? Math.round(1e9 / plan.period) : 0} `);
  y = put(y, 'tiles: "1x1"', `tiles: ${q(f.tiles)}`);
  y = put(y, 'top_module:  "tt_um_example"', `top_module:  ${q(f.name)}`);
  for (const p of [...UI, ...UO, ...UIO]) if (at.has(p)) y = put(y, `  ${p}: ""`, `  ${p}: ${q(at.get(p))}`);
  return `# ${CHANGED}: the project's values and its pinout.\n${y}`;
}

function wrapper(plan, f, pins, apache) {
  const at = new Map(), used = new Set(), conns = [], wires = [];
  const net = { ui: 'ui_in', uio: 'uio_in' };
  const source = pin => { if (pin === 'rst_n') return plan.clock ? 'reset_n' : 'rst_n'; if (pin === '!rst_n') return plan.clock ? '~reset_n' : '~rst_n'; used.add(pin); return pin.replace(/^\w+/, p => net[p]); };
  plan.ports.forEach((p, i) => {
    if (p.name === plan.clock) { conns.push([p.flat, 'clk']); return; }
    if (p.dir === 'in') { const from = p.bits.map(b => source(pins[b])).reverse(); conns.push([p.flat, from.length > 1 ? `{${from.join(', ')}}` : from[0]]); return; }
    wires.push(`  wire ${p.bits.length > 1 ? `[${p.bits.length - 1}:0] ` : ''}out_${i};   // ${p.name}`);
    conns.push([p.flat, `out_${i}`]);
    p.bits.forEach((b, k) => at.set(pins[b], p.bits.length > 1 ? `out_${i}[${k}]` : `out_${i}`));
  });
  const reset = plan.clock && Object.values(pins).some(p => RESET_PINS.includes(p));
  const bus = list => `{${[...list].reverse().map(p => at.get(p) ?? '1\'b0').join(', ')}}`;
  const idle = ['ena', ...(plan.clock ? [] : ['clk']), ...(reset || Object.values(pins).some(p => RESET_PINS.includes(p)) ? [] : ['rst_n']), ...[...UI, ...UIO].filter(p => !used.has(p)).map(source)];
  return `// ${f.name}: the Tiny Tapeout wrapper of ${plan.top}, written by Silinx. The design is the module after it.
${apache ? '// SPDX-License-Identifier: Apache-2.0\n' : ''}
\`default_nettype none

module ${f.name} (
    input  wire [7:0] ui_in,    // the input pins
    output wire [7:0] uo_out,   // the output pins
    input  wire [7:0] uio_in,   // the pins of either direction: what they read
    output wire [7:0] uio_out,  // what they drive
    output wire [7:0] uio_oe,   // which of them drive: 1, an output
    input  wire       ena,      // 1 while the design is powered
    input  wire       clk,
    input  wire       rst_n     // the reset, active low
);
${reset ? `
  // The reset comes from a button or from another chip, at any time: it acts at once, and is released two clock edges later, in
  // step with the clock, so that every register leaves it in the same cycle.
  reg [1:0] released;
  always @(posedge clk or negedge rst_n)
    if (!rst_n) released <= 2'b00;
    else released <= {released[0], 1'b1};
  wire reset_n = released[1];
` : ''}${wires.length ? `\n${wires.join('\n')}\n` : ''}
  ${plan.top} design_1 (
${conns.map(([p, v]) => `    .${p}(${v})`).join(',\n')}
  );

  assign uo_out  = ${bus(UO)};
  assign uio_out = ${bus(UIO)};
  assign uio_oe  = 8'b${[...UIO].reverse().map(p => (at.has(p) ? 1 : 0)).join('')};

  // the inputs the design does not use
  wire _unused = &{${[...idle, '1\'b0'].join(', ')}};
endmodule

\`default_nettype wire
`;
}

const cocotb = plan => `# Written by Silinx: the design is reset, then none of its outputs may be unknown. Add your own checks after it.
import cocotb
from cocotb.clock import Clock
from cocotb.triggers import ClockCycles


@cocotb.test()
async def test_reset(dut):
    # (a slow clock: this looks at what the design does, not at its timing)
    cocotb.start_soon(Clock(dut.clk, 10, unit="us").start())
    dut.ena.value = 1
    dut.ui_in.value = 0
    dut.uio_in.value = 0
    dut.rst_n.value = 0
    await ClockCycles(dut.clk, 40)
    dut.rst_n.value = 1
    await ClockCycles(dut.clk, 3)
    for name in ("uo_out", "uio_out", "uio_oe"):
        value = getattr(dut, name).value
        assert value.is_resolvable, f"{name} is unknown after the reset: {value}"${plan.clock ? '' : '\n    # (the design has no clock: give its inputs values, wait with Timer, and check its outputs)'}
`;

function readme(plan, f, pins, { apache, foreign, levels, shown }) {
  const resets = Object.entries(pins).filter(([, p]) => RESET_PINS.includes(p));
  return `# ${f.title}${plan.unchecked ? ` (${MARK})` : ''}

${f.description}

A project for [Tiny Tapeout](https://tinytapeout.com), written by Silinx from the module \`${plan.top}\`. Silinx submits nothing.
${uncheckedSection(plan.unchecked)}
**${PUBLIC_NOTE}** Read its [terms](https://tinytapeout.com/terms/) first.

## What to do next

1. Write \`docs/info.md\`, the datasheet: Silinx leaves its parts empty.
2. ${apache ? 'The licence is Apache-2.0 (`LICENSE`). Change it if you want another: Tiny Tapeout asks for terms compatible with Apache-2.0.' : 'Add a \`LICENSE\` file: Tiny Tapeout asks for terms compatible with Apache-2.0.'}
3. Put the project in a GitHub repository of yours. Its actions simulate it, make its layout and check it.
4. Submit it on Tiny Tapeout's site, once they pass.

## Its pins

| Port | Pin |
|---|---|
${plan.clock ? `| \`${plan.clock}\` | \`clk\` |\n` : ''}${bitsOf(plan).map(b => `| ${code(b.name).replaceAll('|', '\\|')} | \`${pins[b.name] === '!rst_n' ? 'rst_n` (inverted)' : `${pins[b.name]}\``} |`).join('\n')}

- **Clock:** ${plan.clock ? `${+plan.period} ns, \`CLOCK_PERIOD\` in \`src/config.json\`${+plan.period === PERIOD ? '' : ` (Silinx changed it from ${PERIOD}, the only change to that file)`}. When the layout stops with a setup violation, give it a longer one there, and \`clock_hz\` in \`info.yaml\`.` : 'none.'}
- **Reset:** ${resets.length && plan.clock ? `\`rst_n\` drives ${resets.map(([b]) => code(b)).join(', ')}. It acts at once and is released with the clock, through two flip-flops in \`src/project.v\`. A register of a chip has no initial value: hold it low at power-up.` : resets.length ? `\`rst_n\` drives ${resets.map(([b]) => code(b)).join(', ')}.` : plan.unchecked ? 'none on `rst_n`.' : 'none.'}${plan.unchecked ? ' Whether it sets every register was not checked.' : ''}${shown.map(l => ` ${code(l.name)} ${l.rest}`).join('')}${levels.map(l => ` **${code(l.name)} ${l.rest}**`).join('')}

## Its files

- \`src/project.v\`: the wrapper with Tiny Tapeout's pins, then the design as one flat Verilog module, made from
  ${plan.files.map(code).join(', ')}, whose licences it keeps.
- From [${TEMPLATE_REPO}](https://github.com/${TEMPLATE_REPO}), commit \`${TEMPLATE_COMMIT.slice(0, 10)}\`, under Apache-2.0 (\`${apache ? 'LICENSE' : 'LICENSES/Apache-2.0.txt'}\`${apache ? '' : ', which covers these files only'}):
  \`src/config.json\`, \`info.yaml\`, \`.github/workflows/\`, \`test/Makefile\`, \`test/requirements.txt\`, \`test/tb.v\`. Silinx filled in \`info.yaml\` and \`test/tb.v\`.
${foreign.length ? `\n## Licences its sources name\n\n${foreign.map(l => `- ${code(l.file)} line ${l.line}: ${code(l.licence)}`).join('\n')}\n` : ''}${plan.said.length ? `\n## What Silinx's Check for a Chip said\n\n${plan.said.map(s => `- ${s}`).join('\n')}\n` : ''}`;
}
