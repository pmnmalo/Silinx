// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What the interface does, the MCP server does too (#2674, #4751): every action of the menu bar and the MCP tools that do
// it, or why it has none: the view alone (zoom, layout, theme, language, tabs, a viewer), the open editor's own editing
// (its result written by write_file or a drawing's tool), or an exception, the user's own (trusting a project, #2830; the
// others in EXCEPTIONS, each listed in docs/user/en/ai-mcp.md and CLAUDE.md, #8960). test/ui/mcp-parity.test.js walks the menus in both interfaces: an action not here
// fails it, and a tool named here must be one of the server's. Pure data.

/** Why a menu action has no tool: the view alone. */
export const VIEW = 'the view alone (#2674): zoom, layout, theme, language, tabs, a viewer';
/** Why a menu action has no tool: the open editor's own editing; its result written with write_file or a drawing's tool. */
export const EDITOR = 'the open editor\'s own editing: its result written with write_file or a drawing\'s tool';
/** The exceptions (#2830): what only the user does, in the interface. */
export const EXCEPTIONS = {
  // (Pedro, 2026-11-20: machine configuration is the user's, as trusting a project is; read only through toolchain_info)
  toolchain: 'this computer\'s toolchain settings (ISE\'s mode and paths, an SSH host and user, the programmers\' paths) are the user\'s, set in the interface only, as trusting a project is (#2830): a client could otherwise point ISE at any program and run it; toolchain_info reads what they found, with no host, user or path',
  identity: 'who the user is (their name for the usage counts and the classroom) is said by the user only',
  // (#6938: GitHub's pages, written and sent by the user with their own account; the addresses in core/feedback.js)
  feedback: 'a bug report, a feature request, a question, feedback or a security report is written and sent by the user on GitHub, with their own account, in the page the interface opens (core/feedback.js)',
  updates: 'the check for a new release of Silinx is the interface\'s own (the MCP server runs the copy installed)',
  github: 'signing in to GitHub (its token, the user\'s credentials) is the user\'s, in the interface; the MCP server uses the account signed in',
  // (#8615: the project's history is the page's, its commands recorded as they write, web/js/history.js, #5743)
  history: 'Edit ▸ Undo / Redo of a project command steps through the commands this page ran (web/js/history.js: what each wrote, kept in the page for its user, lost when another project opens); the MCP server\'s tools are not in it: an assistant goes back with versions (a version kept before each tool that replaces or removes files, versions restore)',
  storage: 'where the browser edition keeps its projects (the browser\'s storage or a folder the user picks) is the user\'s choice; the application\'s workspace folder (the Start page\'s Change Folder…) is workspace_folder\'s (#8876, #8918)',
};

/**
 * The menu bar's actions, by their path ('Menu > Item', a submenu's 'Menu > Submenu > Item'), and what does each in the MCP
 * server: its tools ([names]; a family's tool with its action, 'git status', #5520), or { view }, { editor } or { exception } (a reason), with the tools that read its state
 * (`tools`) when there are some. The paths in English, the interface's own labels.
 */
