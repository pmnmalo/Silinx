// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's tool sets (#5520): tools/list holds the core set (the projects, their files, Check, simulate,
// run_process, the reports) and tool_sets; another set is listed once a session enables it (tool_sets enable, the
// server then sending notifications/tools/list_changed, as the MCP specification's tools section says), or from the
// start with SILINX_MCP_TOOLS (a client that does not follow list_changed: "all", or the sets' names). A call of a tool
// whose set is not enabled names the set. Every tool of the server is in one set (test/mcp-sets.test.js).

/** The sets, in order: name, what is in it (said by tool_sets), its tools. */
export const SETS = [
  { name: 'core', about: 'projects, files, Check Syntax, simulate, Try it, run_process, reports', tools: ['tool_sets', 'list_examples', 'list_projects', 'new_project_from_example', 'new_project', 'set_top', 'project_info', 'read_file', 'write_file', 'list_devices', 'set_design_properties', 'new_source', 'check_syntax', 'check_drawing', 'simulate', 'try_it', 'run_process', 'get_report'] },
  { name: 'files', about: 'the project\'s files and modules: formatted, quick-fixed, removed, added, renamed, deleted, found, imported, exported; the project renamed, deleted, its Project Properties (name, mode); the workspace folder', tools: ['unset_top', 'format_file', 'remove_from_project', 'add_to_project', 'rename_file', 'rename_module', 'move_to_library', 'make_local_copy', 'move_module', 'copy_module', 'delete_file', 'delete_project', 'rename_project', 'set_project_properties', 'workspace_folder', 'find_in_project', 'open_in_editor', 'export_project', 'import_project', 'import_source', 'set_source_properties', 'quick_fix'] },
  { name: 'wizards', about: 'the wizards (clocks, memories, XADC, test benches), I/O Pin Planning (constraints_wizard its deprecated name, #5877), Check Constraints, Process Properties', tools: ['clock_manager', 'xadc_wizard', 'block_memory', 'pin_planning', 'constraints_wizard', 'check_constraints', 'test_bench_wizard', 'set_process_properties'] },
  { name: 'drawings', about: 'the drawings: converted, their targets made (HDL, C, MicroPython), their related views, a truth table\'s logic, the notation, a state diagram\'s settings and edits, a Petri net\'s PNML; a drawing\'s signal or an HDL source\'s name renamed everywhere', tools: ['convert_module', 'convert_drawing', 'eject', 'make_target', 'related_view', 'pnml', 'set_output_logic', 'set_notation', 'set_schematic_symbols', 'set_fsm', 'edit_fsm', 'rename_signal', 'rename_symbol'] },
  { name: 'schematic', about: 'a schematic\'s wires, junctions, markers and instances; the modules\' symbols, their datasheets and compositions', tools: ['rearrange_wires', 'rearrange_schematic', 'move_junction', 'add_markers', 'set_wire_style', 'read_symbol', 'edit_symbol', 'update_symbols', 'place_instance', 'set_instance_width', 'symbol_info', 'symbol_composition'] },
  { name: 'circuits', about: 'the digital circuits on a breadboard: their parts and edits, a device changed for another (Change…), the language a device takes when added, KiCad parts, part packages', tools: ['circuit_parts', 'part_info', 'edit_circuit', 'change_device', 'implement_in', 'set_device_languages', 'part_libraries', 'import_part', 'export_part', 'new_part', 'edit_part'] },
  { name: 'verify', about: 'Verify, a design checked and exported for a chip, the verification plan and its regression, mutation checks, the wave configurations, Silinx HLS\'s C / C++, a Zynq\'s PS function moved into the PL', tools: ['verify', 'check_chip', 'export_chip', 'verification_plan', 'regression', 'mutation', 'module_spec', 'save_wave_config', 'load_wave_config', 'hls', 'move_function', 'compare_function'] },
  { name: 'board', about: 'the board and its PROM programmed, the JTAG chain, the toolchain\'s state, a serial terminal, the logic analyzer, the timing paths', tools: ['program_board', 'program_prom', 'jtag_scan', 'bitstream_info', 'toolchain_info', 'serial_terminal', 'capture_settings', 'capture', 'timing_paths'] },
  { name: 'git', about: 'a project in a GitHub repository', tools: ['git'] },
  { name: 'sharing', about: 'a project shared live, followed; its link for slides', tools: ['share_project', 'follow_project', 'live_relay', 'link'] },
  { name: 'versions', about: 'the project\'s versions; another person\'s copy merged in', tools: ['versions', 'contribution'] },
  { name: 'teaching', about: 'the guided labs, an exercise\'s grading', tools: ['lab', 'grade'] },
];
// (a set of before: the sets that hold its tools now, #6590's 'system': its edit_system and check_system removed, #7925
// (edit_circuit and check_drawing in circuits and core); its try_routine try_it's since #7785, in core)
const GONE = { system: ['core', 'circuits'] };
const gone = n => `the tool set '${n}' is gone (#6590): its tools are in ${GONE[n].join(' and ')}`;
/** The set listed by default. */
export const CORE = 'core';
const NAMES = SETS.map(s => s.name);
const SET_OF = new Map(SETS.flatMap(s => s.tools.map(t => [t, s.name])));

