// The scripts of the Xilinx ISE 14.7 flow (UG628), out of server/ise.js: its steps, XST's project file and script (.prj,
// .xst), bitgen's options (.ut) and run.sh, made as text; server/ise-build.js writes them in the build folder.

import path from 'node:path';
import { deviceFamily, resourceCount } from '../packages/silinx-fpga/src/parts.js';
import { findPart } from './devices.js';
import { IDENT } from './ident.js';
import { sourceSettingsSh } from './settings-guard.js';

// the default flow (an empty request runs these)
export const STEPS = ['synth', 'translate', 'map', 'par', 'trce', 'bitgen', 'prombit'];
// every step, in execution order: the default flow plus the optional ones
//   postsynth / posttrans / postmap / postpar : simulation models (netgen -sim, VHDL) of each stage
//   pin2ucf : back-annotated pin locations (the pins the tools chose) ; xpwr : text power report
export const ALL_STEPS = ['synth', 'postsynth', 'translate', 'posttrans', 'map', 'postmap', 'par', 'trce', 'postpar', 'pin2ucf', 'xpwr', 'bitgen', 'prombit', 'fpgaview'];
const STEP_ALIASES = { xst: 'synth', synthesize: 'synth', ngdbuild: 'translate', place: 'par', route: 'par', timing: 'trce', bit: 'bitgen', bitstream: 'bitgen', prom: 'prombit', netgen: 'postsynth', power: 'xpwr', xdl: 'fpgaview' };
/** Simulation model written by each netgen step (relative to the build directory). */
export const SIM_MODELS = {
  postsynth: (top) => `netgen/synthesis/${top}_synthesis.vhd`,
  posttrans: (top) => `netgen/translate/${top}_translate.vhd`,
  postmap: (top) => `netgen/map/${top}_map.vhd`,
  postpar: (top) => `netgen/par/${top}_timesim.vhd`,
};

/** POSIX single-quote a string for the shell. */
export function shQuote(s) {
  s = String(s);
  return /^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;
}

/** Normalise a requested step list (default: everything). trce runs whenever par runs. */
export function normalizeSteps(steps) {
  if (typeof steps === 'string') steps = [steps];
  if (!steps || !steps.length) return [...STEPS];
  const set = new Set();
  for (const s of steps) {
    const k = STEP_ALIASES[String(s).toLowerCase()] || String(s).toLowerCase();
    if (!ALL_STEPS.includes(k)) throw Object.assign(new Error(`unknown step '${s}' (valid: ${ALL_STEPS.join(', ')})`), { status: 400 });
    set.add(k);
  }
  if (set.has('par')) set.add('trce');
  if (set.has('bitgen')) set.add('prombit'); // flash-boot bitstream alongside the JTAG one
  return ALL_STEPS.filter(s => set.has(s));
}

/** Part strings: XST wants xc3s500e-4-fg320, ngdbuild/map accept xc3s500e-fg320-4. */
export function partStrings(device) {
  const part = String(device.part).trim().toLowerCase();
  const pkg = String(device.package).trim().toLowerCase();
  const speed = String(device.speed).trim().startsWith('-') ? String(device.speed).trim() : `-${String(device.speed).trim()}`;
  // these strings go into run.sh and the tools' command lines: only well-formed values pass
  if (!/^x[a-z0-9]+$/.test(part) || !/^[a-z]+[0-9]+$/.test(pkg) || !/^-[0-9][a-z0-9]?$/i.test(speed)) {
    throw Object.assign(new Error(`invalid device '${device.part}' / '${device.package}' / '${device.speed}'`), { status: 400 });
  }
  return { xst: `${part}${speed}-${pkg}`, impl: `${part}-${pkg}${speed}`, speedNum: speed.slice(1), speed, bitPart: `${part.replace(/^xc/, '')}${pkg}` };
}

/** Contents of the XST .prj file. `files` = [{ lang, buildPath }] with paths relative to build/. */
export function generatePrj(files) {
  return files.map(f => `${f.lang === 'vhdl' ? 'vhdl' : 'verilog'} work "${f.buildPath}"`).join('\n') + '\n';
}

