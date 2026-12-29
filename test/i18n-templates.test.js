// The interface's texts written as template literals (#4748): the label scan of test/web-i18n.test.js reads single-
// quoted literals only, so a message with a name or a number in it (`cannot open ${path}: ${e.message}`, `Project
// ${pj.name} created`, a tab's `ASM chart ${name}`) went unseen and stayed in English in Portuguese. Here each one of
// the same forms (a label, a title, a toast, a console line, a dialog's message, an element's text) is translated: with
// sample values in its ${…} (a conditional's own strings), else its real text below; the same in both languages, listed.
// And the texts of an element's innerHTML; the canvas's, the SVG's and the browser's prompt's, translated by t().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'js');
// the module picks the language from localStorage when it loads
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { lateDictionaries, t } = await import('../web/js/i18n.js');
await lateDictionaries;   // (the console's lines' dictionary, loaded after start-up, #6274)

const SOURCES = fs.readdirSync(WEB).filter((x) => x.endsWith('.js') && !/^(i18n|schematic-demo-data|icons)/.test(x)).map((f) => [f, fs.readFileSync(path.join(WEB, f), 'utf8')]);
// a template literal: its text and ${…} (one level of braces inside)
const SUB = /\$\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\}/g;
const TPL = '`((?:[^`\\\\$]|\\\\.|\\$(?!\\{)|\\$\\{(?:[^{}`]|\\{[^{}]*\\})*\\})+)`';
const FORMS = [`\\b(?:label|title|placeholder): ${TPL}`, `\\bfield\\(${TPL}`,
  `\\bh\\('(?:h2|h3|h4|th|label|button|summary|caption|div|p|span|option|b|small|em|strong|li|legend|td)', \\{(?![^{}]*no-i18n)[^{}]*\\}, ${TPL}\\)`,
  `\\btoast\\(\\s*${TPL}`, `\\b(?:log(?:Error|Warning|Info)|message|command(?:Error|Warning|Info)|appLog|uiLog|say|note)\\(\\s*${TPL}`, `\\b(?:confirmDlg|promptDlg)\\(\\s*${TPL}`,
  `\\b(?:confirmDlg|promptDlg|command(?:Error|Warning|Info))\\(\\s*(?:'[^'$\`]*'|[\\w.]+),\\s*${TPL}`, `\\btextContent = ${TPL}`].map((s) => new RegExp(s, 'g'));