/** The set of a tool (by its name), or undefined. */
export const setOf = name => SET_OF.get(name);

/** The sets a session starts with: the core set, and those SILINX_MCP_TOOLS names ("all", or names by commas); an
 *  unknown name is said in the warnings (stderr). */
export function initialSets(env = process.env, warn = m => process.stderr.write(`silinx mcp: ${m}\n`)) {
  const out = new Set([CORE]);
  for (const n of String(env.SILINX_MCP_TOOLS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)) {
    if (n === 'all') NAMES.forEach(x => out.add(x));
    else if (NAMES.includes(n)) out.add(n);
    else if (GONE[n]) { GONE[n].forEach(x => out.add(x)); warn(`SILINX_MCP_TOOLS: ${gone(n)}`); }
    else warn(`SILINX_MCP_TOOLS: no tool set '${n}' (${NAMES.join(', ')}, all)`);
  }
  return out;
}

/** Every set (a call with no session, #5520). */
export const allSets = () => new Set(NAMES);

/** Why a call of `name` is not run (#5520): the set of its tool (`tool`: a family's for an old name) is not enabled (the
 *  message), or null. */
export function notEnabled(name, tool, sets) {
  const set = setOf(tool);
  return set && !sets.has(set) ? `unknown tool '${name}': it is in the tool set '${set}', not enabled: tool_sets with enable ["${set}"] lists it` : null;
}

export const SET_TOOLS = [
  {
    name: 'tool_sets', title: 'The MCP tool sets: listed, enabled',
    description: `The tools come in sets; tools/list holds the enabled ones (core at first). No argument: each set, what is in it, its tools, enabled or not. enable: sets listed from now on (the client is told, notifications/tools/list_changed; a client that does not follow it is started with SILINX_MCP_TOOLS=all). disable: sets left out again (not core). Sets: ${NAMES.join(', ')}.`,
    inputSchema: { type: 'object', properties: {
      enable: { type: 'array', items: { type: 'string', enum: [...NAMES, 'all', ...Object.keys(GONE)] }, description: 'The sets to list (all: every one).' },
      disable: { type: 'array', items: { type: 'string', enum: NAMES.filter(n => n !== CORE) }, description: 'The sets to leave out again.' },
    }, additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    async run({ enable = [], disable = [] }, { sets } = {}) {
      if (!sets) return { text: 'tool_sets: no session (server/mcp.js handle)', isError: true };
      const before = new Set(sets);
      for (const n of enable) for (const x of n === 'all' ? NAMES : GONE[n] ?? [n]) sets.add(x);
      for (const n of disable) sets.delete(n);
      const changed = before.size !== sets.size || [...before].some(n => !sets.has(n));
      const lines = SETS.map(s => `${sets.has(s.name) ? '[x]' : '[ ]'} ${s.name}: ${s.about}: ${s.tools.join(', ')}`);
      const head = changed ? `Tool sets enabled: ${NAMES.filter(n => sets.has(n)).join(', ')} (the client told: tools/list changed).` : `Tool sets enabled: ${NAMES.filter(n => sets.has(n)).join(', ')}.`;
      return { text: [head, ...enable.filter(n => GONE[n]).map(n => `WARNING: ${gone(n)}.`), ...lines].join('\n'), data: { sets: SETS.map(s => ({ name: s.name, about: s.about, tools: s.tools, enabled: sets.has(s.name) })), changed }, untrusted: false, listChanged: changed };
    },
  },
];
