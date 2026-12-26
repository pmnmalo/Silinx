// The MCP server's modules (#2674): server/mcp.js split by area, the projects' tools (mcp-projects.js), their
// settings' (mcp-settings.js), their sources' (mcp-sources.js), their import and export (mcp-transfer.js), their links (mcp-link.js), their sharing (mcp-collab.js, #3181), the
// HDL's (mcp-hdl.js), the wave configurations' (mcp-wcfg.js, #2839), the processes' (mcp-processes.js) and their helpers (mcp-util.js). The server's tools are
// those of the modules, the ones of before the split in their order; server/mcp.js still exports what it did. The
// tools themselves are tested through the protocol in mcp.test.js, mcp-settings.test.js, mcp-sources.test.js and
// mcp-transfer.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mcp = await import('../server/mcp.js');
const { PROJECT_TOOLS } = await import('../server/mcp-projects.js');
const { SETTINGS_TOOLS } = await import('../server/mcp-settings.js');
const { NEW_SOURCE_TOOLS } = await import('../server/mcp-new-source.js');
const { WIZARD_TOOLS } = await import('../server/mcp-wizards.js');
const { PIN_PLANNING_TOOLS } = await import('../server/mcp-pin-planning.js');
const { CONSTRAINTS_TOOLS } = await import('../server/mcp-constraints.js');
const { TEST_BENCH_TOOLS } = await import('../server/mcp-test-bench.js');
const { CONVERT_TOOLS } = await import('../server/mcp-convert.js');
const { VIEW_TOOLS } = await import('../server/mcp-views.js');
const { PNML_TOOLS } = await import('../server/mcp-pnml.js');
const { TABLE_TOOLS } = await import('../server/mcp-tables.js');
const { NOTATION_TOOLS } = await import('../server/mcp-notation.js');
const { GRADE_TOOLS } = await import('../server/mcp-grade.js');
const { CHECK_TOOLS } = await import('../server/mcp-check.js');
const { SCHEMATIC_TOOLS } = await import('../server/mcp-schematic.js');
const { FSM_TOOLS } = await import('../server/mcp-fsm.js');
const { SIGNAL_TOOLS } = await import('../server/mcp-signal.js');   // (a drawing's signal renamed, #7644)
const { SET_TOOLS } = await import('../server/mcp-sets.js');   // (the tool sets, #5520)
const { TRY_IT_TOOLS } = await import('../server/mcp-try-it.js');
const { SOURCE_TOOLS } = await import('../server/mcp-sources.js');
const { LIBRARY_MOVE_TOOLS } = await import('../server/mcp-library-moves.js');
const { FORMAT_TOOLS } = await import('../server/mcp-format.js');   // (Format Document, #6536)
const { TRANSFER_TOOLS } = await import('../server/mcp-transfer.js');
const { MERGE_TOOLS } = await import('../server/mcp-merge.js');
const { VERSION_TOOLS } = await import('../server/mcp-versions.js');
const { FIND_TOOLS } = await import('../server/mcp-find.js');
const { QUICKFIX_TOOLS } = await import('../server/mcp-quickfix.js');
const { RENAME_SYMBOL_TOOLS } = await import('../server/mcp-rename-symbol.js');
const { EDITOR_TOOLS } = await import('../server/mcp-editor.js');
const { WORKSPACE_TOOLS } = await import('../server/mcp-workspace.js');
const { LINK_TOOLS } = await import('../server/mcp-link.js');
const { COLLAB_TOOLS } = await import('../server/mcp-collab.js');
const { RELAY_TOOLS } = await import('../server/mcp-relay.js');
const { GIT_TOOLS } = await import('../server/mcp-git.js');
const { HDL_TOOLS } = await import('../server/mcp-hdl.js');
const { WCFG_TOOLS } = await import('../server/mcp-wcfg.js');
const { HLS_TOOLS } = await import('../server/mcp-hls.js');
const { VERIFY_TOOLS } = await import('../server/mcp-verify.js');
const { CHIP_TOOLS } = await import('../server/mcp-chip.js');
const { REGRESSION_TOOLS } = await import('../server/mcp-regression.js');
const { MUTATION_TOOLS } = await import('../server/mcp-mutation.js');
const { PROCESS_TOOLS, PROCESSES, REPORT_FILES, OPEN_REPORTS } = await import('../server/mcp-processes.js');
const { LAB_TOOLS } = await import('../server/mcp-labs.js');
const { TIMING_TOOLS } = await import('../server/mcp-timing.js');
const { CAPTURE_TOOLS } = await import('../server/mcp-capture.js');
const { BOARD_TOOLS } = await import('../server/mcp-board.js');
const { SYMBOL_TOOLS } = await import('../server/mcp-symbol.js');
const { SYMBOL_INFO_TOOLS } = await import('../server/mcp-symbol-info.js');
const { PART_INFO_TOOLS } = await import('../server/mcp-part-info.js');
const { CIRCUIT_TOOLS } = await import('../server/mcp-circuit.js');
const { DRAWING_TARGET_TOOLS } = await import('../server/mcp-drawing-check.js');
const { DEVICE_CHANGE_TOOLS } = await import('../server/mcp-device-change.js');
const { ZYNQ_MOVE_TOOLS } = await import('../server/mcp-zynq-move.js');
const { KICAD_TOOLS } = await import('../server/mcp-kicad.js');
const { PART_TOOLS } = await import('../server/mcp-parts.js');
const U = await import('../server/mcp-util.js');