/** The XST options that name files, folders, the device or the top: Silinx's own (generateXst). */
const XST_FIXED = new Set(['ifn', 'ofn', 'ifmt', 'ofmt', 'p', 'top', 'uc', 'sd', 'lso', 'iuc', 'vlgincdir', 'tmpdir', 'xsthdpdir', 'xsthdpini']);

/** XST's -bufg: the part's global clock buffers (packages/silinx-fpga/src/resources.js, #821); 24, the Spartan-3E's, for a part
 *  outside the device database. */
const globalBuffers = device => { const p = findPart(device.part); return (p && resourceCount(p, 'bufgmux')) || 24; };

/** Contents of the XST script. */
export function generateXst({ top, device, impl = {}, includeDirs = [] }) {
  const ps = partStrings(device);
  const optMode = /^area$/i.test(impl.optMode || '') ? 'Area' : 'Speed';
  const optLevel = String(impl.optLevel) === '2' ? 2 : 1;
  const opts = [
    ['ifn', `${top}.prj`],
    ['ifmt', 'mixed'],
    ['ofn', top],
    ['ofmt', 'NGC'],
    ['p', ps.xst],
    ['top', top],
    ['opt_mode', optMode],
    ['opt_level', optLevel],
    ['iuc', 'NO'],
    ['keep_hierarchy', 'No'],
    ['netlist_hierarchy', 'As_Optimized'],
    ['rtlview', 'Yes'],
    ['glob_opt', 'AllClockNets'],
    ['read_cores', 'YES'],
    ['write_timing_constraints', 'NO'],
    ['cross_clock_analysis', 'NO'],
    ['hierarchy_separator', '/'],
    ['bus_delimiter', '<>'],
    ['case', 'Maintain'],
    ['slice_utilization_ratio', 100],
    ['bram_utilization_ratio', 100],
    ['verilog2001', 'YES'],
    ['fsm_extract', 'YES'], ['fsm_encoding', 'Auto'],
    ['safe_implementation', 'No'],
    ['fsm_style', 'LUT'],
    ['ram_extract', 'Yes'], ['ram_style', 'Auto'],
    ['rom_extract', 'Yes'], ['rom_style', 'Auto'],
    ['shreg_extract', 'YES'],
    ['resource_sharing', 'YES'],
    ['async_to_sync', 'NO'],
    ['mult_style', 'Auto'],
    ['iobuf', 'YES'],
    ['max_fanout', 100000],
    ['bufg', globalBuffers(device)],
    ['register_duplication', 'YES'],
    ['register_balancing', 'No'],
    ['slice_packing', 'YES'],
    ['optimize_primitives', 'NO'],
    ['use_clock_enable', 'Yes'],
    ['use_sync_set', 'Yes'],
    ['use_sync_reset', 'Yes'],
    ['iob', 'Auto'],
    ['equivalent_register_removal', 'YES'],
  ];
  // Options only the Spartan-3 / Virtex-4 generation of XST accepts (XST:2883 "not available for the
  // selected device family" on Spartan-6, Virtex-5/6 and 7-series).
  const fam = deviceFamily(device) || 'spartan3e';
  if (!/^(spartan3|virtex4)/.test(fam)) {
    const legacyOnly = new Set(['verilog2001', 'slice_packing', 'mult_style', 'bufg', 'slice_utilization_ratio', 'bram_utilization_ratio', 'fsm_style', 'iob', 'optimize_primitives', 'register_balancing', 'async_to_sync', 'safe_implementation', 'ram_style', 'rom_style', 'use_clock_enable', 'use_sync_set', 'use_sync_reset']);
    for (let i = opts.length - 1; i >= 0; i--) if (legacyOnly.has(opts[i][0])) opts.splice(i, 1);
  }
  if (includeDirs.length) opts.push(['vlgincdir', `{ ${includeDirs.map(d => `"${d}"`).join(' ')} }`]);
  // User extras: impl.xstOptions = { "keep_hierarchy": "Yes", ... }; never the options that name
  // the files, folders, device or top Silinx sets (silinx.json may come from an imported project)
  for (const [k, v] of Object.entries(impl.xstOptions || {})) {
    // a value is one word (a space would start another option, after the ones Silinx sets), or a
    // list in braces, XST's grouping (-generics {DIV=2 DEBOUNCE=2}), with no brace or quote inside (#1281)
    if (!/^[a-z_0-9]+$/i.test(k) || !/^(?:[^\s\-"'{}][^\s"'{}]*|\{[^\r\n"'{}]*\})$/.test(String(v))) throw Object.assign(new Error(`invalid XST option '${k}'`), { status: 400 });
    if (XST_FIXED.has(k.toLowerCase())) throw Object.assign(new Error(`XST option '${k}' is set by Silinx and cannot be changed`), { status: 400 });
    const i = opts.findIndex(o => o[0] === k);
    if (i >= 0) opts[i] = [k, v]; else opts.push([k, v]);
  }
  return [
    'set -tmpdir "xst/projnav.tmp"',
    'set -xsthdpdir "xst"',
    'run',
    ...opts.map(([k, v]) => `-${k} ${v}`),
    '',
  ].join('\n');
}

