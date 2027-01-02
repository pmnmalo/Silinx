// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What the interface does, the MCP server does too (#2674), beyond the menu bar (core/mcp-parity.js, #4751): the context
// menus of the Design pane's rows, the bench's part menu in the Circuit editor and a device's Properties fields (#7729,
// from the 2026-12 compliance audit, #7720), each with the MCP tools that do it, or why it has none (core/mcp-parity.js's
// reasons). test/ui/mcp-parity-context.test.js walks them on the examples: an item not here fails it, and a tool named here
// must be one of the server's (test/mcp-parity-context.test.js). Pure data, read by the tests only.
import { VIEW } from './mcp-parity.js';

// the menu bar's Git items, a project row's Git submenu too (core/mcp-parity.js's)
const GIT = {
  'Git > Commit…': ['git commit'],
  'Git > Push to GitHub': ['git push'],
  'Git > Pull from GitHub': ['git pull'],
  'Git > New Branch…': ['git branch'],
  'Git > Switch Branch…': ['git switch'],
  'Git > Merge Branch…': ['git merge'],
  'Git > Changes…': ['git status', 'git diff'],
  'Git > History…': ['git log', 'git diff'],
  'Git > Submit as Pull Request…': ['git pull_request'],
  'Git > GitHub Checks': ['git checks'],
  'Git > Store Project in a GitHub Repository…': ['git init'],
};
const VERSIONS = ['versions list', 'versions diff', 'versions restore'];
// a bench's processes, on the project's row and a device's
const BENCH = {
  'Implement Bench': ['run_process'],
  'Check Bench': ['check_drawing'],
  'Try it': ['try_it'],   // (the bench's run in place, #7785; a device's on its board)
};
// a Zynq's PS program (#4687): compiled by run_process' process ps, loaded and run by program_board
const PS = {
  'Compile PS Program': ['run_process'],
  'Run PS Program': ['program_board'],
  'Write PYNQ Overlay': ['run_process'],   // (#9247: process pynq)
  'Download BOOT.bin': ['run_process'],   // (#4692: run_process ps leaves it in the project's build folder)
};
// a source's row (a module's, a drawing's, a device's file): what every one may offer
const SOURCE = {
  'Open': ['read_file'],
  'Open in VS Code': ['open_in_editor'],
  'Rename…': ['rename_file', 'rename_module'],
  'Duplicate…': ['rename_file'],
  'Remove': ['remove_from_project'],
  'Set as Top Module': ['set_top'],
  'Unset as Top Module': ['unset_top'],
  'Check Syntax': ['check_syntax'],
  'Check Design': ['check_syntax', 'check_drawing'],
  'Versions…': VERSIONS,
  'Source Properties…': ['set_source_properties'],
};

/**
 * The context menus' items, by their path: 'Row > <its kind> > <item>' a Design pane row's (its kind: Project, Library,
 * Device — a single device's row and a multi-device project's node's —, Module, File — a device's file —, PS — a Zynq's
 * PS, uc — a device's constraints file, #8069 —), a submenu's 'Row > Module > Move to > *' (a place's name, `*`); 'Part > <item>' the bench's part menu in the
 * Circuit editor. Each: its tools, or { view }, { editor } or { exception } with the tools that read its state (`tools`), as
 * core/mcp-parity.js's MENU_PARITY. The paths in English, the interface's own labels.
 */
