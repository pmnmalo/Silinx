// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A design's LibreLane project (#11128): the flat Verilog, its settings (config.json), its timing constraints and a README.
// LibreLane reads it unedited, from the folder it is unzipped in. The constraints are Silinx's own, each with its reason; the
// process's figures (a cell's drive, a pin's load) are LibreLane's variables, so another process gives its own.
//
//   librelaneProject({ input, clock, period, process, resets, warnings, notes, sources, unchecked }) = [{ path, text }]
//     unchecked: why the check of its reset did not finish, in a project asked for all the same (#11192), or null

import { code } from './chip-text.js';
import { MARK, uncheckedComment, uncheckedSection } from './chip-unchecked.js';

/** The part of the clock's period kept for what is outside the chip, on its inputs and on its outputs. */
const OUTSIDE = 0.2;

export function librelaneProject({ input, clock, period, process, resets = [], warnings = [], notes = [], sources = [], unchecked = null }) {
  const top = input.top, config = {
    DESIGN_NAME: top,
    VERILOG_FILES: `dir::${top}.v`,
    CLOCK_PORT: clock,
    CLOCK_PERIOD: +period,
    PNR_SDC_FILE: `dir::${top}.sdc`,
    SIGNOFF_SDC_FILE: `dir::${top}.sdc`,
  };
  return [
    { path: `${top}.v`, text: `${uncheckedComment(unchecked)}${input.text}` },
    { path: 'config.json', text: `${JSON.stringify(config, null, 2)}\n` },
    { path: `${top}.sdc`, text: constraints(top, clock) },
    { path: 'README.md', text: readme({ top, clock, period, process, resets, warnings, notes, sources, unchecked }) },
  ];
}

function constraints(top, clock) {
  const inputs = clock ? '$inputs' : '[all_inputs]';
  return `# Timing constraints of ${top}, written by Silinx for LibreLane.
# The period is CLOCK_PERIOD of config.json: change it there alone.
set period $::env(CLOCK_PERIOD)

${clock ? `# The clock, on its pin.
create_clock -name ${clock} -period $period [get_ports {${clock}}]
set clock [get_clocks {${clock}}]` : `# The design has no clock: one of no pin, so that its paths from input to output are timed.
create_clock -name virtual -period $period
set clock [get_clocks {virtual}]`}

# The clock's edge may come early or late (its jitter, and its tree's skew before the tree is made): a margin on every path.
set_clock_uncertainty $::env(CLOCK_UNCERTAINTY_CONSTRAINT) $clock
# ${clock ? 'The clock is no ideal step: its rise and fall take this long until its tree is made.' : 'The same rise and fall as a clock on a pin.'}
set_clock_transition $::env(CLOCK_TRANSITION_CONSTRAINT) $clock

# What is outside the chip takes a part of the period too: ${OUTSIDE * 100} % before each input arrives (the part that drives it, and the
# wire), ${OUTSIDE * 100} % after each output leaves (the wire, and the setup of the part that reads it). The rest is the chip's.
set outside [expr {$period * ${OUTSIDE}}]
${clock ? `set inputs [list]
foreach port [all_inputs] { if { [get_property $port full_name] ne {${clock}} } { lappend inputs $port } }
` : ''}${clock ? 'if { [llength $inputs] } { set_input_delay $outside -clock $clock $inputs }' : `set_input_delay $outside -clock $clock ${inputs}`}
set_output_delay $outside -clock $clock [all_outputs]

# An input is driven by a cell of the kit, not by an ideal source, and an output drives a pin's load (LibreLane's figure, in fF;
# here in pF).
lassign [split $::env(SYNTH_DRIVING_CELL) "/"] cell pin
set_driving_cell -lib_cell $cell -pin $pin [all_inputs]
set_load [expr {$::env(OUTPUT_CAP_LOAD) / 1000.0}] [all_outputs]

# The kit's limits: the cells are characterized up to them.
set_max_fanout $::env(MAX_FANOUT_CONSTRAINT) [current_design]
if { [info exists ::env(MAX_TRANSITION_CONSTRAINT)] } { set_max_transition $::env(MAX_TRANSITION_CONSTRAINT) [current_design] }
if { [info exists ::env(MAX_CAPACITANCE_CONSTRAINT)] } { set_max_capacitance $::env(MAX_CAPACITANCE_CONSTRAINT) [current_design] }

# Two paths of one chip differ (its process, its voltage, its heat): each is taken slower and faster by this much.
set derate [expr {$::env(TIME_DERATING_CONSTRAINT) / 100.0}]
set_timing_derate -early [expr {1 - $derate}]
set_timing_derate -late [expr {1 + $derate}]
`;
}