/**
 * Contents of the bitgen option file (.ut). The full option set below is the Spartan-3 families'
 * (3/3A/3AN/3A DSP/3E), less what a family's bitgen does not take; other families get a conservative
 * set of options (everything else keeps ISE's defaults). Each option checked against `bitgen -help
 * <family>` of ISE 14.7 (#3869, test/server-units.test.js).
 */
export function generateUt({ impl = {}, family = 'spartan3e', binary = false } = {}) {
  const startup = /^cclk$/i.test(impl.startupClk || '') ? 'Cclk' : /^userclk$/i.test(impl.startupClk || '') ? 'UserClk' : 'JtagClk';
  if (!/^spartan3/.test(family || '')) {
    // (the Zynq's bitgen has no DebugBitstream, #3869)
    return ['-w', ...(family === 'zynq' ? [] : ['-g DebugBitstream:No']), `-g Binary:${binary ? 'yes' : 'no'}`, '-g CRC:Enable', '-g UnusedPin:PullDown', '-g UserID:0xFFFFFFFF',
      `-g StartUpClk:${startup}`, '-g DONE_cycle:4', '-g GTS_cycle:5', '-g GWE_cycle:6', '-g Security:None', ''].join('\n');
  }
  return [
    '-w',
    '-g DebugBitstream:No',
    `-g Binary:${binary ? 'yes' : 'no'}`,
    '-g CRC:Enable',
    // (the Spartan-3's CCLK from 3 MHz: its bitgen's default, 6; #3869)
    `-g ConfigRate:${family === 'spartan3' ? 6 : 1}`,
    '-g ProgPin:PullUp',
    '-g DonePin:PullUp',
    '-g TckPin:PullUp',
    '-g TdiPin:PullUp',
    '-g TdoPin:PullUp',
    '-g TmsPin:PullUp',
    '-g UnusedPin:PullDown',
    '-g UserID:0xFFFFFFFF',
    // (the Spartan-3A's and 3A DSP's bitgen has no DCMShutdown: ISE's build stopped, Bitgen:38; #3869)
    ...(/^spartan3a/.test(family) ? [] : ['-g DCMShutdown:Disable']),
    `-g StartUpClk:${startup}`,
    '-g DONE_cycle:4',
    '-g GTS_cycle:5',
    '-g GWE_cycle:6',
    '-g LCK_cycle:NoWait',
    '-g Security:None',
    '-g DonePipe:No',
    '-g DriveDone:No',
    '',
  ].join('\n');
}