const names = tools => tools.map(t => t.name);

test('server/mcp.js exports what it did before the split, and its requests\' order (#4734: laneOf, lanes)', () => {
  assert.deepEqual(Object.keys(mcp).sort(), ['OPEN_REPORTS', 'PROTOCOL_VERSIONS', 'TOOLS', 'handle', 'laneOf', 'lanes', 'progressOf', 'resolveTool', 'serveMcp']);   // (resolveTool: a family's action, #5520; progressOf: its messages neutralised, #6241)
  assert.equal(mcp.OPEN_REPORTS, OPEN_REPORTS);
  assert.deepEqual(mcp.PROTOCOL_VERSIONS, ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']);
});

test('the tools: those of the areas, the ones of before the split in their order', () => {
  assert.deepEqual(names(PROJECT_TOOLS), ['list_examples', 'list_projects', 'new_project_from_example', 'new_project', 'set_top', 'project_info', 'read_file', 'write_file']);
  assert.deepEqual(names(SETTINGS_TOOLS), ['list_devices', 'set_design_properties', 'set_project_properties', 'set_process_properties', 'set_source_properties']);
  assert.deepEqual(names(NEW_SOURCE_TOOLS), ['new_source']);
  assert.deepEqual(names(WIZARD_TOOLS), ['clock_manager', 'xadc_wizard', 'block_memory']);
  assert.deepEqual(names(PIN_PLANNING_TOOLS), ['pin_planning', 'constraints_wizard']);   // (I/O Pin Planning; the Constraints Wizard's deprecated, #5877)
  assert.deepEqual(names(CONSTRAINTS_TOOLS), ['check_constraints']);   // (Check Constraints, #2296)
  assert.deepEqual(names(TEST_BENCH_TOOLS), ['test_bench_wizard']);
  assert.deepEqual(names(CONVERT_TOOLS), ['convert_module', 'convert_drawing', 'eject']);   // (Eject, #7193)
  assert.deepEqual(names(DRAWING_TARGET_TOOLS), ['make_target']);   // (a drawing's target made, #7708)
  assert.deepEqual(names(VIEW_TOOLS), ['related_view']);
  assert.deepEqual(names(PNML_TOOLS), ['pnml']);   // (a Petri net's PNML, #8613)
  assert.deepEqual(Object.keys(PNML_TOOLS[0].actions), ['export', 'import']);
  assert.deepEqual(names(TABLE_TOOLS), ['set_output_logic']);
  assert.deepEqual(names(NOTATION_TOOLS), ['set_notation', 'set_schematic_symbols', 'set_device_languages']);   // (the Boolean notation, #3915; the gates' standard, #4113; the devices' languages, #7192)
  assert.deepEqual(names(CHECK_TOOLS), ['check_drawing']);
  assert.deepEqual(names(SET_TOOLS), ['tool_sets']);   // (the tool sets, #5520)
  assert.deepEqual(names(FSM_TOOLS), ['set_fsm', 'edit_fsm']);
  assert.deepEqual(Object.keys(FSM_TOOLS[0].actions), ['outputs', 'look', 'condition', 'encoding', 'arrange', 'style']);   // (a state's or a transition's outputs, #3814; its look, #3883; a transition's condition, #4489; the encoding, #4908; Arrange, #8614; the Coding Style, #8642)
  assert.deepEqual(names(SIGNAL_TOOLS), ['rename_signal']);   // (#7644)
  assert.deepEqual(names(CIRCUIT_TOOLS), ['circuit_parts', 'edit_circuit', 'implement_in']);   // (a digital circuit's parts and edits, #3897; Implement in…, #7196)
  assert.deepEqual(names(DEVICE_CHANGE_TOOLS), ['change_device']);   // (Change… a device, #7604)
  assert.deepEqual(names(ZYNQ_MOVE_TOOLS), ['move_function', 'compare_function']);   // (a Zynq's PS function to the PL, both versions compared, #9246)
  assert.deepEqual(names(KICAD_TOOLS), ['part_libraries', 'import_part', 'export_part']);   // (a project's KiCad parts, #4280)
  assert.deepEqual(names(PART_TOOLS), ['new_part', 'edit_part']);   // (part packages, #6394)
  assert.deepEqual(names(SCHEMATIC_TOOLS), ['rearrange_wires', 'rearrange_schematic', 'move_junction', 'add_markers', 'set_wire_style']);
  assert.deepEqual(names(SYMBOL_TOOLS), ['read_symbol', 'edit_symbol', 'update_symbols', 'place_instance', 'set_instance_width']);   // (a module's symbol, #3755; its instances' Width, #3950)
  assert.deepEqual(names(SYMBOL_INFO_TOOLS), ['symbol_info', 'symbol_composition']);   // (a symbol's datasheet, Symbol Info; its composition, #4807)
  assert.deepEqual(names(PART_INFO_TOOLS), ['part_info']);   // (a circuit part's datasheet, Part Info, #8289)
  assert.deepEqual(names(TRY_IT_TOOLS), ['try_it']);   // (Try it: a drawing, a routine, a device, the bench, #7785)
  assert.deepEqual(names(SOURCE_TOOLS), ['unset_top', 'remove_from_project', 'add_to_project', 'rename_file', 'rename_module', 'delete_file', 'delete_project', 'rename_project']);
  assert.deepEqual(names(LIBRARY_MOVE_TOOLS), ['move_to_library', 'make_local_copy', 'move_module', 'copy_module']);   // (the moves between the two scopes, #7430; Move to ▸, #7603)
  assert.deepEqual(names(FORMAT_TOOLS), ['format_file']);
  assert.deepEqual(names(FIND_TOOLS), ['find_in_project']);   // (Find in Project, #3546)
  assert.deepEqual(names(QUICKFIX_TOOLS), ['quick_fix']);   // (the quick fixes, "Fix: …", #8947)
  assert.deepEqual(names(RENAME_SYMBOL_TOOLS), ['rename_symbol']);   // (Rename Symbol…, #10605)
  assert.deepEqual(names(EDITOR_TOOLS), ['open_in_editor']);   // (Open in VS Code, #4017)
  assert.deepEqual(names(WORKSPACE_TOOLS), ['workspace_folder']);   // (the Start page's Change Folder…, #8876)
  assert.deepEqual(names(TRANSFER_TOOLS), ['export_project', 'import_project', 'import_source']);
  assert.deepEqual(names(MERGE_TOOLS), ['contribution']);
  assert.deepEqual(names(Object.values(MERGE_TOOLS[0].actions)), ['merge_preview', 'merge_contribution', 'undo_merge']);   // (Merge Contribution…, #4206)
  assert.deepEqual(names(VERSION_TOOLS), ['versions']);
  assert.deepEqual(names(Object.values(VERSION_TOOLS[0].actions)), ['save_version', 'list_versions', 'version_diff', 'restore_version']);   // (the project's versions, #5740)
  assert.deepEqual(names(LINK_TOOLS), ['link']);
  assert.deepEqual(names(Object.values(LINK_TOOLS[0].actions)), ['project_link', 'open_link', 'short_links', 'delete_short_link']);
  assert.deepEqual(names(COLLAB_TOOLS), ['share_project', 'follow_project']);
  assert.deepEqual(names(RELAY_TOOLS), ['live_relay']);   // (the Cloudflare relay of one's own, #4574)
  assert.deepEqual(names(GIT_TOOLS), ['git']);
  assert.deepEqual(Object.keys(GIT_TOOLS[0].actions), ['repositories', 'clone', 'init', 'status', 'commit', 'push', 'pull', 'log', 'diff', 'checks', 'pull_request', 'branch', 'switch', 'merge']);
  assert.deepEqual(names(HDL_TOOLS), ['check_syntax', 'simulate']);
  assert.deepEqual(names(VERIFY_TOOLS), ['verify']);
  assert.deepEqual(names(CHIP_TOOLS), ['check_chip', 'export_chip']);   // (Check for a Chip, #11127, and its export, #11128)
  assert.deepEqual(names(REGRESSION_TOOLS), ['verification_plan', 'regression']);
  assert.deepEqual(names(MUTATION_TOOLS), ['mutation', 'module_spec']);
  assert.deepEqual(names(WCFG_TOOLS), ['save_wave_config', 'load_wave_config']);
  assert.deepEqual(names(HLS_TOOLS), ['hls']);
  assert.deepEqual(names(Object.values(HLS_TOOLS[0].actions)), ['c_simulation', 'c_cosimulation', 'c_synthesis_report', 'c_generated']);
  assert.deepEqual(names(PROCESS_TOOLS), ['run_process', 'get_report']);
  assert.deepEqual(names(BOARD_TOOLS), ['program_board', 'program_prom', 'jtag_scan', 'bitstream_info', 'toolchain_info', 'serial_terminal']);   // (Configure Target Device, #2674, #2298; its PROM, scan and file, Toolchain Settings read, #4751; a real board's serial terminal, #5449)
  assert.deepEqual(names(CAPTURE_TOOLS), ['capture_settings', 'capture']);   // (the logic analyzer, #3176)
  assert.deepEqual(names(TIMING_TOOLS), ['timing_paths']);
  assert.deepEqual(names(LAB_TOOLS), ['lab']);   // (the guided labs, #3179)
  assert.deepEqual(names(GRADE_TOOLS), ['grade']);   // (automatic grading, #3192)
  assert.deepEqual(mcp.TOOLS, [...SET_TOOLS, ...PROJECT_TOOLS, ...SETTINGS_TOOLS, ...NEW_SOURCE_TOOLS, ...WIZARD_TOOLS, ...PIN_PLANNING_TOOLS, ...CONSTRAINTS_TOOLS, ...TEST_BENCH_TOOLS, ...CONVERT_TOOLS, ...DRAWING_TARGET_TOOLS, ...VIEW_TOOLS, ...PNML_TOOLS, ...TABLE_TOOLS, ...NOTATION_TOOLS, ...CHECK_TOOLS, ...FSM_TOOLS, ...SIGNAL_TOOLS, ...CIRCUIT_TOOLS, ...DEVICE_CHANGE_TOOLS, ...ZYNQ_MOVE_TOOLS, ...KICAD_TOOLS, ...PART_TOOLS, ...SCHEMATIC_TOOLS, ...SYMBOL_TOOLS, ...SYMBOL_INFO_TOOLS, ...PART_INFO_TOOLS, ...TRY_IT_TOOLS, ...SOURCE_TOOLS, ...LIBRARY_MOVE_TOOLS, ...FORMAT_TOOLS, ...FIND_TOOLS, ...QUICKFIX_TOOLS, ...RENAME_SYMBOL_TOOLS, ...EDITOR_TOOLS, ...WORKSPACE_TOOLS, ...TRANSFER_TOOLS, ...MERGE_TOOLS, ...VERSION_TOOLS, ...LINK_TOOLS, ...GIT_TOOLS, ...COLLAB_TOOLS, ...RELAY_TOOLS, ...HDL_TOOLS, ...VERIFY_TOOLS, ...CHIP_TOOLS, ...REGRESSION_TOOLS, ...MUTATION_TOOLS, ...WCFG_TOOLS, ...HLS_TOOLS, ...PROCESS_TOOLS, ...BOARD_TOOLS, ...CAPTURE_TOOLS, ...TIMING_TOOLS, ...LAB_TOOLS, ...GRADE_TOOLS]);
  assert.equal(new Set(names(mcp.TOOLS)).size, mcp.TOOLS.length);
  for (const t of mcp.TOOLS) {
    assert.equal(typeof t.run, 'function', t.name);
    assert.equal(t.inputSchema.type, 'object', t.name);
    assert.equal(t.inputSchema.additionalProperties, false, t.name);
    for (const r of t.inputSchema.required || []) assert.ok(Object.hasOwn(t.inputSchema.properties, r), `${t.name}: ${r}`);
  }
});

test('the processes: run_process\'s choices, and a report for each of the two toolchains', () => {
  assert.deepEqual(PROCESS_TOOLS.find(t => t.name === 'run_process').inputSchema.properties.process.enum, [...Object.keys(PROCESSES), 'firmware', 'ps', 'pynq', 'build', 'add_bench']);   // (firmware: an Arduino node's, #5503; ps: a Zynq's PS program, #4687; pynq: its overlay's files, #9247; build: a System's, #5489; add_bench: a processor board's bench, #6590)
  assert.deepEqual(PROCESSES.implement, ['synth', 'translate', 'map', 'par']);
  // (#4751: the interface's tree's, core/tool-descriptors.js processSteps: as they were written here before)
  assert.deepEqual(PROCESSES, { synthesize: ['synth'], implement: ['synth', 'translate', 'map', 'par'], bitstream: ['synth', 'translate', 'map', 'par', 'bitgen'],
    timing: ['synth', 'translate', 'map', 'par', 'trce'], power: ['synth', 'translate', 'map', 'par', 'xpwr'], pins: ['synth', 'translate', 'map', 'par', 'pin2ucf'],
    post_synthesis_model: ['synth', 'postsynth'], post_translate_model: ['synth', 'translate', 'posttrans'], post_map_model: ['synth', 'translate', 'map', 'postmap'],
    post_par_model: ['synth', 'translate', 'map', 'par', 'postpar'] });
  assert.deepEqual(Object.keys(REPORT_FILES.open), Object.keys(REPORT_FILES.ise));
  assert.equal(REPORT_FILES.ise.timing('top'), 'build/top.twr');
  assert.equal(REPORT_FILES.open.timing('top'), 'build/open/timing.txt');
  assert.equal(REPORT_FILES.open.map, null);
});

test('the helpers: a tool\'s error, the clipped text, the boards, the diagnostics\' lines', async () => {
  const e = U.toolError('no project');
  assert.equal(e.toolError, true);
  assert.equal(e.message, 'no project');
  assert.equal(U.clip('abc'), 'abc');
  assert.equal(U.clip('x'.repeat(U.MAX_TEXT + 5)), `${'x'.repeat(U.MAX_TEXT)}\n… (5 more characters)`);
  assert.equal(U.deviceName({ part: 'xc3s250e', package: 'cp132', speed: '-4' }), 'xc3s250ecp132-4');
  assert.equal(U.deviceName(null), 'no device');
  assert.deepEqual(await U.boardDevice('basys2', '100'), { board: 'basys2', device: { family: 'spartan3e', part: 'xc3s100e', package: 'cp132', speed: '-4' } });
  await assert.rejects(U.boardDevice('nosuch'), { toolError: true, message: "unknown board 'nosuch' (list_devices)" });
  await assert.rejects(U.readProject(''), { toolError: true, message: 'project: the name of a project of the workspace (list_projects)' });
  const d = { severity: 'warning', file: 'src/a.vhd', line: 3, message: 'unused signal' };
  assert.equal(U.diagLine(d), 'WARNING:HDLCompiler - "src/a.vhd" Line 3: unused signal');
  assert.deepEqual(U.diagJson(d), { severity: 'warning', file: 'src/a.vhd', line: 3, col: null, tool: 'HDLCompiler', message: 'unused signal' });
});

test('#2795 processText: the errors and warnings, then … and the log\'s end; no … when there is none', async () => {
  const { processText } = await import('../server/mcp-processes.js');
  const head = 'Process "implement" of <gates> completed successfully (Silinx toolchain).';
  const lines = ['=== SILINX STEP par ===', 'All signals are completely routed.', 'Flow finished.'];
  assert.equal(processText({ errors: [], warnings: [], lines, head, logLines: 2 }), 'All signals are completely routed.\nFlow finished.\n' + head);
  assert.equal(processText({ errors: [], warnings: ['WARNING:Silinx - an input is unused'], lines, head, logLines: 1 }),
    'WARNING:Silinx - an input is unused\n…\nFlow finished.\n' + head);
  assert.equal(processText({ errors: ['ERROR:Silinx - no top'], warnings: ['WARNING:Silinx - w'], lines: ['x'], head: 'failed', logLines: 5 }),
    'ERROR:Silinx - no top\nWARNING:Silinx - w\n…\nx\nfailed');
});