export const MENU_PARITY = {
  'File > New Project…': ['new_project', 'new_project_from_example', 'list_examples'],
  'File > Open Project…': ['list_projects', 'project_info'],
  'File > Import Project…': ['import_project'],
  'File > Export Project (.zip)…': ['export_project', 'export_chip'],
  'File > Share Project…': ['share_project', 'follow_project', 'link make'],
  'File > Open from GitHub Repository…': ['git repositories', 'git clone'],
  'File > Short Links…': ['link list', 'link delete'],
  'File > Store Project in a GitHub Repository…': ['git init'],
  'File > Changes…': ['git status', 'git diff'],
  'File > Commit…': ['git commit'],
  'File > Commit and Push…': ['git commit', 'git push'],
  'File > Sign in with GitHub…': { exception: EXCEPTIONS.github, tools: ['git repositories'] },
  'File > Sign out of GitHub': { exception: EXCEPTIONS.github },
  'File > Open Workspace Folder…': { exception: EXCEPTIONS.storage, tools: ['list_projects'] },
  'File > Copy Browser Projects to the Folder': { exception: EXCEPTIONS.storage },
  'File > Use Browser Storage': { exception: EXCEPTIONS.storage },
  'File > Push to GitHub': ['git push'],
  'File > Pull from GitHub': ['git pull'],
  'File > History…': ['git log', 'git diff'],
  'File > GitHub Checks': ['git checks'],
  'File > Submit as Pull Request…': ['git pull_request'],
  'File > New Branch…': ['git branch'],
  'File > Switch Branch…': ['git switch'],
  'File > Merge Branch…': ['git merge'],
  'File > Rename Project…': ['rename_project'],
  'File > Close Project': { view: VIEW },
  'File > Print…': { view: VIEW },
  'File > Recent Projects > Clear Recent Projects': { view: VIEW },
  'Edit > Undo': { editor: EDITOR },
  'Edit > Redo': { editor: EDITOR },
  'Edit > Undo a Project Command': { exception: EXCEPTIONS.history, tools: ['versions restore'] },
  'Edit > Redo a Project Command': { exception: EXCEPTIONS.history, tools: ['versions restore'] },
  'Edit > Cut': { editor: EDITOR },
  'Edit > Copy': { editor: EDITOR },
  'Edit > Paste': { editor: EDITOR },
  'Edit > Delete': { editor: EDITOR },
  'Edit > Find…': { editor: EDITOR },
  'Edit > Replace…': { editor: EDITOR },
  'Edit > Go to Line…': { view: VIEW },
  'Edit > Find in Project…': ['find_in_project'],
  'Edit > Design Checks (Lint Warnings)': ['check_syntax'],
  'View > Command Palette…': { view: VIEW },
  'View > Design Summary': ['get_report'],
  'View > Implementation': { view: VIEW },
  'View > Simulation': { view: VIEW },
  'View > Split Editor': { view: VIEW },
  'View > Boolean Notation > Electronics / Engineering': ['set_notation'],
  'View > Boolean Notation > Logic / Set theory': ['set_notation'],
  'View > Boolean Notation > Text only': ['set_notation'],
  'View > Boolean Notation > VHDL': ['set_notation'],
  'View > Boolean Notation > Verilog': ['set_notation'],
  'View > Schematic Symbols > IEC 60617-12 (rectangular)': ['set_schematic_symbols'],
  'View > Schematic Symbols > IEEE Std 91-1984 (distinctive shapes)': ['set_schematic_symbols'],
  'View > Device Languages…': ['set_device_languages'],
  'View > Language > English': { view: VIEW },
  'View > Language > Português': { view: VIEW },
  'View > Theme > Light': { view: VIEW },
  'View > Theme > Dark': { view: VIEW },
  'View > Theme > System': { view: VIEW },
  // (the window's seasonal skin, #6347: a view setting as the theme)
  'View > Skin > Automatic (by Date)': { view: VIEW },
  'View > Skin > No Skin': { view: VIEW },
  'View > Skin > Winter Holidays': { view: VIEW },
  'View > Skin > New Year': { view: VIEW },
  'View > Skin > Carnival': { view: VIEW },
  'View > Skin > Easter': { view: VIEW },
  'View > Skin > Summer': { view: VIEW },
  'View > Skin > Autumn': { view: VIEW },
  // (the user's own skins: kept in that browser's preferences, a view setting of the browser the MCP server never sees)
  'View > Skin > New Skin…': { view: VIEW },
  'View > Skin > Edit Skin…': { view: VIEW },
  'View > Skin > Import Skin…': { view: VIEW },
  'View > Skin > Export Skin…': { view: VIEW },
  'View > Skin > Remove Skin…': { view: VIEW },
  // (New Source… and Import Source… in one, #6417: its New Source tab's tools, its Import Files tab's import_source)
  'Project > Add Source…': ['new_source', 'clock_manager', 'block_memory', 'test_bench_wizard', 'import_source'],
  'Project > Add to Project…': ['add_to_project'],
  // (a source's or a file's copy, its modules renamed, #5862: rename_file's copy)
  'Project > Duplicate…': ['rename_file'],
  'Project > Set as Top Module': ['set_top'],
  'Project > Design Properties…': ['set_design_properties'],
  // (the project's name and mode, #6808: out of Design Properties, the device's)
  'Project > Project Properties…': ['set_project_properties'],
  // (a project's mode, #5755: set_design_properties's mode; its versions, #5740)
  'Project > Save Version…': ['versions save'],
  // (the Design pane's project row has both, #6529; a source's row's Versions…: versions list with path, diff, restore)
  'Project > Versions…': ['versions list', 'versions diff', 'versions restore'],
  'Project > Merge Contribution…': ['contribution preview', 'contribution merge'],
  'Project > Undo Merge': ['contribution undo'],
  'Project > Guided Labs…': ['lab'],
  'Project > Exercise…': ['grade'],
  'Process > Check Syntax': ['check_syntax'],
  'Process > Implement Top Module': ['run_process'],
  'Process > Simulate Behavioral Model': ['simulate'],
  'Process > Run': ['run_process'],
  // (a call cancelled by its client: notifications/cancelled, #4734)
  'Process > Stop': { view: 'a run stopped: the MCP client cancels its call (notifications/cancelled)' },
  'Tools > ASM State Machine Editor…': ['new_source', 'write_file', 'check_drawing', 'try_it'],
  'Tools > FSM State Diagram Editor…': ['new_source', 'write_file', 'set_fsm outputs', 'set_fsm look', 'set_fsm condition'],
  'Tools > Boolean Algebra / Karnaugh Map…': ['new_source', 'write_file', 'related_view', 'set_output_logic', 'try_it'],
  'Tools > Petri Net Editor…': ['new_source', 'write_file', 'try_it'],
  'Tools > RTL Schematic': { view: VIEW },
  'Tools > I/O Pin Planning': ['pin_planning', 'check_constraints'],
  'Tools > Implemented Design (FPGA View)': { view: VIEW, tools: ['timing_paths'] },
  // (a device tried on its board, its controls set at their times, #7785)
  'Tools > iMPACT (Configure Target Device)': ['program_board', 'program_prom', 'jtag_scan', 'bitstream_info'],
  // (its This project the project's device's, #6800: set_design_properties toolchain, set_process_properties programmer_tool
  // and cable, the same as Design Properties' and Process Properties')
  'Tools > Toolchain Settings…': { exception: EXCEPTIONS.toolchain, tools: ['toolchain_info'] },
  'Window > Close All Documents': { view: VIEW },
  'Window > Design Summary': ['get_report'],
  'Help > Keyboard Shortcuts': { view: VIEW },
  // (#1054, #9160: what the screen reports of its pointers, the device's, nothing of a project)
  'Help > Pen and Touch Test…': { view: VIEW },
  'Help > Check for Updates…': { exception: EXCEPTIONS.updates },
  'Help > Check for Updates at Start-up': { exception: EXCEPTIONS.updates },
  'Help > Tell Us Who You Are…': { exception: EXCEPTIONS.identity },
  'Help > Report a Bug…': { exception: EXCEPTIONS.feedback },
  'Help > Request a Feature…': { exception: EXCEPTIONS.feedback },
  'Help > Ask a Question…': { exception: EXCEPTIONS.feedback },
  'Help > Send Feedback…': { exception: EXCEPTIONS.feedback },
  'Help > Report a Security Problem…': { exception: EXCEPTIONS.feedback },
  'Help > About Silinx': { view: VIEW },
};

/** The MCP tools a menu action's entry names (none: it has no entry, or its entry names none). */
export const toolsOf = (path) => {
  const e = MENU_PARITY[path];
  return Array.isArray(e) ? e : e?.tools || [];
};