/** Contents of run.sh. Usage: ./run.sh [synth translate map par trce bitgen] */
export function generateRunSh({ top, device, hasUcf, defaultSteps = STEPS, impl = {} }) {
  // Spartan-3 / Virtex-4 generation: placement in PAR. Spartan-6, Virtex-5/6 and 7-series:
  // timing-driven placement happens in MAP and PAR rejects "-t" (Par:526) - options as ISE's
  // Project Navigator writes them for those families.
  const legacy = /^(spartan3|virtex4)/.test(deviceFamily(device) || 'spartan3e');
  // impl.mapPackFactor: map's -c (Spartan-3 generation): 100, the default, packs unrelated logic into
  // a slice only when the device is full; 1 packs as tightly as it can (as Silinx's packer does)
  const pack = Math.min(100, Math.max(1, Math.round(+impl.mapPackFactor || 100)));
  const mapOpts = legacy ? `-cm area -ir off -pr off -c ${pack}` : '-w -logic_opt off -ol high -t 1 -xt 0 -register_duplication off -r 4 -global_opt off -mt off -ir off -pr off -lc off -power off';
  const parOpts = legacy ? '-ol high -t 1' : '-ol high -mt off';
  if (!IDENT.test(top)) throw new Error(`invalid top module name '${top}'`);
  const ps = partStrings(device);
  const uc = hasUcf ? `-uc ${shQuote(top + '.ucf')} ` : '';
  const devPart = `xc${ps.bitPart}${ps.speed}`;   // xdl -report: xc3s250ecp132-4
  return `#!/usr/bin/env bash
# Generated by Silinx - Xilinx ISE 14.7 flow for ${ps.xst} (top: ${top}).
# Usage: ./run.sh [${ALL_STEPS.join(' ')}]   (no arguments = ${defaultSteps.join(' ')})
# Environment: ISE_SETTINGS=/path/to/ISE_DS/settings64.sh (sourced when xst is not on PATH)

cd "$(dirname "$0")" || exit 1
STEPS="\${*:-${defaultSteps.join(' ')}}"

${sourceSettingsSh('xst', DEFAULT_SETTINGS_SH)}
if ! command -v xst >/dev/null 2>&1; then
  echo "ERROR: Xilinx ISE tools (xst) not found. Put ISE 14.7 on PATH or set ISE_SETTINGS to settings64.sh." >&2
  exit 127
fi

has() { case " $STEPS " in *" $1 "*) return 0 ;; esac; return 1; }
run_step() {
  name="$1"; shift
  echo "=== SILINX STEP $name ==="
  "$@"
  rc=$?
  if [ $rc -ne 0 ]; then echo "=== SILINX FAILED $name (exit $rc) ==="; exit $rc; fi
}

if has synth; then
  # fresh XST library: units compiled by earlier runs (e.g. an architecture that was renamed or
  # removed since) would otherwise stay in xst/work and could be picked instead of the new ones
  rm -rf xst/work xst/projnav.tmp
  mkdir -p xst/projnav.tmp
  run_step synth xst -intstyle xflow -ifn ${shQuote(top + '.xst')} -ofn ${shQuote(top + '.syr')}
fi
if has postsynth; then
  mkdir -p netgen/synthesis
  run_step postsynth netgen -intstyle xflow -sim -ofmt vhdl -w ${shQuote(top + '.ngc')} ${shQuote(SIM_MODELS.postsynth(top))}
fi
if has translate && [ -s autopins.txt ]; then
  # Pins for ports without a LOC (no board selected): free general-purpose I/O pins of the package,
  # skipping dual-purpose configuration pins and pins already used in the UCF (usedpins.txt: as its reader reads
  # them, #4771).
  echo "=== SILINX STEP autopins ==="
  # partgen deletes files in its working directory: run it in its own folder
  rm -rf _partgen && mkdir -p _partgen && ( cd _partgen && partgen -v ${ps.bitPart.replace(/^/, 'xc')} > /dev/null 2>&1 ) || { echo "ERROR: partgen failed"; exit 1; }
  awk -v ucf=${shQuote(top + '.ucf')} '
    FILENAME == "usedpins.txt" { if (NF) used[toupper($1)] = 1; next }
    FILENAME ~ /\\.pkg$/ {
      if ($1 != "pin" || (toupper($3) in used)) next
      if ($6 ~ /GCLK/ && $6 ~ /^I[OP]/) clk[++nclk] = $3                                    # global clock inputs
      else if ($6 ~ /^IO(_L[0-9]+[NP]_[0-9]+|_[0-9]+)?$/) io[++nio] = $3                   # plain user I/O
      next
    }
    FILENAME == "autopins.txt" && NF {
      pin = ""
      if ($3 == "clock") { while (++kc <= nclk) if (!(clk[kc] in taken)) { pin = clk[kc]; break } }
      if (pin == "")     { while (++ki <= nio)  if (!(io[ki] in taken))  { pin = io[ki];  break } }
      if (pin == "") { print "ERROR: not enough free I/O pins for " $1; exit 1 }
      taken[pin] = 1
      printf "NET \\"%s\\" LOC = \\"%s\\" ; # assigned by Silinx (no LOC given)\\n", $1, pin >> ucf
      if ($3 == "clock" && clk[kc] != pin) printf "NET \\"%s\\" CLOCK_DEDICATED_ROUTE = FALSE ; # no free GCLK pin\\n", $1 >> ucf
      printf "WARNING: %s -> pin %s (assigned automatically%s, no LOC constraint)\\n", $1, pin, ($3 == "clock" ? ", global clock pin" : "")
    }
  ' usedpins.txt _partgen/*.pkg autopins.txt || exit 1
fi
if has translate; then
  run_step translate ngdbuild -intstyle xflow -dd _ngo -nt timestamp ${uc}-p ${ps.impl} ${shQuote(top + '.ngc')} ${shQuote(top + '.ngd')}
fi
if has posttrans; then
  mkdir -p netgen/translate
  run_step posttrans netgen -intstyle xflow -sim -ofmt vhdl -w ${shQuote(top + '.ngd')} ${shQuote(SIM_MODELS.posttrans(top))}
fi
if has map; then
  run_step map map -intstyle xflow -p ${ps.impl} ${mapOpts} -o ${shQuote(top + '_map.ncd')} ${shQuote(top + '.ngd')} ${shQuote(top + '.pcf')}
fi
if has postmap; then
  mkdir -p netgen/map
  run_step postmap netgen -intstyle xflow -sim -ofmt vhdl -w -pcf ${shQuote(top + '.pcf')} ${shQuote(top + '_map.ncd')} ${shQuote(SIM_MODELS.postmap(top))}
fi
if has par; then
  run_step par par -w -intstyle xflow ${parOpts} ${shQuote(top + '_map.ncd')} ${shQuote(top + '.ncd')} ${shQuote(top + '.pcf')}
fi
if has trce; then
  run_step trce trce -intstyle xflow -v 1 -s ${ps.speedNum} -n 20 -fastpaths -xml ${shQuote(top + '.twx')} ${shQuote(top + '.ncd')} -o ${shQuote(top + '.twr')} ${shQuote(top + '.pcf')}${hasUcf ? ` -ucf ${shQuote(top + '.ucf')}` : ''}
fi
if has postpar; then
  mkdir -p netgen/par
  run_step postpar netgen -intstyle xflow -sim -ofmt vhdl -w -pcf ${shQuote(top + '.pcf')} ${shQuote(top + '.ncd')} ${shQuote(SIM_MODELS.postpar(top))}
fi
if has pin2ucf; then
  run_step pin2ucf pin2ucf ${shQuote(top + '.ncd')} -o ${shQuote(top + '_pins.ucf')}
fi
if has xpwr; then
  run_step xpwr xpwr -intstyle xflow -v -o ${shQuote(top + '.pwr')} ${shQuote(top + '.ncd')} ${shQuote(top + '.pcf')}
fi
if has bitgen; then
  run_step bitgen bitgen -intstyle xflow -f ${shQuote(top + '.ut')} ${shQuote(top + '.ncd')}
fi
if has prombit; then
  # same design, StartUpClk:Cclk: for booting from the Platform Flash PROM
  run_step prombit bitgen -intstyle xflow -f ${shQuote(top + '_prom.ut')} ${shQuote(top + '.ncd')} ${shQuote(top + '_prom.bit')}
fi
if has fpgaview; then
  # the implemented design for the FPGA view: the placed and routed design as XDL, and (once per
  # device) the device's tiles and sites
  [ -s ${shQuote(top + '.ncd')} ] || { echo "=== SILINX STEP fpgaview ==="; echo "ERROR: ${top}.ncd not found: run Place & Route first"; echo "=== SILINX FAILED fpgaview (exit 1) ==="; exit 1; }
  run_step fpgaview xdl -ncd2xdl ${shQuote(top + '.ncd')} ${shQuote(top + '.xdl')}
  if ! head -c 2000 device.xdlrc 2>/dev/null | grep -q ' ${devPart} '; then
    rm -f device.xdlrc
    run_step fpgadevice xdl -report ${devPart} device.xdlrc
  fi
fi
echo "=== SILINX DONE ==="
`;
}
const DEFAULT_SETTINGS_SH = '/opt/Xilinx/14.7/ISE_DS/settings64.sh';