export const CONTEXT_PARITY = {
  // (the project's row: the bench's, the project's)
  ...Object.fromEntries(Object.entries({
    ...BENCH,
    'Add Source…': ['new_source', 'import_source'],
    'Open Folder in VS Code': ['open_in_editor'],
    'Check Design': ['check_syntax', 'check_drawing'],
    'Convert to Schematic': ['convert_drawing'],   // (the bench of a project with no device, #3901)
    'Project Properties…': ['set_project_properties'],
    'Try it Properties…': ['set_process_properties'],   // (the devices the bench's Try it runs, each FPGA's model: its try_nodes, #8051)
    'Share Project…': ['share_project', 'follow_project', 'link make'],
    'Save Version…': ['versions save'],
    'Versions…': VERSIONS,
    'Store Project in a GitHub Repository…': ['git init'],
    ...GIT,
    'Rename Project…': ['rename_project'],
    'Close Project': { view: VIEW },
  }).map(([k, v]) => [`Row > Project > ${k}`, v])),
  // (a device's row, #7570, #7604: a single device's and a multi-device project's node's)
  ...Object.fromEntries(Object.entries({
    ...BENCH,
    ...PS,
    'Open': { view: VIEW, tools: ['read_file'] },   // (the bench opened in the Circuit editor, its part selected)
    'Add Source…': ['new_source', 'import_source'],
    'Properties…': ['edit_circuit'],
    'Try it Properties…': ['set_process_properties'],   // (a lone FPGA's model: its try_nodes, #8118)
    'Change…': ['change_device'],
    'Delete': ['edit_circuit'],
    'Design Properties…': ['set_design_properties'],
    'Check Syntax': ['check_syntax'],
    'Check Design': ['check_syntax', 'check_drawing'],
    'View RTL Schematic': { view: VIEW },
  }).map(([k, v]) => [`Row > Device > ${k}`, v])),
  // (a Zynq's PS row, #4687)
  ...Object.fromEntries(Object.entries(PS).map(([k, v]) => [`Row > PS > ${k}`, v])),
  // (a module's row: its source's, its drawing's, its moves between the places, #7603, #7430, #7625)
  ...Object.fromEntries(Object.entries({
    ...SOURCE,
    'Move to > *': ['move_module'],
    'Move to > Bench': ['move_module'],
    'Move to Library': ['move_to_library'],
    'Make Local Copy': ['make_local_copy'],
    'Make Local Copy > *': ['make_local_copy'],
    'Eject': ['eject'],
    'View RTL Schematic': { view: VIEW },
    'View State Machine (FSM)': ['related_view'],
    'Edit Symbol': ['read_symbol', 'edit_symbol'],
    'Check for a Chip': ['check_chip'],
    'Verify Equivalence…': ['verify'],
    'Verify Assertions…': ['verify'],
    'Convert to Schematic (editable)…': ['convert_module'],
    'Convert to State Machine (ASM)…': ['convert_module'],
    'Convert to State Diagram (FSM)…': ['convert_module', 'convert_drawing'],
    'Convert to ASM chart': ['convert_drawing'],
    'Convert to Schematic': ['convert_drawing'],   // (a circuit's, #3901)
    'Simulate Behavioral Model': ['simulate'],
    'Add Source…': ['new_source', 'import_source'],
  }).map(([k, v]) => [`Row > Module > ${k}`, v])),
  // (a device's file that is no module: a program, a firmware's, a PS program's)
  ...Object.fromEntries(Object.entries(SOURCE).map(([k, v]) => [`Row > File > ${k}`, v])),
  // (a device's constraints file, #8069: opened in I/O Pin Planning, checked by Check Syntax, as the MCP's pin_planning and
  // check_constraints, #8115)
  ...Object.fromEntries(Object.entries({
    'Open in I/O Pin Planning': ['pin_planning'],
    'Rename…': ['rename_file'],
    'Duplicate…': ['rename_file'],
    'Remove': ['remove_from_project'],
    'Check Syntax': ['check_constraints'],
    'Versions…': VERSIONS,
    'Source Properties…': ['set_source_properties'],
  }).map(([k, v]) => [`Row > uc > ${k}`, v])),
  // (the bench's part menu, #7570: its Properties panel, its datasheet (#8289), a device's Identify (#8232), Change…, turned and
  // mirrored (edit_circuit's rotate and mirror, #8554, #8629), Delete)
  'Part > Properties…': ['edit_circuit'],
  'Part > Part Info…': ['part_info'],
  'Part > Identify…': ['program_board'],   // (its identify, use and forget, #8232)
  'Part > Change…': ['change_device'],
  'Part > Rotate': ['edit_circuit'],
  'Part > Rotate Left': ['edit_circuit'],
  'Part > Mirror Horizontal': ['edit_circuit'],
  'Part > Mirror Vertical': ['edit_circuit'],
  'Part > Delete': ['edit_circuit'],
};

/**
 * A device's Properties fields (the Circuit editor's side panel, web/js/circuit-node-props.js, #6433, #7192, #7529), by
 * their label: the node setting each sets (core/bench-node.js NODE_FIELDS; `label`, its name, by renameNode), all by
 * edit_circuit's set; its interfaces' buttons by edit_circuit's interface operations. In Simulate Bench is no node setting:
 * the Simulation Properties' (`simulation`: core/bench-alone.js), by set_process_properties (#9248).
 */
export const PROPERTY_PARITY = {
  'Name': { setting: 'label', tools: ['edit_circuit'] },
  'Variant': { setting: 'variant', tools: ['edit_circuit'] },
  'PS program': { setting: 'ps', tools: ['edit_circuit'] },
  'PS program simulated as': { setting: 'psEngine', tools: ['edit_circuit'] },
  'PS program\'s memory': { setting: 'psMem', tools: ['edit_circuit'] },
  'PS register map': { setting: 'psMap', tools: ['edit_circuit'] },
  'PL function': { setting: 'psFn', tools: ['edit_circuit'] },
  'HDL language': { setting: 'lang', tools: ['edit_circuit', 'set_device_languages'] },
  'Firmware': { setting: 'firmware', tools: ['edit_circuit'] },
  'Base language': { setting: 'lang', tools: ['edit_circuit', 'set_device_languages'] },
  'Chip': { setting: 'mcu', tools: ['edit_circuit'] },
  'Python firmware': { setting: 'runtime', tools: ['edit_circuit'] },
  'CPU clock (MHz)': { setting: 'psClocks', tools: ['edit_circuit'] },
  'FCLK0, the PL\'s clock (MHz)': { setting: 'psClocks', tools: ['edit_circuit'] },
  'EMIO line': { setting: 'psEmio', tools: ['edit_circuit'] },   // (its number, its pin, its ✕, #9245)
  '+ EMIO Line': { setting: 'psEmio', tools: ['edit_circuit'] },
  'USB id': { setting: 'usb', tools: ['edit_circuit'] },
  'USB serial': { setting: 'usb', tools: ['edit_circuit'] },
  'Identify…': { setting: 'usb', tools: ['edit_circuit', 'program_board'] },   // (the board signalled and its serial stored on this computer: program_board's identify and use, #8232)
  'Forget': { setting: 'usb', tools: ['edit_circuit', 'program_board'] },   // (program_board's forget)
  'In Simulate Bench': { simulation: 'real', tools: ['set_process_properties'] },
  'Flash image': { simulation: 'qemu', tools: ['set_process_properties'] },   // (an ESP32's in QEMU, #9773)
  '+ UART': { setting: 'interfaces', tools: ['edit_circuit'] },
  '+ GPIO': { setting: 'interfaces', tools: ['edit_circuit'] },
  '+ SPI': { setting: 'interfaces', tools: ['edit_circuit'] },
  '+ I²C': { setting: 'interfaces', tools: ['edit_circuit'] },
  '+ PS UART': { setting: 'interfaces', tools: ['edit_circuit'] },
  '+ MQTT': { setting: 'interfaces', tools: ['edit_circuit'] },
  'Remove Interface': { setting: 'interfaces', tools: ['edit_circuit'] },
};
