// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What the interface does, the MCP server does too (#2674), beyond the menu bar (core/mcp-parity.js) and the context menus
// (core/mcp-parity-context.js): the editors' toolbars and ⋮ menus (their Try it bars too), the Processes trees (their rows
// and their menus), the Parts panel and the Files page's menus (#8616, from the audit of 2026-12-16), each with the MCP
// tools that do it, or why it has none (core/mcp-parity.js's reasons), or the issue of its tool still missing (`missing`).
// test/ui/mcp-parity-surfaces.test.js walks them on the examples: an item not here fails it, and a tool named here must be
// one of the server's (test/mcp-parity-surfaces.test.js). Pure data, read by the tests only.
import { VIEW, EDITOR } from './mcp-parity.js';

const V = { view: VIEW }, ED = { editor: EDITOR };
const STOP = { view: 'a run stopped: the MCP client cancels its call (notifications/cancelled)' };
const missing = (n, what) => ({ missing: `#${n}: ${what}` });
// a drawing's Try it bar (its panel's): run by try_it, its steps per cycle; its panel moved or closed, the view's
const TRY = {
  'Try it': ['try_it'],
  '⟲ Reset': ['try_it'], 'Reset': ['try_it'], 'Clock ↑': ['try_it'], '▶ Run': ['try_it'], '⏸ Pause': ['try_it'],
  '↶ Back': ['try_it'],   // (an earlier cycle shown: try_it's result has every cycle)
  'Move the panel to the left of the drawing': V, 'Move the panel below the drawing': V,
  'Stop trying it out': V, 'Stop trying it out and go back to the schematic': V, 'Stop trying it out and go back to editing the circuit': V,
};
// what every drawing editor's toolbar has: its zooms, its panels
const BAR = { 'Zoom In': V, 'Zoom Out': V, 'Zoom to Full View': V, '☰ Properties': V };
const under = (editor, items) => Object.fromEntries(Object.entries(items).map(([k, v]) => [`${editor} > ${k}`, v]));

/**
 * The surfaces' items, by their path: '<editor> > <button>', '<editor> > ⋮ > [<section> >] <item>' (an editor: ASM, FSM,
 * Petri net, Truth table, Schematic, Text, Circuit, Part, ISim), 'Parts > <item>' (the Circuit editor's Parts panel, a
 * part package's ⋮), 'Processes > <process>', 'Processes > Menu > <item>' (a process's menu), 'Processes > Row > <item>'
 * (a hierarchy row's menu in the Processes tree), 'Files > <item>' and 'Files > Folder > <item>' (the Files page). Each: its
 * tools, or { view }, { editor }, { exception } or { missing } (the issue of its tool) with the tools that read its state
 * (`tools`). The paths in English, the interface's own labels (an icon's: its tip, without its shortcut).
 */