/** The template literals of the label forms with a ${…} and a word: [file, template]. */
export function templateLabels(src) {
  const out = [];
  for (const re of FORMS) for (const m of src.matchAll(re)) {
    const tpl = m[1];
    if (tpl.includes('${') && !tpl.includes('\\n') && /[A-Za-z]{3}/.test(tpl.replace(SUB, ''))) out.push(tpl);
  }
  return out;
}
const SAMPLES = ['2', 'x', "'x'", 'src/a.vhd', 'a', 'S0', '2 ns'];
// (a sample in each ${…}, or a conditional's k-th string)
const filled = (tpl, s, k) => tpl.replace(SUB, (m, e) => { const lits = [...e.matchAll(/'([^']*)'/g)].map((x) => x[1]); return lits.length && /\?/.test(e) ? lits[k % lits.length] : s; });
// (a line of the console as it draws it, web/js/console.js appText: its ERROR: / WARNING: / INFO: tag kept, the rest translated, #5828)
const TAGGED = /^(\s*(?:ERROR|WARNING|INFO)\s*:\s*)(.*)$/s;
const tr = (x) => { const m = TAGGED.exec(x); return m ? m[1] + t(m[2]) : t(x); };
const sampled = (tpl) => SAMPLES.some((s) => [0, 1].some((k) => { const x = filled(tpl, s, k); return tr(x) !== x; }));

// a template whose samples do not fit its translation (a closed set of values, a name's form): a real text of it
const EXAMPLES = {
  // (a compare's side's notice, #8603: its version's, its commit's or now)
  'Read-only, ${v.label}': 'Read-only, as it was in version 3',
  // (Set as Top Module's rename of a device's constraints file, #8302: core/top-constraints.js renamedLine)
  "Set as Top Module: ${renamedLine(deviceDir(S.project) ?? '', c.rename.from, c.rename.to, mod)}.": "Set as Top Module: basys2: its constraints file basys2/constraints/top.ucf renamed basys2/constraints/counter.ucf, its top counter's (a constraints file per top module, #8302).",
  // (Try it's one front door, #8051 phase 4: its name `name` / `as`, the Board Emulator's or Try it)
  'WARNING: ${name}: ${pj.constraints} uses ${bad.length} pin(s) that are not on the ${board.name} (constraints made for another board): ${list}': 'WARNING: Try it: basys2.ucf uses 2 pin(s) that are not on the Digilent Basys2 (constraints made for another board): led<0>=U16, led<1>=E19',
  "${name}: not run: ${pj.constraints} is another board's; regenerate it for the ${board.name} (Update Constraints) or set its pins in I/O Pin Planning.": "Try it: not run: basys2.ucf is another board's; regenerate it for the Digilent Basys2 (Update Constraints) or set its pins in I/O Pin Planning.",
  // (a device's Try it on the bench's drawing on a netlist model, #8372)
  'WARNING: ${run}: the design changed — the ${netlist} model tried is the one before; try it again to update it.': 'WARNING: Try it: basys2: the design changed — the Post-Synthesis model tried is the one before; try it again to update it.',
  // (a device deleted from the bench, #7570: core/device-remove.js removedText)
  'WARNING: ${kept}.': 'WARNING: bench.circ.json: your change is not written, and is put back: the device d2 is renamed by the project\'s owner, its folder with it.',
  'Delete: ${gone}.': 'Delete: fpga: its cables deleted with it: serial.',
  'Delete: ${removedText(x)}.': 'Delete: fpga: its sources fpga/uart.vhd leave the project; its folder fpga/ stays on the disk and in the Files view (Add to Project, or a device named fpga placed again, brings them back).',
  '${lone.id}: ${why}: program it from this browser?': 'nucleo: the local server does not see its board: program it from this browser?',   // (#6647)   // (the Nucleo-F401RE's, #6647)
  // (Run to Cursor's line past the program, #6609)
  'ERROR: ${NAME()}: Run to Cursor: ${r.error}': 'ERROR: Simulate Device uno: Run to Cursor: uno/blink.asm: no instruction at line 40 or after it',
  // (part packages', #6394: a package's file, its id, its number)
  "${path.split('/').pop()}: not saved: ${r}": 'maj3.silinx-part.json: not saved: "name" is not a text of 1 to 60 characters on one line',
  '${f.name} exported: the part ${p.part.id} (${p.part.number}).': 'maj3.silinx-part.json exported: the part maj3 (MAJ3).',
  '${type} removed.': 'parts/maj3.silinx-part.json removed.',
  'Remove ${type} from the project? A circuit that uses it will lack it.': 'Remove parts/maj3.silinx-part.json from the project? A circuit that uses it will lack it.',
  "${part.id} ${had ? 'replaced in' : 'added to'} your library${from}: ${part.number}, ${part.name}: ${partSummary(part)}${testSummary(t)}": "maj3 added to your library from 'maj3.silinx-part.json': MAJ3, Majority of three: drawn only: not simulated; its 2 test step(s) pass",
  'ERROR: Your library has no part ${id}.': 'ERROR: Your library has no part maj3.',
  '${id} removed from your library.': 'maj3 removed from your library.',
  // (appLog's, #6274: a wizard's title and states, a link's action, the product and its version)
  '${title}: created ${path} with ${model.inputs.length} input(s), ${model.outputs.length} output(s) and ${what}.': 'FSM Wizard: created src/fsm.fsm.json with 2 input(s), 1 output(s) and 3 state(s).',
  'ERROR: ${what}: an implementation is running: stop it (or wait for it to finish), then open the link again.': 'ERROR: Open from a link: an implementation is running: stop it (or wait for it to finish), then open the link again.',
  'ERROR: ${what}: ${e.message}.': 'ERROR: Follow a shared project: the link is not a shared project\'s.',
  '${what}: cancelled.': 'Open from a link: cancelled.',
  "${s.file}: ${l} (a bench's pins are in its FPGAs' constraints files now).": "emu.sys.json: fpga: its pins written to its constraints file fpga/uart.ucf (a bench's pins are in its FPGAs' constraints files now).",
  "ERROR: ${what}: ${unsaved.map(d => d.path || d.title).join(', ')} could not be saved: the link was not opened; your changes are kept.": 'ERROR: Open from a link: src/top.vhd could not be saved: the link was not opened; your changes are kept.',

  // (the exercises', #7894: a program's, its template's starter)
  '${file}: the Classroom template of ${path} (${files.size} files: the starter project ${starterText(r.full, select.value)}, the visible tests, README.md, the workflow).':
    'lamp-template.zip: the Classroom template of lamp.exercise.json (7 files: the starter project for the Arduino Uno, the visible tests, README.md, the workflow).',
  "${file}: a new exercise of ${pg.node}'s program (${pg.board}), a first visible test to fill in.": "uno.exercise.json: a new exercise of uno's program (arduino-uno), a first visible test to fill in.",
  'ERROR: ${what}: ${noModule(ex)}.': 'ERROR: Ports from the Top: the exercise grades a program: it has no ports, no vectors and no reference design.',

  '${PRODUCT} ${VERSION_LABEL} is the version this site serves.': 'Silinx 15.30.0 is the version this site serves.',
  '${PRODUCT} ${VERSION} is up to date (latest release on GitHub: ${latest}).': 'Silinx 15.30.0 is up to date (latest release on GitHub: 15.30.0).',
  // (the console's own lines, #6274: uiLog's and appLog's)
  'Project "${name}" trusted: ${OUTSIDE_SANDBOX} may run for it.': 'Project "Student" trusted: AMD Vivado, Intel Quartus Prime and programming a board or a PROM may run for it.',
  'Trust the project "${name}"? ${OUTSIDE_SANDBOX} will run for it: trust only a project whose files you know.':
    'Trust the project "Student"? AMD Vivado, Intel Quartus Prime and programming a board or a PROM will run for it: trust only a project whose files you know.',
  'Browser edition: projects are stored ${where}. Implement Design and Generate Programming File run the Silinx toolchain here (the Spartan-3E, the Spartan-6 of the Nexys3 and the Atlys, and the Artix-7 of the Basys 3 and the Nexys A7); Configure Target Device programs the FPGA of the board and its Platform Flash over USB (Chrome / Edge).':
    "Browser edition: projects are stored in the folder 'silinx' on the disk (File > Use Browser Storage to keep them in this browser). Implement Design and Generate Programming File run the Silinx toolchain here (the Spartan-3E, the Spartan-6 of the Nexys3 and the Atlys, and the Artix-7 of the Basys 3 and the Nexys A7); Configure Target Device programs the FPGA of the board and its Platform Flash over USB (Chrome / Edge).",
  'Toolchain: ${(tc.silinx || tc.ise).reason}.': 'Toolchain: the Silinx toolchain, in the browser (no Xilinx tool).',
  '${SIM_MODEL_NAMES[step]} simulation model: ${rel} (simulate it in the Simulation view).': 'Post-Map simulation model: build/top_map.vhd (simulate it in the Simulation view).',
  // (the System's runs, #6274: its name and its tail, translated apart)
  '${NAME()}: paused at ${runTimeText(report.now)}.': 'Simulate Bench: paused at 100 ms.',
  '${NAME()}: compiling…': 'Simulate Device uno: compiling…',   // (#6256)
  "${NAME()}: ${r.nodes.join(', ')} ready, ${r.wires.length} wire(s).": 'Simulate Device uno: uno, fpga ready, 2 wire(s).',
  // (the System Emulator's view's, its run's name: Try it: bench, a device's Try it: fpga1, #7785, #8051)
  '${NAME}: compiling…': 'Try it: bench: compiling…',
  '${NAME}: paused at ${runTimeText(report.now)}.': 'Try it: bench: paused at 2 ms.',
  'WARNING: ${NAME}: ${slowWarning(devices(), rate, { browser: !!api.standalone })}': 'WARNING: Try it: bench: the emulation runs at 0.38× real time (2 devices), slowed down to keep up',
  'ERROR: ${NAME}: ${r.error}': "ERROR: Try it: bench: Web Serial is not in this browser: a real board's serial port needs Chrome or Edge (not Safari, nor the iPad)",
  'ERROR: ${NAME}: ${e.message}': 'ERROR: Try it: fpga1: paused at 1 ms.',
  'ERROR: Serial terminal ${id}: ${missing}.': "ERROR: Serial terminal term: Web Serial is not in this browser: a real board's serial port needs Chrome or Edge (not Safari, nor the iPad).",
  'ERROR: Serial terminal ${id}: ${e.message}': "ERROR: Serial terminal term: the serial port did not close: x",
  "ERROR: Serial terminal ${id}: ${serialPortText(port.getInfo?.())} did not open: ${e.message}": 'ERROR: Serial terminal term: USB 2341:0043 did not open: x',
  "Logic analyzer: ${set.probes.join(', ')}; ${set.depth} samples on ${captureClockText(set)}. Implement the design and program the board to capture them.":
    "Logic analyzer: u_knight.count, u_knight.dir; 1024 samples on the board's clock mclk (B8, 20 ns). Implement the design and program the board to capture them.",
  "Logic analyzer: ${capture.depth} samples of ${capture.probes.map(p => p.path).join(', ')}, the trigger at sample ${capture.trigger} (${capture.takenAt}).":
    'Logic analyzer: 1024 samples of u_knight.count, the trigger at sample 512 (2026-11-29T10:00:00.000Z).',
  "${name}: ${id}'s ${MODEL_NAMES[m].toLowerCase()} model is not made yet: its flow makes it first.": "Try it: bench: fpga1's post-map model is not made yet: its flow makes it first.",
  "${name}: ${id}'s ${MODEL_NAMES[m].toLowerCase()} model is out of date: its flow makes it again.": "Try it: bench: basys2's post-synthesis model is out of date: its flow makes it again.",
  "${name}: not run (${id}'s ${MODEL_NAMES[m].toLowerCase()} model has errors).": "Try it: fpga: not run (fpga's post-synthesis model has errors).",
  'WARNING: the ${name.toLowerCase()} model is older than the sources (run "${EXTRA_STEPS[step]}" again to update it).': 'WARNING: the post-map model is older than the sources (run "Generate Post-Map Simulation Model" again to update it).',
  'ERROR: ${kindName} schematic of ${inst.module}: ${e.message}': 'ERROR: RTL schematic of counter: no module',
  '${doc.path || doc.title} could not be saved. Close it and lose the unsaved changes?': 'src/top.vhd could not be saved. Close it and lose the unsaved changes?',
  "New path of the folder '${dir}':": "New path of the folder 'src':",
  'Open ${viewTitle(sch)}': 'Open Circuit',
  'Generated from the ${noun}': 'Generated from the state machine',   // (a CPU node's drawing's badge, #5487)
  'Rename ${what}…': 'Rename Output…', 'Delete ${what}': 'Delete Output',   // (a truth table column's menu, Input or Output, #5863, #5887)
  // (the System Emulator's models of a node, #5652: its title and the model's name)
  "${name}: ${id}'s ${MODEL_NAMES[m].toLowerCase()} model could not be made": "Try it: fpga1: fpga1's post-synthesis model could not be made",
  "${name}: ${id}'s flow made no ${MODEL_NAMES[m].toLowerCase()} model": "Try it: fpga1, uno: fpga1's flow made no post-place & route model",
  // (Program All / Program Device refused, #5652)
  '${name}: the bench is not open': 'Program All: the bench is not open',
  "${name}: no device '${node}' to program on the bench": "Program Device: no device 'fpga1' to program on the bench",
  'cannot open ${path}: ${e.message}': 'cannot open src/a.sch.json: Unexpected end of JSON input',
  '${sel().nodes.size} boxes selected': '3 boxes selected',
  "The reset (active-${M().reset.active}, ${M().reset.sync ? 'synchronous' : 'asynchronous'}): click to toggle it": 'The reset (active-high, synchronous): click to toggle it',
  'ASM chart ${M().name}': 'ASM chart traffic',
  '${model.name} created': 'traffic created',
  'Circuit ${M.name}': 'Circuit breadboard',
  "${e.message.replace(/ \\(replace: true replaces it\\)$/, '')}. Replace the files of the library?": 'the project has it already. Replace the files of the library?',
  'Browse KiCad Libraries: ${e.message}': 'Browse KiCad Libraries: the server is not running',
  "${e.message.replace(/ \\(replace: true replaces it\\)$/, '')}. Replace it?": 'the project has it already. Replace it?',
  'KiCad catalogue: ${e.message}': 'KiCad catalogue: the server is not running',
  'KiCad catalogue: ${e2.message}': 'KiCad catalogue: the server is not running',
  'Export Parts as KiCad Package: ${e.message}': 'Export Parts as KiCad Package: no parts',
  '${f.name} is too large: ${f.size} bytes (at most ${SEXPR_LIMITS.maxBytes})': 'big.kicad_sym is too large: 9000000 bytes (at most 8000000)',
  '${lib.symbols.filter((s) => !s.power).length} symbol(s): ${kicadImportPath(f.name)}': '4 symbol(s): parts/74xx.kicad_sym',
  '${rel} is in the project already. Replace it?': 'parts/74xx.kicad_sym is in the project already. Replace it?',
  "'${dir}' is not a .kicad_symdir folder": "'lib' is not a .kicad_symdir folder",
  "'${f.name}' is not a .kicad_sym nor a .kicad_mod file's name (letters, digits, . _ -)": "'a b.txt' is not a .kicad_sym nor a .kicad_mod file's name (letters, digits, . _ -)",
  'A footprint: ${kicadImportPath(f.name)}': 'A footprint: parts/DIP-14.kicad_mod',
  'Import KiCad Part: ${e.message}': 'Import KiCad Part: no symbol',
  'Import KiCad Part: ${e2.message}': 'Import KiCad Part: no symbol',
  '${catalogueTitle(e)} (${CATALOGUE_LIBRARIES[e.library].name}, ${CATALOGUE_LIBRARIES[e.library].licence}): click it to import it into the project': '74HC00 (KiCad, CC-BY-SA 4.0): click it to import it into the project',
  'Circuit ${m.name} created': 'Circuit breadboard created',
  '${name} (compare)': 'top.sch.json (compare)',
  "${path.split('/').pop().replace(/\\.circ\\.json$/i, '')} (Schematic)": 'gates (Schematic)',
  "${ttPath.split('/').pop().replace(TABLE_RE, '')} (Schematic)": 'gates (Schematic)',
  "Replace the contents of ${ttPath.split('/').pop()} by the truth table of '${mod}' (${t.inputs.length} input(s), ${t.outputs.length} output(s))?": "Replace the contents of fa.bool.json by the truth table of 'fa' (3 input(s), 2 output(s))?",
  'cannot open ${ttPath}: ${e.message}': 'cannot open src/fa.bool.json: Unexpected end of JSON input',
  'cannot open ${asmPath}: ${e.message}': 'cannot open src/t.asm.json: Unexpected end of JSON input',
  "address ${a.toString(2).padStart(Math.log2(size), '0')} → ${b}": 'address 0101 → 1',
  "initial value ${init === 'INIT1' ? '1' : '0'}": 'initial value 1',
  'State diagram ${M().name}': 'State diagram traffic',
  'as it was in the commit ${shortCommit(commit)}': 'as it was in the commit 1a2b3c4',
  '${total} object(s) changed ${where}: choose whose version each one keeps. The rest of each drawing is merged by itself.': '3 object(s) changed on both branches: choose whose version each one keeps. The rest of each drawing is merged by itself.',
  '${title} failed: ${e.message}': 'Programming the PROM failed: no cable',
  "${title} failed: ${r.error || 'see log'}": 'Verifying xc3s250e failed: see log',
  'Erase the whole ${name}? The board will no longer boot a design from flash.': 'Erase the whole SPI flash? The board will no longer boot a design from flash.',
  '${m.cycles} cycles (${timing}): ${res}': '8 cycles (clock clk, period 20 ns): 2 mismatch(es)',
  'Redo ${history.redoLabel()}': 'Redo Add Wire',
  'Undo ${history.undoLabel()}': 'Undo Add Wire',
  'Module ${p1.name()} created': 'Module counter created',
  'Schematic ${d.name} created': 'Schematic adder created',
  'Cannot open ${path || pj} in ${label}: ${e.message}': 'Cannot open src/top.vhd in VS Code: not found',
  'Petri net ${M.name}': 'Petri net ctl',
  'Petri net ${m.name} created': 'Petri net ctl created',
  "I/O Pin Planning: ${msg.join('; ')}.": 'I/O Pin Planning: 4 I/Os assigned from Digilent Basys2.',
  'cannot parse ${pj.constraints}: ${e.message}': 'cannot parse constraints/top.ucf: line 3',
  'Simulate ${name} Model': 'Simulate Post-Map Model',
  "${flash ? 'Programming the SPI flash' : 'Programming the FPGA'} failed: ${e.message}": 'Programming the FPGA failed: no cable',
  "${flash ? 'Programming the SPI flash' : 'Programming the FPGA'} failed: ${r.error || 'see log'}": 'Programming the SPI flash failed: see log',
  'Configuration file (${ext}):': 'Configuration file (.bit):',
  'Rename Project: ${no}.': 'Rename Project: a project named b exists already.',
  "This file was ${gone ? 'deleted' : 'changed'} ${where || 'outside Silinx'}, and it has changes in the editor not saved yet.": 'This file was changed outside Silinx, and it has changes in the editor not saved yet.',
  '${(doc().hdl?.lang || doc().lang).toUpperCase()} statements (emitted verbatim)': 'VHDL statements (emitted verbatim)',
  "Edit Symbol: module '${m.name}' has no symbol of its own (a followed project is read only)": "Edit Symbol: module 'fa' has no symbol of its own (a followed project is read only)",
  "Edit Symbol: no module '${name}' in the project's sources": "Edit Symbol: no module 'fa' in the project's sources",
  "cannot open ${path}: ${errors.join('; ')}": 'cannot open src/fa.sym.json: no pins',
  'Test bench ${path()} created': 'Test bench sim/tb_top.vhd created',
  'Translated to ${label(lang)} (read-only)': 'Translated to Verilog (read-only)',
  '${made.name} created': 'fa created',
  '${path} exists. Replace it?': 'sim/tb_top.vhd exists. Replace it?',
  'Cannot save the stimuli: ${e.message}': 'Cannot save the stimuli: read only',
  'Generate and ${action}': 'Generate and Simulate',
  'Test bench ${path} created': 'Test bench sim/tb_top.vhd created',
  '${PRODUCT} ${VERSION_LABEL} is up to date.': 'Silinx 15.29.0 is up to date.',
  '${PRODUCT} ${VERSION} is up to date.': 'Silinx 15.29.0 is up to date.',
  '${c.path} already exists in the project. Replace it with the copy of ${f.name}?': 'src/a.vhd already exists in the project. Replace it with the copy of a.vhd?',
  'A new version is available: ${PRODUCT} ${latest}': 'A new version is available: Silinx 15.30.0',
  'About ${PRODUCT}': 'About Silinx',
  'Project ${pj.name} created': 'Project blinky created',
  'Running ${PRODUCT} ${VERSION_LABEL}. Checking for a newer version…': 'Running Silinx 15.29.0. Checking for a newer version…',
  'Running ${PRODUCT} ${VERSION}.': 'Running Silinx 15.29.0.',
  'Source Properties - ${shown}': 'Source Properties - src/top.vhd',
  'This site now serves ${PRODUCT} ${servedLabel(served)}.': 'This site now serves Silinx 15.30.0.',
  // (a console line, tagged: #4998's warning, the name refused as core/schname.js says it)
  'WARNING: the I/O marker ${p.name} is not renamed: ${taken}': "WARNING: the I/O marker L_1 is not renamed: 'L' is already the name of another I/O marker: an I/O marker is a port of the module, drawn once; to use L in other places, give those wires the net name L. Choose another name.",
  'Time offsets are relative to the current simulation time (${fmtTime(sim.now)}); default unit is ns.': 'Time offsets are relative to the current simulation time (1.5 us); default unit is ns.',
};
// the same in both languages (a name, a number, a unit)
// a console line of a tag and a message's own text, its parts joined by ': ' (`ERROR: ${e.message}`, `WARNING: ${f}: ${w}`):
// the console translates the message (appText, #6274), its own pattern's
const PASSED_ON = (tpl) => /^(?:(?:ERROR|WARNING|INFO): )?\$\{[^{}]*\}(?:: \$\{[^{}]*\})*$/.test(tpl);
const SAME = new Set(['kmap:${n}',   // (truthtable.js note()'s key, not its text: its text is the second argument)
  "WARNING:${d.tool} - \"${d.file}\" Line ${d.line}: ${d.message}", '${b} baud', 'Cursor: ${fmtTime(st.cursor)}', 'FPGA (${of})', '${filename}.png: ${p.width} × ${p.height} px',
  // (Print's summary and the Design Summary's bitstream: a file and its size; the rest of Print's line is translated with it)
  "${n} page${n > 1 ? 's' : ''} (${L.cols} across × ${L.rows} down), ${paper.value} ${L.land ? 'landscape' : 'portrait'}; ",
  'build/${built}${bitstreamExtOf(pj.device)} (${Math.round(rep.bit.size / 1024)} KB)', 'build/${built}.bit (${Math.round(rep.bit.size / 1024)} KB)',
  // (appLog's, #6274: a warning given whole, translated where it was made; a reserved name's, as ISE writes it)
  'WARNING: ${w}', 'WARNING: ${c.message}', 'WARNING: ${c.warning}', 'WARNING:${d.tool} - "${d.file}" Line ${d.line}: ${d.message}',
  // (a device's firmware file: Firmware in Portuguese too, #8280)
  "Firmware: ${given.split('/').pop()}"]);

test('#4748 the scan reads the template literals of the label forms', () => {
  const src = 'logError(`cannot open ${path}: ${e.message}`); h(\'h3\', {}, `${n} boxes selected`); toast(`${m.name} created`, \'ok\');'
    + ' commandError(\'Import\', `${f} is too large`); title: `Undo ${x}`, h(\'span\', { \'data-no-i18n\': \'\' }, `${a} b c`); log(`${a}`); textContent = `x\\n${y} words`;';
  assert.deepEqual(templateLabels(src).sort(), ['${f} is too large', 'Undo ${x}', '${n} boxes selected', '${m.name} created', 'cannot open ${path}: ${e.message}'].sort());
  // (a sample, or a conditional's own strings)
  assert.equal(filled("${flash ? 'Programming the SPI flash' : 'Programming the FPGA'} failed: ${e}", 'x', 1), 'Programming the FPGA failed: x');
  // (a tagged console line: its tag kept, the rest translated, as the console draws it, #5828)
  assert.equal(tr('WARNING: Type a name.'), 'WARNING: Escreva um nome.');
  assert.equal(tr('ERROR: Type a name.'), 'ERROR: Escreva um nome.');
});

test('#4748 every template literal label of web/js has a Portuguese translation (its real text checked when listed)', () => {
  const missing = [], seen = new Set();
  for (const [f, src] of SOURCES) for (const tpl of templateLabels(src)) {
    seen.add(tpl);
    if (SAME.has(tpl) || PASSED_ON(tpl)) continue;
    const ex = EXAMPLES[tpl];
    if (ex !== undefined ? tr(ex) === ex : !sampled(tpl)) missing.push(`${f}: ${tpl}`);
  }
  assert.ok(seen.size > 150, `${seen.size} templates`);
  assert.deepEqual(missing, []);
  // (no example nor same of a template the sources no longer have)
  assert.deepEqual([...Object.keys(EXAMPLES), ...SAME].filter((k) => !seen.has(k)), []);
});

const SAME_WORDS = new Set(['Hexadecimal', 'Decimal', 'Octal']);
test('#4748 the texts of an element\'s innerHTML have a Portuguese translation', () => {
  const missing = [];
  for (const [f, src] of SOURCES) for (const m of src.matchAll(/\binnerHTML\s*\+?=\s*`((?:[^`\\\\]|\\\\.)*)`/g)) {
    const texts = [...m[1].matchAll(/>([^<>]+)</g)].map((x) => x[1]).concat([...m[1].matchAll(/\b(?:title|placeholder|aria-label)="([^"]+)"/g)].map((x) => x[1]));
    for (const raw of texts) {
      const s = raw.replace(/\s+/g, ' ').trim();
      // (a file's name, SSim's prompt, the words the same in Portuguese)
      if (!/[a-z]{3}/.test(s.replace(SUB, '')) || /^[\w.-]+\.\w+$|&gt;/.test(s) || SAME_WORDS.has(s)) continue;
      if (![0, 1].some((k) => ['2', '100 ns'].some((v) => { const x = filled(s, v, k); return t(x) !== x; }))) missing.push(`${f}: ${s}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('#4748 the canvas\'s, the SVG\'s and the browser prompt\'s texts through t(); a schematic\'s title block and SSim\'s names in Portuguese', () => {
  const read = (f) => fs.readFileSync(path.join(WEB, f), 'utf8');
  assert.match(read('isim-draw.js'), /ctx\.fillText\(t\('Name'\), 8, RULER_H \/ 2\);\n\s+ctx\.fillText\(t\('Value'\),/);
  assert.match(read('sch-render.js'), /class="tb-l">\$\{esc\(t\('SHEET'\)\)\}<\/text>[\s\S]*class="tb-l">\$\{esc\(t\('LANGUAGE'\)\)\}<\/text>/);
  const rows = read('isim-rows.js');
  for (const m of rows.matchAll(/\bprompt\(([^)]*\))?[^)]*\)/g)) assert.match(m[0], /^prompt\(t\('/, m[0]);
  assert.deepEqual(['SHEET', 'LANGUAGE', 'Name', 'Value', 'Group name:', 'New Group', 'Divider name:', 'New Divider', '(never)'].map(t),
    ['FOLHA', 'LINGUAGEM', 'Nome', 'Valor', 'Nome do grupo:', 'Novo Grupo', 'Nome do divisor:', 'Novo Divisor', '(nunca)']);
  // (a message's own part translated with it: an error's text)
  assert.equal(t('cannot open src/a.vhd: Open a project first'), 'não foi possível abrir src/a.vhd: Abra primeiro um projeto');
  assert.equal(t('Programming the FPGA failed: see log'), 'A programação da FPGA falhou: veja o registo');
  assert.equal(t('Verifying xc3s250e failed: no cable found'), 'A verificação de xc3s250e falhou: no cable found');
});

test('#5019 the Resolve Conflicts dialog\'s line in Portuguese, wherever the objects changed (a pull, a branch merged)', () => {
  assert.equal(t('1 object(s) changed both here and on GitHub: choose whose version each one keeps. The rest of each drawing is merged by itself.'),
    '1 objeto(s) alterado(s) aqui e no GitHub: escolha a versão que cada um mantém. O resto de cada desenho junta-se por si.');
  assert.equal(t('3 object(s) changed on both branches: choose whose version each one keeps. The rest of each drawing is merged by itself.'),
    '3 objeto(s) alterado(s) nos dois ramos: escolha a versão que cada um mantém. O resto de cada desenho junta-se por si.');
});

// the bench's own error texts (#6274): its document's, its edits', its run's, its stimulus file's (core/bench-*.js
// `error: …`), shown as a console line's tail ("cannot open src/top.sys.json: …", "ERROR: Simulate Bench: …"): each one
// translated, with sample values in its ${…}, else its real text below
const CORE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'core');
const ERROR_EXAMPLES = {
  // (Run to Cursor's line past the program, #6609)
  "${f ?? 'its program'}: no instruction at line ${line} or after it": 'uno/blink.asm: no instruction at line 40 or after it',
  "${id} (${NODE_KIND_NAMES[n.kind] || n.kind}) has no field '${k}' (${allowed.join(', ')})": "uno (Microcontroller) has no field 'top' (id, board, firmware)",
  "${id}: a PS interface is a UART (its PS's UART${ps.uart.id})": "zybo: a PS interface is a UART (its PS's UART1)",
  "${id}: a PS UART's pins are its board's MIO ${ps.uart.tx} (TX) and ${ps.uart.rx} (RX), not tx and rx ports": "zybo: a PS UART's pins are its board's MIO 48 (TX) and 49 (RX), not tx and rx ports",
  "${id}: a microcontroller's UARTs are its board's (${n.interfaces.filter(i => i.kind === 'uart').map(i => i.name).join(', ') || 'none'})": "uno: a microcontroller's UARTs are its board's (Serial)",
  "${id}: a microcontroller's SPI bus is its board's (${spis.join(', ') || 'none'})": "uno: a microcontroller's SPI bus is its board's (SPI)",
  "${id}: a microcontroller's I²C bus is its board's (${i2cs.join(', ') || 'none'})": "uno: a microcontroller's I²C bus is its board's (Wire)",
  "${id}.${name}: the ${n.kind === 'mcu' ? \"board's\" : \"terminal's\"} UART stays (remove the device instead)": "uno.Serial: the board's UART stays (remove the device instead)",
  "${a} is ${kindText(ends[0].f.kind)}, ${b} is ${kindText(ends[1].f.kind)}: a link joins two interfaces of one kind": 'uno.Serial is a UART, fpga.led is GPIO: a link joins two interfaces of one kind',
  "${action}: which ${what}? (${what})": 'remove_node: which node? (node)',
  "device ${wrong.id}: ${langError(wrong.kind, wrong.lang)}": "device fpga: 'c' is not an FPGA's base language: vhdl, verilog",
  '${k}: a list': 'controls: a list',
  // (a module of the bench refused as an FPGA's top, #10770)
  "'${mod || file}' is neither in ${n.id}'s folder nor in the Library${out.way}": "'inv' is neither in fpga's folder nor in the Library; move it into fpga first (its row's Move to ▸ fpga; the MCP's move_module)",
  "'${mod}' is in no board's folder of the bench: with several devices on the bench the project's top is its bench, and an FPGA board's top module is a module of its folder${out.way}": "'inv' is in no board's folder of the bench: with several devices on the bench the project's top is its bench, and an FPGA board's top module is a module of its folder; move it into fpga first (its row's Move to ▸ fpga; the MCP's move_module)",
  "'${mod}' is in no board's folder of the bench: an FPGA board's top module is a module of its folder${out.way}": "'two' is in no board's folder of the bench: an FPGA board's top module is a module of its folder; a circuit is no source of an FPGA: its Convert to Schematic (the MCP's convert_drawing) makes a schematic, which can move into basys2",
  // (a real board, or a QEMU, on the bench, #9248, #9773)
  "${n.id}: ${realWord(n)} is on the bench by a UART cable alone: its cable${other.length > 1 ? 's' : ''} ${other.map(l => l.id).join(', ')} cannot reach it": 'esp: a QEMU is on the bench by a UART cable alone: its cables led, spi cannot reach it',
  "${n.id}: ${realWord(n)} needs one UART cable, its serial port's: it has ${mine.length || 'none'}": "esp: a QEMU needs one UART cable, its serial port's: it has none",
  // (a System document not made a bench, #9590)
  '${doc}: ${r.error}: kept as it is': 'top.sys.json: not a System document (no version): kept as it is',
  "${doc}: ${r.warnings.join('; ')}: kept as it is": 'top.sys.json: fpga: its board old has no part to place on the bench: kept as it is',
  "${doc}: its bench ${r.path} is not a project's bench (${BENCH_PATH}): kept as it is": "top.sys.json: its bench src/bench.circ.json is not a project's bench (bench.circ.json): kept as it is",
  // (its run's and its check's warnings, #6428)
  '${head} is the terminal ${id} here (${baud} baud, ${frame})': 'link serial: uno is not run, its end fpga.uart is the terminal term here (9600 baud, 8N1)',
  "${head} is held at 0: its input${f.pins.length > 1 ? 's' : ''} ${f.pins.join(', ')}": 'link serial: uno is not run, its end fpga.uart is held at 0: its inputs rx, cts',
  'circuit ${n.id}: ${boardNodeId(p)} is not run, what is wired to it is left open': 'circuit bench: uno is not run, what is wired to it is left open',
  '${head} is left open': 'link serial: uno is not run, its end fpga.uart is left open',
  "${n.id}.${f.name}: ${f.baud} baud is no standard rate (${BAUDS.join(', ')})": 'uno.Serial: 9601 baud is no standard rate (300, 1200, 9600)',
  // (a Zynq's PS's EMIO line, #9245)
  "${n.id}: ${who(p.id)} ${q.name} (pin ${q.loc}) is ${T.id}'s PS's EMIO line ${line.line}, but it has no PS program: not simulated": "bench: zybo JE1 (pin V12) is zybo's PS's EMIO line 33, but it has no PS program: not simulated",
  "${id}: a PS UART is a Zynq board's (${zynqBoardsSaid()})": "term: a PS UART is a Zynq board's (the Zybo Z7, the Arty Z7, the PYNQ-Z1)",
};
// the texts never in the interface: each with why (#9590); one translated, or gone, is taken out of here
const NOT_SHOWN = {
  // (flattenBench's warnings: its callers read its model alone; a check says the circuit's own, subCircuitRefusal)
  "${path}: a device named ${id} is on the bench already: ${path}'s left out": 'read by no caller',
  '${path}: ${c.model.name} holds devices and is placed already (${once[name]}): move it to the Library to place it again': 'read by no caller',
  'no versions here': 'every store of the interface keeps versions',
  // (the MCP's edit_circuit: the Properties set a device's own settings only)
  '${p.id} (${p.type}) is no device of the bench: a board, a Terminal or an MQTT broker is': "the MCP's requests only",
  "${p.id} (${node}) has no device setting '${k}' (${allowed.join(', ') || 'none'})": "the MCP's requests only",
  '${node}: interfaces: a list of { name, kind, … }': "the MCP's requests only",
  "${node}: an interface's edit is add, change or remove": "the MCP's requests only",
};
test('#6274 the bench\'s own error texts (core/bench-*.js) in Portuguese, its run\'s and its check\'s warnings too (#6428)', () => {
  const missing = [], seen = new Set();
  for (const f of fs.readdirSync(CORE).filter((x) => /^bench-.*\.js$/.test(x))) {
    const src = fs.readFileSync(path.join(CORE, f), 'utf8');
    // (its refusals, `error: …`; its run's and its check's warnings, `warn(…)`, `warnings.push(…)`, `errors.push(…)`, #6428; its check's
    // `say(…)`, #5498: an engine's own `say`, core/bench-sim-*.js, is its notes')
    for (const m of src.matchAll(new RegExp(`\\b(?:error: |warn\\(|${/^bench-(check|circuit)/.test(f) ? 'say\\(|' : ''}(?:warnings|errors)\\.push\\()(?:${TPL}|'((?:[^'\\\\]|\\\\.)+)')`, 'g'))) {
      const tpl = m[1] ?? m[2];
      seen.add(tpl);
      if (PASSED_ON(tpl) || NOT_SHOWN[tpl]) continue;
      const ex = ERROR_EXAMPLES[tpl];
      if (ex !== undefined ? t(ex) === ex : !SAMPLES.some((s) => [0, 1].some((k) => { const x = filled(tpl, s, k); return t(x) !== x; }))) missing.push(`${f}: ${tpl}`);
    }
  }
  assert.ok(seen.size > 40, `${seen.size} texts`);
  assert.deepEqual(missing, []);
  assert.deepEqual([...Object.keys(ERROR_EXAMPLES), ...Object.keys(NOT_SHOWN)].filter((k) => !seen.has(k)), []);
  // a whole line as the console draws it
  assert.equal(tr('ERROR: Simulate Bench: fpga: its module counter does not compile: no module \'counter\' that elaborates (Check Syntax says why)'),
    "ERROR: Simular a Bancada: fpga: o seu módulo counter não compila: nenhum módulo 'counter' que elabore (Verificar Sintaxe diz porquê)");
  assert.equal(t('cannot open src/top.sys.json: the project does not compile: Check Syntax says why'), 'não foi possível abrir src/top.sys.json: o projeto não compila: Verificar Sintaxe diz porquê');
});

test('#9590 a System document not migrated, opened as text: its reasons in Portuguese, one or several; the bench\'s other refusals', () => {
  const line = (why) => tr(`WARNING: lab.sys.json: opened as a text file, not migrated onto a bench: ${why}`).replace(/^.*não migrado para uma bancada: /, '');
  assert.equal(line('src/c.circ.json: its circuit cannot be read'), 'src/c.circ.json: o seu circuito não pôde ser lido');
  assert.equal(line("its bench src/bench.circ.json is not a project's bench (bench.circ.json)"), 'a sua bancada src/bench.circ.json não é a bancada de um projeto (bench.circ.json)');
  assert.equal(line('a: a circuit of no board, not on the bench (a.circ.json); fpga: its board old-board has no part to place on the bench; b: a circuit of no board, not on the bench (b.circ.json)'),
    'a: um circuito sem placa, fora da bancada (a.circ.json); fpga: a sua placa old-board não tem peça para pôr na bancada; b: um circuito sem placa, fora da bancada (b.circ.json)');
  // (another document's than the one opened: named, as the migration says it)
  assert.equal(t('x.sys.json: fpga: its board old has no part to place on the bench: kept as it is'), 'x.sys.json: fpga: a sua placa old não tem peça para pôr na bancada: fica como está');
  assert.equal(t('no part U3 in the circuit'), 'não há nenhuma peça U3 no circuito');
  assert.equal(t("the project 'lab' has no device on its bench: implement its FPGA"), "o projeto 'lab' não tem nenhum dispositivo na bancada: implemente a sua FPGA");
});

test('#8944 a schematic\'s Check: "HDL generation failed: …" in Portuguese, its reason as the generator gave it', () => {
  assert.match(fs.readFileSync(path.join(WEB, 'sch-check.js'), 'utf8'), /message: `HDL generation failed: \$\{err\.message\}`/);
  assert.equal(t('HDL generation failed: x is not defined'), 'A geração do HDL falhou: x is not defined');
});
