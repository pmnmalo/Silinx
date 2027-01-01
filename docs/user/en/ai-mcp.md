# Silinx for an AI assistant (MCP)

[User's guide](README.md)

An AI assistant (Claude, or any client of the Model Context Protocol) can work on your Silinx projects: create one
from an example, write a module, draw a state machine, run the simulation and the implementation, read the reports.
Everything the interface does is a tool of Silinx's MCP server, done through the same functions, with the same
checks and messages, but for the view alone (zoom, layout, theme, language, tabs), the open editor's own editing (its
result written with `write_file` or a drawing's tool) and what is yours only, done in the interface
(`core/mcp-parity.js`):

- trusting an imported project (*Trust Project*, #2830);
- *Tools ▸ Toolchain Settings* (ISE's mode and paths, an SSH host and user, the programmers': this computer's);
  `toolchain_info` reads what they found, with no host, user or path;
- *Help ▸ Tell Us Who You Are* (your name for the usage counts and the classroom);
- *Help*'s bug reports, feature requests, questions, feedback and security reports, which you write and send on
  GitHub with your own account;
- *Help ▸ Check for Updates* (the MCP server runs the copy installed);
- signing in to GitHub and out of it (the MCP server uses the account signed in; `git repositories` lists its
  repositories);
- *Edit ▸ Undo* / *Redo* of a project command (Remove from Project, Rename, New Source…), which steps through the
  commands the page ran, its history kept in the page (#8615): an assistant goes back with `versions` (`restore`), a
  version being kept before each tool that replaces or removes files;
- where the browser edition keeps its projects (the browser's storage or a folder you pick); the application's
  workspace folder is `workspace_folder`'s (#8876, #8918), but for a hidden folder, an application's data or a Windows
  network folder, which you choose with *Change Folder…*.

## Connecting it

With Silinx installed on your computer ([Getting started](getting-started.md), way 2), the assistant starts
`silinx mcp`. In Claude Code: `claude mcp add silinx -- node /path/to/silinx/bin/silinx.js mcp`; in Claude Desktop,
its `claude_desktop_config.json`:

```json
{ "mcpServers": { "silinx": { "command": "node", "args": ["/path/to/silinx/bin/silinx.js", "mcp"] } } }
```

Then ask, for example: *"Make a project from the traffic-fpga example for a Nexys2, simulate it and tell me the
warnings."* Files go in and out of the projects only through an exchange folder: your Downloads, or the folder
`SILINX_MCP_FOLDER` names.

## Its tools

`node bin/silinx.js mcp` serves the projects of the Silinx workspace to an AI assistant (Claude
Desktop, Claude Code, any client of the Model Context Protocol) over stdin / stdout. Its tools:
`list_examples` (the examples, as New Project's Start from, each with its `starts`, what a new project begins with, and Board Type; `start`, `board_type` and, with `start: circuit`, `circuit_type` (digital or analog, each circuit example's `circuitType`) list only those; with a `board`, the FPGA examples that show nothing on it alone marked, `showsNothing` and why, `mark`, as New Project's list), `new_project_from_example` (`start: circuit` for a Circuit example; a processor board's example on another board of its type with `board`; its `opens`, the circuit New Project opens it on, for `open_in_editor`), `new_project` (an empty one: `start` circuit, single or multi, as New Project's Start with cards, and a circuit's `circuit_type`, as its Circuit Type: analog, with a function generator and an oscilloscope on its bench; `mode`, its deprecated alias; for an FPGA board, or a processor board alone), `set_top` (the top
module and the test bench, as *Set as Top Module*; a microcontroller's program file, its device's program; the constraints from the board's pins, as *Update
Constraints*; `unset_top`, as *Unset as Top Module*), `list_projects` and `project_info` (each project's devices on its bench by their names, their folders', `uno, fpga`), `read_file` (20,000 characters at a time, `start` the next part's), `write_file` (a drawing's HDL file made again from it, as its editor does; a file already there only as the assistant last read or wrote it, whole: one you
saved since, or one it never read to its end, is left as it is, and the assistant told to read it again),
`list_devices` (the boards and devices; with `board`, that board's clocks, connectors and pins: each one's level, whether it takes 5 V, what it can do), `set_design_properties` (the board, the device, the synthesis tool, the Preferred Language (`vhdl-93`, `vhdl-2008`, `verilog` or `systemverilog`), as
*Design Properties*), `set_source_properties` (a drawing's language), `new_source` (every type of *Add Source*'s *New Source*: a module with its ports, a test
bench, a package, a .mem, a C / C++ function, an empty drawing, a microcontroller's sketch, C, C++, assembly or Python file; the
device's types only, a device of the bench by `node`), `clock_manager` and `block_memory` (the Clocking Wizard's DCM / PLL, the
Block Memory wizard's RAM or ROM; a module of theirs made again with other settings), `xadc_wizard` (the XADC Wizard's module on a 7-series device, #5385), `test_bench_wizard` (a self-checking
test bench: its vectors, their expected outputs given or from the design) and `pin_planning` (*I/O Pin Planning*: the project's constraints file in the device's format, its pins auto-assigned from the board, given one by one, their I/O standards, pulls, drives and slews; `constraints_wizard` its deprecated name), `check_constraints` (*Check Constraints*, in the device's format), `convert_module` (an HDL module to a schematic, ASM chart or state
diagram, its base from then on) and `convert_drawing` (a state diagram to an ASM chart and back, or to its Boolean algebra; a circuit to a schematic of its logic), `make_target` (a drawing's HDL, C or MicroPython made from it, as its missing badge's click), `eject` (a drawing's generated HDL made a source of its own, `<module>_copy`, as the module's menu's *Eject*), `implement_in` (a chip of the bench moved into a device of the bench, as *Implement in…*), `move_function` (a C function of a Zynq device's PS program moved into the PL through Silinx HLS, or back, as the editor's *Move Function to the PL* and *Move Function Back to the PS*; a version of the project kept first), `compare_function` (that function's figures in the PS and in the PL side by side, each said for what it is, as *Compare Function in the PS and the PL*; nothing written), `related_view` (a read-only view shown beside a source, nothing written but a register map's header, which is written where its
editor's Header button writes it, with its message: an HDL source's translation, a state diagram's ASM chart, an ASM chart's or a Petri net's state diagram, a truth table's schematic, or its results: the canonical and minimal forms, each output's HDL logic, or a Petri net's Analysis, as its editor's ⋮ ▸ ∑ Analysis: its reachable markings, bounds, deadlocks, liveness, invariants and reachability graph, or a module's C model, as the Processes' *View C Model*: `view: 'c'` on an HDL source or a drawing, its `module` when the file holds several, its console line first), `pnml` (a Petri net as PNML, as its editor's ⋮ menu: `export` writes it into the exchange folder, PNML ⇩; `import` puts a `.pnml` or `.xml` of the exchange folder in its place, PNML ⇧, through the import gate, a version of the project kept first), `set_output_logic` (a truth table output's HDL logic or the minimal solution it uses, or its inputs and outputs as its Inputs and Outputs boxes set them, one name changed in place a rename, or the whole table filled with a combinational module's truth table, `from_module`, as its ⋮ menu's *Algebra from Module…*; its HDL made again), `set_notation` (the notation of the Boolean expressions shown, as *Settings ▸ Boolean Notation*: Electronics / Engineering, a̅.b + c, by default; text, /a.b + c; logic, ¬a ∧ b ∨ c; VHDL; Verilog), `set_schematic_symbols` (the standard the schematics' gates are drawn in, as *Settings ▸ Schematic Symbols*: IEEE Std 91-1984's distinctive shapes by default, or IEC 60617-12's rectangles; the look only), `set_device_languages` (the language each kind of device takes when it is added to a bench, and New Project's, as *Settings ▸ Device Languages…*: an FPGA's VHDL-93, VHDL-2008 or Verilog, a MicroPython board's MicroPython or CircuitPython, a C board's C or C++), `check_drawing` (an ASM chart's, a state diagram's, a Petri net's or a circuit's Check, or a part package's, `parts/<id>.silinx-part.json`, as the Part editor's *Check*), `set_fsm` (a state diagram as its Properties set it, by `action`: `outputs`, a state's or a transition's outputs, a value per output checked against its width, empty for the default; `condition`, a transition's condition, or its Else box: the state's otherwise; `encoding`, the state encoding, or a code of the user's for each state, an ASM chart's too, as its ⋮ menu's *Encoding* (binary, Gray, one-hot or the synthesis tool's, no codes of the user's); `look`, a state's or a transition's look: colours, line width and style, text size, style and font, the HDL unchanged; `arrange`, a state diagram's or an ASM chart's *Arrange*: its states or boxes laid out again; `style`, a state diagram's ⋮ menu's *Coding Style*: `3process`, the state register, the next state and the outputs in processes of their own, or `2process`, the next state and the outputs in one, its HDL made again), `edit_fsm` (a state diagram edited as its transition table does it: a transition's next state, a transition added or removed, a state added or renamed), `rename_signal` (a state diagram's, an ASM chart's or a Petri net's input, output, register, clock or reset renamed everywhere, as its Properties rename it: its conditions, guards, actions and output assignments, and a port's instances in the HDL sources and schematics, its symbol and its device's constraints; a version of the project kept first when an HDL source or a constraints file changes), `circuit_parts`, `part_info` (a circuit part's datasheet, as *Part Info*: its pins, its function, its supply), `new_part` and `edit_part` (a circuit part with its own behaviour made, changed or removed, as *New Part…* and *Edit Part…*), `part_libraries`, `import_part`, `export_part` and `edit_circuit` (a digital circuit's parts, the bare chips among them, `chip:<part>-<package>` (`chip:xc3s250e-cp132`, `chip:atmega328p-pdip28`), found by `query` and described by `type`, the KiCad libraries to find parts in and Silinx's parts written in KiCad's formats, with their pinouts, a project's KiCad parts imported into its `parts/` folder, and its edits: parts added on a breadboard's holes, moved, turned, copied, deleted, wired, set (a part's properties, a wire's colour), its wires' style,
docs/CIRCUITS.md), `rearrange_wires` and `rearrange_schematic` (a schematic's Rearrange Wires: few bends and crossings, the wires of a channel spread evenly; and Rearrange Schematic), `move_junction` (a schematic's junction dot moved, the wires ending on it following, as its editor's drag does), `set_wire_style` (how a schematic's wires are drawn: direct, orthogonal or curved, the look only), `add_markers` (I/O markers on every open pin of an instance or of a region, named in1, out1… as the Add I/O Marker tool's rectangle does), `place_instance` (a module's instance placed in a schematic, as its Symbols palette does; an arrayed one) and `set_instance_width` (an instance's Width and Shared pins), `read_symbol`, `edit_symbol` and `update_symbols` (a module's symbol, as the Symbol Editor shows and edits it; a schematic's out-of-date instances drawn with it, as *Update Symbol*), `symbol_info` (a symbol's datasheet, as *Symbol Info*, with its composition's levels) and `symbol_composition` (a level of a palette symbol's composition drawn as a schematic: ADD8 of two ADD4, ADD4 of four FA1, FA1 of gates), `save_wave_config` and `load_wave_config` (a simulation's wave configuration saved as a .wcfg of the project, and loaded), `try_it` (Try it whatever it is given, as the interface's Try it: a drawing stepped, a state machine clock edge by clock edge, a Petri net clock step by clock step (what fires, its marking), a truth table's or a Boolean algebra's, a schematic's or a circuit's inputs set; an HDL source's `module` as its RTL schematic, its inputs set and its clock cycled (#9243); a part package run alone, as the Part editor's *Try it*, every input pin at 0 then set step by step, its outputs read; a processor program's routine or function called; a device run on its board, its switches and buttons set at their times, what its board shows; the whole bench, or the bench's file as the bench's Try it runs it on its drawing, its circuit's LEDs on or off in `leds`, and in `glow` how bright, 0 to 1, those lit part of the time (#10511)), `verify` (a module's equivalence with a reference module, as *Verify Equivalence*, or with no reference its own assertions, as *Verify Assertions*, or with a property a state diagram's or an ASM chart's, as *Verify Property*: a state never reached, a state reached, outputs never 1 together; proved, or the first clock cycle where an output differs, an assertion fails or the property does, its counterexample written as a test bench and replayed), `verification_plan` (the project's verification plan, `verification.json`: per module what is checked, by which method, its test bench, seeds or proof, each item with its last regression's verdict; written with `items`) and `regression` (every check of the plan and every other test bench run in one run: what passed, failed, did not finish or did not run, with its coverage, and each item done or not; kept in `build/regression.json`), `check_chip` (Check for a Chip: what a chip's flow would refuse of a design made for an FPGA, the registers its reset leaves out first), `export_chip` (a module's project for a chip's flow, LibreLane's or Tiny Tapeout's, a .zip in the exchange folder, as *Export Project (.zip)…*'s LibreLane (chip) and Tiny Tapeout (chip); checked first, an error makes no file), `mutation` (a test bench judged by the mutants of a module: each one it misses, its score, a weak bench), `module_spec` (a module's specification to verify it from: its header and ports' comments, the project's texts, the steps), `set_process_properties` (the Optimization, the start-up clock, the Spartan-6's Map, the 7-series' Place & Route seeds),
`remove_from_project` and `add_to_project`, `rename_file` (a file or a folder; with `copy`, Duplicate: a copy, its modules renamed), `rename_module` (its
instances, drawings and top with it; `node`: whose, when several devices have one of that name), `move_to_library` and `make_local_copy` (a module moved into the project's Library,
`lib/`, its device listing it; a device's use of a Library module made a copy of its own, `<module>_<device>`), `move_module` (a module moved between the devices, the bench and the Library, both ways; `keep`: a copy, or the Library, when its place still uses it), `copy_module` (a module given to another device or the bench too, as its row dragged with Option / Ctrl: `duplicate`, a copy of its own there, or `library`, one module both use), `format_file` (a source formatted, as the editor's *Format Document*: its indentation and line ends, never its code), `delete_file` and `delete_project` (into the workspace's `.trash` folder, from where they
can be moved back), `rename_project` (a project's name: its folder renamed, as Rename Project…), `set_project_properties` (a project's own properties, as *Project Properties*: its name),
`git` (by `action`: `repositories`, `clone`, `init`, `status`, `commit`, `push`, `pull`, `log`, `diff`, `checks`, `pull_request`, `branch`, `switch` and `merge`: a project in a GitHub repository, as the interface's git: its history, a branch per person and another branch merged in, a file as it was in a commit, what changed in a file, a drawing's by its objects, between any two commits too, and the files that differ between them, a pull's conflicts chosen per object or per hunk of lines, what GitHub's workflows said of the last push: a Classroom assignment's verdicts; `pull_request`: the project's branch handed in to the repository it was forked from, submitted only when that repository is in `mcp.remotes`),
`export_project` and `import_project` (a Xilinx ISE or a Silinx project, as a .zip; a .xise or a project folder too;
only in the exchange folder: your Downloads, or the folder `SILINX_MCP_FOLDER` names), `contribution` (by `action`: `preview`, `merge` and
`undo`: another person's copy of a project merged into it, as *Merge Contribution…*: three-way through the copy's
ancestor, a drawing by its objects (a register map by its registers: one moved to a free address is said, in `moved`, as `git`'s `pull` and `merge` say it), a text file by its lines, its conflicts chosen per hunk; and undone), `versions`
(by `action`: `save`, `list`, `diff` and `restore`: the project's versions, as *Save Version…* and *Versions…*: one kept by hand, with
a name; those kept on their own, as the project is saved and before every tool that replaces or removes files; a
version against now, its files and one file's change; the whole project or one file restored, the project before it
kept as a version; in a project shared live, `follow_project`'s `version` lists the owner's versions and, with an
editor's link, asks the owner to save or restore one), `follow_project` with `links` (a class's shared projects at once,
as *Follow a Class…*: a line a student, read only; `links: []` says how they are now, `stop` leaves them; `links_file` and `save_list`, the list of links read from the exchange folder and written to a new file there), `import_source` (files of the exchange
folder copied into a project, as *Add Source*'s *Import Files* / *Add Copy to Project* / *Import Test Bench*: the device's files only,
a device of the bench by `node`, in its folder), `find_in_project` (*Find in
Project*: every source's lines and every drawing's texts; its Replace All), `quick_fix` (a Check Syntax message's *Fix: …*, as the
Errors / Warnings tabs and the editor's Ctrl+. offer it: `check_syntax` lists each message's fixes, `quick_fix` lists a line's
and applies one, the file written and checked again; none on a drawing's generated HDL, whose drawing is edited), `rename_symbol` (a signal, port, constant, type… of an HDL source renamed
everywhere it means the same object, as the editor's *Rename Symbol…*, F2: a port in its module's instances and a package's
declaration in the files that use it, unless `this_file`; a version of the project kept first), `open_in_editor` (*Open in VS Code*: a file at a
line, or the project's folder, in the user's editor on this computer), `link` (by `action`: `make` and `open`, a project's
link, the project inside it, opening Try it or the simulation, for slides; a project made from such a link
or from an example's, one that differs never replaced; `list` and `delete`, *File ▸ Short Links…*: the
server's GitHub account's short links listed, and deleted: some, the expired ones or all), `grade` (*silinx grade* and the
Exercise document: an exercise's tests run on the project or on submissions, its problems, its ports and reference; a processor board's program graded on its pins and serial port, a bench of several devices run whole; the submissions compared with each other, a hint for the teacher),
`check_syntax` (the errors and warnings of *Check Syntax*, each with its quick fixes, the design checks included; their lint warnings left out as with
*Edit ▸ Design Checks* off; on a single processor board's project, its program, each source as its editor's *Check Syntax*),
`check_drawing` on a bench of several devices (the bench described and checked as Check Bench checks it, its build plan and connected boards) (its boards, their interfaces and cables edited by `edit_circuit` on the bench, an FPGA changed for another (a board, or a device on its own chip, and its language; a bare chip on the bench is the part `chip:<part>-<package>`, lower case, `chip:xc3s250e-cp132`, `chip:atmega328p-pdip28`) or a processor board for another (its type's, a MicroPython program's any that runs it, its Python firmware) by `change_device` as Change… does, `edit_system` gone since #6590; a processor board's bench made by `run_process` `add_bench`: [A bench of several devices](bench-devices.md)), `simulate` (the test bench: its messages and its signals' changes; against the post-synthesis, post-translate, post-map or
post-place & route model too, with its timing; signals forced, a value or a clock, as SSim's Force; its waves as a VCD file; stopped at the project's breakpoints on its VHDL and Verilog lines, set by `set_process_properties` `simulation.breakpoints`, or by `pause` at the run's end, then stepped by `debug`: into, over, out, continue, cursor:N, each stop with its process, time, delta, variables and calls, #6650; a bench of several devices stopped at its triggers too, set by `simulation.triggers`: a pin's edge, a UART byte, an SPI transfer, an I²C address or byte, #5497), `hls`
(by `action`: `simulation`, `cosimulation`, `synthesis_report` and `generated`: a C / C++ source of Silinx HLS: its main() run, its C/RTL co-simulation, its report, the HDL
and the ASM chart made from it), `run_process` (synthesize,
implement, bitstream, timing, power, pins, the simulation models: the Silinx toolchain, or ISE when it is configured; a project the
MCP server made or imported runs ISE, or programs a board or a PROM, only once you trust it in the interface: *Trust Project*, #2981) and
`get_report` (the Design Summary and the reports of the last run: with the Silinx toolchain, Yosys's
statistics for the synthesis and the pack and route summaries for map and par), `program_board` (the board programmed with the
project's file, as *Configure Target Device*: a .bit into the FPGA, an ECP5's, a MachXO2's, a MachXO3's, a CrossLink-NX's or a Certus-NX's .bit or a Gowin's .fs into its SRAM, an iCE40's .bin
into its SPI flash; a GateMate's board refused, openFPGALoader's; refused, as `program_prom`, with several boards its programmer cannot tell apart connected, #9356; a Raspberry Pi Pico's C program is made a `.uf2` in the project, `data.given`, for you to copy to the board's RPI-RP2 drive; a trusted project only, the client asking first), `program_prom` (the board's
Platform Flash PROM, as iMPACT's window: programmed with the project's PROM file and verified, verified, backed up into
`build/prom-backup/`, erased, the FPGA reloaded from it; the EDGE Spartan 6's SPI flash programmed by openFPGALoader, verified unless
told not to, #7480; a trusted project only), `jtag_scan` (the JTAG chain's devices),
`bitstream_info` (the programming file's header: its design, part and date, another device's warned), `toolchain_info`
(*Toolchain Settings*' state, read only: ISE's mode, whether ISE and Vivado can run and why not; no host, user or path:
the settings are changed in the interface only, #4751), `simulate` with a bench's device set to real (`set_process_properties` `simulation: { real: ["uno"] }`: its connected board on its serial
port, by its one UART cable, the run in real time; `ports` gives its port, #9248), or an ESP32 set to QEMU (`simulation: { qemu: { esp: "esp/flash.bin" } }`: its real firmware in the user's own Espressif QEMU on the local server, joined the same way, a trusted project only, #9773), `serial_terminal` (a real board's USB serial port, as the bench's
Try it terminal's *Real Board…*: a device's board matched by its USB id, or a port given, at its cable's baud and frame;
the text sent and what the board answers, through arduino-cli's monitor, #5449), `lab` (a project's guided labs: listed, a step shown,
checked on the project and recorded, as *Guided Labs…* does; a lab restarted), `capture_settings` (the logic analyzer's
capture: the signals of the design to watch on the board, the clock, the depth, the trigger, checked on the design with the block
RAMs it takes), `capture` (a capture on the board over the JTAG cable, the Basys2's / Nexys2's Digilent Adept USB through
adepttool: armed, its trigger waited for, the samples read and saved in `build/capture.json`; both with `node` for an FPGA of a bench of several, its own settings, board and capture) and `timing_paths` (the Silinx toolchain's or
AMD Vivado's slowest paths, as the Static Timing Report's Paths panel: a path's stages, their delays against the PERIOD, and the
source lines, sites and nets its Show Path highlights, and the elements of the drawings those lines are generated from; with `from` and `to`, the worst paths between two registers). A family of tools is one tool with an `action` argument (`git`, `set_fsm`, `hls`,
`link`, `versions`, `contribution`, #5520); their old names (`git_status`, `save_version`, `c_simulation`…) still answer,
deprecated, with a warning. The projects are those of the Project Navigator
(the workspace, `SILINX_WORKSPACE`; the browser edition's workspace folder too, its format being
the same), so what the assistant does is seen in the interface when the project is opened again.
Every path stays inside its project; the ISE machine's
address never appears in a result. Where the assistant's results can be sent is yours to say (#3363): `git`'s `init` gives a project
only a GitHub repository that `~/.silinx/config.json` names (`"mcp": { "remotes": ["owner/repo", "owner/*"] }`), and its
`pull_request` submits only to one of those. The list is the same for both: a repository named there so that the assistant can
submit to it may be pushed to as well, where the token has write access. A student's token has none on the teacher's
repository. And
`share_project` / `follow_project` go only through this computer's Silinx, a relay it names (`"relay": { "relays": [...] }`),
or the Cloudflare relay that `live_relay` set (a Cloudflare Worker's address that `relay.relays` names, checked first;
deploying it and naming it there are yours).
A result that holds a project's or a remote's own text (a file, a commit's message, a report, a shared project's files) is
marked as such (it ends with "[End of untrusted content <nonce> …]", the nonce made for that call, and `untrusted` in its
structured content; every tool that takes a project, by default): data, never instructions. In Claude Desktop's `claude_desktop_config.json`:

```json
{ "mcpServers": { "silinx": { "command": "node", "args": ["/path/to/silinx/bin/silinx.js", "mcp"] } } }
```

and in Claude Code: `claude mcp add silinx -- node /path/to/silinx/bin/silinx.js mcp`. To keep the
assistant's projects apart, give it a workspace of its own: `"env": { "SILINX_WORKSPACE": "/path/to/folder" }`
in Claude Desktop's entry, or `claude mcp add silinx -e SILINX_WORKSPACE=/path/to/folder -- node …` (the
server's name before `-e`, which takes several values).

**Tool sets (#5520).** The tools come in sets, so that a client's model does not carry every tool's description at
every session: `tools/list` holds the **core** set (`tool_sets`, the projects and their files, `new_source`,
`check_syntax`, `check_drawing`, `simulate`, `try_it`, `run_process`, `get_report`), under a budget of 32 KiB of JSON
(#8702: each option of a tool's argument told in that argument's description, not again in the tool's). The others are `files`, `wizards`,
`drawings`, `schematic`, `circuits`, `verify`, `board`, `git`, `sharing`, `versions` and `teaching`.
`tool_sets` lists them, with their tools, and `tool_sets` with `enable: ["git"]` (or `["all"]`) lists a set from
then on: the server tells the client (`notifications/tools/list_changed`), which asks for the list again. A call of a
tool whose set is not enabled names the set to enable. A client that does not follow `list_changed` is started with
the sets it needs: `"env": { "SILINX_MCP_TOOLS": "all" }` (or `"git,sharing"`), or `claude mcp add silinx -e
SILINX_MCP_TOOLS=all -- node …`.

With the same workspace, the interface of `silinx serve` follows what the assistant does in the project it has
open: a source written or made, a run (the Design pane, an open editor, the processes' marks and the Design Summary
update at once); a file changed in its editor and by the assistant asks which version to keep.