function readme({ top, clock, period, process, resets, warnings, notes, sources, unchecked }) {
  const own = [...new Set(sources.map(s => s.path).filter(p => p && !p.startsWith('<')))];
  const reset = resets.map(r => `${code(r.name)}, active ${r.high ? 'high' : 'low'}`).join('; ');
  const latch = warnings.some(d => d.check === 'chip-latch');
  return `# ${top}${unchecked ? ` (${MARK})` : ''}

A project for [LibreLane](https://github.com/librelane/librelane), which makes the layout of a chip, written by Silinx.
${uncheckedSection(unchecked)}
| File | What it is |
|---|---|
| \`${top}.v\` | the design, one flat Verilog module |
| \`config.json\` | LibreLane's settings |
| \`${top}.sdc\` | the timing constraints, each with its reason |

## Run it

With LibreLane installed, in this folder (process: ${process.label}):

    librelane --pdk ${process.pdk} config.json

Its container's edition: \`librelane --dockerized --pdk ${process.pdk} config.json\`. The layout and the reports are in
\`runs/<the run>/final\`. LibreLane's last lines say whether the layout's rules (DRC), its comparison with the design (LVS), the
antenna rules and the timing are met.

## When it stops

- **A setup violation:** the design does not meet the clock's period, and LibreLane ends with an error. The period has to hold in the
  slowest case it checks (a slow chip, at 100 °C and 1.6 V), where a path takes about twice as long as in the typical one. Give \`CLOCK_PERIOD\` in
  \`config.json\` a longer period: the one it had, and a little more than the worst slack that the report gives below zero.
- **\`PDN-0185\`, insufficient width:** the design is a few gates, too small for the power grid. Add a fixed size to
  \`config.json\`: \`"FP_SIZING": "absolute", "DIE_AREA": [0, 0, 50, 50]\` (in um).

## The design

- Clock: ${clock ? `\`${clock}\`, ${period} ns (\`CLOCK_PERIOD\` in \`config.json\`).` : `none. Its paths from input to output are timed against ${period} ns (\`CLOCK_PERIOD\` in \`config.json\`).`}
- Reset: ${resets.length ? `${reset}. A register of a chip has no initial value: hold the reset${resets.length > 1 ? 's' : ''} at power-up, with the clock running.${resets.some(r => r.sure === false) ? ' The design does not show this level: look for it in the source.' : ''}${unchecked ? ' Whether it sets every register was not checked.' : ''}` : unchecked ? 'not known: the check that finds it did not finish.' : 'none found.'}
${warnings.length || notes.length ? `
## What Silinx's Check for a Chip said

${[...warnings.map(d => `- ${d.severity === 'error' ? 'Error' : 'Warning'}, ${code(d.file)} line ${d.line}: ${code(d.message)}`), ...notes.map(n => `- ${code(n)}`)].join('\n')}
${latch ? '\nLibreLane stops at a latch. When it is meant, add `"LINTER_ERROR_ON_LATCH": false` to `config.json`.\n' : ''}` : ''}
## Its sources

\`${top}.v\` is made from these files of the Silinx project, whose licences it keeps:

${own.map(f => `- ${code(f)}`).join('\n')}
`;
}