export const SURFACE_PARITY = {
  ...under('ASM', {
    ...BAR, ...TRY,
    'Select and move': ED, 'State': ED, 'Decision': ED, 'Case': ED, 'Cond. output': ED, 'Every cycle': ED, 'Delete selection': ED,
    'Validate': ['check_drawing'],
    '⋮ > Arrange': ['set_fsm arrange'],
    '⋮ > # Snap': ED,
    '⋮ > Verify Property…': ['verify'],
    '⋮ > Encoding > Binary': ['set_fsm encoding'], '⋮ > Encoding > Gray': ['set_fsm encoding'], '⋮ > Encoding > One-hot': ['set_fsm encoding'],
    '⋮ > Encoding > Enum / auto': ['set_fsm encoding'],
  }),
  ...under('FSM', {
    ...BAR, ...TRY,
    'Select and move': ED, 'State': ED, 'Delete the selected state or transition': ED,
    'Check': ['check_drawing'],
    'Tables': ['edit_fsm'],   // (its transition table: edit_fsm's)
    '⋮ > Arrange': ['set_fsm arrange'],
    '⋮ > Convert to ASM chart': ['convert_drawing'],
    '⋮ > Verify Property…': ['verify'],
    '⋮ > Coding Style > 3 processes': ['set_fsm style'],
    '⋮ > Coding Style > 2 processes': ['set_fsm style'],
  }),
  ...under('Petri net', {
    ...BAR, ...TRY,
    'Select and move': ED, 'Place': ED, 'Transition': ED, 'Arc': ED, 'Inhibitor': ED, 'Delete the selection': ED,
    'Check': ['check_drawing'],
    '⋮ > ∑ Analysis': ['related_view'], '⋮ > PNML ⇩': ['pnml export'], '⋮ > PNML ⇧': ['pnml import'],
  }),
  ...under('Truth table', {
    ...TRY,
    '⋮ > Algebra from Module…': ['set_output_logic'],
    '⋮ > Handwritten Algebra…': { editor: EDITOR, tools: ['set_output_logic'] },   // (the pen's input: its table written by write_file)
    '⋮ > Handwritten Boolean Algebra…': { editor: EDITOR, tools: ['set_output_logic'] },   // (the whole table drawn by hand, #9160: written as any table)
    ...Object.fromEntries(['As in the Settings', 'Electronics / Engineering: a̅.b + c', 'Text only: /a.b + c', 'Logic / Set theory: ¬a ∧ b ∨ c',
      'VHDL: (not a and b) or c', 'Verilog: (~a & b) | c'].map((n) => [`⋮ > Notation > ${n}`, ['set_notation']])),
    // (a column's right-click menu, #8949: a signal renamed everywhere, the columns themselves the table's own editing)
    'Menu > Rename Input…': ['rename_signal'], 'Menu > Rename Output…': ['rename_signal'],
    ...Object.fromEntries(['Insert Input Before', 'Insert Input After', 'Delete Input', 'Move Left', 'Move Right', 'Duplicate Output',
      'Insert Output Before', 'Insert Output After', 'Delete Output'].map((n) => [`Menu > ${n}`, ED])),
  }),
  ...under('Schematic', {
    ...BAR, ...TRY,
    'Select': ED, 'Add Wire': ED, 'Add Net Name': ED, 'Text': ED, 'Line': ED, 'Rectangle': ED, 'Circle': ED, 'Arc': ED,
    'Rotate': ED, 'Mirror Horizontal': ED, 'Mirror Vertical': ED, 'Delete': ED,
    'Add I/O Marker': ['add_markers'],
    'Check': ['check_drawing'],
    'Rearrange Wires': ['rearrange_wires'], 'Rearrange Schematic': ['rearrange_schematic'],
    'Handwritten Schematic…': ED,   // (the circuit drawn by hand, #9160: its drawing written by write_file)
    'Direct': ['set_wire_style'], 'Orthogonal': ['set_wire_style'], 'Curved': ['set_wire_style'],
    'Hop-overs': V, 'Plain crossings': V,   // (how crossings are drawn: remembered by the page, the drawing untouched)
    '☰ Symbols': { view: VIEW, tools: ['symbol_info'] },
    // (a symbol's right-click menu, #8949)
    'Menu > Symbol Info…': ['symbol_info'],
    'Menu > Rename…': ED, 'Menu > Duplicate': ED, 'Menu > Rotate': ED, 'Menu > Mirror': ED, 'Menu > Delete': ED,
  }),
  ...under('Text', {
    '⋮ > Indentation > Spaces: 2': V, '⋮ > Indentation > Spaces: 4': V, '⋮ > Indentation > Tabs': V,
    '⋮ > Indentation > Show Whitespace': V, '⋮ > Indentation > Indent Guides': V, '⋮ > Indentation > Word Wrap': V,
    '⋮ > Indentation > Format Document': ['format_file'],
    // (its right-click menu, #10605: an HDL source's, a drawing's generated HDL's, a constraints file's, a C source's)
    'Menu > Undo': ED, 'Menu > Redo': ED, 'Menu > Cut': ED, 'Menu > Copy': ED, 'Menu > Paste': ED, 'Menu > Select All': ED, 'Menu > Toggle Comment': ED,
    'Menu > Find…': V, 'Menu > Go to Definition': V, 'Menu > Go to Symbol…': V,
    'Menu > Format Document': ['format_file'],
    'Menu > Rename Symbol…': ['rename_symbol'],
    'Menu > Quick Fix…': ['quick_fix'],
    'Menu > Language Templates > *': ED, 'Menu > Device Primitives > *': ED, 'Menu > Instantiate module > *': ED,
    'Menu > Check Syntax': ['check_syntax', 'check_constraints'],
    'Menu > I/O Pin Planning': ['pin_planning'],
    'Menu > Open *': { view: VIEW, tools: ['read_file'] },   // (the drawing a generated file is made from)
    // (its right-click menu on a function of a Zynq's PS program, on its driver and on its HLS source, #9246)
    'Menu > Move Function to the PL': ['move_function'], 'Menu > Move Function Back to the PS': ['move_function'],
    'Menu > Compare Function in the PS and the PL': ['compare_function'],
  }),
  ...under('Circuit', {
    ...BAR, ...TRY,
    'Select and move': ED,
    'Cable': ['edit_circuit'], 'Wire': ['edit_circuit'], 'Turn the selection a quarter clockwise': ['edit_circuit'],
    'Mirror Horizontal': ['edit_circuit'], 'Mirror Vertical': ['edit_circuit'], 'Delete the selection': ['edit_circuit'],
    'Templates…': ['edit_circuit'],   // (its template operation)
    'Cable > Menu > *': ['edit_circuit'],   // (the Cable's press on a board: its interfaces, each a cable's end, #8949)
    'Components': V,   // (the bench drawn as its boards and instruments)
    'Check': ['check_drawing'],
    '☰ Parts': { view: VIEW, tools: ['circuit_parts'] },
    // (its run: try_it's, the bench's; its processor's debugger, try_it's pause and debug)
    'ngspice': ['try_it'], '⏭ Step': ['try_it'], '⟲ Power cycle': ['try_it'],
    'Step Into': ['try_it'], 'Step Over': ['try_it'], 'Step Out': ['try_it'], 'Run to Cursor': ['try_it'], 'Step Instruction': ['try_it'],
    '⋮ > When hidden > Pause': V, '⋮ > When hidden > Keep running': V,
    '⋮ > Wires > Direct': ['edit_circuit'], '⋮ > Wires > Orthogonal': ['edit_circuit'], '⋮ > Wires > Curved': ['edit_circuit'],   // (its wires op)
    '⋮ > Wire crossings > Hop-overs': V, '⋮ > Wire crossings > Plain crossings': V,
    '⋮ > KiCad > Export ICs as KiCad Symbols…': ['export_part'], '⋮ > KiCad > Export Parts as KiCad Package…': ['export_part'],
  }),
  // (the Circuit editor's Parts panel, a part package's ⋮ menu: the project's, your library's)
  'Parts > Import Part…': ['import_part'],
  'Parts > New Part…': ['new_part'],
  'Parts > Parts Catalogue…': ['part_libraries', 'import_part'],
  'Parts > Part Info…': ['part_info'],
  'Parts > Edit Part…': ['edit_part'],
  'Parts > Export Part…': ['export_part'],
  'Parts > Copy Part Link': ['export_part'],   // (its link)
  'Parts > Save to Your Library': ['export_part', 'import_part'],   // (its link imported into your library)
  'Parts > Remove…': ['edit_part'],
  'Parts > Remove from Your Library…': ['edit_part'],
  // (the Part editor: a .silinx-part.json's bits and drawing, its package written by edit_part)
  ...under('Part', {
    ...BAR, ...TRY,
    'Try it': ['try_it'], 'Reset': ['try_it'],   // (a part package's Try it: try_it's steps, every input at 0 first, #8643)
    'Check': ['check_drawing'],
    'Select a pin or a bit, drag a bit to move it': ED,
    ...Object.fromEntries(['LED', 'Display', 'Slide switch', 'Button', 'Text', 'Potentiometer', 'Serial display'].map((n) => [n, ['edit_part']])),
    '⋮ > Edit as JSON…': ['read_file', 'edit_part'],
    '⋮ > Import Drawing…': ['edit_part'], '⋮ > Remove Drawing': ['edit_part'],
  }),
  // (ISim's toolbar: the run simulate's; its debugger's steps, simulate's pause and debug; the wave window's view)
  ...under('ISim', {
    'Restart': ['simulate'], 'Run All': ['simulate'], 'Run for the specified time': ['simulate'], 'Step': ['simulate'], 'Break': ['simulate'],
    'Pause': ['simulate'], 'Step Into': ['simulate'], 'Step Over': ['simulate'], 'Step Out': ['simulate'], 'Run to Cursor': ['simulate'],
    'Zoom In': V, 'Zoom Out': V, 'Zoom to Full View': V, 'Go to Time 0': V, 'Go to Latest Time': V,
    'Previous Transition': V, 'Next Transition': V, 'Add Marker at cursor': V, 'Radix of selected signals': V,
    'Edit Stimuli': ['simulate'],   // (its forces)
    '⋮ > Save Wave Configuration…': ['save_wave_config'], '⋮ > Load Wave Configuration…': ['load_wave_config'],
    // (its objects', names' and instances' right-click menus, #8949: the waves shown and the forces are simulate's)
    'Menu > Add to Wave Window': ['simulate'], 'Menu > Force Constant...': ['simulate'], 'Menu > Force Clock...': ['simulate'],
    'Menu > Remove Force': ['simulate'], 'Menu > Go To Source Code': ['read_file'], 'Menu > Copy Path': V,
    'Menu > New Test Bench…': ['new_source', 'test_bench_wizard'], 'Menu > Import Test Bench…': ['import_source'],
    'Menu > Simulation Properties…': ['set_process_properties'], 'Menu > Verification Plan…': ['verification_plan'],
    'Menu > Run Regression': ['regression'],
  }),
  // (#8949: the register map's toolbar, its Try it bar's; the Symbol Editor's; I/O Pin Planning's, its pins' menu; the FPGA View's)
  ...under('Register map', {
    ...TRY,
    '+ Register': ED, 'Remove': ED, 'Check': ['check_drawing'], 'Header': ['related_view'], '☰ Properties': V,
  }),
  ...under('Symbol', {
    'Zoom In': V, 'Zoom Out': V, 'Zoom to Full View': V, '☰ Properties': V, 'Exit': V,
    '◀ Earlier': ['edit_symbol'], 'Later ▶': ['edit_symbol'], 'Reset to Default': ['edit_symbol'],   // (its pins' order, its reset)
  }),
  ...under('Pin Planning', {
    'Table': V, 'Board': V, 'Text': V, '☰ Ports': V, '☰ Board Resources': V,
    'Auto-assign from Board': ['pin_planning'], 'Clear All': ['pin_planning'], 'Check': ['check_constraints'],
    'Menu > Remove * from its pin': ['pin_planning'],   // (a pin's menu: its port bit taken off, the pins given again)
  }),
  ...under('FPGA View', {
    'Zoom In': V, 'Zoom Out': V, 'Zoom to Full View': V, 'Clock network': V, '☰ Properties': V, '⋮ > Colour by > *': V,
  }),
  // (the Processes trees: the Design page's, in its views, and the Implementation tab's)
  ...under('Processes', {
    'Design Summary/Reports': ['get_report'],
    'I/O Pin Planning': ['pin_planning', 'check_constraints'],
    'Synthesize - Yosys': ['run_process'], 'Synthesize': ['run_process'],
    'View Synthesis Report': ['get_report'], 'View Static Timing Report': ['get_report', 'timing_paths'], 'View Memory Report': ['get_report'],
    'View RTL Schematic': V, 'View Technology Schematic': V,
    'Check Syntax': ['check_syntax'], 'Behavioral Check Syntax': ['check_syntax'],
    'View C Model': ['related_view'],
    'Implement Design': ['run_process'], 'Translate': ['run_process'], 'Map': ['run_process'], 'Place & Route': ['run_process'],
    'Generate Post-Place & Route Static Timing': ['run_process', 'timing_paths'],
    'Generate Text Power Report': ['run_process', 'get_report'],
    'Back-annotate Pin Locations': ['run_process'],
    'View Implemented Design (FPGA)': { view: VIEW, tools: ['timing_paths'] },
    'Generate Programming File': ['run_process'],
    'Configure Target Device': ['program_board'],
    'Manage Configuration Project (iMPACT)': ['program_board', 'program_prom', 'jtag_scan', 'bitstream_info'],
    'Analyze Design Using the Logic Analyzer': ['capture'], 'Logic Analyzer Settings': ['capture_settings'],
    'View the Last Capture': { view: VIEW, tools: ['read_file'] },   // (build/capture.json)
    'View/Edit Schematic': ['read_file'], 'View/Edit Petri Net': ['read_file'], 'View/Edit Boolean Algebra': ['read_file'],
    'View/Edit State Diagram (FSM)': ['read_file'], 'View/Edit State Diagram (ASM)': ['read_file'], 'View/Edit C Source': ['read_file'],
    'View/Edit Bench': ['read_file'], 'View/Edit Drawing': ['read_file'],
    'View State Machine (ASM)': ['related_view'],
    'C Synthesis (HLS)': ['hls synthesis_report', 'hls generated'], 'C Simulation': ['hls simulation'], 'C/RTL Co-simulation': ['hls cosimulation'],
    'View C Synthesis Report': ['hls synthesis_report'], 'View Generated HDL': ['hls generated'],
    'SSim Simulator': ['simulate'],
    'Simulate Behavioral Model': ['simulate'], 'Simulate Post-Synthesis Model': ['simulate'], 'Simulate Post-Translate Model': ['simulate'],
    'Simulate Post-Map Model': ['simulate'], 'Simulate Post-Place & Route Model': ['simulate'],
    'Coverage Report': ['simulate'],   // (simulate's coverage: summary or full, #8661)
    'Verify Equivalence…': ['verify'], 'Verify Assertions…': ['verify'],
    'Create Test Bench (Wizard)…': ['test_bench_wizard'],
    // (a multi-device project's, a processor's)
    'Check Bench': ['check_drawing'], 'Implement Bench': ['run_process'], 'Build Plan': ['check_drawing'], 'Build': ['run_process'],
    'Build All': ['run_process'], 'Connected Boards': ['program_board'], 'Program': ['program_board'], 'Program Device': ['program_board'],
    'Program All': ['program_board'], 'Compile PS Program': ['run_process'], 'Run PS Program': ['program_board'], 'Download BOOT.bin': ['run_process'], 'Write PYNQ Overlay': ['run_process'],
    'Simulate Bench': ['simulate'], 'Simulate Device': ['simulate'], 'Simulation Properties…': ['set_process_properties'],
    'Try it Properties…': ['set_process_properties'],   // (no Try it row: no process tree has one, #8444, #8966; its row's menu's)
    'Firmware: *': { view: VIEW, tools: ['project_info'] },   // (a firmware made outside Silinx: nothing to build, its file said)
    // (a process's menu, and a hierarchy row's run: its own process's tools)
    ...Object.fromEntries(['Menu', 'Row'].flatMap((m) => [[`${m} > Run`, ['run_process']], [`${m} > Rerun`, ['run_process']], [`${m} > Stop`, STOP],
      [`${m} > Process Properties…`, ['set_process_properties']]])),
    // (a hierarchy row's menu: the project's, a device's, as the Design pane's, core/mcp-parity-context.js)
    'Row > Add Source…': ['new_source', 'import_source'],
    'Row > Check Design': ['check_syntax', 'check_drawing'],
    'Row > Close Project': V,
    'Row > Design Properties…': ['set_design_properties'],
    'Row > I/O Pin Planning': ['pin_planning'],
    'Row > Open Folder in VS Code': ['open_in_editor'],
    'Row > Program FPGA': ['program_board'],
    'Row > Project Properties…': ['set_project_properties'],
    'Row > Properties…': ['edit_circuit'],
    'Row > Rename Project…': ['rename_project'],
    'Row > Save Version…': ['versions save'],
    'Row > Share Project…': ['share_project', 'follow_project', 'link make'],
    'Row > Store Project in a GitHub Repository…': ['git init'],
    'Row > Try it': ['try_it'],
    'Row > Try it Properties…': ['set_process_properties'],   // (a lone FPGA's model: its try_nodes, #8118)
    'Row > Versions…': ['versions list', 'versions diff', 'versions restore'],
    // (the Simulation tab's project's row and its devices', #11282)
    'Row > Simulate Bench': ['simulate'], 'Row > Simulation Properties…': ['set_process_properties'],
    'Row > Verification Plan…': ['verification_plan'], 'Row > Run Regression': ['regression'],
    'Row > Build All': ['run_process'],
    'Row > Program All': ['program_board'],
    'Row > New Test Bench…': ['new_source', 'test_bench_wizard'],
    'Row > Import Test Bench…': ['import_source'],
    'Row > Git > Commit…': ['git commit'], 'Row > Git > Push to GitHub': ['git push'], 'Row > Git > Pull from GitHub': ['git pull'],
    'Row > Git > New Branch…': ['git branch'], 'Row > Git > Switch Branch…': ['git switch'], 'Row > Git > Merge Branch…': ['git merge'],
    'Row > Git > Changes…': ['git status', 'git diff'], 'Row > Git > History…': ['git log', 'git diff'], 'Row > Git > GitHub Checks': ['git checks'],
    'Row > Git > Submit as Pull Request…': ['git pull_request'],
    'Row > Git > Store Project in a GitHub Repository…': ['git init'],
  }),
  // (the Files page: a file's menu, in the project or not; a folder's)
  ...under('Files', {
    'Open': ['read_file'], 'Open in VS Code': ['open_in_editor'], 'Rename…': ['rename_file'], 'Duplicate…': ['rename_file'],
    'Remove': ['remove_from_project'], 'Check Syntax': ['check_syntax'], 'Versions…': ['versions list', 'versions diff', 'versions restore'],
    'Source Properties…': ['set_source_properties'], 'Set as Top Module': ['set_top'],
    'Add to Project': ['add_to_project'], 'Delete File…': ['delete_file'],
    'Add to Project…': ['add_to_project'], 'Add Copy to Project…': ['import_source'],
    'Folder > Rename Folder…': ['rename_file'], 'Folder > Delete Folder…': ['delete_file'],
    'Folder > Add to Project…': ['add_to_project'], 'Folder > Add Copy to Project…': ['import_source'],
  }),
};
