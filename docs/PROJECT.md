# Silinx project model

A project is a directory under the workspace (default `~/Silinx-projects`, override with
`SILINX_WORKSPACE`) containing `silinx.json`. The browser edition keeps its projects in its own storage or in a workspace
folder on the disk, chosen on the Start page's *Where Projects Are Kept* (#8918, as before #8874; and the File menu's
Open Workspace Folder… and Use Browser Storage; [UI-GUIDELINES.md](UI-GUIDELINES.md)); the application's is its workspace
folder, which the Start page's *Where Projects Are Kept* shows and changes (#8876: *Change Folder…*, a folder of the
server's disk), where New Project and the MCP's `new_project` make a project and which Open Project and the MCP's
`list_projects` list. Open Project and New Project choose no place (#8918). The application's
workspace folder is `SILINX_WORKSPACE` when it is set (a launcher's, a classroom's, a test's: then it is not changed from
the page nor by the MCP), else the one chosen, kept across restarts in `~/.silinx/config.json`'s `workspace` (its real
path, every link followed; Toolchain Settings never sets it), else `~/Silinx-projects`. A folder chosen (Change Folder…,
`PUT /api/workspace`, the MCP's `workspace_folder`, one function, `server/workspace-folder.js`) is an existing folder of the
user's that they can write, never a system folder (`/`, `/usr`, `/etc`, `/System`, `/Library`, `/private`, Windows's
drives, `Windows`, `Program Files`…), the home folder itself, Silinx's configuration folder or a project's folder (one
with a `silinx.json`); it is changed and browsed from this computer only (a request from another address refused, besides
the token and the origin's checks of every request; a follower's or collaborator's page reaches the relay, never the API),
and the open project is closed first. A hidden folder (or one inside it), an
application's data (macOS's `~/Library` but its clouds' folders, Windows's `AppData`) and a Windows network folder, by
their real paths, are chosen in the interface only, never by the MCP's `workspace_folder` (#9058). A project already
in the folder chosen, with no trust record, waits for Trust Project, and Silinx's records of the projects are of their
real folders (#9057):

```json
{
  "name": "blinky",
  "version": 7,
  "simTop": "tb_top",
  "files": [
    { "path": "nexys2/src/counter.v",  "lang": "verilog", "role": "design" },
    { "path": "nexys2/src/top.vhd",    "lang": "vhdl",    "role": "design" },
    { "path": "nexys2/sim/tb_top.v",   "lang": "verilog", "role": "sim" }
  ],
  "stimuli": { "tb": null },
  "impl": { "optMode": "Speed", "optLevel": 1, "startupClk": "JtagClk" }
}
```

and its bench, `bench.circ.json`, the Nexys2 it is made for: its part `{ "id": "F1", "type": "fpga-nexys2", "label":
"nexys2", "variant": "500", "module": "top", "constraints": "nexys2/constraints/top.ucf", "lang": "vhdl" }`.

* **A device's settings on a bench of several** (#11297): each device's settings are written on its own part, found by
  its name and its board, or by its name and its chip when it is a device's own chip with no board (`core/bench-doc.js`
  `benchFromSystem`): a bare FPGA has its top module, its language and its constraints as a board has, and stands in the way of no
  other device's top module, firmware nor build. It is built as any FPGA, the same alone and beside other devices (#11630):
  its processes, its reports, its place in Build All and in the build plan, its speed grade its part's `speed`, else its chip's
  default (`core/bench-fpga-project.js` `nodeDevice`). A port with no pin is placed by the tools, with their warning, and Back-annotate
  Pin Locations then asks to write the pins they chose to its constraints file. Build All builds it so too.

* **Format 6** (#7925, the maintainer's decision: the project is what its bench holds; format 7 since #8302 adds only its
  constraints files' names, below): silinx.json has no `top`,
  `profile`, `board` nor `device` (nor `kind`, a description of version 1's): they are read from its bench when it is
  read (`core/device-settings.js` projectFromBench) and left out when it is written (benchFromProject, both stores and
  every writer of the MCP's). With **no device** on its bench, its top is the bench's own `module` (`bench.circ.json`'s
  top-level field, which the circuit's normal form keeps), no board, the default device; with **one FPGA or chip**, its
  board, device, top, constraints, language, standard and Zynq PS are its part's, as below; with **one processor
  board**, its board is its part's type's, its program its part's `firmware` (#7197: a `.py` itself, else the `.hex` its build makes, `<device>/build/<program>.hex`), its top none; with **several
  devices or an instrument**, no board nor top of its own; a device in a circuit placed on the bench counts as the
  bench's (#7716: the project's circuits read with its bench when it places one). With no device or several, its
  language and VHDL standard (`preferredLanguage`, `vhdlStandard`) stay silinx.json's. **A project has no kind** (the
  maintainer's decision, #7925, after #7892's "no System, the project is what is on its bench"): it is what its bench
  holds, and nothing stores, shows or says a kind of project (no "a single device now", no "a multi-device project":
  the console and the MCP say what its bench holds, `core/bench-shape.js` benchChangeText). Nor does the code derive
  one in memory (#7925 A3: no profile nor mode): what depends on what the project is asks its bench's devices
  (`core/project-devices.js`: `noDevice`, `oneFpga`, `oneDevice`, `severalDevices`, `systemOnBench`); a description read
  before its bench is (one of before, one made in memory before its bench is written) is read as it says it is
  (`core/project-migrations.js` describedShape: its `profile` or its `kind`). A device placed or taken off changes what the
  bench holds, and no file is moved or deleted (every device being in its folder since #7925's one layout): one taken off
  leaves its folder and files on the disk as they were, its sources taken out of the project's list (asked first, one
  Undo, #7570, #7588; `web/js/device-remove-ui.js`), the last one off leaves the project's language and standard silinx.json's again, its top and constraints
  none; an instrument or a device taken off a bench that leaves one FPGA keeps that FPGA's settings, its part's (#9757). A project of format 5 or before is written so when it opens (`core/project-open.js`: the server's, the browser
  edition's store's, the MCP's first tool on it; not one untrusted, nor one a newer Silinx saved), once no other step of
  its opening changed it: a version of it kept first (`before-migrate`), its bench written first (a circuit's top on it, a
  lone device's settings on its part), then its description, the console saying it ("its description in format 6…");
  where its description says otherwise than its bench (a description of several devices whose bench holds one FPGA, a
  lone device's whose device was taken off) the bench's is kept and a WARNING names what was dropped. A write that fails puts
  its bench back as it was, the project left as it was, with an ERROR line. Till then (an untrusted project) a
  description's own fields are read first; any save writes the current format (format 7 since #8302: format 6's, each FPGA
  device's constraints file named after its top, below).

* `role: design` files go to synthesis; `role: sim` files are only used for simulation.
* **A lone device's settings on its bench part** (#7191, the project model #7189; format 3): in a project with one
  device on its bench (a board, or a device's own chip, #7204) its `top`, `constraints`, `preferredLanguage` and
  `vhdlStandard` are that part's device settings (`module`, `constraints`, `lang`, `vhdlStandard`, as every device's
  are on a bench of several), not silinx.json's: the stores read them into the project as before (`core/device-settings.js`
  projectFromBench) and a write puts them back on the part (benchFromProject). A project of format 2 keeps them in its
  silinx.json until its first save, a version of it kept first (`before-migrate`); a description written with no `top`
  (a pull, an import) leaves its part's. A project of no device, a bench of several devices and a processor board keep their language
  and standard in silinx.json (their top and board their bench's, format 6). Its VHDL standard is set on the part too (its Properties, `edit_circuit`'s `set`: `vhdlStandard` '2008').
  **Format 5** (#7892, the bench the truth): its `board`, `device`, `ps` and `psClocks` are its part's too
  (`core/device-settings.js` DEVICE_FIELDS): its board its part's type (a device's own chip: none), its device its board's
  variant's or its chip's (`variant`, the chip's `<part>-<package>`), its speed grade the part's `speed` when it is not
  the device's first, its Zynq PS's program and clocks its `ps` and `psClocks`. Read into the project when silinx.json
  has them not; a write takes `ps` and `psClocks` onto the part, and the board and the device out of silinx.json only
  when the part is them already (another board or device is its part's change first, `core/project-bench.js`
  benchForTarget, which Design Properties and `set_design_properties` make after saving: till then silinx.json's, read
  first). A project of format 4 has them moved as it opens (`core/project-open.js`), its description first, a version of
  it kept as it was (`before-migrate`). The part gone from the bench, its language and standard are silinx.json's again,
  its top and constraints none, its board and device its bench's (format 6, leftSettings).
  A drawing's model keeps its standard beside its language (#6820, `core/preferred-language.js` modelStandard): in
  VHDL-2008 its combinational processes (a state diagram's and an ASM chart's next state and outputs, a Petri net's
  outputs, a register map's read multiplexer) are `process (all)`; a change of standard makes the drawings' HDL again (a
  drawing made before keeps its sensitivity lists until then, #6836).
* **A device's folder** (#7013, roadmap #6906's phase 3): each device's files live in its own folder, named by the
  device's name on the bench (the first one placed on a bench that held none: the name it is given, #11289, else its board's id, `basys2`, or `basys2_2` when the project's root
  holds a `basys2` folder already; a chip's part; the next ones a bench's devices', `fpga`, `fpga2`: see A device is placed
  one way below), with the
  same sub-folders as at a project's root before: `basys2/src/top.vhd`, `basys2/sim/tb_top.vhd`,
  `basys2/constraints/top.ucf`. A project's device folder is read from its constraints' path (else from its list's,
  every file in one of its sub-folders: `core/import-source.js`); Add Source (its New Source and Import Files, #6417), the
  wizards and Verify's counterexample test bench put their new files in it, the interface and the MCP's tools alike. Each
  kind of device takes its own source types, one table (`core/source-types.js`, #5873: an FPGA's HDL, `.sv` / `.vh`,
  drawings, wizards, Silinx HLS's C / C++, and only its own family's constraints file, `constraintsExtOf`, #6096, #6097;
  an Arduino's sketch, C, C++, `.S` and assembly, #6094; a Pico's or an ESP32's Python and its file system's data files,
  #6095, #6112; a PIC24's `.hex`, imported only), the MCP's `new_source` and `import_source` refusing as the interface does, with its
  words; Add Source makes no constraints file, I/O Pin Planning does (the Constraints Wizard removed, #5877; the MCP's
  `pin_planning`). A file renamed to a path outside its device's folder stays in it (#7409, #7733: Rename in the Files
  view and the Design pane, the MCP's `rename_file`; one typed into another device's folder, that device with files or with none yet (#11755), or `lib/` goes as typed), the
  console naming where it went. A new FPGA project is
  made in it (its constraints, its `src/`, `sim/` and `constraints/`, its bench's part named by it); one made from an FPGA
  example too, its files copied into it (#7063: no version kept, the project being new). A lone device's
  project of before, its files at its root, moves into it when it opens (`server/bench-migrate.js`, the browser
  edition's store, the MCP's first tool on it: `core/project-open.js`, `core/device-folder.js` singleDeviceLayout; its
  list, constraints and drawings' links following, its bench's part named by the folder), one version of it as it was
  kept before anything moves (`before-migrate`, #10610), the console saying it once; one that cannot be kept (no room, a
  folder that cannot be written) stops none of an opening's changes: a WARNING line says why, and their lines `its version before not
  kept` (#10853); a move that fails is put back, its ERROR
  line naming what could not be (as when naming the constraints files or writing format 6 fails); a project not trusted is left as it is. That is a project
  of before format 4, or one of any format whose one FPGA's constraints file is at its root, outside its folder (made
  where the device folders were off, before #7925); a root `src/` alone, with the FPGA's files in its folder, stays the
  bench's (#7426); a project of format 4 or later whose FPGA's folder is still empty (a new one, its files not written
  yet) keeps a circuit in its root's `src/` the bench's (no warning, #8391), its other files there (an HDL source, a drawing,
  a test bench, a file written by its path alone, as the MCP's `write_file` writes it) its FPGA's, as before (#8769; `core/bench-devices.js` benchPlaceOf). A drawing made on the bench while that folder is empty (Add Source on the bench, the MCP's `new_source` `node: bench`: a schematic, a state diagram, an ASM chart, a truth table, a Petri net, a register map) gives the FPGA its folder first, with its empty constraints file (its own, `xc3s250e/constraints/top.ucf`, its family's format: `.pcf`, `.lpf`, `.cst`, `.xdc`…), nothing moved, the console saying it: from then on the root's `src/` is the bench's, the drawing with no HDL file, neither when it is made nor when the project opens again (#8219; #8939, the maintainer's decision: `core/bench-devices.js` loneFolderFile, `core/bench-hdl.js` giveLoneFolder); a device's new module goes into its folder (`xc3s250e/src/`) as any. A lone FPGA whose folder has another name than the device's (its constraints file in `main/constraints/`, no file left in `basys2/`: its rename stopped halfway, or the folder renamed outside Silinx) takes its folder's name when the project opens, its part's paths and its drawings' links with it, nothing moved, one version of it kept before, the console saying it (#11712, `core/device-folder.js` folderRenamed); the folder is never moved into another. A move that fails (the disk's refusal) is undone, every file put back as it was, the project left as
  it was with its version kept, and the console says why in an ERROR line; it moves the next time it opens. Its board changed (Design Properties, the MCP's `set_design_properties`), its folder
  follows it (#7410: `basys2/` renamed `nexys2/`, its list, constraints, drawings' links and bench's part with it, one
  Undo, the console saying it: `core/device-folder.js` folderForTarget; a folder only named, nothing in it yet, a board placed on a circuit's, its bench part's label and paths only, nothing moved, #8032); a folder the user renamed keeps its name (Rename Folder and `rename_file` of a lone device's folder rename the device, #11666). The device renamed (its Properties…' name, #7522; the MCP's `edit_circuit` `set` `label`) renames its folder with it (#7529, as any device of a bench, #6683; a processor board's alone too, #9254: `pico/main.py`, `blinker/main.py`): its files, constraints, drawings' links, bench part's paths and its Try it's model (#9826, with its board's change too) follow, a reserved or taken name refused. On a bench of several devices its build, kept under its name in `build/nodes/`,
  follows it too, still up to date (#11296, `core/bench-device-moves.js`): whatever writes the bench, the interface, the MCP, an Undo
  or a version restored, two devices exchanging their names too; one that cannot be moved refuses the change, every build put back, or
  the ones that could not be named with where they are (#10853); a device removed takes its build away, and one placed starts with none.
  A device is told by its part of the bench, never by its name: a device never has the build of another that had its name before. A removed device brought back, by an Undo or
  otherwise, is not built. A build's record says its device's part (#11362, `core/device-identity.js`): after a pull, a switch of branch or a merge, which write the
  bench themselves, a device that took another's name is not built, the reason `its last build is of another device, which had its name`, and Program refuses it; so is a device renamed inside a sub-circuit of the bench, or whose placement is (#11363): its build is not moved, it is made again. The build
  of the name such a device had before stays on the disk, in `build/nodes/<former name>/` (#11632): no view shows it as another device's, and back on the branch where the
  device has that name it has its build again, which removing it would lose. A device is neither renamed nor removed while a process of the project runs, as the project is not; nor when its
  build cannot be moved (a file of it held open) or is behind a link (`build` or `build/nodes`, refused as a build refuses it, below): the
  bench is then as it was, every build in its place, and the message says what to do. A circuit (no device), a multi-device project and a processor board's
  (its folder already) keep their layout. One layout (#7925, the maintainer's decision, replacing #7013's two): a single
  device's files are always in its device's folder, in the local server, the browser edition, the MCP and the tests
  alike (no `SILINX_DEVICE_FOLDERS`, no test page on the root's). The examples are kept at their root in the repository (a
  project made from one copied into its device's folder, #7063); a battery runs on the device's folder: every FPGA
  example built there as its files at the root (copied from outside, not trusted: left as they are), the same warnings,
  its `.bit` byte for byte (`test/device-folder-examples.test.js`), the MCP's tools (`test/mcp-device-folder.test.js`),
  the interface (`test/ui/device-folder*.test.js`).
* **A constraints file per device and top module** (#8302, the maintainer's design of 2026-12-13): an FPGA
  device's pins are in `<its folder>/constraints/<its top><its family's extension>` (`basys2/constraints/top.ucf`,
  `basys2/constraints/counter.ucf`), the device's own even when its top is a Library module, so two boards sharing a
  Library top each keep their own pins (`core/top-constraints.js`). Set as Top Module switches the device's constraints
  file (its bench part's `constraints`) to its new top's: that file as it is when it is there (one named after its top in
  the device's folder, as a bench's device of before had it, `fpga/uart.ucf`, is its top's too), else none yet; the file
  it had stays for when its module is the top again. A top with no file yet (the first time a module is its device's top,
  phase 2): its I/O Pin Planning (the Design pane's `[I/O Pins]`, the device's menu) starts from the board's pins by its
  ports' names, as New Project's (Auto-assign from Board), the console saying it (`I/O Pin Planning:
  basys2/constraints/counter.ucf is new: counter's pins taken from the Digilent Basys2's, written when it is saved.`), the
  file written when it is saved; the MCP's `pin_planning` of such a top alike, `auto` or not, its default file
  `<device's folder>/constraints/<its top><ext>`. A file named after no module of the
  project (a new project's `top.ucf` before any module `top`) is renamed after the first top instead, its pins kept, the
  console saying it (`basys2: its constraints file basys2/constraints/top.ucf renamed basys2/constraints/counter.ucf, its top
  counter's (a constraints file per top module, #8302)`); the interface's Set as Top Module and the MCP's `set_top` alike,
  a lone device's and a device's on a bench of several; when the bench or the settings then cannot be written, the file has
  its old name again, and the error says so, or that it could not be put back (#10942). Unset as Top Module leaves the constraints in the project as they
  are (the maintainer's decision of 2026-12-13). The examples are laid out so too (the maintainer's decision of
  2026-12-13): each FPGA example's constraints file is named after its top in `examples/` itself (`stopwatch-fpga`'s
  `constraints/stopwatch.ucf`, `traffic-fpga`'s `constraints/top.ucf`), a multi-device example's after its device's top in
  its device's folder (`uart-avr`'s `fpga/uart.ucf`), so a project made from one has it as it is. A test design
  (`test-designs/`) has it named after its top as its copy is made (`core/top-constraints.js` topNamedProject), and an
  example's link compares the project with it so named. **Format 7**: a project of before format 7 that opens (trusted, as every
  migration) has each device's file named otherwise renamed after its top, once, one version kept first, the console
  saying it, its description then written in format 7 (`core/project-open.js` constraintsStep: in the opening that finds
  a project of before format 7, after its other steps, the project read again after them; nothing to rename: its
  description alone, nothing said); its top's file there already, both kept, a WARNING saying which. A file renamed by hand afterwards stays as it is (the maintainer's decision of 2026-12-13: a one-time migration, format 7,
  so the interface's Rename is never undone). Remove and Delete Files of a module (the Design pane's Remove, the MCP's
  `remove_from_project` with `files: delete`) deletes its constraints files too, each device's `<module>.<ext>`, into the
  workspace's .trash, the console saying it (the maintainer's decision of 2026-12-13); Remove from Project leaves them.
  Rename of a module (the interface's, the MCP's `rename_module`, `core/rename-module.js`, phase 3) renames its
  constraints files with it, each device's `<folder>/constraints/<module>.<ext>` (`basys2/constraints/a.ucf` →
  `basys2/constraints/alpha.ucf`, in its message's moves), the bench's parts and the project's description that name
  them following, so its pins stay its own. Of two places with a module of one name, Rename renames the one of the row
  it is chosen on (#9242): its file, its drawing, its symbol, its constraints, and what uses it, its own device's
  sources and top; a Library module's, in the Library and in the devices with no module of their own by that name, whose
  list follows. Another device's module of that name, its instances, its top and its files stay as they are. A Library
  module that instantiates a name only the devices have, each its own, is left as it is, with a WARNING. `rename_module`,
  given a name several places have, asks for `node` (a device's id, `bench` or `lib`), naming them. A device changed (Change…, `change_device`) keeps its file's name, its
  extension its new family's (`uart.ucf` → `uart.xdc`), and what changes is said once its bench is written: a change refused (a
  followed project's) says its refusal alone (#11687, `core/device-change-apply.js`); New Project names it `top` before any top, renamed after the
  first (above). The guided labs' texts name a project's file after its top (the stopwatch's
  `constraints/stopwatch.ucf`).
* **A port's bit in the constraints is the design's own index** (#11628): of a top port declared `(0 to 7)`, `(7 downto 4)` or
  `[0:7]`, `led<0>`, `led<4>` name the bits `led(0)`, `led(4)` that the source names, in every constraints format, with the
  Silinx toolchain as with ISE; so do its messages, its reports and the ports of its simulation models. The flat Verilog
  that it synthesizes has every vector `[n-1:0]`: the netlist's ports take the declared ranges after the synthesis.
* **A port on a part of its kind, or on none** (#8356): a top port named after a kind of the boards' parts (`clk`, `led`,
  `sw`, `btn`, `seg`, `dp`, `an`, `rx`, `tx`, `vga_red`…`vga_vsync`) goes to a part of the board of its kind (its
  resources, `core/boards.js`, by their names: `led`, `led_n`, `rgb_n` are LEDs, `btn_east` a button, `rs232_dce_rxd` a serial
  input, `core/board-constraints.js`) or to a connector's pin (a Pmod's, a header's: a module of the user's may be there),
  never to another part's pin; a switch's and a button's ports go on each other's parts (both inputs of the user's). A
  port of no kind (`a`, `start`) goes anywhere, by direction as before. New Project from an example on another board (and
  Auto-assign from Board, Update Constraints) therefore: matches the ports by name, a bus with no resource of its name on
  its group's parts one after another (the Spartan-3E Starter Kit's `btn` on BTN_EAST, BTN_NORTH, BTN_SOUTH, BTN_WEST, each
  pin with its own pull; **a board's own LEDs, buttons or switches first only for a top that declares the level generic of
  their kind** (#8479, #8481, #8542, the maintainer's decision: `LED_LOW` for `led`, `BTN_LOW` for `btn`, `SW_LOW` for
  `sw`, an example's top: its levels then the board's own parts'): in the place of a header's first ones, then the
  header's, every bit of the bus at the board's own parts' level, active low, a header's input pulled up (one polarity per
  bus, the Board Emulator's too): the Tang Nano 9K's `btn` on its S1 and S2, then BTN2 and BTN3 on J6; the Tang Primer
  20K's switches, keys and LED0..LED5, the STEP-MXO2's K1, K2 and LD1, LD2, the MachXO3LF Starter Kit's DIP switch, SW1
  and D9..D2, the CrossLink-NX Evaluation Board's DIP switch SW1, PB0, PB1, GSRN and D3..D16 (#9212, its Raspberry Pi
  header JP5 the header), the Certus-NX Versa's D18..D25 (#9212: PMOD2 the header; its three Pmods all its pins, its `sw` is
  its DIP switch SW10 then PMOD1's lower row and its `btn` its own four buttons, active low for every top), the GateMate Evaluation Board's SW3 and D1..D8, the Tang Nano 20K's LED0..LED5
  (#8770: then two on J5, and its display's anodes on J5 too, on none of its LEDs' pins), the Colorlight i5's D2
  alike; **an input on a header is pulled to off** (#9752), so that a bare board reads as every switch off and no button
  pressed: up when it is active low, down when it is active high, a serial `rx` up (the Gowin boards' and the GateMate's;
  the iCEstick's and the UPduino's switches and buttons are active low, wired to GND: an iCE40's input has a weak pull-up or
  none, no pull-down, the maintainer's decision; the iCEBreaker's switches, a
  PmodSWT's, which drives both levels, have none and float with no module there; a line the board itself holds, as three of
  the Tang Nano 20K's switches', reads what the board gives it);
  **an example's LEDs are the board's own first** (#9792, the maintainer's decision): also the Tang Nano 9K's LED1..LED6 (at
  1.8 V, bank 3's, `led<6..7>` on J6 at 3.3 V), the UPduino's and the OrangeCrab's RGB LEDs, `led<0..2>` (the OrangeCrab's
  header has no room for the others); gates-fpga's too, by `inv_led`, the inverter its drawing gets where those LEDs are
  active low, which counts as its `LED_LOW` (`topGenerics`, `core/board-constraints.js`); a device's board changed gives `led`
  the same LEDs as a new project's (#10451); the Tang Nano 1K's RGB LED, `led<0..2>`, its display's AN0 to AN2 on the header's
  pins that frees (P5_1 to P5_3); the Tang Nano 4K's LED, `led<0>`, its display's point on the pin that frees (P6_1, at 2.5 V), and the Tang Primer
  25K Dock's READY and DONE, `led<0..1>` (not verified on a board), both active high as their headers' are, so first for any
  top (#10299) but one with a port named after them; elsewhere a top without it (a schematic's) keeps the header's pins, active high as the header is, so that
  what it reads and lights is what it means; not a board's own part on a global clock's pin, where nextpnr routes a button
  through the clock network and warns (the Tang Primer 25K Dock's S1: its buttons the Pmod's); a design with a port named after the board's own part too, `dip_n` beside `sw`: that port on the
  board's part and the other on the whole header, never a pin twice), the ports left by direction on the free switches, buttons and LEDs only when they
  are of no kind or a switch's or a button's; **a switch bus on a board's buttons keeps one level** (#10607): on a board with
  no switches, an example's `sw` goes on the buttons its `btn` leaves, every bit at the first one's level, which its top is given
  as `SW_LOW`, and a bit with only buttons of the other level left has no pin (the iCEBreaker + VGA: `sw<0>` on BTN_N, active low,
  with `SW_LOW` true for pong, stopwatch, clock, vga, lock and selftest-fpga; `sw<0>` up on BTN1..BTN3 and never on BTN_N for the
  others); **what an example uses and a board has not is on the header pins nothing else of the board has** (#10932, the
  maintainer's decision: by the maker's own document, the board's own parts first, no pin shared with what the example uses): the
  ULX3S's and the ULX3S + VGA's `sw<4..7>` on J1 (gp8, gn8, gp9, gn9) after its DIP switch's four, the Tang Nano 1K + VGA's on
  P5_3 to P5_6, all pulled down, and a serial port for a USB-UART adapter on the Tang Nano 1K + VGA (P5_7 its `rx`, P5_8 its
  `tx`) and the Tang Nano 4K + VGA (P7_14 and P7_15, at 3.3 V), where the examples that use them run in the Board Emulator and do not build (nextpnr places no
  Gowin port without a pin, and their display has none); the four-digit display (`seg`, `dp`, `an`, active low) on three boards + VGA
  with twelve pins for it (#10933), so that every example has every port there: the Tang Nano 9K + VGA (J7's 76 to 70, then 48, 49, 31 and
  32, and J6's 37 for the point, the memory card's line: the HDMI, the LCD connectors and the card's slot are left empty with it, which
  Board Resources says), the Tang Primer 25K + VGA (J3's 7 to 10 and 15 to 22, not its I2C's 13 and 14; no SDRAM module on J3) and the
  CrossLink-NX Evaluation Board + VGA (PMOD2's 3, 4 and 7 to 10, JP5's 26, 35 to 38 and 40, but not its ID EEPROM's 27 and 28), and
  on the UPduino (J2's 19 to 24 and J3's 6 for `seg`, J3's 9 to 12 for `an`: its last eleven; its point below); a + VGA board
  with fewer pins left has no display, never a part of one (the UPduino + VGA, whose VGA is on ten of its display's pins, and the Tang Nano 20K + VGA, on J6's 1 to 5
  and 8 to 10 and J5's 5 and 6, whose LEDs are the board's six and LD6 and LD7 on J5, #10936); the OrangeCrab + VGA's `led<3..7>` (#10934: the Feather header's 1, 6, 5, SCL
  and SDA, active low, after its RGB LED's three, for any top; no I2C FeatherWing on SCL and SDA with them), so that it has the eight; none tried on a board; a project made before keeps its
  constraints and its bench; **a part may be on pins another part of the board has, only while the design leaves them free**
  (#10932, the maintainer's decision; a board's `spare`, `core/spare-parts.js`): the STEP-MXO2's (with and without
  VGA) `sw<4..7>` on the header's LD0, LD1, BTN0 and BTN1 (N3, P2, B2, A10), free in a top with `LED_LOW` and `BTN_LOW`, whose first LEDs
  and buttons are the board's own; the Tang Nano 1K's on its LD4 to LD7 (P5_5 to P5_8), and its serial port on SW2 and SW3 (P5_11 its
  `rx`, P5_12 its `tx`); the Tang Nano 4K's `sw<4..7>` on its LD4 to LD7 (P6_5 to P6_8, at 1.8 V); the iCEBreaker's `led<5..7>` on SW1 to SW3 (P1B2 to P1B4,
  active high; no `btn<3>`: active high as its others, and an iCE40 has no pull-down for it); the OrangeCrab's (#10934) serial port on the Feather
  header's 0 (`rx`) and 1 (`tx`), its LD0 and LD1 when the design does not take the RGB LED, `btn<2..3>` on the same two, `led<3..7>` on MISO, 0, 1, 5
  and SCL (active low, after the RGB LED), `sw<4..7>` on MISO, 0, 1 and SDA; the OrangeCrab + VGA's `sw<1..3>` on its LD4 to LD6 (6, 5, SCL); the UPduino's display's `dp` on the header's
  LD0 (J2's 11, pin 23), free in a top with `LED_LOW`, as every example's (#10933). An LED on
  MISO, SCL or SDA is an output on a line that a FeatherWing drives, or reads as a bus: none is plugged in with it. The list says the condition; the board's
  own parts come first, and the second part is given after every other port, whole or not at all, never on a pin that the design
  uses, in its constraints already too; a design that uses both is an error that names the pin and the two parts. So isqrt, micro80 and
  selftest-fpga have every port on the STEP-MXO2, isqrt and uart-fpga on the Tang Nano 1K, isqrt-fpga on the Tang Nano 4K, uart-fpga on the iCEBreaker, traffic and isqrt-fpga on the OrangeCrab, gates-fpga on the OrangeCrab + VGA; none tried on a board; **a port the board has no part for is left unconnected**, its bits commented out in
  the file as before, and the console says it (`WARNING: evb/constraints/digital_clock.ccf: the Cologne Chip GateMate FPGA Evaluation Board + VGA
  has no part for seg<0..6>, an<0..3>, dp: left unconnected (I/O Pin Planning puts them on a
  connector's pins)`), but on a board whose description has free header pins of no use of its own (`Headers`: the Mimas V2's,
  the Spartan-3A and Spartan-3E Starter Kits', the Papilio One's three wings, #10935: it has a clock and a serial port alone, and its
  examples' LEDs, switches, buttons and display are all there, on other pins from one example to the next; its I/O taken as at
  3.3 V, which the board's jumpers set; a project made before keeps its files; the Papilio One + VGA, #10936: its VGA connector on wing B's
  B0 to B9, the examples' other parts on the 38 pins left), where it goes on them, an input pulled to off, and its line in the file and
  the build say which pin; a header that `holds` a display (the Spartan-3E Starter Kit's J1, J2 and J4, 12 pins that take a
  wire, #8997) is a display's while the design has one, the upper switches then on its FX2 connector, the MCP's `new_project_from_example` alike (its `warnings` too); the browser edition's Update
  Constraints its own line as before. A constraints file that puts a port on another kind's part (another board's,
  kept when the board changed: an LED on the Nexys3's VGA VSYNC, a digit's anode on the Spartan-3E Starter Kit's RS-232 DTE
  port) is drawn as it is (Show inside wires what the constraints say) and said: by Design Properties when the board
  changes and Update Constraints is declined (the MCP's `set_design_properties` with no `update_constraints`: `WARNING:
  nexys3/constraints/digital_clock.ucf puts 6 port(s) on parts of the Digilent Nexys3 of another kind: clk on B8, its BTN0,
  not a clock; led<2> on P7, its VGA_VSYNC, not an LED; …: its pins are another board's (Update Constraints, or I/O Pin
  Planning)`), by the bench's Check Circuit at the board part (`F1 (Digilent Nexys3): led<2> on P7, its VGA_VSYNC, not an
  LED: its constraints are another board's (…)`, the MCP's `check_drawing` alike) and by Check Constraints at its line
  (the MCP's `check_constraints` alike); the browser edition's New Project regenerates an example's file whose pins are
  on other kinds' parts of the new board, as one whose pins are on none of its parts.
* **An output on an input-only pin** (#10335): a Spartan-3, -3E or -3A package's input-only pins and an Intel device's dedicated
  clock inputs have no output buffer. Check Constraints (the MCP's `check_constraints` alike, and the constraints file as it
  is typed) says an output there as an error at its line (`y is an output and R4 is an input-only pin`), so Implement
  stops before it starts, and an inout as a warning: one the design only reads is an input there. The Silinx toolchain
  refuses an output or a driven inout there on the Spartan-3E before Place & Route, by its port and its pin. I/O Pin Planning
  writes the pin it is given; its Check says it.
* **The kinds of source each device takes** (#7863, the maintainer's): one table, `core/source-types.js` (`DEVICE_SOURCES`,
  the types New Source makes; `DEVICE_IMPORTS`, the files' ends Import Source copies), by kind of device and refined by
  board where one differs (an FPGA's constraints its family's alone; a Zynq's PS's `ps/` its `.c`, `.h`, `.s`, `.S`,
  `.ld`; XADC on the 7-series, the PS on a Zynq):
  * an FPGA: HDL (`.v`, `.sv`, `.vh`, `.vhd`, `.vhdl`), its constraints file, `.mem` / `.hex`, Silinx HLS's C / C++ and
    their headers, the drawings (schematic, state diagram, ASM chart, Petri net, truth table, register map), a guided lab,
    the wizards' IP; never a Digital Electronic Circuit (#8042, the maintainer's): a circuit is the bench's (its own or a
    sub-circuit), the Library's or a Circuit project's, never inside an FPGA's design, so Add Source does not offer it on
    an FPGA, and Implement in… of a bench's circuit into an FPGA is refused;
    an FPGA's C / C++ is Silinx HLS's (its HDL made from it, its Check Syntax HLS's and its HDL's errors) only in the
    design: a C file of the test benches (its role Simulation, `sim/`'s, `tb/`'s, `test/`'s, a `tb_…` file's) or one
    including `svdpi.h` is the simulation's C (SystemVerilog's DPI, a test bench's reference model), never an HLS source
    and no HDL made of it (#8865);
  * a project with no device: the bench's (its drawings with no HDL file, their HDL made in memory where a flow reads
    it, #8219, below);
  * the bench (the root's `src/`, `sim/`): HDL, the drawings (its virtual chips, its sub-circuits), register maps and
    memory files, Silinx HLS's C and C++ (#8132, below);
  * the Library (`lib/`): HDL and the drawings a device shares (schematics, state diagrams, ASM charts, Petri nets, truth
    tables) and the benches' sub-circuits (#7716): no register map nor program;
  * an Arduino (AVR): `.ino`, C, C++ (`.c`, `.cc`, `.cpp`, `.cxx`, their headers), `.S`, `.asm`, `.hex`; a PIC24: `.c`,
    `.h`, `.s`, `.asm`, `.hex`; a dsPIC33: `.c`, `.h`, `.hex` (#11169); all three the drawings their generators make code of (state diagrams, ASM charts, Petri nets,
    truth tables: `core/drawing-code.js`), never a schematic, a circuit nor a register map (hardware);
  * an STM32, an MSP430: `.c`, `.h`, `.s`, `.S`, `.hex`, and the same drawings, their C made (#7842); the drawings a
    microcontroller takes are one list, `CPU_DRAWINGS`, its row switched on when its generator is;
  * an ESP32, a Pico (RP2040, RP2350): MicroPython (`.py`) and its file system's data files (`.toml`, `.txt`, `.csv`),
    the drawings; a Pico (RP2040, #9231) and an ESP32-C3 (#9232) in C too: `.c`, `.h`, `.s`, `.S`, `.hex`; a micro:bit and an Arduino Nano 33 BLE (nRF52): `.py`, `.txt`, `.csv`, no drawing (no code of one made for it).

  Every way a source enters a device goes through one guard, `core/source-guard.js` (a file judged by its kind: a
  drawing's, else its name's end; a file that is no device's source, a note or a symbol, not judged): New Source and its
  wizards, Add Source / Import Source, Move to ▸ and a row dragged in the Design pane (`core/module-moves.js`), Move to
  Library and Make Local Copy (`core/library-moves.js`), a device's Modules listing a Library drawing
  (`core/module-drop.js`), Rename, Rename Folder and Duplicate (a name's end changed, a copy or a folder into another
  device), Add to Project, Import Files (a drawing judged by its kind too, `importFileRefusal`), Implement in… (a
  circuit into an FPGA refused before anything is written), and the MCP's `new_source`, `import_source`, `move_module`,
  `move_to_library`, `make_local_copy`, `rename_file`, `write_file` (a new file), `add_to_project` and `implement_in`. A refusal changes nothing (the
  editors open stay as they were, the one tried still in front, #7885) and says why in the console, the interface's words the MCP's (`new_source` and `write_file` too, a schematic, a circuit, a
  register map or a module on a microcontroller, #8952): `pic/blk.sch.json: a schematic is not a source of a PIC24: it
  takes .c, .h, .s, .asm, .hex, state diagrams, ASM charts, Petri nets and truth tables`. A project opened with a file
  its device does not take (put there by hand, or by a Silinx of before) is said in the console, Open Project's warning
  (the MCP's `project_info` its `WARNING:` lines and `misplaced`), its files left as they are: neither moved nor removed
  (a circuit in an FPGA's folder, of a project made before #8042, its warning saying how: `… (left as it is: move it to
  the bench (its row's Move to ▸ Bench), or remove it from the project)`; its HDL still built with the FPGA's until then);
  a followed project's not said to its follower, who cannot move them (its owner's, #7887).
  A drawing's generated file (its HDL, its C) and `build/` are not judged.
  **A device's own folder** is the device's name. Of a device alone on its bench, Rename Folder and `rename_file` rename the device with it, as its
  Properties' Name does (#11666): its name on the bench, its constraints, its top and its settings; a name no device can have is refused. Of one of several they refuse it (#11645), `d2 is the folder of the device d2: rename the
  device in its Properties (Name), its folder goes with it`, but to that very name (a folder another program renamed, put back). Check Bench has an error for an FPGA
  whose top module is in another device's folder alone: `d2: its top module 'top' is in d1/src/top.v, neither in its folder nor in the Library`;
  Try it and Simulate do not run then, which would run the other device's. It has a warning for one whose top module is in no device's folder
  (its folder renamed outside Silinx to a name of no device), of several (#11655): `d2: its top module 'top' is in two/src/top.v, in no device's
  folder: its build does not find it; put it in d2/`; Try it and Simulate run it.
* **Reserved names** (#7426, #8610): `src`, `sim`, `lib`, `constraints`, `build` and `labs` are the project root's own
  folders (the bench's sources and test benches, the Library, a device's constraints, Silinx's outputs, New Source's guided
  labs), so no device's folder (its part's label) may take one of them, in any case, whether the folder is there yet or
  not: a rename to one (its Properties…' Id, a device's on the bench), a new device so named and the MCP's `edit_circuit`
  are refused with a console message
  (`core/bench-layout.js` reservedNameError); a default name is never one of them (`core/device-folder.js` deviceFolderName). A project of before with a
  device so named has it renamed `<name>_2` as it opens, its folder, files and bench with it, the console warning
  (`core/reserved-names.js`).
* **The two scopes of modules** (#7189, phases #7426–#7431): a module is a device's or the project's.
  - **The project's root** (format 4, #7426): its bench `bench.circ.json`; the bench's own modules in `src/`, their test
    benches in `sim/` (#7427: the project's row's Add Source, the MCP's `new_source` node `bench`; the bench takes
    drawings, HDL modules, sub-circuits and test benches, and Silinx HLS's C and C++, register maps and memory files,
    simulated there (#8132, the maintainer's decision: in every project, a project with no device's too); not constraints,
    IP (a clock manager, a block memory, an XADC, a Zynq's PS program) or a program, a device's, #7484); the **Library** in
    `lib/`, its test benches in `lib/sim/` (#7428); each device's folder (`basys2/`, its part's label). A project of
    format 3 has its bench, `bench/bench.circ.json`, moved to the root as it opens (`core/project-open.js`), and a single
    device's root `src/`, `sim/` and `constraints/` moved into its folder; in format 4 a root `src/` is the bench's. Its verification
    plan, `verification.json` (#8704), is at the root too: the project's, not a device's (docs/SPECIFICATION.md).
  - **A device's modules** are its folder's; **the Library's** are shared by reference, one file for every device and the
    bench that use them. A device's **Modules** (its bench part's `modules`, #7197) are the Library modules it uses. One that an
    FPGA's top module uses, directly or through another, and its Modules do not list is **added to them by its build** (#11288,
    `core/library-used.js`), before its Check Syntax, one line in the console naming it and its file: the same alone on the bench or beside other
    devices, from the interface (Synthesize to Generate Programming File, Implement Bench, Build All) and by the MCP's `run_process`. Only what
    the top's hierarchy uses is added, a VHDL or SystemVerilog package too, never what its own folder has; the bench is written once for all of
    them, and a second build adds nothing. Check Syntax alone adds nothing; a bench that cannot be written: built with them, said not
    added. An
    FPGA's build takes their HDL as it is, but a Library drawing's, made in the device's own language and VHDL standard
    when its file is in another (#7837, `core/library-hdl.js`: a VHDL-93 device, XST's Spartan-3E, builds it in VHDL-93, a
    VHDL-2008 one in VHDL-2008, a Verilog one in Verilog, its `.v` in place of the `.vhd`; in memory, for its build alone,
    `lib/` never written, the console naming the device, the drawing and the language; a drawing with a language of its
    own, Source Properties', kept in it; one with errors: its file built as it is, a warning), a microcontroller's makes a
    drawing's code for its pins (`core/bench-fpga-project.js` listedFiles, `core/listed-code.js`; a microcontroller lists drawn modules alone, a hand-written HDL module dropped
    on it refused and said, #7413); an FPGA's top module is a module of its folder, whether it is alone on the bench or not (#10770, the
    maintainer's decision): one the bench alone has is refused, naming the move into the FPGA, which the Design pane offers
    (*Move to basys2*, then that FPGA's top, whichever other device has a module of its name; refused when that FPGA has one of the name, its top then as it was, #11328); a project saved with such a top opens with it, still built, nothing in it changed: a warning in the console
    offers the move once, *Move to basys2* (Move to ▸'s, one Undo; refused when the folder has a file of that name) or *Not Now*, remembered in that browser,
    never in the project, and then silent; not offered in a project followed or read-only, nor before an untrusted one is
    trusted (`web/js/bench-top-offer.js`); a circuit, which no FPGA takes (#8042), has no move to offer: the refusal and the warning name its
    Convert to Schematic, whose schematic can move into the FPGA; the MCP's `project_info` always says it. Once a second device is on its bench that FPGA is not built, its build saying why. It may also be a Library module it lists (#8228): Set and Unset as Top
    Module on its row under the device are that device's (`core/bench-top.js`, the MCP's `set_top` / `unset_top` with
    `node`), Set listing it when it did not; its row under each device is that device's own (#8298: the row stays
    selected after Set or Unset, never another device's row of the same module), marked as the top (its icon, bold)
    only under the device whose top it is (#8299); a module listed from elsewhere is said as no Library module, and a project of
    before has its listed modules moved into `lib/` as it opens (`core/library-migrate.js`). A module's name is unique in
    its place, a device's folder or the bench (#9242, `core/module-names.js`): two devices, or a device and the bench, may each
    have a `counter`. A Library module's name is every place's: no device's nor the bench's module takes it, and no module
    goes into `lib/` with a name another place has. New Source, the wizards, Rename, Duplicate, Import Source (the other
    files copied, #7732; into `lib/`, a name another Library file declares too, but over the same file), Move to ▸, Move to Library, the copies they leave and their MCP tools refuse a name that is taken,
    naming the place that has it ("already exists in basys2"); a circuit's ICs' modules (#4216) are taken everywhere. A
    project that has such a clash already opens and builds as it did: only a new name is refused. A module removed takes with it its own
    place's uses and constraints file, not another's of its name; an Undo of a delete puts the file back though its name was
    taken since. A row of the Design pane is its place's module, whatever other places have one of its name (#11301; an FPGA alone on the bench too, its folder's, the bench's and the Library's): what is opened from it, its
    menu, its buttons, its processes and the main menu's and the toolbar's commands for it act on that module's files, a Library module's row on the
    Library's; a device whose top module is in no file of its folder nor in the Library, another device having one of its name, has a missing module's row and a
    Check Syntax that fails, saying where the other is (#11684; the MCP's `check_syntax` too); each device shows its own modules under it, once, and the rows marked as a module's instances are that module's, the selected row's, by its name, a badge or a tag clicked alike (#11331). An RTL schematic of
    one of several of a name has its device in its tab's name, as a simulation and its Coverage Report have (a tab each, #11308: simulated again, it replaces its own alone; a device renamed, they follow it, and taken off the bench, they are closed), and a simulation saves its waves beside its own test bench, as Verify its
    counterexample's test bench in its device's folder. A chip on the bench has its module's name alone, so a device's module another place has too
    is refused when its row is dropped on the bench, with the reason. A chip added by its name (the Circuit editor's Parts panel, a paste,
    `edit_circuit`) is the bench's own module of that name, else the Library's, else the one device's that has it; of a name that
    several devices have, and neither the bench nor the Library, it is refused with the same reason (#11308). Its pins and its run are that
    module's, and what it instantiates is of its place. A chip already on the bench stays as it is. The menu bar's and the search box's Set / Unset as Top Module,
    I/O Pin Planning and Design Summary are, with several devices on the bench, the selected row's device's (its own row, or a module's
    under it); I/O Pin Planning and Design Summary with no device selected, or one that is not an FPGA, are refused with the reason
    (#11302). The stimuli drawn on a module in SSim are its place's own (#11308, `core/stimuli-place.js`): silinx.json's
    `stimuli` keeps them as `<place>/<module>` (`aa/gate`, `bench/gate`, `lib/gate`) when the bench holds several devices or
    another place has a module of its name, else by the module's name. A project of before keeps them by the name alone and is read
    as it is: every module of that name reads them until its own are drawn, which leave the others' as they were. Rename,
    Move to ▸, Duplicate, a device's rename and a drawing's signal's take the module's own with it; a device's folder deleted
    takes its modules' away. The MCP's `rename_module`,
    `move_module`, `move_to_library`, `copy_module`, `convert_module`, `read_symbol`, `edit_symbol`, `save_wave_config`, `load_wave_config`, `verify`, `mutation` and `module_spec`, given a
    name several places have, ask whose (`node`), naming them. Two devices whose files declare one name
    (each its own `top`) each use their own (#10308, `core/device-sources.js`): what a device's run (Try it,
    Simulate Bench, Simulate Device, on both engines), its Check Syntax, Check Bench, I/O Pin Planning and Set as Top
    Module read is its folder's module, then the Library's, then the rest of the project's (of several there, the last read); its build reads its folder
    and the Library's modules it lists alone, in the same order. Only the module (entity with its architectures, package) whose
    name is taken gives way: the others of its file stay, so that no flow is given two of one name. A module run by its name (a test bench simulated, a regression's check, Verify,
    a mutation check, the Test Bench Wizard, the RTL schematic, Try it of a file) is run with the modules of the device whose
    folder has it, and one of the bench's own with the bench's modules, then the Library's, then the devices' (#10562). Two devices' drawings may make a module of one name too: each has its own HDL file, and a schematic's
    symbols are its own device's modules. An FPGA alone on its bench follows the same rule (#10562): its folder's module is
    built, run, checked and planned, never the bench's of its name; a module only the bench has is read as before. An exercise's bench is graded the same way. It is legal, and nothing is said of it:
    no "redefined" warning, no marked row. The MCP's `set_top`, `simulate` and `check_syntax` of a name two devices have ask
    which (`node`). A test bench made by the Test Bench Wizard or by New Source is of
    the module of the device whose folder it goes to, its expected values that module's; of a name two devices have and going to
    neither's folder, it is refused, naming them (#11287).
  - **The device a tool works for** (#11286, #11292, `core/bench-devices.js` `pathProject`): a project of several devices has no
    device of its own, and none is assumed. The Clocking, Block Memory and XADC wizards, New Source (its files' header),
    Silinx HLS (its clock, its delays, its limits), a schematic's palette and the editor's Device Primitives (#11312) take the device whose
    folder the file goes to, or is in. A Library module's is that of the FPGAs that list it (all of them when none does) while they are one
    board and one device; else the wizards and HLS's report, HDL and co-simulation refuse, naming the FPGAs. The bench's own C is
    scheduled for no device (20 ns, no limits). A file of the bench, or of such a Library module, or of a project with no device, has no device in its header, and no device primitives are offered in it. The MCP's wizards given no `location` take the bench's one FPGA, and ask of several.
    One device alone: the project's own.
  - **A device by its name, in the MCP's tools** (#11290, `server/mcp-node.js`): a tool of a device takes its name as `node`, the same whether it is
    alone on the bench or beside others: `run_process`, `get_report`, `timing_paths`, `bitstream_info`, `toolchain_info`, `check_syntax`,
    `simulate`, `set_top`, `unset_top`, `pin_planning`, `constraints_wizard`, `capture_settings`, `capture`. The one of an FPGA alone says no more than none given: its results, its reports and its
    build (`build/`) are the project's. A name that no device of the bench has is refused, naming those there are ("node: no device 'zz' on the bench
    (aa, bb)"). `bitstream_info` of several and none named asks whose. The Process Properties are the project's, for every FPGA of its bench: `set_process_properties` takes one that a
    device of the bench has (a 7-series' `xc7_seeds`, a Spartan-6's `s6_map`), of `node` alone when it is given. `run_process build` is the build of
    several devices: of an FPGA alone it is refused, naming `run_process bitstream`. A long result is cut in its middle: its end, which says what was built and what failed, is always there.
  - **Add Source** asks neither place nor language (#7592, #7615, the maintainer's): one panel, *New or Imported Source*
    (its title and its step, the same on its New Source and Import Files tabs, #8036), the source type list with the
    File name under it, apart from it, a wizard's steps on its left (#7794); its place the `[Add Source]` row's, else the selected
    row's, else the default (`web/js/design-bench.js` newSourcePlace), its language the place's (its device's, else the
    project's Preferred Language and VHDL standard; a bench's or the Library's drawing none of its own, #7483). The MCP's
    `new_source` keeps its optional `location` and `language` (`language` a device's source's alone: refused for the bench's
    and the Library's).
  - **Moves** (#7430, `core/library-moves.js`): Move to Library (a module, its drawing, HDL file, symbol and `tb_` test
    benches into `lib/`, its device listing it; a module that instantiates other modules of its place, through every
    level, asks first, #8229: **Move All to Library** (they go too, its device listing each), **Only This Module**, or
    Cancel; the MCP's `submodules` true or false, refused without, its sub-modules named; every way into the Library asks
    the same, #8236: Move to ▸'s Library instead and Make Library Module too, the target device then listing the
    sub-modules that went as well) and Make Local Copy (a device's
    own copy of a Library module, `<module>_<device>`, in its folder (an FPGA's `src/` when none of its sources is at its
    folder's top; a device with no folder yet gets one, #8230), its instances renamed, its listing dropped, the device's
    top its copy when it was the module (#8230: before, the device kept the Library's); the Library's other users
    unchanged; on the bench's use, `<module>_bench` in the root's `src/`, the bench's chips of it retargeted, the Library
    keeping its module, #7736), each one command with one Undo; the MCP's `move_to_library` and `make_local_copy` (node
    `bench`). One that fails halfway (a full disk, a file that cannot be written) is taken back (#9367,
    `core/take-back.js`): the project is as it was, the error says so ("Nothing was changed: what was done before the error
    was taken back.") or names the files that could not be put back, and the command can be tried again; so with Move to ▸,
    a module given to another place, Rename Module, Implement in…, Convert to Schematic and a device's change (Change…,
    `change_device`), its folder renamed back, its rename and its removal (its folder moved back from the trash), Rename
    Folder…, and the MCP's `set_design_properties` and `edit_circuit` (#9369); a device renamed on the bench has its
    folder's old name again until the bench can be saved. **Remove of a used Library module** (#8231, the maintainer's): its uses named, asked first **Make Local
    Copies** (Make Local Copy at each place that uses it: each device listing it or whose top it is, the bench for its
    chips) or **Remove** (its uses on the bench removed with it, its instances in modules then shown missing), or Cancel;
    then the question of its files (kept or deleted); the MCP's `remove_from_project` and `delete_file` `in_use` (`copy`,
    `remove`), refused without when it has uses, its uses named. **Eject** (#7193, `core/eject.js`): a drawn
    module's generated code made a source of its own beside the drawing's, its module `<module>_copy` (`_copy2`… when
    taken), its sync line gone and a first line saying where it came from; a microcontroller's drawing's C, C++ or
    MicroPython as `<module>_copy.c` / `.cpp` / `.py`, its `_init`, `_tick` and `_State` renamed (#7725); the drawing
    and its code stay as they are; the MCP's `eject`. **Move to ▸** (#7603, `core/module-moves.js`, `core/module-places.js`): a
    module moved to another device, the bench (the root's `src/`) or the Library, both ways, from its row's menu; a
    module its place still uses (instantiated there, its top, listed by another device) is asked about first: a copy
    left there (`<module>_<target>`), or the Library instead (its sub-modules then asked about, as Move to Library's, #8236:
    the MCP's `submodules`); a microcontroller takes a drawing alone. One command, one Undo; the MCP's `move_module`. **A module's row dragged** (`web/js/design-modules.js` dropped) onto: **the bench's
    row**, its virtual chip placed on the bench at once, no menu, its files where they were (#7801, the maintainer's:
    moving it to the bench is Move to ▸'s; `core/module-drop.js`); **the Library's row**, Move to Library; **a device's
    row**, moved there when it is another place's, a Library module dropped on a device of a bench of several asked in a menu (Move
    to the device, or List in Its Modules), its own place's listed (a lone device's said). **Dragged with Option**
    (macOS) **or Ctrl** (Windows, Linux) onto a device's or the bench's row (#8047, the maintainer's; the copy's `+`
    cursor; `core/module-moves.js` copyModule, the MCP's `copy_module`): asked, **Duplicate** (a copy of its own there,
    `<module>_<place>`, as Move to ▸'s copy left), **Make Library Module** (into `lib/`, its device listing it, and the
    place given it by reference: a device listing it in its Modules, the bench a virtual chip of it; a module with
    sub-modules of its place asked about them as Move to Library, #8236, the device listing those that went too; the MCP's
    `submodules`) or Cancel (nothing done); a Library module is not asked about, the place only given it by reference; on its own place's row, a plain
    drop's. One command, one Undo. **A microcontroller's
    drawing** (#7803: a state diagram, an ASM chart, a Petri net, a truth table of an AVR, a PIC24, a Pico…, a module
    with no HDL) is moved as an FPGA's module, by a drag (on the bench's row moved to the bench, no chip of it being
    possible), Move to ▸, Move to Library and `move_module`: its code (the C, C++ or MicroPython made from it in its
    node) is not moved with it but removed, and its own made where it goes, an FPGA's, the bench's or the Library's HDL
    or another microcontroller's code, said in the console (`core/moved-code.js`).
    **A Library drawing a microcontroller lists** has, on its row under that device, its own drawings' badges and menu
    (#11279): its drawing's badge, then the device's language (`[FSM] [C]`; it opens the drawing, the code being made in
    the build, no file of the project), never `[Schematic]` nor an HDL's; Move to ▸, Make Local Copy, and Remove for
    that device alone; no Set as Top Module (a microcontroller's top is its program) nor the gates' commands (Check for
    a Chip, View RTL Schematic, Verify, Eject). The same drawing under an FPGA, and on the Library's row, has a module's.
  - **The Design pane** (#7429) shows one tree: the project's row, which is the bench's (#7642: its `[Circuit]` badge,
    whatever the bench holds, a processor board alone on it too, the Explorer 16/32's examples', #8555; a double-click opening `bench.circ.json`, a bench of several devices' Implement / Check / Try it in its menu, #8051),
    each device's row (its top's tree, then its modules no top instantiates, greyed; its top's row an `[I/O Pins]` tag,
    #8302: I/O Pin Planning for that device and module, a lone FPGA's and an FPGA's on a bench of several, a processor's
    none, a module that is not a top none; I/O Pin Planning is the Design page's from every way in, #8085: the Implementation
    tab's tree, the pins asked for before Try it, the toolbar's alike; docs/UI-GUIDELINES.md. The constraints files are no rows
    of it, #8069's gone: one per device and top module, the Files view lists them (the Implementation tab no more, #8444: a list above its processes
    before, #8388; the tab holds the project's tree and its processes alone); the MCP's
    `project_info` gives the top's row in `instances` its `pins`, the device's constraints file, said
    `[I/O Pins: <file>]`); its menu Open (the bench, a device's alone on it too, an FPGA's, #11304, a microcontroller's, #11682), Try it, Add Source…,
    Properties… with Change… beside it, Delete, then its processes, each group separated, #7606. **An FPGA's menu is one
    list, alone on its bench or beside other devices** (#11304): Open; Try it and Try it Properties… (none when its toolchain makes
    no model; beside other devices the bench's, the devices its Try it runs and each FPGA's model); Add Source…, Properties…, Change…,
    Delete; Check Syntax (its top module and the whole hierarchy: Check Design on a lone FPGA's row before) and View RTL Schematic,
    its top module's, disabled with none. One item differs: **Design Properties…**, before those two, is a lone FPGA's, because
    it sets the project's Toolchain, which is that FPGA's only while it is the one device (below); beside others
    its board is Change…'s and its language Properties…'. The Project menu has it too. The same row of the Implementation tab has no Check Syntax
    in its menu, a row there. A device's row double-clicked, or its
    Properties…, the bench's Circuit editor opened on its part, selected and in view, its Properties panel shown,
    unfolded, #7569, #7568: `web/js/device-menu.js` deviceProperties), the bench's own rows (its chips, then its
    modules in `src/` no chip uses, each its name alone, #7575; a Circuit project's on the project's row alike), and the
    Library's row last, shown only when the Library has
    modules (#7516: its modules' uses, ×N); a Library module's rows tagged Library. **A circuit's chips** are instances
    (#8223, the maintainer's), the bench's on its row and a circuit module's under its row (its drawing's parts, not its
    HDL's part modules, none of the tree's, #4216), in the natural order of their instances (`core/circuit-rows.js`): an
    IC (the 74 and 4000 series, the library's other ICs) `U1 : SN74LS04`, its part's label (else its id) and its chip's
    name, a leaf with no badge nor tag, its tip what the chip is, double-clicked or its menu's Open opening its circuit in
    the Circuit editor, the part selected, in view, its Properties shown (`web/js/design-ics.js`); a virtual chip
    `U5 : helper`, its module's row (on the bench tagged Virtual; a Circuit project's top's the top's row), with its module's badges and its module's own instances under it to any depth, as a top's are (#6874: on any project's bench, with a device or none, `U1 : inc2` and under it `u0 : inc`, `u1 : inc`); the MCP's `project_info` lists them in `instances`
    (`{ kind: 'ic', instance, chip, type }`; a Circuit project's too, its modules no chip uses `{ kind: 'module' }`). In the Circuit editor a virtual chip
    double-clicked opens its module (its drawing, else its HDL file) and selects its row (#7621, `web/js/module-open.js`).
    A module's menu has **Duplicate…** (#5862: a module's, a drawing's or a file's copy, `name_copy`, `name_copy2`… or
    as typed, its module renamed inside, its HDL and symbol following, a test bench's copy still instantiating its unit
    under test; the original's role, never the top, one Undo; the MCP's `rename_file` `copy`), then one **Remove**
    (#5897, #7625: Remove from Project, its files kept, or Remove and Delete Files, into `.trash`; on a Library module's
    use, that place's alone; the MCP's `remove_from_project` `place`, `files`, `paths`; a bench module's (`src/`) chips go
    with it as a Library module's uses do, named first, #7942). A module the project refers to whose source is gone (a
    chip of the bench, a device's top, a device's listing of a Library module: its row `name (missing)`) keeps one
    **Remove** and Add Source… (#7940): its Remove, the menu's or the Delete key's, asked nothing, takes the reference
    away at its row's place (the chip deleted, the listing dropped, the top unset), deletes no file, the console saying
    `<module> removed from the project: its source is missing, no file to delete.` (the MCP's `remove_from_project`
    `module`, `place`); an instance of it in another module's HDL has none (that module's code). An
    instance of a primitive of the device's family (#4188, #11069: `BUFG`, `SB_PLL40_CORE`, `rPLL`) is no missing module: a leaf, `name (primitive)`,
    named as its maker writes it, the names those of Silinx's simulation models (`core/unisim-names.js`, `core/family-primitives.js`); another
    non-Xilinx family's, or one with no model, is `(missing)`. A module renamed renames
    its chips and its devices' tops and listings on the bench with it (#7941). Several rows selected (Ctrl/Cmd
    and Shift-click, Esc clearing them, #5720), its commands act on each. A drawing's signal renamed in its
    Properties is renamed everywhere: its conditions, the module's instances in the schematics and HDL sources, its
    symbol and its devices' constraints, one Undo (#7644, `core/rename-signal-project.js`; the MCP's `rename_signal`);
    several places with a module of its name, only what uses the renamed drawing's follows, as with a module's rename (#11530).
    Every source is its module from the start, an empty one included (#7839): a new drawing of a device (a schematic, a
    state diagram or an ASM chart with no states yet, a truth table, a Petri net, a register map) makes its file in its
    device's target language as New Source or the MCP's `new_source` creates it, its row's language badge shown at once:
    an FPGA's HDL (VHDL-93, VHDL-2008, Verilog or SystemVerilog; an empty state machine its entity or module of its ports,
    its outputs at their defaults), a microcontroller's C (an Arduino's, a PIC24's, a dsPIC33's, #11169, an STM32's, an MSP430's, #7842) or
    MicroPython (an ESP32's, a Pico's); a C or C++ function of Silinx HLS its HDL.
    The generator of the circuits' HDL loads when a project first needs one (#9987, `core/circuit-hdl-lazy.js`): never for a
    bench of a board alone; as the bench gets its first circuit part, or a circuit comes in otherwise (an Undo, a merge, a
    file changed outside), before its HDL is made. A circuit whose HDL cannot be made because the generator, or for its
    Verilog the VHDL to Verilog translator (#10009, `core/translate-lazy.js`), could not be loaded (no network, or a page left
    open while a new version was published) is not one with errors: its project opens, a warning says the cause, and its
    HDL file, its link to it and the project's top modules stay as they are; the load is tried again the next time.
    **The bench has no target language** (#8219, the maintainer's decisions of 2026-12-12; `core/bench-hdl.js`): a drawing
    of the bench (a module of its `src/`: a Circuit project's every drawing, a circuit included) has no HDL file, none
    made nor kept, by New Source, the wizards, `write_file`, a drawing's save or a project's opening; its row shows its
    drawing's badges and no language badge. It runs by its own engine (Try it, Check Circuit: a state diagram's, an ASM
    chart's, a truth table's, a Petri net's, a circuit's, a register map's; a schematic's Try it elaboration in memory, `core/sch-chip.js`),
    and its HDL is made in memory where a flow reads it (Check Syntax, a chip of a circuit, its parts in KiCad,
    `core/drawn-sources.js`), in the language its drawing names. **A register map of the bench** stays the bench's (#8645,
    the maintainer's decision of 2026-12-16): no HDL file, its HDL made in memory for Check Syntax and a simulation that
    uses it, as any drawing's of the bench; its Try it its own engine (#8654, `core/regmap-try.js`: its bus transactions
    stepped, docs/SPECIFICATION.md). Rename, Duplicate and Remove take the drawing alone (the
    MCP's `rename_module`, `rename_file` `copy`, `remove_from_project`); the Command Palette lists it. A command that changes
    only a drawing's link to its HDL file (`generatedFile`) writes the drawing with the indentation its editor saves it with
    (a schematic's 1 space, any other's 2; a register map's last newline, #10852), so git shows that line alone (#10704,
    `core/drawing-kinds.js`). A drawing's file is one by its
    name's ending (`.sch.json`, `.fsm.json`…) in any case, for the page as for the commands and the MCP: `X.FSM.JSON` has its
    row, its HDL file and its editor (#10707). A hand-written HDL
    file of the bench stays HDL, with its file's badge, and may have its HDL test bench. **A bench's drawing has no HDL test
    bench**: its simulation is Try it's; the Test Bench Wizard and New Source's Test Bench refuse a drawing's module of
    the bench, saying why (`<module> is a module of the
    bench, which has no HDL test bench: it is simulated by Try it (#8219).`, the MCP's `test_bench_wizard` and
    `new_source` the same). **A circuit's Convert to Schematic** (#3901,
    `core/circuit-to-sch-apply.js`; the menu of its row, or of the project's row for the bench of a project with no device; the MCP's `convert_drawing`)
    makes a module of its own beside it, `<circuit>_sch`, a drawing of the bench with its ICs' modules' HDL files in `src/`
    (a Library circuit's in `lib/`), the circuit kept and not linked ([its rules](user/en/circuits-reference.md#convert-to-schematic)). A project of before opened (`core/bench-hdl-migrate.js`, the last step of
    `core/project-open.js`, once no step before it changed the project; its version kept first): each bench drawing's HDL
    file Silinx made is removed, its drawing unlinked (`generatedFile`), `Project "<name>": <file> removed: <drawing> is a
    module of the bench, which has no HDL (#8219).`; one changed outside Silinx or with no silinx-sync line removed too,
    with a `WARNING: …` saying its text is in the project's version before (when no version can be kept, nothing is removed,
    a `WARNING: …` saying so, until an opening that keeps one, #10853); an HDL test bench of the bench that instantiates
    one of those drawings' modules left out of the project, its file kept and the simulation top unset when it is that
    test bench, with a `WARNING: …`; a drawing made from its HDL file (its base the HDL) and a hand-written module, with
    its test bench, left as they are. A drawing of the bench moved into a device or the Library (Move to ▸, a row
    dragged, Move to Library, the MCP's `move_module`), or a copy of it given to a device (`copy_module`), gets its file
    there, said (an FPGA's HDL, a microcontroller's code: `Move to Library: <module> (src/<d> → lib/<d>); lib/<m>.vhd
    generated from lib/<d>.`); its row's menu on the bench is a module's (Check Syntax, View RTL Schematic, Verify, the
    moves), its drawing's commands in it. A drawing moved to the bench from a device or the Library (Move to ▸ Bench, the
    MCP's `move_module`; #8219 phase 4, `core/bench-hdl.js` dropBenchHdl) leaves its HDL file behind, removed with its
    link: `Move to the bench: <module> (<dev>/<d> → src/<d>); <dev>/<m>.vhd removed: the bench has no HDL.`; one changed
    outside Silinx or with no silinx-sync line kept first in a version (reason `before-bench`), a `WARNING: <file> was
    changed outside Silinx or has no silinx-sync line: removed, the bench having no HDL (#8219); its text is kept in
    version <n> ("<file> changed outside Silinx").`; its test benches (`tb_<module>`) left where they are and out of the
    project, the simulation top unset when it is one of theirs, a `WARNING: <file> left out of the project: a bench has
    no HDL test bench, its simulation is Try it's (#8219); its file is kept.`; its symbol moved with the drawing. A copy
    of a device's drawing given to the bench (Duplicate, `copy_module`) has no HDL file either, nothing said (its
    original keeps its own). A device's module dropped on the bench's row is still a chip of it, not moved (#7801). A
    drawing of the bench its engine cannot run (#8219 phase 5) is refused, not run by HDL: Check Circuit and Check Bench
    say its reason (`docs/user/en/circuits-reference.md`), its chip's pins driving nothing; a device's or the Library's
    drawing is still run by its HDL file. The MCP's `simulate` of a project whose bench holds no device and that has no
    simulation top runs its bench by Try it for `time_ns` (its inputs as they are), as the interface's Simulate runs it
    (#8129): `The bench has no HDL test bench: its circuit run by Try it for <n> ns, its inputs as they are (#8219).`;
    what only an HDL test bench takes (signals, model, pause, forces…) refused.
* **The positions of `std_logic`, `std_ulogic` and `bit`** (#11438, `packages/silinx-hdl/src/elab-position.js`): `'pos`, `'val`, `'succ`, `'pred`, `'leftof`, `'rightof` and the type's bounds are those of its values,
  U X 0 1 Z W L H - from 0 to 8 (IEEE 1164), and 0 and 1 for `bit`; past the type's ends, an error that stops the simulation. A U is an X here, of position 1. The synthesis has the values 0 and 1 alone.
* **numeric_std's `/`, `mod` and `rem` of a vector and an integer** (#11206, `packages/silinx-hdl/src/elab-division.js`)
  are the package's when the integer does not fit the vector: computed at the wider of the two widths, the result then
  of the vector's (a signed one keeps its sign bit, as `resize`), so `e(1 downto 0) mod 5` is `e(1 downto 0)`, not 0.
  The simulator, the synthesis, the C model and Convert to Verilog agree with GHDL's `ieee.numeric_std`, whose table is
  the test's (`test/fixtures/numeric-std-division.txt`); its odd ends are kept: a vector divided by an integer that does
  not fit it is 0 (in 4 bits, -8 / 8 too), and -16 / -1 is -8. An integer that is no constant is as wide as its subtype,
  or as the vector `to_integer` reads: a `natural` with no range makes a divider of 31 bits. Divided by 0, x.
  A signed slice whose length is known only at run time (`g(h downto 0) mod 5`, #11214) is computed with the length it has then: whether the integer fits it, and
  the resize of the result, are that length's (`test/fixtures/numeric-std-slice-division.txt`).
* **Verilog's `%t`** (#11111) writes a time as the standard says (IEEE 1800-2017, 20.4.3): until `$timeformat`, in the smallest precision of the design's `` `timescale ``s (with `1ns/1ps`, 25 ns
  is `25000`; in a design with none, in ns), with no unit, in 20 characters (`%0t`: with no blanks); after `$timeformat(units, decimals, suffix, width)`, as it says: `$timeformat(-9, 0, " ns", 0)`
  for ns. `%0d` of `$time` is in the module's own unit.
* **A Verilog net that nothing drives reads `z`** in the simulation, whatever makes it: a declaration, an implicit net, an input port left out of the instance or connected to nothing
  (`.a()`), a top module's too (#10896, #11112). An input that is a variable (`input var logic`) reads `x`, a 2-state one 0.
* **A VHDL signal takes one value a delta** (#11131; IEEE 1076-1993, 8.4.1): a process's later assignment replaces its earlier ones of the same elements at the same time or later (a slice, its own bits alone), and an inertial
  delay those in its reject window; the values of several processes are resolved together. A signal that keeps its value has no event: no `'event`, no `rising_edge`, no process woken.
* **A VHDL `bit` or `bit_vector` with no initial value starts at `'0'` in the simulation** (#10775; IEEE 1076-1993, 4.3.1), its type's first value, as an integer or an enumeration does at its own: a signal, a variable, a port, a
  record's field and an array's element. A `std_logic` starts at `'U'`, shown as `'X'`. The synthesis gives its register a power-up value where XST does: the one that is written (`:= '0'`), and, on the Spartan-3E and the Spartan-3A, 0 for an
  internal signal's, an array of `bit`'s or a process variable's (one that is an array of `bit` too) with none written, a latch however it is written (#11567); an output port's has none, an inner unit's too, nor a record's field's, an array of `bit_vector`'s or one of two dimensions', nor has any on the other families. There, and for those, the simulation and the circuit differ in one case: a register with a preset
  or a set and no value written starts at `'0'` in the simulation and can start at 1 in the circuit (on the Spartan-6 and the 7-series it does), until its preset or its first clock edge.
  A register of an integer, a boolean or an enumeration with no value written has its type's first value (2 for `integer range 2 to 7`) in the circuit too, on every family and on an output port as well, so the circuit starts as the
  simulation does. XST differs: it gives that value to an internal signal's on the Spartan-3E and the Spartan-3A alone, and none to an output port's nor to any on the Spartan-6. There, one whose asynchronous reset gives another
  value than the first takes two flip-flops, a latch and a LUT for each such bit, and Yosys warns of it (`Emulating mismatched async reset and init`), as with such a value written.
* **A VHDL signal connected to an output port starts at the port's value** (#11113), its default or, with none, `'U'` (an integer's or an enumeration's first value), whatever the signal's own initial
  value: the port drives it from time 0 (IEEE 1076-1993, 12.6.4). The synthesis takes the same start, so a register's initial value is given where the register is.
* **On the Spartan-3E, the 7-series and the Zynq-7000, a flip-flop or a latch with no `INIT` written powers up at its library's default** (#11726, #11740), as with ISE on the Spartan-3E: 1 with a preset or a set (`FDP`, `FDS`, `FDPE`, `FDSE`, `LDP`…), 0 with a clear or a reset, or with neither. It holds for an instance and for a register
  that the synthesis makes, in the slices and in the I/O blocks, in the bitstream and in the simulation models; an `INIT` written, 0 or 1, is kept. On the 7-series and the Zynq-7000 it holds for flip-flops alone:
  a design with a latch is refused there (#9964).
* **On the Spartan-6, a flip-flop's or a latch's set or reset and its start are one setting of the device**, so an instance with the opposite `INIT` written (`FDP` with 0, `FDR` with 1) is made of more than one cell, as ISE makes `FDP` and `FDS` with 0
  and as a register of the source is (#11738). With neither (`FD`, `FDE`, `LD`, `LDE`): one flip-flop or latch that starts at `INIT`. With a synchronous set or reset: a flip-flop that starts at `INIT`, the set or the reset in its data's logic. With an asynchronous one: two flip-flops (or latches) and a latch that says which is read, with a
  warning that names the instance.
* **Each Verilog module's time unit is that of the `` `timescale `` in force where it is declared** (#11116; IEEE 1364-2005, 19.8), an `` `include ``d file's too; a module before a file's first one is in ns.
* **A Verilog gate takes a `z` on an input as an `x`** (#11117; IEEE 1364-2005, 7.2): only a disabled tri-state gate gives `z`.
* **A Verilog value in a condition and widened** (#11141, #11136): a `real` is true unless it is 0.0, an infinity and 0.3 too; a signed value whose top bit is `z` is extended with `z` (IEEE 1800-2017, 11.8.4).
* **What follows a Verilog `#0`** (#11135) runs once every active event of its time is done, a `fork`'s branches too, and before the nonblocking assignments (IEEE 1800-2017, 4.4.2).
* **A Verilog gate or `assign` with two or three delays** (#11153), `#(rise, fall, turn-off)`, takes the one of its change: to 1, to 0, to `z`; the smallest to `x`, and to `z` with two (IEEE 1800-2017, 28.16). A vector takes the fall when it is all 0, the turn-off when it is all `z`, else the rise (10.3.3).
* **Verilog's `@*`** waits for every signal its statement reads, but the variable of a loop that the loop itself assigns (#11170), as Icarus Verilog and
  Verilator do, in a function that the statement calls too (#11183): two blocks whose loops share one `integer i` do not wake each other. Read outside its loop, it is waited for.
* **The type of a signal in a Verilog parameter** (#11252): `$bits`, `$size`, `$left`, `$right`, `$low`, `$high`, `$increment` and `$dimensions` of a port or a signal declared before it, of a part of one, a member, an element or an expression
  of them, are constants in the value of a parameter or a localparam, and in a `typedef`. The signal's value there is an error ("'r' is not declared"), as is one declared after it.
* **A VHDL string literal** (#11311; IEEE 1076-1993, 7.3.1), a bit string's too, is a value of any array of `std_logic`, `bit`, `character` or of an enumeration of characters that the design declares: `m <= "0110"` is the
  aggregate of its characters, left to right. One of another length than its array, or with a character that is no value of its elements, is an error.
* **A VHDL block statement** (#11325; IEEE 1076-1993, 9.1, 10.1 and 10.3): what it declares is its own. It hides the architecture's name of the same spelling in the block, no other block sees it, and outside it it is not declared. In the
  hierarchy, the waveforms and the netlist its signals and instances are the block's, `b1.s`, as a generate's. Translated to Verilog, its names are the module's, and one that is another's too has the block's label before it, `b1_s`.
  Converted to a schematic, it is one HDL block with its declarations, as a generate is.
  A name kept before with no label (a wave configuration's, the Board Emulator's Watch and oscilloscope, the logic analyzer's probes) is the block's signal when it is the only one with that name; when two blocks have it, the name is
  missing, as any that the design has not.
  With the Silinx toolchain a constraints file names a block's signal or a generate's with no label, `s`, as ISE does, or by its path, `b1.s`; and a block's instance `b1.u`, as ISE does, or `u` (#11603).
  A block whose such name may be a record's field or a port's in the same text is refused, with its line.
* **A VHDL conversion between arrays** (#11320; IEEE 1076-1993, 7.3.5): to an array type the design declares, from another array of the same elements or, of bits, from a vector, and `std_logic_vector(m)`, `unsigned(m)`… of
  such an array. The elements correspond left to right; a type with no bounds takes the operand's. Elements of another type, or another length than the type's, are an error; `bit` and `std_logic` count as one type here, a `'Z'` kept (#11332).
* **A VHDL conversion of a record** (#11852; IEEE 1076-1993, 7.3.5), `rec(x)`, is of a record of that type, or of a subtype of it, and gives it as it is; of another
  record type, though its fields are the same, it is an error.
* **VHDL's `<`, `<=`, `>` and `>=` of two arrays the design declares** (#11321; IEEE 1076-1993, 7.2.2): the first elements that differ, from the left, in the order of their type, a shorter array first; of elements that are not of one
  discrete type, an error. The synthesis refuses a whole array compared, with its message.
* **A process that waits for a part of a signal** (#11318; IEEE 1076-1993, 8.1; IEEE 1800-2017, 9.4.2), a record's field, an array's element, a memory's word, a bit, a slice, in its sensitivity list, a `wait on`, a `wait until`, an `@( )`, a concurrent assertion or a concurrent procedure call, runs
  when that part changes, not when another part of the signal does. At an index that is not constant, it waits for the whole signal. `rising_edge`, `falling_edge`,
  `'event`, `'stable`, `'last_value` and `'last_event` take such a part too, and speak of its own events (#11310); a clock or a reset kept in a record or in an array is synthesized as any other.
  A sensitivity list with a part of a signal, in a process that reads another part of it, has the warning of a missing signal, which names the whole signal (#11319). At an index that changes, it is given only when every value
  that the index can have is known (a loop's constant bounds, its subtype or its width) and one of them reads a part that is not listed.
* **What a task, a void function or a procedure reads** (#11913) by its name, or is given in its call, the process that calls it reads: Check Syntax does not say of such an input or signal that it is never used, and of a bus
  it names the bits alone that neither the process nor what it calls reads. What nothing calls reads nothing. So two drivers of a signal that only a
  procedure reads are an error.
* **SystemVerilog's `always_comb` and `always_latch`** (#11908; IEEE 1800-2017, 9.2.2.2.1) run first at time 0, after every `initial` and `always` has started, and then when a signal
  changes that they read, or that a function they call reads, by those that it calls too; not one that only a task reads. A signal that the block gives with `<=` and reads wakes it too, so
  that the simulation does as the circuit. An `always @*`, or an `always_comb` that calls a task, whose signals only the task or the function it calls reads waits for nothing:
  Check Syntax warns of it, naming them. In VHDL such a function is an `impure function`, and its signals are in the process's sensitivity list.
* **A Verilog `disable`** (#11134) of a named block, a `fork` or a task ends every run of it, whichever process it is in and whatever it waits for, with the threads forked in it; its process goes on after it (IEEE 1800-2017, 9.6.2). The threads that its `join_any` and `join_none` left running end too, the block over or not, with
  those they started (#11168), and `disable fork` ends those a thread that has ended left. In SystemVerilog a label on an `if`, a `case` or a loop, `M: for (…)`, is a name for it. A name that is not found is an error (#11218).
* **A width in a Verilog format** (#11208; IEEE 1800-2017, 21.2.1), in every task that takes one: `%-10s` and `%-4d` put the value at the left of its width, blanks after it; `%10s` has its blanks before it, of a string,
  a literal and a vector alike; `%06d` and `%08.2f` fill with zeros, after the sign (`-00007`). `%-4h`, `%-4b` and `%-4o` keep the value's leading zeros, as `%h` does; `%-04h` does not.
* **SystemVerilog's `$bits`** (#11209; IEEE 1800-2017, 5.9, 20.6.2) of a string literal is 8 for each character (8 for `""`), that of a string 8 for each character it holds then, that of an array all its dimensions'.
* **SystemVerilog's `%p`** (#11118), and a queue, an array or a structure printed with no format, write an assignment pattern (IEEE 1800-2017, 21.2.1): `'{5, 8}`, a structure's with its members' names
  (`'{x:3, s:"ab"}`), an array's elements from its left index, numbers in decimal, strings quoted, an enumeration's values inside it by their names.
* **Unknown bits in `numeric_std`'s `unsigned` or `signed`** (`'U'`, `'X'`, `'Z'`, `'W'`, `'-'`; #11109) are in the simulation as `numeric_std` says (IEEE 1076-2008, 16.8): with one in
  either operand `=`, `<`, `<=`, `>` and `>=` are false and `/=` is true, and `to_integer` gives 0. `std_logic_vector`'s own `=` and `/=` compare value by value (`'X' = 'X'` is true). A
  comparison is always true or false, never unknown. `numeric_std`'s warnings ("metavalue detected") are not given.
  With `std_logic_arith`'s `unsigned` and `signed`, and a `std_logic_vector` where `std_logic_unsigned` or `std_logic_signed` is used, two operands with an unknown bit are equal and in no order, and one is not equal to a known
  operand; of these two, an unsigned's `<=` and `>=` are true only when they are for every value the unknown one could have, and a signed's order only when it says that a negative known one is the lesser. `conv_integer` takes an
  unknown bit as a 0. The package is the one the design unit uses.
* **A VHDL process that assigns a signal is a driver of it from the start** (IEEE 1076-2008, 14.7.2; #11148), reached or not, with the signal's initial value (`'U'`, shown as `'X'`, with none), on the bits the assignment may reach: those it names when
  its place is a constant (a `generate`'s index is one), every bit when it is not (a signal's, a variable's or a loop's index). So does a process that gives the signal to a procedure's `out` or `inout` signal parameter, whatever the procedure
  does. A procedure declared in the process that nothing calls makes it no driver of what it assigns (GHDL differs: a driver, #11179). A second driver that never assigns so leaves the signal unknown, no longer hidden by the other's value.
* **A record's and an array's elements are resolved one by one** (#11176), at any depth, each `std_logic` or vector among the processes and ports that drive it: a bus may be kept in a record, and an `inout` port may be connected to a field or an
  element, a whole one too. From the start a process drives what the part of the target's name that is constant holds: `m(k)` is all of `m`, `r.v(k)` all of `r.v`. An element of another type (an integer) has no resolution: the last value given.
  A shared variable has no drivers (#11513; IEEE 1076-1993, 4.3.1): whichever processes write it, whole, an element, a field or a slice, it keeps the last value written.
* **A VHDL port connected to a part of a signal is that part** (#11145): what processes and ports give one signal in one delta is one change, with no event when the resolved value is the same, and an input port has its value before any process runs (#11175).
* **The bits of a VHDL port that nothing drives inside its entity add nothing to what they are connected to** (#11179), an `out`, `inout` or `buffer` port's, connected whole, to a part, bit by bit or by a slice of the port, through any number of levels:
  beside another driver the signal has that driver's value (a component still to be written does not hide it). Where nothing else drives them either, they have the port's default, `'X'` with none, whatever the signal's own initial value. A primitive
  that Silinx runs itself drives its outputs. This is the project's rule: the standard seems to ask for the port's value, `'U'`, in every case, and GHDL gives the other driver's for a whole port and a part, `'U'` bit by bit and by a slice of the port.
  A process inside the entity drives from the port's default, one outside from the signal's initial value (IEEE 1076-1993, 12.6.1); in the synthesis a register powers up with the same value.
* **`shl` and `shr`** of `std_logic_arith`, `std_logic_unsigned` and `std_logic_signed` (#11149) are in the simulation, the synthesis and the Verilog translation: the count is unsigned in all three, `shl` brings in 0, `shr` brings in 0
  or, for a `signed` and in `std_logic_signed`, the leftmost bit. The value's bits are moved as they are, an unknown one too; an unknown bit in the count makes the result all `'X'`. With none of the three packages they are not declared.
* **A VHDL aggregate gives each element once** (#11696; IEEE 1076-1993, 7.3.2): an index that two of its choices give, ranges that overlap too, is an
  error of the elaboration (`aggregate has two elements for index 3`), as in ISE, for a vector, an array and a string, and so is a record's field given
  twice. With no type of its own, beside `&` or given to a parameter with no range, one with named choices is a vector of their length, its bounds
  theirs, the least on the left (#11617); an empty range's, `(3 downto 4 => '1')`, are 4 and 3.
* **A VHDL-2008 aggregate of slices** (#11965; IEEE 1076-2008, 9.3.3): what an aggregate gives may be an array of its own type and not of its elements',
  `(v, h)`, `('1', v, "01")`, for a vector, an array and a string: it takes as many places as it has elements, its left one first whatever the two directions,
  by its place or for a range of as many indexes, `(7 downto 4 => v, others => '0')`. One of another length than its range, more or fewer elements than the
  array's, and one given to a single index or to `others`, are errors. Where the elements are arrays themselves (an array of vectors), a value of
  the elements' type is an element. VHDL-93 has none of it: the type check refuses it there.
  Given to a parameter with no bounds, it has the direction of its slice's range: `(0 => a, 2 downto 1 => s)` is `2 downto 0` (#12029).
* **Which overloaded VHDL function is called** where an argument says no type by itself (#12023), a string literal, an aggregate or an array's slice: the one that the other
  arguments' types say, the literal of any vector type, the slice of its array's type. A literal of more than one enumeration is of any of them there: the
  function is the one that gives the type wanted of the call (#12047), `q <= nxt(idle)`, and so is it for an aggregate whose choices are such literals and for an
  `&` of vectors, which may be an array of them (#12067); an aggregate's choices are of its array's index type. A condition wants a boolean, `if ready(idle) then`,
  a count, an index and a bound an integer, `to_unsigned(code(idle), 4)`, and the two sides of a comparison the one type that both may be of. Where nothing says which, an error says to write `type'(literal)`.
  An aggregate whose choices are an enumeration's names, `(run => "011", others => a)`, is of an array indexed by it, one whose choices are numbers of an array indexed by numbers (#12050), and the function is the one that takes it.
  A value of a subtype, an enumeration's, an array's or a record's, is of the type that it is a subtype of: `f(z)` is the function for the enumeration, or for another subtype of it (#12084).
  An array indexed by an enumeration takes that type's literals wherever another type with the same ones is declared, before it or after it (#12053).
* **VHDL's weak values** (#11178): `'H'`, `'L'`, `'W'` and `'-'` stay what they are where bits are joined, copied or moved: `&`, an aggregate, `others`, a slice,
  `resize`, a shift, a port, a record's field. In Verilog a concatenation of a net that a pull drives is a strong value.
* **A VHDL-2008 array or record whose elements have no bounds** (#11966; IEEE 1076-2008, 5.3.2 and 5.3.3), `type m is array (natural range <>) of std_logic_vector`,
  has them where it is used, a level at a time: `m(0 to 1)(3 downto 0)`, `m(open)(3 downto 0)`, a record's field `r(d(1 downto 0))`, at any depth, in a signal,
  a variable, a subtype, a port. A constant, a parameter, a port, a generic and a function's result take from their value what their type leaves out. An object that has
  nothing to take them from is an error that names the form to write (`the elements of 'm' have no length here: give it, as in m(0 to 1)(7 downto 0)`), and so are
  bounds given twice, bounds of a field that the record has not, and a whole array or record given to one whose elements have another length.
* **An aggregate in a VHDL port map** (#12026) is of the port's type, by its places as by its names: `port map (("01", "10"), a)` for an array's port, `((b, v), r)` for a record's.
* **A VHDL `&` for an array of vectors** (#12027): two vectors are its two elements where an array of vectors is expected, a string literal among them too, `q <= "10" & v;`.
* **A VHDL `&` whose operands are arrays, each an element of the result** (#12028) takes each one's elements from left to right, whatever its direction and the result's.
* **A weak value compared** (#11184): in the simulation `'H'` is not `'1'` and `'L'` is not `'0'` to `=`, `/=`, `<`, a `case` and `clk'event and clk = '1'`, of a `std_logic` and of a `std_logic_vector`, as IEEE 1076 and GHDL have it.
  `to_X01`, `to_bit`, `rising_edge`, `falling_edge`, `numeric_std`'s comparisons and those of `std_logic_arith`, `std_logic_unsigned` and `std_logic_signed` read the level. The first time that a weak value makes a line's comparison
  go another way than its level would, a warning at that line says so and names `to_X01`; none where the value written there is the weak one (`s = 'H'`). The synthesis, and a constant worked out before the simulation, take the level.
  A buffer's model (`IBUF`, `IOBUF`, `BUFG`…) gives a strong value. In a design of both languages a VHDL `'H'` stays weak through a Verilog net and the ports it is connected to, not through an assignment, and a Verilog `tri1` is a `'1'` to VHDL. The compiled engine has 0 and 1 alone:
  a design that gives or compares with a weak value is the event-driven engine's (`core/compiled-weak.js`).
* **The conversions of these packages** (`conv_unsigned`, `conv_signed`, `conv_std_logic_vector`, `ext`, `sxt`; #11150) give all `'X'` when the value has an unknown bit, one cut off too, and `'L'` and `'H'` as `'0'` and `'1'`. Their `abs` gives a
  value whose leftmost bit is a 0 as it is, and all `'X'` when that bit is unknown. The packages' warnings of an unknown operand are not given.
* **A netlist's primitive on a net of several drivers** (#11193) drives its own value whatever the net shows, and a flip-flop its INIT from the start: the net is unknown where
  two drivers disagree, as with two `assign`s.
* **A Verilog assignment is strong** (#11202; IEEE 1800-2017, 10.3.4): `assign m = n;`, an `always` block's and a gate's give `m` a strong `0` or `1`, also where `n` is only pulled (a `PULLUP`, a `PULLDOWN`, a VHDL
  `'H'`), so another driver that disagrees makes it `x`. A connection of ports is no assignment: the pull stays weak. A VHDL assignment gives the weak value as it is.
* **Verilog's `pullup` and `pulldown`** (#11221; IEEE 1364-2005, 7.8): a weak `1` or `0` that is always on the net, with a name or with none, several in one statement, on a wire or on a bit of a vector, or on each bit of one with an
  array of as many (`pullup p [3:0] (b);`). Any strong driver overrides it; beside a pull the other way, a `tri0`'s or a `tri1`'s too, it is `x`. With `(strong1)` it is a strong driver; `(weak1)` is taken as `(pull1)`, and with `(supply1)` it wins over a strong driver of its net
  (two that disagree, `x`). On a variable (a `reg`, a `logic`) it is an error. It is the
  simulation's: the synthesis refuses it with its line (a pin's pull is the constraints file's, or the device's primitive), and so does the translation to VHDL.
* **A `specify` block** (#11221): its path delays are not simulated, and the simulation says so, once for a module; one of 0 and the timing checks are passed over with no message.
* **A tri-state buffer of a netlist** (`OBUFT`, `IOBUF`, `X_TRI`, and the other families') drives its pin strongly too, whatever drives its input (#11199); a `z` on its input is an `x` on the pin.
* **A vector compared with an integer that does not fit it**, by `std_logic_arith`, `std_logic_unsigned` or `std_logic_signed`, is compared as ISE's XST builds it, in the simulation and in the synthesis: beside a signed of w bits the
  integer is cut to w bits, and beside an unsigned to w + 1 (`u = 32` is `u = 0` for 4 bits). They are compared as signed with a signed, and with an unsigned when the integer's subtype has a negative value (a constant: when it is
  one), so an integer with no range is; otherwise as unsigned. A loop's or a generate's index, and what is made of it and of constants, counts as a constant in each turn, of that turn's value, with no warning. An unsigned with an unknown bit is always compared with an integer as signed (`x <= 15` is false, `x > -1` true), as GHDL does. A constant that the vector cannot hold has a warning, once a line, with the value it is taken as; an integer whose range does not fit has none. GHDL differs from this
  only in the orders of an unsigned with a positive integer whose cut value has its top bit set (`u < 16` is true here and in the hardware, false in GHDL). `numeric_std` compares by value.
  A vector whose length is known only at run time (a slice with bounds that are signals) is compared by value.
* **A non-ANSI port's type** (#11139) is the one declared for its name, before its direction (`byte x; output x;`) or after it (IEEE 1800-2017, 23.2.2).
* **A SystemVerilog enumeration declared with no `typedef`** (#11316; IEEE 1800-2017, 6.19) may have any integral base type, `enum logic [1:0] {A, B} s, n;`, in a module, a generate block and a block.
* **A Verilog localparam by its hierarchical name** (#11317; IEEE 1800-2017, 23.6), `u1.H`, `u1.g[1].H`, is read as a parameter (`u1.W`) and a signal (`u1.q`) of the instance are.
* **A Verilog `defparam`** names an instance by its hierarchical name (IEEE 1800-2017, 23.10.1), one of an array of instances (`defparam b[1].P = 5;`, a constant expression as its index) and one in the generate block it is
  written in too (#11138). One that names no instance is a warning, and is ignored.
  It may name an instance anywhere in the design, by its path from the top module (`defparam top.v.P = 5;`) or upwards (IEEE 1800-2017, 23.8), and a parameter of its own module (`defparam A = 3;`), which wins over the instance's
  `#(…)`; the `defparam` of a module nearer the top wins over both (#11210, `packages/silinx-hdl/src/elab-defparam.js`: the design is elaborated again with these values, until none changes). In a generate block it reaches
  that block's instances only: another one is a warning. A value that depends on itself is an error.
* **A Verilog net's value in its declaration** (`wire y = a & b;`) is a continuous assignment (IEEE 1800-2017, 10.3.1), a non-ANSI output's too (`output y; wire y = a & b;`, #11161).
  A delay in the declaration (`wire #5 w = a;`, #11154) is that assignment's, for each net of the declaration (10.3.3), one, two or three as an `assign`'s; a delay with no value (`wire #5 w;`) is an error that says where to give it.
* **A Verilog string literal** (#11143) has the escapes of IEEE 1800-2017's table 5-1 (`\n`, `\t`, `\v`, `\f`, `\a`, `\\`, `\"`, `\101` octal, `\x42` hexadecimal; a line that ends in `\` goes on in the next). Under a conversion other
  than `%s` or `%p` it is a vector of 8 bits a character (5.9): `$display("%0d", "A")` writes 65. Under a format that is not read (`%-10s`) it keeps its text.
* **A character of a SystemVerilog string** is written with `s[i] = c`, `s[0]` its first one (#11140; IEEE 1800-2017, 6.16), as `s.putc(i, c)`: out of range, or with a 0, `s` stays as it was. With `<=`, with a
  delay, in a concatenation or as a task's output it is an error that says so.
* **`$sscanf`** (#11142; IEEE 1800-2017, 21.3.4) reads `%d`, `%b`, `%o`, `%h` / `%x`, `%s`, `%c` and the reals `%f`, `%e`, `%g` (into an integer: the nearest), with a width (`%2d`) or read with no variable (`%*d`);
  an `x` or `z` digit is all its bits', the first one's to the left too. Another conversion in its format is a warning: it stops there.
* **The sign of a VHDL vector** (#9952, `packages/silinx-hdl/src/elab-sign.js`) is numeric_std's, the same in the
  simulation, the synthesis and View C Model: a string literal beside a `signed` is a `signed` (`c(3 downto 0) = "1000"`
  compares with -8, `c + "111"` takes 1 away), as is a concatenation of literals and bits alone; a slice of a `signed`,
  whatever its bounds, and a concatenation with a `signed` among its parts are `signed`.
  What `numeric_std` makes of literals alone is of the type wanted (#12049): `resize("110", 5)`, `shift_right("110", 1)`, `"110" / 2` and `"110" * "110"`
  are a `signed`'s where a `signed` is assigned, is the other operand, or is the parameter, and an `unsigned`'s elsewhere; `abs` and `-` are always a `signed`'s, of bits joined
  too, `- (e & f)`, and the function called with them is one of a `signed` (#12113).
  In VHDL-2008's logical operators between a vector and a single bit, `'1' and b` is one bit, whatever the result's length (#12048).
  With `std_logic_signed`, the same holds of a `std_logic_vector`, whatever it is made of: `(a & b) < 0`, `(not a) < 0`, `g(a) < 0`
  (#9955), a slice whose length is known at run time only among them (`c(k downto 0)`, #9963).
  A literal, bits joined and a logic operator of them alone, which name no type, are read as signed by its operators too, as GHDL has them
  (#11670): `abs "1010"` is 6, `"1010" * "0010"` is -12, `"1010" < 1` is true, `shr("1010", "01")` is `"1101"` and `conv_integer("1010")`
  is -6. The result of its `-v` and `abs v` has v's bounds.
  A function's result has the sign of the type it declares, whatever its arguments' (#10516).
  Without it, `std_logic_vector`s of different lengths are never equal, a slice's whose length is known at run time only
  (`c(k downto 0) = "111"`) too (#9956).
  A slice's length is known at run time only when it changes with a signal, a variable or a loop's variable of its bounds
  (`c(h downto l)`, #10716; `v(i downto 0)`, each turn's own, #10633); `c(4 * i + 3 downto 4 * i)`'s does not.
  A slice whose length is known at run time only, assigned (`x(k downto 0) <= c(k downto 0)`), writes its own bits alone, the
  others kept, and nothing when it is null; the synthesis refuses one among the targets of an aggregate (#10628). A slice of
  an ascending vector (`z(k to k + 3)`) is at its own bits whatever its bounds (#10632). An assignment with a slice of a
  run-time length does not warn of a width mismatch.
  An aggregate's element, of an array of vectors or of a record, of another length than the one declared has the warning that the value assigned alone has, `width mismatch: …` (#12016);
  a literal or a constant has none yet, in either (#11947).
  A slice, read or written, whose run-time bounds are not all in the range of its vector or array stops the simulation with an error, as an index outside it
  (`slice 5 downto 0 out of range 3 downto 0`, #11432); a null one does not, whatever its bounds.
  An index or a slice's bound that is a constant (`z(0)`, z (1 to 4)), or made of a loop's variable (`for i in 3 downto 0 loop y(i) <= z(i);`), outside
  its vector or array where it is reached, is an error of the elaboration, `index 0 out of range for 'z'`, so of Check Syntax and of the synthesis, and
  the design is not simulated, as in ISE (#11614, the maintainer's decision of 2026-12-29): in a process, an assignment, a port map, a constant's or a
  signal's value and the subprograms that they call. What the loops' variables, the generics, the constants and the signals' subtypes decide is
  followed (`if i > 0`, `next when i = 0`, a `case` of i). One that is a constant and is not reached (`if W > 4 then … z(W + 3)` with W = 4, or in a
  function that only such a branch calls), or that a variable or a parameter decides, is a warning; one of a loop is then not said. In Verilog a
  constant one is a warning, and reads x, as the language has it.
  A slice or an index of such a slice (`g(h downto l)(5 downto 3)`, #11434), read or written, keeps the indexes of its prefix, as one of constant bounds does; it is in the bounds of the slice it is of,
  and a parameter's slice in the parameter's own (#11435), or the simulation stops with that error.
  **What is made of a slice whose length is known at run time only** (#9963) has the length VHDL gives it: `not`, `-`,
  `abs`, a shift, a cast and a bitwise operator the slice's, a concatenation its parts' together, a sum its longer
  operand's, a product both operands', a quotient the dividend's, a remainder the divisor's; a comparison, `resize` and
  `to_integer` read it so. A rotation of one is refused, with its line. A function that takes a slice of its parameters'
  bounds (`return v(n downto 0)`) reads and writes it so, and its result has the length of what it returns (#10547); the
  result of one that writes a signal or an outer variable is compared by its value.
  A function or procedure given a value of a run-time length knows it (#10694): its parameter's `'length`, its bounds, its
  `'range`, its indexes and what is made of it are the slice's. In the synthesis a loop over them goes over every index the
  parameter can have, its body where the slice has it; a body that needs the length as a constant (a variable of
  `v'range`, an alias), or that calls itself with a part of what it was given, is made once for each length the slice can
  have, up to 128 bits.
  A function that calls itself (#10695) may return vectors of different lengths: it is made once for each value of its integer
  arguments, so each turn has the lengths of its own, when these have 128 values at most (a constant, a `range`, a loop's
  variable, a few bits converted). With others the simulator still runs it, with a warning, at the call's line, if the lengths of
  its results differ, as they may then be wrong; the synthesis takes it only if the number of turns is constant, and otherwise
  names the function and its line. A turn ends the calls where it returns whatever the signals are: from
  an `if` with its `else`, a `case` or a loop, inside others or not; its own `if` or `case` of constants (`n = 0`, `n = 0 and
  e = '1'`, `case n is`) takes the branches they leave (#11083).
* **Statements that leave others** (#10732, #10742): a `return` leaves its function or procedure from inside its loops too, an
  `exit` its loop, a `next` its turn, or the loop its label names, with `when` on its condition alone; nothing after them is
  done, nor in the loop's later turns, in the synthesis as in the simulation: a priority encoder gives its first match.
  SystemVerilog's `return` (a task's too), `break` and `continue` the same. The synthesis refuses `while`, `repeat` and
  `forever` loops and Verilog's `disable`, with their line.
  An `out` parameter that a path through its procedure does not assign has its type's first value after the call, as VHDL has
  it, not the variable's value before it; the synthesis warns of it, at the call's line.
* **A Verilog `for` whose body changes its own variable** (#11780) does in the circuit what it does in the simulation, through a
  task too, where each change is known at the synthesis: by constants, the loops' variables and what the loop computes of
  them. One that the circuit's inputs decide, by its value or a condition, is an error of the synthesis at its line, and so
  are one by a function, one by a variable given its value before the loop and a loop of more than 10000 turns; a change's error
  names the variable. The simulation and Check Syntax take them all. It is so on every family: XST does the same for the Spartan-6, but
  for the Spartan-3E it ignores such a change without a word, a fault that Silinx does not follow.
* **A variable that keeps its value** (#10745): in a combinational process, one that some path leaves unassigned is a latch, and
  what reads it after its assignments has the latch's output, in the synthesis as in the simulation, in VHDL and in Verilog
  (`=`). Yosys warns of each latch by its name. Read before its assignments, it is the latch's output too, where the
  simulation has the value of the process's run before.
  A value that a latch and another output both read is the same for both: Yosys took a constant of it for the latch's set or reset
  and away from the other output (#11855), so what a latch is given is written to Yosys behind a double inversion, `~(~(v))`,
  which its passes take away. A block with no latch is written as it is. What a variable is given is written so too, where it
  carries the latch's value and gives it back (`o = {1'b0, z}; if (c) o = {1'b0, v}; z = o[0];`); a constant given to that variable
  itself can still be lost for another output that reads the variable.
  A variable given to a procedure or a task as `inout` keeps what the procedure's paths leave as it was, and so what a static Verilog
  task's `output` gets no value on (#11819), and so does what a task or a procedure, or one it calls, assigns by its name (#11841); an `inout` that the procedure only reads takes the kept value (#11912); a VHDL procedure's `out` is a value of its own, copied back, and keeps nothing.
* **A VHDL subprogram declared first** (#12068): a function or a procedure declared, and given its body later in the same declarative part (an
  architecture's, an entity's, a process's, a subprogram's, a block's, a generate's), is one subprogram, as in a package: overloads by
  their parameters' names and types, two that call each other, a default written in the declaration alone. One never given its body
  there is an error at its line.
* **`bit`, `std_logic` and `character` as a range** (#12070): of a loop, a generate or an array's index, whole, with `range` or by a subtype, they
  have their type's values in its order: two, nine (`'U'`, `'X'`, `'0'`, `'1'`, `'Z'`, `'W'`, `'L'`, `'H'`, `'-'`) and 256. A loop's parameter is the value
  itself, `'U'` read as `'X'`. The synthesis refuses a loop whose parameter, other than as an index, is a value past `'0'` and `'1'`.
* **`std_logic_1164`'s subtypes `X01`, `X01Z`, `UX01` and `UX01Z`** (#12090) are types as `std_logic` is, of a signal, a port, a parameter or a result; a design's own type or object
  of the name is the design's. `'left`, `'right`, `'low` and `'high` of a subtype of `std_logic`, `std_ulogic` or `bit` are its own range's.
* **A VHDL `case` complete by its type** (#11890): one with no `others` that chooses every value of its expression (of an
  enumeration, an integer's range, a `boolean`, a `bit_vector`) gives what each choice gives on every path, so it makes no
  latch, whatever the expression. The codes that are no value of the type (the fourth of three states) take its last choice.
  Check Syntax asks no `others` of it. One that misses values is an error (#11789, `case-choices`): where that is silenced, a
  `std_logic_vector`'s 0s and 1s are all its values for the synthesis.
  A range of `std_logic` or `bit` as a choice, `'U' to 'X'`, is the values of the type from one to the other, in its order (#12055). A choice
  with an `'X'`, a `'Z'` or a `'-'` is no value of a circuit's, and one of `'L'` or `'H'` is the circuit's 0 or 1 where `'0'` or `'1'` is not chosen.
* **The sign of a Verilog operator's result** is IEEE 1364-2005's (5.5), at one bit too: `~`, `&`, `|` and `^` of `signed`
  operands are signed, and a wider expression extends them with their sign (#9962).
* **An HDL source translated to the other language** (`core/translate.js`, #2693: the Design pane's read-only view of a
  source, a part's logic) computes what the source computes, by each language's own rules, or is refused with its reason
  and line. **VHDL to Verilog** (#9688, `core/translate-verilog-width.js`): each expression has the width and the sign
  VHDL gives it (numeric_std: a sum its longest operand's, an integer beside a vector the vector's, a product both
  operands'), where Verilog would take its context's; a cut (`low_8(a + 1) == 0`, below; `$signed({1'b0, i})`; a generic's width, a
  concatenation or a mask) is written where the value would change, none elsewhere (`y = a + 1`); a signed operation resized to
  more bits is computed at its own width first (`low_9_signed($signed(c + d))`: at the wider one it would keep its carry, #11197); a signed value resized to a
  generic's width, or from one to a number, keeps its sign and its low bits as `resize` does, for every value of the generic, made wider or narrower: `resize(c, N + 1)` is `c`, and where it may be made narrower, `resize(g, N)` of 4 bits, the text
  puts the sign back (`g < 0 ? g | 1000… : g & 0111…`); an unsigned of a generic's width read as signed has its left bit as its sign; what it cannot say so is refused with its line (#11217); `mod` has the divisor's
  sign. A `/` or a `mod` of a signed vector of a generic's width and an integer is written so that it is the package's (#11206) for every value of the generic, whether the integer fits or not (#11223). The integer that multiplies a vector is cut to the vector's width where it may not fit it, as the package cuts it (`c * 300` of a `signed(7 downto 0)` is `c * 44`, #11313). An `integer` generic that gives a vector its width is taken as a positive one. **An array of vectors assigned or
  compared whole** (#10476, `core/translate-ver-arrays.js`), a slice of it, an `&` of arrays or an aggregate, is written one element
  at a time, as Verilog has it (a variable's copy over itself in the order that keeps its values); refused where a slice's bounds are
  not constant, or where the elements of a variable change places. A process's constants and its arrays keep their values (#10480). **The operator and the function are
  the ones VHDL chooses** (#9992, #9759: the type pass's, `core/translate-vhdl-types.js`): with `std_logic_signed` a
  `std_logic_vector` is a signed number in its operators and `conv_integer`; with `std_logic_arith` an `unsigned` beside a
  `signed` is a signed one bit longer, a `std_logic` 0 or 1, and `conv_unsigned`, `conv_signed`, `conv_std_logic_vector`,
  `ext` and `sxt` extend by their argument's sign (`ext` with zeros, `sxt` with the left bit); functions of one name are
  written `f`, `f_2`…. Refused: a call that may be of two functions, an operator the design declares, and, in a source of
  `std_logic_signed` or `std_logic_arith`, an arithmetic or a relational operation whose types are not known.
  A vector compared with an integer that does not fit it, by one of the three packages, is compared in the Verilog as in the simulation and in the synthesis (#11274, above): the integer cut to the vector's width, in its text
  (`i < 19` of 3 bits is `i < 3`) or, when it is no constant or the width is a generic's, by an expression.
  A function with an array (a memory) as a parameter or as its result is refused: Verilog's functions have none (#9993).
* **SystemVerilog** (#8034, the maintainer's decisions D1, D2, D5; phase 2): a fourth Preferred Language and a fifth
  choice of a source's (`core/preferred-language.js` `LANGUAGES`: `vhdl-93`, `vhdl-2008`, `verilog`, `systemverilog`),
  stored as Verilog with its standard, as VHDL's is: silinx.json's `preferredLanguage: 'verilog'` and `verilogStandard:
  'sv'` (none, Verilog-2001), a device's part `lang: 'verilog'` and `verilogStandard: 'sv'` (`edit_circuit`'s
  `set`, `change_device`, Settings ▸ Device Languages' FPGA one, a device's Properties). A source in it is a `.sv` file
  (New Source's modules and test benches, every wizard's module: `hdlExtOf`), Verilog chosen in a SystemVerilog project a
  `.v` file; its badge `[SystemVerilog]`, as a SystemVerilog FPGA's row's (a `.sv` file's, whatever the project's). **A
  drawing generates SystemVerilog** (D3, phase 4), every kind (schematic, ASM chart, state diagram, Boolean algebra,
  Petri net, circuit, register map): a drawing in a SystemVerilog project, following it or SystemVerilog its own (Source
  Properties, its Properties, New Source, the wizards, the MCP's `new_source` and `set_source_properties`: the five
  choices) has its model's `verilogStandard: 'sv'` (as a VHDL-2008 one's `vhdlStandard: '2008'`: the normalizers keep it,
  `modelStandard`) and its HDL in a `.sv` file from its creation, made again on a change of language (Verilog's `.v`,
  VHDL's `.vhd`, the other removed, said). Its HDL is its generator's Verilog in SystemVerilog's idiom
  (`core/sv-writer.js`, read by Silinx's own parser, every `ifdef` branch, the rest of the text as it is): `reg` a
  `logic`; a `wire` with one driver at most a `logic` (an input's always; one with an initializer, two drivers, an inout's
  or a module's this file does not define kept a `wire`); a clocked process writing only with `<=` signals no other
  process writes an `always_ff`; a combinational one writing with `=` signals no other process writes, each on every path,
  an `always_comb`; any other process (a latch, a task, a loop, a circuit's timing model) an `always`. A conversion's
  drawing (`convert_module`, `convert_drawing`, the interface's) in a SystemVerilog project is SystemVerilog's, and a
  SystemVerilog module read back (an `always_ff`, `always_comb` or `logic` in it) gives one; Eject of its HDL is a `.sv`
  of its own. **Check Syntax** (the interface's, the editor's as
  one types and the MCP's `check_syntax`; not simulation's nor synthesis's) warns of SystemVerilog in a `.v` file, once per
  construct at its first line, "SystemVerilog construct '<construct>' in a Verilog file: rename it .sv" (D5,
  `core/hdl-check.js` svInVerilog: `logic`, `bit`, `int`, `always_ff` / `always_comb` / `always_latch`, `typedef`,
  `enum`, `struct`, `union`, `package`, `import`, `unique` / `unique0` / `priority`, `inside`, `case … inside`,
  `foreach`, `return`, assertions, `.*`, `'0` fill literals, casts, `++` and the assignment operators, `::`, `interface`,
  `modport`); a `.sv` file has none of it.
* **The types of VHDL's expressions are checked** (#9697, `core/vhdl-types.js`, a design check: `core/lint-vhdl-types.js`):
  VHDL no other tool takes is an error in Silinx too, each at its line, saying what is wrong and how to correct it: a
  condition that is no boolean (`if v` of a vector), an operator no package the unit uses defines for its operands
  (`v + 1` of a `std_logic_vector` with numeric_std alone), a call's arguments, a conversion or a qualified expression, a
  port map's and a generic map's values, a `case`'s choices, an index, an index of what is no array (`e(0)` of a `std_logic`), a range, an aggregate's elements, an assigned or
  returned value; `and` and `or` mixed, or `nand` chained, with no brackets; the conversion of a string literal
  (`unsigned("0101")`) or of an aggregate (`unsigned(('0', '1', '0', '1'))`): both are written with an apostrophe, `unsigned'(…)`.
  - The **values** of the choices too (#10242, `core/vhdl-types-static.js`), two errors: a `case`'s choice, or a
    `with … select`'s, that is a signal, a variable or a loop's parameter (a choice is a constant); and a choice of an
    aggregate with `others` outside the range of what it is given to (`y(7 downto 4) <= (0 => e, others => '0')`). And two
    warnings, `literal-choice` (the maintainer's decision), of the choices that Silinx takes and ISE's XST builds
    wrong: in a `with … select`, a choice that is neither a literal nor a constant with one (a generic, a function call, a constant
    array's element, a package's deferred constant, an expression, a range or a constant made from one of them: XST loses the
    assignment, with no error); in a `case`, a choice with a deferred constant in it, its value in the package's body (XST
    stops). Each says to write a literal, or a constant with a literal, and goes off with the other design warnings. Nothing is said of
    the other choices that are not locally static (in a `case`, a generic, a constant whose value is not a literal, a
    function call; a generate's or a function's parameter), nor of a range that is not a known number, of an aggregate with no `others`
    (its range is its own) and of one in a conditional generate.
  - **A `case` that misses values** of its expression, with no `others`, is an error at its line, `case-choices` (#11789, the maintainer's
    decision, `core/vhdl-types-cover.js`), as IEEE 1076 and ISE have it. A `std_logic` has nine values: `"00"`, `"01"`, `"10"` and `"11"`
    do not cover a `std_logic_vector(1 downto 0)`; they do a `bit_vector(1 downto 0)`. The values are those of the subtype of
    the object named (`integer range 0 to 5`, a subtype of an enumeration, a loop's parameter), and of the whole type for another
    expression (`n + 1`, `to_integer(u)`: every integer). The message names the values missing when they are four or fewer.
    Nothing is said when a bound or a choice is not a known value (a generic's), but of choices too few whatever they are, nor
    of a `case?`, a `case … generate` and a `with … select`.
  - The **lengths** of a port map's vectors (#10048, `core/lint-port-lengths.js`): a vector connected to a port of another
    length, longer or shorter, whole or in parts (`p(3 downto 2) => v(0 downto 0)`), of any direction, a literal or a constant
    too, is an error at its place in the port map. For an instance of a component it is the **component's** port that counts, as in
    XST; a component whose port has another length than its entity's is an error too, of its own, said where what is connected
    is as long as the component's port (one port, one message). The lengths are the elaborated design's, each instance with its
    generics' values, a component's own defaults among them. Nothing is said of a length that is not known, of a port with no
    length of its own (`std_logic_vector` alone: it takes its actual's), nor of a port map of a Verilog module or in a
    Verilog file (Verilog cuts and fills). A component with no entity has the one error it had, that it is not found.
  - The ports of a **primitive** (`RAMB16_S9`…) with no component of its own in the design have their types checked too (#10048):
    a `'0'` for `DIP`, a `std_logic_vector(0 downto 0)`, is an error. Its generics are not checked.
  - **An operator that the design declares** (`function "and" (l, r : words) …`) is not called by Silinx: an expression that
    uses it is an error at its line, with where it is declared (#10469), never VHDL's own operator in its place with no
    message. Declared and not used it is no error; IEEE's packages are as they are. A function with a name does the same,
    and `-- silinx: ignore declared-operator` keeps a line whose operator does what VHDL's own does. Between an aggregate and a literal,
    `("01", "10") + "11"`, and of literals alone, `"000" + "010"`, it is the type wanted that says it is the design's (#12080),
    which hides a package's of the same types and the language's own, in an argument, an operand or a range too: `h("011" xor "001")`, `1 + 2` (#12114). This error, and the next rule's, is said in place of what the elaboration makes of the line (#12077).
  - **A function or a procedure with several declarations of its name** (#11989, #11990, #11991) is the one VHDL calls, by the types
    of its arguments and of its result (`core/vhdl-types-called.js`). Where Silinx would call another, since they differ only in
    the result, in `bit` and `std_logic` or in two integer types, since an argument is a vector's literal of no type of its own
    (`"010"`, `b & b`, `(b, b)`, #12047), or since the one needed is an IEEE package's that the design's
    hides, the call is an error at its line that names both, with where they are declared, and says to give one another name.
    A call that Silinx makes rightly has no message, whatever the other declarations are; `-- silinx: ignore other-overload`
    silences a line.
  - Each file in its own standard (SPECIFICATION.md, withStandards): `if a` of a `std_logic` is VHDL-93's error, whose
    message says VHDL-2008 accepts it, and is legal in VHDL-2008.
  - What the check does not know it says nothing of; one mistake has one message (a line another check has said an error
    of gets no second); `-- silinx: ignore expression-type`, `operator-brackets`, `static-choice`,
    `case-choices`, `aggregate-range`, `literal-choice` or `port-length` silences a line.
  - It reads the files the design uses, its packages' too, and is run by Check Syntax, the check as one types, a
    simulation's start, Synthesize and Implement (a bench's devices' too), the labs, the grader (a **CE**), `silinx check`
    and `silinx sim`, and the MCP's `check_syntax`, `simulate` and `run_process`, which build nothing with an error: a
    project with such code, which Silinx simulated before, is refused until it is corrected.
  - The MCP's `run_process` runs the top's Check Syntax before `synthesize`, `implement`, `bitstream` and the others of an
    FPGA's flow, as the interface does, and gives its errors as the process's.
* **The synthesis's log says the design's warnings** (#11158): those of its elaboration (an input left unconnected, an
  implicit net, an index out of range…), each once, with its file and line, `WARNING:Silinx - "src/top.v" line 5: …`, before
  Yosys's own, and its report counts them: the bench's devices' built together (Implement Bench, Build All), the MCP's `run_process`, the grader's and the
  `silinx-fpga` package's `runFlow` given a front end that has them. Synthesize and Implement of the project's top, or of one device of the bench (#11281), in the
  interface have just said them in their Check Syntax: the log does not say them again. Vivado and Quartus read the sources themselves:
  the MCP's `run_process` puts the same warnings before their log (#11137).
* **A Verilog source translated to VHDL** (#9690) computes what the Verilog does: every expression at the width and the
  sign IEEE 1364-2005 gives it (5.4, 5.5), its context's, or its own where Verilog reads it on its own (a shift's amount,
  an index, a concatenation's parts, `$signed`'s argument, a condition). VHDL's operands are resized only where the value
  would change; what has no VHDL of the same value is refused, with its line. A value's low bits are taken from its
  vector's own range: `b[7:3]` given to 4 bits is `b(6 downto 3)`, a `[0:7]` vector `r(4 to 7)` (#9878).
* **A Verilog `case` translated to VHDL** (#9781, #9982) compares its selector and its items at the width and the sign of all
  of them (IEEE 1364-2005 9.5). One on a condition, a reduction's or a comparison's (`case (&a)`, `case (a > 2)`, #10254), is
  an `if` / `else`: once compared with both 1 and 0 the second is the `else`, so that no latch is made.
  Another whose items are all constant is a VHDL `case`. One with an item that VHDL has no choice
  for, a signal or an expression of signals (the one-hot `case (1'b1)`) or a loop's variable, or, of a `casez` or `casex`,
  don't-care bits, is an `if` / `elsif` chain in the items' order: the first that matches is taken, an item's expressions
  are joined with `or`, and `default` is the last `else` wherever it is written. A match is `===`: vectors are compared as
  `std_logic_vector`s, whose `=` tells an x from a 0; numbers and conditions, which have no x in VHDL, are not. The
  don't-care bits are an item's (`z`, `?`; of `casex`, `x` too): a `z` or `x` that a signal has in simulation is compared
  as it is.
* **VHDL's `process (all)`** (#10963) runs when any signal changes that it reads, or that a procedure or a function it calls reads in
  its own body, at any depth (IEEE 1076-2008, 11.3). Verilog's `always @*` does not count what a task reads in its body (IEEE
  1364-2005, 9.2.5).
* **Initial values are translated** (#10243), both ways. Verilog to VHDL: what an `initial` block gives with constants (literals,
  parameters, bits and parts, `for` loops, a memory's elements) is the value its signals are declared with, over that of their
  own declarations; an output with one has an internal signal, `q_i`, as one the module reads. The rest of the block (delays,
  a test bench's stimuli) is a process; a signal that both it and another block give a value is refused, with its line: VHDL
  would resolve the two. VHDL to Verilog: an out port's default is its `reg`'s value; a signal with a value
  that nothing drives is a `reg`, a wire having none, and an output is an `assign` of it (#11691: XST for the Spartan-3E loses that of a `reg`).
* **A VHDL component's defaults** (#10893; `packages/silinx-hdl/src/vhdl-components.js`): a generic that an instance of a component
  does not map takes the component's own default, not the entity's, as in the standard and in XST; the component is the
  architecture's, or one of a package it uses. So do the simulation, the synthesis, the checks, the translation to Verilog and
  *Convert to Schematic*, whose instances are of the entity: they have the generic written. A component that
  does not name the generic leaves the entity's; one that names it with no default, in an instance that does not map it, is an error.
  An input that the instance leaves `open`, or out of its port map, takes the component's default too (#11698), with the instance's generics; one that
  the component gives no default is not connected, a warning, whatever the entity gives.
* **A VHDL entity with several architectures** (#10264; `packages/silinx-hdl/src/architectures.js`): an instance takes the
  architecture it names, `entity work.t(rtl)`, or the last one analysed (its file's, then another file's, in the project's
  order) when it names none; so do the simulation, Check Syntax, what the synthesis reads, the files a top needs and the
  Design pane, which shows under an instance the instances of its architecture. One that the entity has not is an error at
  the instance. An architecture may instantiate another of its own entity. A top is taken with its last architecture. The
  names are not checked for a Verilog module, a vendor's primitive or a simulation model in the design's place.
  - A configuration specification (`for u1 : t use entity work.t(rtl);`, `all`, `others`) gives the component's instances of
    its region their entity and architecture; a label with no such instance there is an error.
  - A configuration declaration is not applied: one that chooses what is taken without it says nothing, one that chooses
    another architecture or entity is an error with its line. `use open`, `use configuration`, a binding's generic map or port
    map that renames, and `u1 : configuration work.c` are errors.
  - Verilog and a schematic have one module of each name: the translation to Verilog and *Convert to Schematic* refuse an
    instance that names another architecture than the last.
* **SystemVerilog's interfaces and modports** (#8034, the maintainer's D6; phase 6) are parsed, elaborated, simulated and
  synthesized: as the sources are compiled, each interface is flattened into its signals
  (`packages/silinx-hdl/src/verilog/sv-interfaces.js`), so the simulation, the Silinx toolchain's synthesis and the
  hierarchy see plain modules. An interface instance `bus_if #(…) bus (clk)` is its signals, named `bus.<signal>`
  (the simulation's and the waveforms' names); a module's port `bus_if.master b` is one port per signal of the modport,
  its direction the modport's, and `bus_if b` (no modport) one per signal of the interface, an output if the module
  assigns it, an input otherwise; `b.data` is the signal; a connection `.b(bus)` or `.b(bus.slave)` connects each of
  them. An interface holds its parameters (each with a default), its input ports, its signals' declarations and its
  modports; what else it holds (`assign`, `always`, functions, tasks, a modport's `import` / `export` / `clocking`, a
  signal's value in its declaration), an array of interfaces, an interface port connected by its position, an
  interface used as a value and a name that is not one of its signals or modports are Check Syntax's errors, at their
  lines. A module's interface port takes the interface's parameters' defaults. A file read alone (the editor's lint)
  skips an interface's definition and reads an interface port as a port. AMD Vivado reads the sources as they are
  (`read_verilog -sv`).
* **What a translated function declares** (#11615, `core/translate-starts.js`): a VHDL function's variables start at their values in each call, and a
  Verilog function keeps the last call's, so they are given as its first statements: the value declared, or the type's left (0 of `integer range
  0 to 255`), or unknown for a `std_logic`; none for a variable surely assigned before it is read. A loop's integer is declared in its function, and one
  whose variable hides another name has a name of its own, `i_loop`.
* **A flip-flop's asynchronous controls translated to Verilog** (#9692: a preset, a clear, a load) act on their level, as in
  the VHDL: the always block on their edges, which the synthesis reads, and, for several controls or a load, a second one
  between `// synthesis translate_off` and `translate_on` that follows, in simulation, the data of a load held and a
  control still held as another is released. A clear alone needs none. The design checks leave a process between the two
  pragmas out (its latch, its second driver), as a test bench's.
* **When a translated process runs** (#11671, #11677, `core/translate-reads.js`): a VHDL process runs once at the start and a Verilog
  `always @*` waits for a change of what it reads (XST for the Spartan-3E refuses one that reads nothing). A process that reads no signal
  (constants, its own variables, a loop's variable, `s'length`) is an `assign` for each of its constants, or an `initial` block (below). One that
  also keeps a variable from one event to the next is refused. A constant given with a delay, a test bench's, is an `initial` too. A bit or an
  element, `s(1)`, is read as the whole is: by a delayed assignment, `always @(s)`, and by an asynchronous load.
* **A process's variables in a translated generate** (#11693): a variable of a process in a `for generate`, or in an `if generate`, is a reg of the
  generate's block, one for each turn, as VHDL has it; so is the `initial` block of an array declared there. Those of any other process are the
  module's. A loop's integer is the module's, as each block gives it a value before reading it.
* **An aggregate with elements by their place and then `others`, translated to Verilog** (#12013): `('1', b, others => '0')` is `{1'b1, b, 6'b000000}`, its elements from the left,
  whatever the vector's direction; more elements than the vector has are refused.
* **A slice, or an element, of a function's result in a translated file** (#11720): Verilog has a part-select of a name alone, so the value is shifted
  right and its low bits are cut, `resize(a, 12)(7 downto 4)` as `low_4($unsigned({{4{1'b0}}, a} >> 4))`, by the bounds that the function's result has
  in VHDL (its type's, `n - 1 downto 0` for numeric_std's), an element's index that is not constant too. A slice of a slice of a name, `x(7 downto
  4)(6 downto 5)`, is the name's, `x[6:5]`. One whose width or bounds are not known is refused.
* **An array of one-bit elements with a value of its own, in a translated file** (#11722, `core/translate-ver-arrays.js`): one vector with the value in its
  declaration, `reg [0:3] m = 4'b0110;` for a VHDL array of `std_logic`, `bit`, `boolean` or an enumeration of two values, a signal, a variable or a
  constant, of the array's own range; its elements are written the same, `m[a]`. XST for the Spartan-3E loses the first values of a memory of single
  bits. An array of vectors is a memory, given by an `initial` block, and so is one of bits with no value. Neither is given a value where assignments
  drive it.
* **An expression cut to a number of bits in a translated file** (#11675, `core/translate-ver-cut.js`): the Verilog has no size cast (`4'(x - 30)`),
  which is SystemVerilog's and which ISE, Yosys and Icarus Verilog refuse in a `.v`. The module declares a function for each width and sign it needs,
  before its other declarations, `function [3:0] low_4(input [31:0] value);`, and calls it, `low_4(x - 30)`; `low_4_signed` keeps the sign. Its input
  is of 32 bits, or of the expression's own when it is longer (`low_4_of_40`), so that no tool warns of bits lost at the call. The name is one that
  the unit has not (`low_4_2`). A process's variable or a loop's integer has a part-select, `n[3:0]`.
* **An integer that may be negative beside one that never is, in a translated file** (#12233): Verilog reads an expression as unsigned when one of its
  operands is, and extends the signed ones with zeros. Where the result is longer than they are, and in a quotient, a remainder or a comparison, the
  one never negative is signed with a 0 on its left: `i + to_integer(c)` in more bits is `$signed({1'b0, i}) + c`, `h = m` is `h == $signed({1'b0, m})`.
  A target with no more bits than they have takes `i + c`. A quotient by what may be -1 has one bit more than its dividend (-32 / -1 is 32).
  This is in a module whose every width is a plain number: one with a range that reads a name (a generic's, a constant's), a parameter with no range,
  or an instance with such ports or of an entity that is not there, is translated without it, and there a value may still be wrong (#12243). Where
  an expression reads such a width, the whole source is translated without it, the other modules of the file too. A function of a package is copied
  into the module that calls it, and counts as that module's own.
* **What drives a signal in a translated file** (#11671, #11690, `core/translate-drivers.js`), in the forms that every tool builds, XST for the
  Spartan-3E being the one that loses a value in the others:
  * constants given to signals, or to parts of constant bounds, each bit once: an `assign` each (`assign y[3:1] = 3'b101;`);
  * any other process that reads no signal (a loop, a variable, a bit given twice): an `initial` block that fills the whole of a reg first, with the
    signal's initial value or with x. The reg is the signal itself when nothing else gives it and it is no output; else one of that process's own
    (`y_value`), the bits that the process gives assigned from it (`assign y = y_value;`). No two processes share it. XST warns that such a reg is
    never assigned and is connected to its value (Xst:653, HDLCompiler:872), which is so;
  * a signal given by a process and by an assignment, or by an instance's output (an `inout` is one), some bits each, has the process's from a reg of
    its own too: Verilog takes no `assign` to a reg, and connects no output to one;
  * refused: a process that gives bits by an index that is not constant where something else gives others, and an initial value that some
    bits may have alone where several things give the signal.
* **The names of an instance in a translated file** (#11676, `core/translate-names.js`): VHDL does not tell the case of a name and Verilog does, so
  a module's, its ports' and its parameters' are written as the unit it is of has them, whatever the file's own names are: an entity of the
  project as its own translation writes it (a reserved word renamed, `reg_`), a module of a Verilog source as it declares them, a primitive as
  its library does (`FDCE`, `.C(clk)`; one that Silinx has no model of, in capitals), and any other component as its declaration writes it.
* **An input that an instance leaves open, in a translated file** (#11680, `core/translate-open-inputs.js`): one with a default has it in VHDL and
  floats in Verilog, so the default is written in the port map (`.en(1'b1)`), left out or `open`: the component's where the instance is of one, the
  entity's otherwise, with the instance's generics. A default that reads a name that is not of the file (a constant of the entity's package) is
  refused. One with no default stays open, with the elaboration's warning, `input port 'en' of 'u' is not connected`.
* **A net driven twice** (#10415, the maintainer's decision of 2026-12-25; XST's answers are the reference,
  `core/lint-drivers.js`): two processes, assignments or instances that drive one signal, a record's field or an array's
  element at once are an error, "Multi-source in Unit <u> on signal <s>; this signal is connected to multiple drivers
  (lines a and b).", in the design checks and in the build of the Silinx toolchain, which stops, with Check Syntax run
  before it or not; an input driven from inside its module too ("Invalid use of input signal <a> as target."). So are an
  `inout` driven twice with no `Z`, and a tri-state beside a driver with none; under a test bench these two are simulated,
  the language's resolution being right there. So are two primitives with an output enable on one net (`OBUFT`, an `IOBUF`'s
  pad, `SB_IO`, `OBZ`, `TBUF`…: a pad has one; #10696), at the lines of their instances, and one
  of them beside a tri-state driver of the language (#10838), unless that driver is always `Z`. A tri-state bus written in the language,
  each driver with its `Z`, a `wand` / `wor`, slices apart, a `PULLUP` / `PULLDOWN` beside a driver and a memory that two processes
  write are no error. Nor is a Verilog variable that several blocks share by name alone, one `integer i` for the loops of a module (or a `reg`): where
  every block that uses it gives it a value first, on every path, each has a variable of its own in the hardware, with no warning, as XST builds it (#11183).
  A signal assigned by a task, a function or a procedure that a process calls, or that those call, counts as assigned by the process, at the line of its call (#11324); a task's own variables and arguments are no signals. A function called
  in an expression has a variable of its own too where it gives it a value first, in an `always @*` as well; one read after such a call, which has changed it, keeps the error.
  The bits that a loop assigns are those of its turns, worked out from its bounds (#11336): two blocks whose loops have a bit or a word of a memory in common are in conflict, whatever their
  loops' variables, and two halves (`i < 2` and `i >= 2`) are not. Where the turns cannot be worked out nothing is said of the loop, nor of those past the first
  50,000 statements that Check Syntax follows in the loops of a design, turn by turn (500,000 in the build). At an index that is not a loop's (a variable, a task's argument,
  a constant one too, #11341) a clocked process of the Silinx toolchain drives the whole vector, and it drives a bit that a turn left by a `next` or an `exit` does not assign (#11343): its build, not Check Syntax,
  refuses two blocks that do.
  Anything else that reads it (an assignment, an instance, a block that reads it first or waits for it) keeps the error, where XST says nothing and leaves the reader with no driver. A `Z` that a function returns counts, one that calls itself too (#10892). Two drivers are in conflict only where they surely share a bit (#10744):
  a part's bits are worked out wherever its bounds are constant (a slice, `+:`, `-:`, at a parameter, a generic or a genvar, a part of
  a part, a packed element or field); of a part at a variable's index, or at one too narrow to reach them all, only a driver of all the bits it may take is. A module's `inout` on a bit
  or a slice of a bus drives it as the module drives the port, with its `Z`, and not at all when the module only reads it (#10844, #10863); on a
  concatenation, or in a VHDL port map by elements, each part as what drives its own bits of the port does (#10881). What XST builds is a warning, "Signal <s> of Unit <u> is driven twice (lines a
  and b), by the same thing: one of the two is enough." or "…, and nothing reads it.": the same constant, input, expression or
  clocked process written twice in one unit (in two instances: the error), and a net that nothing reads; the build
  takes one of the two. A net that only the netlist drives twice, in a design with no tri-state, stops the synthesis:
  "synthesis failed: the net '<n>' of the netlist is driven twice, in a design with no tri-state: the netlist is not the
  design's".
* **A tri-state (a Z) in the synthesis** (#10902, #10895), with the Silinx toolchain, in every family: a pin is off exactly when its source is Z, whatever the
  form of the source: one enable or a choice among several values, `if` or `case`, a loop, a function, a variable, a register (its enable is a register too), a
  record's field, an array's word, a task or a procedure, a module's inout. A net copied to several pins has a tri-state buffer on each. Inside the device there is no tri-state:
  a net that logic reads is made of logic, as XST makes it (Xst:2041), with the warning "signal <n>: a tri-state net that logic reads is made of logic: it reads 1 when nothing
  drives it"; one with several drivers is the OR of those that are on, 1 when none is (Xst:2039), "signal <n>: its tri-state drivers are made one, in logic: the OR
  of those that are on, 1 when none is". What reads an `inout` port of the design reads the pin.
  An `inout` port that nothing drives, or that is given only a constant Z (`ps2c <= 'Z';`, in a module below too), is an input: its build is that of an `in` port, with
  no message (#11647); of a bus driven in part, each bit that nothing drives is read from its pin. The simulation stays as the language says: Z, read as X. A Z
  given by a function, a task or a procedure that cannot be written in its caller's place (one that calls itself a number of times that is not known; a function that assigns a
  signal and is called in one choice alone) is not followed: "signal <n>: the synthesis does not follow its tri-state, given by '<name>': a pin of it may be driven when it should be off".
  On the Cyclone V the Silinx toolchain makes no output with an enable (#10756): Place & Route stops before nextpnr-mistral runs, "the Silinx toolchain makes no output with an
  enable on the Cyclone V: the port y is not always driven ('Z' at times)", every such port named; Quartus Prime makes them.
* **A pin that a pad cell drives and that is read directly too** (#10882), on the Spartan-3E and the Spartan-6 with the Silinx toolchain: a pin with an
  instantiated `OBUFT` or `IOBUF` that the design reads itself (logic, a clock, an output that copies it) is read through the pad's input buffer. The
  `OBUFT` is built as an `IOBUF` of the same name, parameters and attributes; an `IOBUF`'s readers take its `O`, whether the design uses it or not, with no
  warning. ISE does not do the same in that last case: its Map ends with PhysDesignRules:368 and leaves the reader with no source. An output that copies the
  pin has its `OBUF`. A pin with an instantiated `IBUF` or `IBUFG` that something else reads too, or with two of them, stops the synthesis, at the
  buffer's line, as XST does (Xst:2035): "Port <a> has illegal connections. This port is connected to an input buffer (x, IBUF) and other components: read
  the output of the buffer (line 2)". A `PULLUP`, `PULLDOWN` or `KEEPER` on the pin is no reader.
  An `OBUFT` and an `IBUF` (or `IBUFG`) on one pin are the two halves of a bidirectional pad (#10900): they are built as one `IOBUF`, as ISE does, with the
  `OBUFT`'s name, parameters and attributes, and those of the `IBUF` that the `OBUFT` does not give. Of two different
  `IOSTANDARD`s the `OBUFT`'s is kept, with a warning: "Port <io>: its two buffers are one pad, with two I/O standards: LVCMOS33 (x) is kept, LVTTL (y) is not,
  unless the UCF gives one (line 3)"; ISE's Map keeps the first written in the source instead, also with a warning (Pack:1186). Two different `LOC`s stop the synthesis, at the
  `IBUF`'s line, as they stop Map (Pack:1107): "Port <io>: its two buffers are one pad, placed on two pins: M5 (x) and N5 (y) (line 3)".
  An `OBUF` and an `IBUF` on one pin are built so too, as an `IOBUF` that is always on (#11002). An `IBUF` beside an `IOBUF`, which has an input buffer of its own, stops
  the synthesis, as it stops Map (LIT:118): "Port <io>: the IBUF y is beside an IOBUF, x, which has an input buffer of its own: read the O of x (line 3)".
  When several ports of the design are the pad's net (`output r, output io`, the `OBUFT` on `io`, `assign r = io`), the pin is the port that the source connects the
  pad to, whatever the ports' order, and the others are copies (#11529).
  The iCE40, the ECP5, the MachXO2, the MachXO3, the CrossLink-NX, the Certus-NX, Gowin's, the GateMate and the 7-series do the same (#10899, #10787), each with its own cells: `SB_IO`; `OBZ`, `BB`,
  `IB` and `TRELLIS_IO`; `TBUF`, `IOBUF`, `IBUF`; `CC_TOBUF`, `CC_IOBUF`, `CC_IBUF`; `OBUFT`, `IOBUF`, `IBUF`. The messages name the design's cell and
  the output to read. An iCE40's `SB_IO` is a whole pad: two on one pin are two drivers, an error of Check Syntax; one whose own input goes through a register or a latch
  (`PIN_TYPE`), its pin read directly too, stops the synthesis: "Port <io> is read directly beside x (SB_IO), whose own input has a register or a latch (PIN_TYPE): read
  the pin through x alone (line 2)". On the ECP5 and the MachXO2 a `TRELLIS_IO` can be instantiated itself (#10788); its `IOLDO` and `IOLTO` are the routed design's
  alone and stay open.
* **A pad's settings** (#10901), on the Spartan-3E and the Spartan-6 with the Silinx toolchain: `LOC`, `IOSTANDARD`, `DRIVE`, `SLEW` and a pull (`PULLUP`,
  `PULLDOWN`, `KEEPER`) reach the pad from every place that ISE takes them from: the attributes of a port of the top (`(* DRIVE = "8" *) output io`, `attribute
  drive of io : signal is "8"`), an I/O buffer's parameters or generics, its attributes (`attribute drive of x : label is "8"`), the UCF's `INST` and the UCF's
  `NET`. Each replaces those before it in this order, as in ISE. An `INST` names a buffer by its path in the design (`u/x`), or, for
  one that the synthesis adds, by XST's name for it (`io_OBUF`, `led_3_OBUF`), wildcards too. A bus's `LOC` is a list of pins, the leftmost bit's first (`"M11,M5"`).
  The checks (a bank's one VCCO) read the result. A setting that another one with a different value replaces is a warning of
  Translate: "Port <io>: DRIVE 4 (the UCF's NET) is taken, not DRIVE 8 (x, in the source)". A `LOC` with another number of pins than the
  port has bits is a warning too. An `INST` that gives a setting to a name that no I/O buffer of the design has stops Translate, as it stops ISE (ConstraintSystem:59).
  The attributes of a port of a module inside the design give no pad anything, with a warning: "port io of p: its DRIVE is not used: only the ports of the top are pads (line 2)"
  (XST puts an `IOSTANDARD` on whatever pad the port's net has).
* **An instance or an internal net in a constraints file** (#11603), with the Silinx toolchain: its path is written `u1/x`, `u1.x` or as the netlist has it (the net `u1.x`, the instance `u1_x`), whatever the case; ISE takes `u1/x`, and `g[0].u` for an instance in a generate. It holds for the
  UCF's `INST` with a DCM's `LOC` or with `IOB`, wildcards too, and for the net of a `PERIOD`, of a PCF's `set_frequency` and of an LPF's `FREQUENCY NET`. A register that a process makes is an instance by its signal's name, as in ISE: `s`, `u1/s`, `cnt_3` for `cnt(3)`. A signal in a VHDL block or a generate has no label in ISE, `s` or `u1/s`: it is found so, and by its whole path. An instance in a block is `b1.u`, or `u` alone as before (#11325). Two signals of one name are `s` and `s0` in ISE, in an order of its own (in the designs tried, the architecture's, or else the first block's, has the plain name): `s0` is not found here, so a file for both tools needs signals of different names; the architecture's `s` is the one named `s` here too. A clock's net that is several nets is not applied and is a warning that lists them. An `INST` that names no instance and no register, or several with no wildcard, is not applied and is a
  warning of Translate with the statement (ISE stops at it). A `PERIOD` on a net that is not found is said by the timing report, and a frequency by nextpnr.
* **`PULLUP`, `PULLDOWN` and `KEEPER` instantiated** (#10757), on the Spartan-3E, the Spartan-6 and the 7-series with the Silinx toolchain: the pull of the pad that
  its net reaches, a bus's bit or through a module too, with no message; its cell is no driver and leaves the netlist. On an `input` of the design too, which XST refuses (Xst:871). A pull
  in the constraints takes its place, with no message, as in ISE. Two different ones on a pin stop the synthesis, at the second one's line, as they stop ISE
  (NgdBuild:459): "Port <y>: it has both a PULLUP (p) and a PULLDOWN (d) (line 3)". A net inside the device has no pull: it is 1 when nothing drives it, as XST makes it, and
  where a `PULLDOWN` asks for 0 a warning says so: "p: a PULLDOWN on a net inside the device, which has no pull: the net is 1 when nothing drives it, not 0 (line 5)". One that has no driver
  at all is the pull's own level. In the simulation a `KEEPER` holds, weakly, the last value that its net had (#10864).
* **A pad cell on no port** (#10835): on the ECP5, the MachXO2 / MachXO3 and the iCE40 with the Silinx toolchain, an instance of a pad primitive
  (`OB`, `OBZ`, `BB`, `IB`, `TRELLIS_IO`, `SB_IO`…) whose pad is on a net inside the design stops Place & Route, named: "a pad cell is on no port of
  <t>: u (TRELLIS_IO). …"; nextpnr would build it on a pin that the design does not name. Only a port gives a pad its pin.
* **SystemVerilog's verification language is simulated** in test benches (docs/SPECIFICATION.md): classes (#8804),
  mailboxes, semaphores and program blocks (#8814), a class's `rand` / `randc` properties and `constraint` blocks (#8821),
  covergroups (#8829), virtual interfaces (#8836) and the DPI's C functions, `import "DPI-C"` / `export "DPI-C"` (#8852).
  **What is refused** (`packages/silinx-hdl/src/verilog/parser-refuse.js`): `rand`, `randc` and `constraint`
  outside a class ("'rand' declares a class's random property: declare it in a class, whose randomize() gives its
  random properties values") and SystemC's DPI (`"DPI-SC"`)
  are one Check Syntax error each, at its line, and the rest
  of the file is read; the DPI's: "'<construct>': <what it is>, of SystemVerilog's verification language, which Silinx does not
  support: it simulates and synthesizes the design constructs (modules, interfaces, always_ff / always_comb, packages);
  write a test bench as a module with initial blocks, tasks and $display".
* `synthTool`: `'silinx'` (the Silinx toolchain: Yosys, nextpnr's place & route, Silinx's bitstream),
  `'quartus'` (Intel Quartus Prime, the Intel FPGAs of the local server, #5378) or `'vivado'` (AMD Vivado, the 7-series devices of the local server: the Artix-7's and the
  Zynq-7000's XC7Z007S / XC7Z010 / XC7Z020's and the Spartan-7's XC7S50's default, #4680, #4692, #6842, the Kintex-7's and the other Spartan-7 and Zynq-7000 parts' only one, #3895); without it, its device's default. `'xst'` (Xilinx ISE's XST), a project's before #6940, is read
  as the Silinx toolchain's (core/family-profile.js projectToolchain), its console saying so when it opens. Design
  Properties' Toolchain offers its device's (`core/family-profile.js` toolchainsFor).
  **SystemVerilog by toolchain** (#8034, phase 3, the maintainer's D4: SystemVerilog on every board): a `.sv` source
  goes to the Silinx toolchain through Silinx's front end, which reads it and gives Yosys its flat SystemVerilog
  (`core/synth-front.js`), on every family of its lists; to AMD Vivado as `read_verilog -sv`; to Intel Quartus Prime as
  `SYSTEMVERILOG_FILE`. Xilinx ISE reads none (XST, ISim): its run refuses a design's `.sv` source before anything is
  made, "<files>: SystemVerilog, which Xilinx ISE does not read (XST, ISim); the Silinx toolchain and AMD Vivado do"
  (`server/ise.js` runImplementation; a test bench's `.sv` not refused, nothing synthesizing it), and an ISE project's
  export (Export Project's xilinx kind, the MCP's `export_project`, the browser's as the server's) says it in its
  warnings, the files kept and listed in the `.xise` as Verilog (`core/xise.js` iseSvWarnings).
* `programmer` (#6800): `{ tool, cable }`, the project's own, after a request's and before its board's
  (`server/programmer.js` resolveOptions). The toolchain and the programmer are the project's device's:
  `~/.silinx/config.json`'s `mode` says only how ISE runs (local, docker, ssh), the old global toolchain and programmer
  kept as `legacy`, the defaults of a project of before (`server/toolchain.js` migrateConfig). Toolchain Settings (the
  local application's only, #8556) shows This project (its toolchain, programmer and cable, the toolchain's status for
  its device: `GET /api/toolchain?project=`'s `open`, else `api.openStatus`, the one Implement reads, #8557), Installed
  tools and Supported devices. The browser edition has no Toolchain Settings: its About says the families the Silinx
  toolchain implements. The MCP's
  `set_design_properties` `toolchain`, `set_process_properties` `programmer_tool` and `cable`, `toolchain_info`
  `project`.
* `version`: 7 since #8302 (`core/doc-envelope.js`: 2 since #5907, 3 the device's folder, #7013, 4 the bench at the
  project's root, #7426, 5 a lone device's board, device and PS on its bench part, #7892, 6 what the project is read
  from its bench, its top, profile, board and device out of silinx.json, #7925, 7 each FPGA device's constraints file
  named after its top, `core/project-migrations.js` projectV6toV7, written as it opens); an older description is read through its migrations (`core/project-migrations.js`: version 1's `kind`
  as its `profile`; a project's files moved as it opens, `core/project-open.js`) and written in the newest
  on its next save, a version of the project (`before-migrate`) holding it as it was kept first. A newer one is said.
* `kind` (version 1 only, never written since #5907): `"design"` for a design and simulation project (#3891, #4103),
  `"system"` for a project of several devices of before #5440; absent, an FPGA project. Read as the profile below.
* `profile` (#5440, roadmap #5416; written from #5907 to format 5, never since format 6, #7925): what a description of
  before said the project was: `"logic"` (Digital Logic: a circuit), `"fpga"` (a single device), `"embedded"` (Embedded /
  SoC) or `"system"` (System: several devices on a bench). It is read only where a description is read without its
  bench's devices (`core/project-migrations.js` describedShape: by the migrations, format 6's line saying where it
  differs from the bench, which is kept; and by the readers of a description of before or one made in memory before its
  bench is written: `core/project-bench.js` benchedProject and benchOfNone, `core/device-settings.js`, the browser
  edition's store, `web/js/project-store.js`); a description read with its bench's devices (`onBench`) is read from
  them, never from a profile; none is kept in memory (#7925 A3: the profiles' module removed). A project whose bench holds several devices and
  whose top is no module has its bench as its top,
  `bench.circ.json` (#6590: its board and instrument parts the devices, its cables, `core/bench-doc.js`;
  checked by `core/bench-check.js`, #4697; a System document of before, `<name>.sys.json`, migrated onto it when it
  opens, #6477); it has no `board`: each FPGA device's top is a module of the project on a board of its own (`board`,
  `variant`, its ports' `pins`).
  No tool of the MCP takes a profile nor says one (#7925 A2c: `new_project`'s and `set_design_properties`' `profile`,
  `kind`, `design_only` and `mode` removed with no alias, the maintainer's decision, an unknown argument's error).
* `ps` (#4686): a lone Zynq board's (the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2, the Cora Z7) processing system's program, a C file of
  its device's folder's `ps/` (`zybo_z7/ps/main.c`, #7200), as any Zynq device's `ps` is on a bench (`<id>/ps/main.c`,
  `core/zynq-ps.js`; a project of before not moved into its folder yet, its `ps/` at its root); the PL's build leaves
  `ps/` out, and Silinx HLS does not take its C, the device's other files in `src/` or at its folder's root (#9683). New Source's PS Program (Zynq) writes one (its starter), the first
  one the project's `ps`; the Design pane shows it under the PS (Cortex-A9), whose [Import] copies a program's files
  into `ps/` (its `.c`, `.h`, `.s`, `.S`, `.ld`, #6100; the MCP's `import_source` with `ps`), the first `.c` the `ps` when
  there is none. Absent: the PS is not used.
* `psMap`, `psFn`, `psEmio` (#9683, #9246), `psMem` (#4692): a lone Zynq board's PS–PL register map, its PL function's source, its PS's EMIO lines and its
  program's memory (`ddr`; none: the on-chip memory), read from its bench's part and
  never written from the project (docs/SPECIFICATION.md).
* `psClocks` (#5896): a lone Zynq board's own PS clocks, `{ cpu, fclk0 }` in Hz (each optional: its
  board's when absent), as any Zynq device's `psClocks` on a bench (`core/zynq-ps-clocks.js`: the CPU's clock the ARM PLL / 1 to 63,
  at most 667 MHz; FCLK0 the IO PLL / two divisors of 1 to 63; another refused with the nearest ones).
* **The devices on its bench** (#7892, `core/project-devices.js`): a project read (the local server's, the browser
  edition's store, an import's, a link's) carries its bench's devices (`onBench`: each FPGA board, FPGA chip, processor
  board and instrument part, `{ id, kind, board, type }`), read from `bench.circ.json` and never written to silinx.json.
  What depends on the devices asks them, not the profile, nor how the project was started (#8129: nothing is limited by
  its start): with **no device on the bench** the project has no FPGA flow (Implement, Program, Design Summary, I/O Pin
  Planning, Design Properties: in the interface shown, disabled with the reason; the local server's and the MCP's flow
  refused: "has no device on its bench: place a board or a device on it…"), its drawings and circuits simulated, its HDL
  shown as any project's; its Simulate and Try it are the toolbar's as any project's, its bench's circuit run on its
  drawing when no module is selected (the MCP's `try_it bench` steps it, by `cycles`), its Toolchain Settings
  there as any project's (the local application's, #8556); with **exactly one FPGA** (a board's or a chip's) and nothing else,
  that FPGA's Toolchain and programmer are the project's. The last device taken off the bench turns the flow off at once,
  one placed again turns it on (the project read again); no file is deleted, and the project is what its bench then holds
  (format 6, #7925). The bench itself, `bench.circ.json`, is not deleted while its one FPGA's part holds the
  project's board, device and settings (Delete File… and the MCP's `delete_file` refuse it, said: take the device off the
  bench first, #7923); a bench with no device is deleted as any file, made again as the project opens.
  `project_info` and `list_projects` say them (`devices`). A project of at most one device is read from its bench too
  (`core/project-bench-model.js`, the engine's one device): with no device on it, a design one (drawings simulated, no
  board), the kind of device of its files and of Add Source's `design`; else its FPGA's, the settings that its
  silinx.json and its bench's part give it (format 5); a lone FPGA placed on a circuit's bench takes its settings on its
  part as any device's. A description read without its bench (one made in memory, a project not migrated yet) is read as
  it says it is (`describedShape`: its profile, or version 1's kind; with neither, one FPGA's, the default, #7925 A); whether the bench runs as several devices is its own (`systemOnBench`: several devices, an instrument, or a processor
  board, whose machinery is the bench of several devices'), #7925 A3.
* **The project's top is always its bench** (#7925, the maintainer's decision: no System, the project is what its bench
  holds; `core/bench-devices.js`): its devices (`benchDevicesOf`: each with its kind, its settings and its folder, a lone
  FPGA's settings the project's as read) and the place of each of its files (`benchPlaceOf`) are read from
  `bench.circ.json`, never from its profile nor its kind. A file is in a device's folder (its part's label: that device's,
  its kind and base language), the Library's `lib/`, or the bench's own modules (the root's `src/` and `sim/`; with no
  device on the bench, every file at the root and its `constraints/`); a lone FPGA of before, its files at the root, has
  every file but the Library's; a folder of no device's is no place (a device's to be placed). Its kind of device
  (`benchKindOf`) is none for a circuit of the bench's, `design` for the bench's own modules, its device's in its folder
  (the sources' check and its refusals, the Design pane's views, the MCP's hardware views and conversions). A project
  whose System document of before (`.sys.json`) is still there is read from its bench all the same: the document is read
  only by the migration when the project opens (#6477, #7925). One whose migration refused it (a node's board with no part
  on the bench, a document of version 1) keeps it as a file of the project, with no row of its own in the Design pane:
  opened from the Files view as a text file, the console saying why; nothing runs from it (no Check Bench, Try it, build or
  Set as Top Module of its own, nor the MCP's `check_drawing`, `simulate`, `try_it` or `set_top`, which refuse it: not the
  project's bench); its project is what its bench holds, whatever its description of before said (#7925 A: #8045's
  reading by its profile gone). Open Project's list says of each project what its bench holds, never a type of project
  (#7925, the maintainer's decision): `no device`, the board of its one device, or `N devices` (`core/project-devices.js`
  `benchHoldsText`; Portuguese `nenhum dispositivo`, `N dispositivos`), as `list_projects`' `devices` give them. Where Add Source, its Import Files and the MCP's `new_source` and `import_source` put a new file is the
  bench's too (`benchLoneOf`): with no device on the bench, the bench's; with one FPGA alone and the project holding its
  constraints file, that FPGA's; else the chosen or selected device's (the first FPGA's by default); never by the project's profile. An FPGA's
  new and imported sources go to its folder's `src/`, alone or beside other devices (#11291: `core/bench-layout.js`
  `sourcePlace`; at the root's `src/` for a project of before), a processor's to its folder itself, where its sketch and its `main.py` are.
  Files that are there already never move: those at an FPGA's folder's top, as some examples of several devices have them, are its sources as before. The
  Design pane reads the same (`web/js/design-bench.js` `devicesInFolders`, #8645): its top row is the bench's; a bench holding no
  device has the bench's own modules under it, no device row, whatever the project's profile; a lone
  FPGA whose sources sit in its folder's `src/` (or at the root) as its row under the bench's; else each device its row,
  its folder's. No kind of project is named or told apart: the rows follow what the bench holds.
* **The MCP's reports read the bench** (#7925, `core/project-devices.js` `devicesApart`): `project_info` and
  `list_projects` say a project's devices each in its folder (its tree the bench's devices', its `devices` line, no board or
  device of the project's own) when its bench holds some device and not one FPGA alone whose project holds its
  constraints file; with no device on the bench, its tree is the bench's alone; never by its profile. They say no start,
  mode, kind nor profile (#7925 A2c), each project its `devices` (`list_projects`' line: `on its bench uno, fpga` or `no
  device on its bench`; each device by its name, its node's and its folder's, its part's label else its id, the part's
  id kept in `devices`' `id`, #8950); their `system` and `nodes` fields are kept as they are until #7925's B.
* **The flows read the bench** (#7925): the Simulation tab's tree (the devices' or the test benches', `web/js/tasks-sim-panel.js`)
  and the MCP's `run_process` follow what the bench holds (`devicesApart`), never the profile; with no device chosen on a
  bench of devices each in its folder, Build builds every device (the maintainer's decision: `run_process` synthesize,
  implement or bitstream with no `node` runs every FPGA, as `node` `*`, where it was refused).
* **The Simulation tab lists the test benches under whose they are** (#8875, #9129, #9131, #11282, the maintainer's
  decisions, the last on 2026-12-27; `web/js/bench-simulate-ui.js` `simulateProcesses`, `core/sim-hierarchy.js`): its tree is
  the Design pane's and the Implementation tab's, their rows alike: the project's row (named after the project, with
  `[Add]`, the New Test Bench wizard, New Source's test bench, the MCP's `new_source` `test_bench_wizard`; on a bench of
  several devices the bench's own test bench, in the root's `sim/`, whatever is selected, its module by default one of the
  bench's own, else of the Library's, the MCP's `test_bench_wizard` with `location: sim`; a device's is its row's menu's), each device's row under it, a single device's too, and the test benches by whose they are, in the
  Design pane's order: a device's (its folder's `sim/`) under its row; the bench's own (the root's `sim/`) directly under the
  project's row, at the devices' step; the Library's (`lib/sim/`) under a Library row, there when it has some. With no
  device on the bench its test benches are directly under the project's. In a project of before, whose device has no
  folder, the root's `sim/` is the device's. Several places with a test bench of one name each list their own, and its row,
  its menu and its run are its place's (#11308). Each row names the module it tests after its name, as an instance's row
  names its module (`tb_clock : clock`; its name alone when it tests none), its unit under test (`uut : <module tested>`)
  always under it, with its other instances. With a simulation open the tree stays (`web/js/sim-device-tree.js`): the
  simulated test bench's row opens into its instances and processes in its place. The unit under test is the one SSim's
  hierarchy finds (`uutOf`: the instance named `uut` / `dut`, else the highest design module the test bench instantiates).
  The MCP's `project_info` says it as `simulationTree: { top, benches: [{ name, uut, children, device?, place?, state? }] }` (`top`: the
  project's name; `device`: a device's test bench's; `place`: `bench`, the bench's own beside a device, or `lib`, the
  Library's) and its text lines (the project's line, then `tb_clock : clock (test bench)` under it, a device's under its line
  `fpga:`, the Library's under `Library (lib/):`), a Circuit project's too.
  **The bench is a design module of the simulation** (#9135, the maintainer's decision, 2026-12-20; `core/circuit.js`
  `simBench`, `core/sim-hierarchy.js` `simChoices`): a bench that holds a circuit (an input, an output or an IC: a Circuit
  project's, a single device's beside its board; a bench of several devices' too, a module as its drawings are) is listed in the
  Simulation tab's "Select design module to simulate…" (with no test bench; with some, under Design modules), after the
  top, by the name the Design pane gives it, the project's (its module the circuit's, `bench`); a bench with no circuit
  is not (a bench of several devices' boards and cables alone, whose module is there, left out of the list). Chosen, it is the module to simulate (stimuli drawn in SSim) and the one the project row's `[Add]` makes a test
  bench for, as a module chosen is (the Test Bench Wizard's Module to test, by default the module chosen to simulate,
  else the top); its HDL is made in memory, as its drawings' (#8219): no HDL file, no row of its own in the Design pane
  (the project's row is the bench's, #6834), not in the Implementation view. Its test bench (`tb_bench`, in `sim/`)
  instantiates `bench` and runs on that HDL. The MCP the same: `project_info`'s `simulationModules` (`[{ module, name,
  testBench? }]`, the list in order, the bench `{ module: 'bench', name: <project> }`) and its text line `modules to
  simulate (the Simulation tab's list): <project> (bench)`, `set_top` `sim_top: bench`, `simulate` (its sources the
  simulation view's, the bench among them), `test_bench_wizard` (its `module` by default the simulation top when it is
  a design module, else the top) and `new_source` `test_bench` `module: bench` (New Source's Test Bench, whose list of
  modules has the bench, `bench (bench.circ.json)`). A bench's drawing still has no HDL test bench (#8219, below). Which side panel tab a document in front
  brings forward, and the main toolbar's and the Start page's project commands, are
  [UI-GUIDELINES.md](UI-GUIDELINES.md)'s.
* **A test bench's waveform keeps its waves** (#9136; `core/wcfg.js` `ownWcfgPath`, `web/js/sim-wcfg.js`,
  `web/js/isim-wcfg.js`): every change of the waves of a behavioural simulation (its row's `[Waveform]`, SSim's wave
  window), a signal added or removed, moved, its radix, a bus expanded, a divider, a group, a marker, is saved at once,
  as a drawing's edits are, to the simulated module's own wave configuration, `<module>.wcfg` in its file's folder (ISim's
  `.wcfg`, Save Wave Configuration's default file, #1019), a file of the project; the simulation of that module opens with
  it, as it was left (`Wave configuration sim/tb_clock.wcfg loaded: …` in its console), the default waves when it has none.
  Opened and not changed, it is not written again. Save Wave Configuration replaces that file without asking (another one,
  asked first); the netlist models' simulations neither read nor write it. The waves are not a project command: there is
  no Undo of them. The MCP's `simulate` returns, by default, the signals of the top's own wave configuration (`waves`: its
  file), else the top's; `save_wave_config` replaces the top's own without `overwrite`. Stimuli drawn on a test bench are
  still not kept (#1380).
* **A radix ISim lacks** (#11361, #11557): ISim has no one's complement radix. A bus shown so in SSim is saved in the `.wcfg`
  with no `Radix`, for which ISim shows its default, and with a property of Silinx's own, `SilinxRadix`, whose value is `c1dec`.
  ISim opens the file with no message and keeps the property when it saves it. SSim and the MCP's `load_wave_config` read it
  back; any other value of it is ignored. A `Radix` in the file is used over it. The XML comment that said it before,
  `<!-- Silinx radix: c1dec -->`, which ISim drops, is still read, in that exact form. A file with neither reads as before.
* **A marker's time** (#11681; `core/wcfg.js` `markerTimes`): ISim keeps the markers' times in the `.wcfg` in femtoseconds.
  Silinx writes them so, with their unit (`<marker time="15000000fs" …>`, 15 ns), which ISim reads and leaves out when it
  saves the file. A time with no unit is in femtoseconds too, but in a file written by Silinx to 16.1.0, whose times are in
  picoseconds. Such a file is told by its layout: its markers come last, where ISim puts them before the signals; no signal
  has ISim's `db_ref_id`; and nothing is in it that Silinx never wrote. A file with markers and nothing else is the same from
  both, and is read as Silinx's. A file of 16.1.0's that ISim has saved keeps its markers where ISim showed them, 1000 times too
  early: nothing in it says they were Silinx's. Silinx 16.1.0 reads a new file with no markers, the rest as it is.
* **Program asks which device** (#7925, the maintainer's decisions): on a bench of devices each in its folder, Program with
  no device chosen (the toolbar's and the menu's Configure Target Device, the MCP's `program_board` with no `device`)
  programs the device alone on the bench; with several it asks which (a dialog: each device, or every one, Program All;
  the MCP refuses with `device: which device to program: …` and lists them), and never takes one of them on its own; with
  none it says so. Program All (`device` `*`) stays the explicit choice of every device. A lone FPGA whose project holds its
  constraints file is programmed as before (iMPACT's page).
* **There is no project type** (the maintainer's decision, #7925; #6906: no project modes; roadmap #5753): every
  project has the same model and holds whatever a project may (its bench's devices, none, one or several, read from its
  bench and never written, format 6; a device in a circuit placed on the bench counted as the bench's, #7716; their
  folders, the Library, the bench's own modules). Circuit, Single device and Multi-device are only a way to choose what
  a new project begins with: New Project's Start with and the MCP's `start` (`circuit`, `single`, `multi`,
  `list_examples'` `starts`) offer the examples (or a board) that are a circuit, a single device or several devices,
  nothing more; with none chosen, New Project's is Single device (its first card checked) and the MCP's `new_project`
  makes one FPGA's project, the default device's chip (the Basys2-250's, `core/project-defaults.js` DEFAULT_DEVICE) with
  no board (`start multi` alone begins with an empty bench, `start circuit` with no device). Nothing of the choice is kept, and no method or
  property of the code, nor the interface nor the MCP, names, stores or tells apart a type of project: what differs is
  what the bench holds (a device's own flow, a device's folder), asked of the bench. The MCP takes and says none
  since #7925 A2c: `start` is `new_project`'s and `new_project_from_example`'s choice alone, `list_examples` says each
  example's `starts`; no tool takes `profile`, `kind`, `design_only` or `mode` (no alias: an unknown argument), and no
  tool's data says a start, mode, kind or profile (`new_project`: `Empty project 'p' made: no device on its bench`; a
  refusal names the start: `start circuit: a new project begins with no device; give start circuit or a board, not
  both`). Nor does the code derive one (#7925 A3: the profiles' and the modes' modules and Change Mode's plans
  removed; #7892: no kind either, its module core/project-kind.js gone): New Project's three starts are `core/project-start.js`'s
  (its cards' `data-start`: circuit, single, multi), each making its new project as it always did and keeping nothing of
  it; the server's, the browser edition's and the MCP's stores make a project by its `start` alone (`createProject({ start
  })`, `createRefusal(start, template)`: `a circuit starts empty or from a Circuit or simulation-only example (…)`, `multi-device starts
  empty or from a System example (…)`, `a single device starts from an FPGA or a processor board's example: uart-avr is a
  System example (start multi)`). **A circuit's Circuit Type** (#12125, the maintainer's decision; `core/project-start.js`
  CIRCUIT_TYPES): the Circuit card has a choice of its own, Digital (the one chosen at first) or Analog, shown while the card
  is chosen, its place kept while another is, as the Single device card's Device Type; the page keeps its three cards. New
  Project's Example list offers the examples of the type chosen (`core/examples.js` exampleCircuitType: each Circuit example
  of exactly one, the simulation-only ones digital), and an empty project's bench is, for Digital, the breadboard and its 5 V
  supply, for Analog the same with a function generator (FG1) and an oscilloscope (OSC1) above the breadboard, not wired
  (`core/analog-bench.js`): Check Circuit gives no warning of it, an instrument with no lead on anything being one the bench has
  at hand (the circuits' reference, [The checks](user/en/circuits-reference.md#the-checks)), nor does its run. The type is only where the project begins: it is
  not kept, and every part is there in both. The stores take it as `circuitType` and the MCP's `list_examples` and
  `new_project` as `circuit_type`, with `start` circuit alone, one rule and one message (`circuit type analog: a circuit's
  alone (start circuit)`, `no circuit type 'x' (the circuit types: digital, analog)`, `rc-circuit is an example of circuit type
  analog, not digital`); with none given, every circuit's examples are listed and an empty project is a digital one's;
  `list_examples` gives each of a circuit's examples its `circuitType`. The simulation-only examples (#9116, `core/examples.js` SIM_ORDER, named with the suffix
  `-sim`: isqrt-sim; or `-chip`, one made to be a chip: reaction-chip, #11130) begin as a circuit, with no device on their bench, their modules and test benches the bench's own
  (the root's `src/` and `sim/`), simulated and never built: New Project offers them under Circuit, its Circuit Type Digital, after the Circuit
  examples, and opens one on its test bench (its `simTop`'s file, `core/first-document.js`); `list_examples` gives them
  `starts: ["circuit"]` and `simulation: true` (an example's, not a type of project); another start is refused,
  `isqrt-sim is a simulation-only example, with no device: a circuit starts from it (start circuit)` (the MCP's
  `new_project_from_example`: `isqrt-sim is not a single example (it starts with circuit)`). The page says whether the open project's bench holds no device by `<html
  data-no-device>` (`web/js/project-device-flag.js`, the editors hiding a device's primitives there), never by a kind.
  New Project's Multi-device card and Project Properties of a bench of several devices with no top say `Several devices
  on its bench, each its own board: each FPGA with its pins, each microcontroller with its firmware; the project has no
  board of its own.`; no message says "a multi-device project": the refusals and the MCP's texts say what the bench
  holds (`the project 'p' has no bench of several devices`, `with several devices on the bench the project's top is its
  bench`). **A device is placed one way on every bench** (the maintainer's decision, #7925), whatever the project began
  as: it is named as it is placed (its label its device's name and its folder's, said in the console: `fpga: on the bench, its
  Digilent Basys2 (F1, labelled fpga)`), the bench stays open and the project is read again, never opened again, and no file
  is moved. The first FPGA or chip placed on a bench that held none gets its folder (the maintainer's decision, #7925 A3):
  named as it is placed (the MCP's `edit_circuit` `label`, #11289), else by its board (`basys2`; `basys2_2` when the project's root holds a `basys2` already; a chip by its part,
  `xc3s250e`), its constraints file named there on its part (`basys2/constraints/top.ucf`, written once its top is set)
  and no top module; the circuit's drawings and modules stay at the root as the bench's own, its top the bench's, and a
  module goes into the device by its Move to (the MCP's `move_module`). It replaces the move of a circuit's files into
  the first device's folder (#7316). A processor board is named by its device
  (`uno`, `pic`), several at once and the next ones as a bench's devices (`fpga`, `fpga2`); one placed again whose folder
  holds its sources takes that folder's name, its sources back, its constraints file named again when it is there
  (#7570), beside other devices too, its top its device's, in the interface as in the MCP (#8010). Its Undo is *Place
  Device* (*Place Devices*). A **processor board
  alone** (#5756, `core/processor-board.js`) is its one microcontroller device on the bench, its board its bench part's
  (an Arduino, the Explorer 16/32, a Pico, an ESP32: `core/boards-mcu.js` MCU_BOARDS), which no bench of several devices
  has (theirs is `null`). A new one is bench
  only (#7735): its bench holds the board's part, its device, with its language the preferences' default (#7192), and no
  `<name>.sys.json` is written; it starts with a starter program (a blinking LED), a template that is the user's from
  then on, not a top a wizard keeps making (#7189 §5 as amended, #7735). Since #6906 its bench
  changes it, a device placed or deleted (`core/bench-shape.js`): no file is moved (#7925 A3: a second device placed
  beside the first, each in its folder), and a device deleted takes its sources out of the project (said first);
  nothing is deleted from the disk. A processor board, or several devices at once, are placed on a bench as they are,
  whatever files the project holds (the MCP's `edit_circuit` names them as a bench's devices from
  the first operation), and a device placed again whose folder holds its sources brings them back (#7570).
  A **device copied** (#11299, the maintainer's decision; `core/device-copy.js`), by the bench's Copy and Paste
  (`web/js/device-copy-ui.js`) or by `edit_circuit`'s `copy`, is a device of its own, with its own copies of the original's
  files in its folder: its sources, its test benches, its constraints, its program's. Its name is the original's with the next
  free number (`basys2_2`), one no device nor folder of the project has (one named after a folder the project has, a device's taken off: refused, nothing written), or the one that `edit_circuit`'s `copy` gives it (`label`, #11586; one taken or not valid is refused with the reason); its settings name the files of its folder, its drawings their own HDL files, and
  a constraints file kept outside the original's folder is copied into its own. The files and the bench are written all or
  none, as one noted change (#11716), `{ "op": "copy", "from": <the originals' names>, "to": <the copies'>, … }`: one that a stop leaves halfway is finished at the project's next opening, or taken
  back when another program changed the bench since, and the console says so; a file of the copy that another program wrote meanwhile is kept. A device with a file that is no text (or in
  another encoding than UTF-8) is copied all or none too, but not noted; so is one copied beside other operations of `edit_circuit`, and in a project shared live. A top module that is the bench's (#10770, a project saved so) is not copied, said in a warning. No command on the copy writes the
  original's files, nor the other way round. The Library's modules stay shared, listed in both devices' Modules; what was built is not
  copied, but built again; the original's board's USB serial number is not the copy's. The files are in the project as their
  originals are (one out of it stays out). Paste is one command, its Undo taking the files away with the device. A device cut
  and then pasted is that device again, in its folder; one pasted in another project is its board alone. In a Library circuit, whose devices are named by each placement,
  a copy is the board's settings as they are. A device
  with no board (a circuit given a device by `set_design_properties` `part`) is placed on the bench as its chip, its folder the
  chip's (#7925). `set_design_properties` `board` on a project with no device places that board on its bench as
  `edit_circuit` does (`server/mcp-board-bench.js`: the same plan and lines, #7925 A3). **Project Properties** (#6808, `web/js/project-properties.js`) holds
  the project's own Name (renamed as Rename Project… does), Design Properties the device's fields alone, shown on an
  FPGA's device row; the MCP's `set_project_properties` (`name`).
* **An FPGA example on a board that lacks some of what it uses** (the maintainer's decision, #10324): its bench holds, beside the
  board, what is missing, each part wired to the header pin the board's constraints give its port and labelled with it
  (`led[6]`, `sw4`, `digit0`): an LED on each bit of `led`, a logic switch on each of `sw` (where the top reads '0' as on, SW_LOW, a
  slide switch to GND with a pull-up), a push button on each of `btn` (to 3V3 with a pull-down; to GND with a pull-up where
  BTN_LOW), common anode 7-segment displays on `seg`, `dp` and `an`, digit 0 the rightmost, their enables through a 7404.
  They are powered from the board's own 3V3 and GND pins, from a power supply where its headers have no 3V3. None is placed for a
  port on a part of the board's own, for one on no pin, for the LEDs beyond LED_COUNT, nor for other ports (VGA, serial).
  Made with the project only, by New Project (the local server's, the browser edition's) and the MCP's
  `new_project_from_example` alike (`core/board-example-bench.js`), and said in the console; the user changes it as any
  bench. A board that has all of it has its bench as before, the board alone.
  **An FPGA example that shows nothing on the board alone** (the maintainer's decision, #9792: none of its LEDs, its display, its
  VGA outputs nor its serial output on a part of the board's own, so nothing is seen until the user wires parts to the headers;
  a board chosen with its VGA, a "+ VGA" or "+ PmodVGA" one, shows its picture there, #10891)
  is offered as any other, never hidden, and marked: New Project's *Example:* list, with a board chosen, says after its name
  `(shows nothing on this board alone)`; the MCP's `list_examples` with a `board` says it on its line and in its data
  (`showsNothing`, `mark`), and `new_project_from_example` of the project it makes. vga-fpga on a board whose VGA outputs have pins (a connector's, a
  Pmod module's) and whose clock is under a pixel's 25 MHz, with none made there for its pixels (#10609, below: the CrossLink-NX Evaluation Board + VGA
  alone), is marked for that instead, `(no picture: its 12 MHz clock is slower than a pixel's)`:
  no part wired to the board gives it a picture. No mark with no board, on a processor board, nor
  on an example that shows only a part of itself. One rule for all, `core/bare-board.js` aloneMark, computed from the board's
  table (the pins its constraints give the example's ports, its clock), never a list kept by hand.
  When the project's board is changed (Design Properties, Change…, the MCP's `set_design_properties` and `change_device`) and its
  constraints are written for the new board, a bench that is still the one made for the old board, its device's name and settings
  aside, is made again for the new one, those kept, with no warning. A bench the user has changed, or one whose constraints are
  kept, stays as it is, its wires left without a pin said; so does a board alone.
* **An FPGA example's project follows the device and the design flow chosen** (#7930, replacing #6270's and #6898's
  example's own): in New Project, choosing an example (before or after the board, the device or the Preferred Language)
  changes none of them; the project is made for the board and device the user set (None Specified: no board, its chip
  on its bench), its pins the board's and its top's generics the board's clock and levels (#36, #3710; the LEDs' level,
  LED_LOW, #8481: true where the board's own LEDs come first, active low, an example's LEDs then lit at '0'; how many of its
  `led` are the board's own, LED_COUNT, #10321: blinky-fpga's moving light turns back at the last one, six on the Tang Nano 9K and
  20K, three on the OrangeCrab, whose header has no room for the others (#9792; its + VGA board's has, #10934), four on an Arty A7; 8 where they are all on a header or a Pmod, or fewer than four are the board's and a header takes the others; its test bench
  sets in its instance the clock it gives, CLK_HZ, and the levels it drives and reads, BTN_LOW, SW_LOW, LED_LOW, LED_COUNT, AN_LOW, so it
  passes whatever the board's or the bench's, #8122; **gates-fpga, a schematic, has no generic**: where the switches its
  `sw` goes on read '0' when on, the Mimas V2's, the Elbert V2's, the Certus-NX Versa's, the iCEstick's and the UPduino's, and there only, its drawing has
  a 4-bit inverter, `inv_sw`, between its port `sw` and its gates; where the LEDs its `led` goes on light at '0', the
  OrangeCrab + VGA's, the Tang Nano 1K + VGA's (#10299) and every board's whose own LEDs come first and are active low (#9792: the Tang Nano 9K's, 20K's and 1K's, the UPduino's, the
  OrangeCrab's, the MachXO3LF Starter Kit's…), a 2-bit one, `inv_led`, between its gates and its port `led`; its test bench and its Try it stimuli inverted with
  each, #9753, `core/example-levels.js`; Design Properties and Change… draw them or take them away with
  a device's board and say so, and leave a drawing the user changed there as it is; **vga-fpga's pixels' clock** is made by the
  FPGA's own PLL, MMCM or DCM where the board's clock is slower than a pixel's 25 MHz, or faster and no whole multiple of it (#10609, #11055, #11068, `core/example-clock.js`: the iCEBreaker +
  VGA, the iCEstick + VGA and the UPduino + VGA, 25.125 MHz; the GateMate Evaluation Board + VGA, the Cmod A7, the Arty S7, the MachXO3LF Starter
  Kit + VGA and the Elbert V2, 25.2 MHz; HSYNC within 0.5 % of
  31.5 kHz, the pixels' clock within VESA's 0.5 % of 25.175 MHz; and the Papilio One, with its VGA or without, whose 32 MHz would be a picture 27 % too fast: 25.143 MHz;
  the Tang Nano 9K, 20K and 1K + VGA and the Tang Primer 20K + VGA, 27 MHz, 7 % too fast, and the OrangeCrab + VGA, whose 48 MHz halved is 5 % too slow:
  25.2 MHz; the boards of a 25, 50 or 100 MHz clock keep it, 25.000 MHz a pixel, 0.7 % slow, which monitors take for 25.175, and the Tang Nano 4K + VGA
  its 27 MHz, its PLL, the PLLVR, not in Silinx's gowin_pack): such a project has one more source, `vga_clock.vhd`, in VHDL as the example's others, and vga.vhd clocks its pixels
  with it where CLK_HZ is under 25 MHz (37.5 MHz on the Papilio One and the Tang boards, 50 MHz on the OrangeCrab), so the test bench, which gives 50 MHz, runs with the clock past it; the design is in reset
  until that clock is locked (vga_sync.vhd's counters, the pulses and the colour); every other board's
  project is the example's; Design Properties and Change… put it in, change it for another family's or take it away with the
  board and say so, and leave both files as they are when the user changed one there), and in the
  Preferred Language the user set (by default Settings ▸ Device Languages' FPGA one, #7192): its drawings follow it, their
  HDL made again in it, its HDL written by hand stays as the example has it, a VHDL file in the example's own standard
  (its files entry's `vhdlStandard`, #6801), and the console says it (`core/example-language.js` exampleInLanguage:
  "<project>: made from the example <example> in <language>, the project's Preferred Language (the example's own:
  <language>); N drawing(s) made again in it." and "<project>: its HDL written by hand stays as the example has it: <files>
  in <language>; …; new sources are <language>."; nothing said when the language is the example's own). The MCP's
  `new_project_from_example` takes `board` and `language` (default: the example's own), through the same function.
  A board given with no device (an example's copy or an empty project; on the local server, `POST /api/projects`, #8241, and
  in the browser edition, #10276, by one rule, `core/project-defaults.js` boardsDevice) is that board's device (its default variant's)
  and its constraints that device's format, named after its top (an iCEBreaker's `top.pcf` for a top `top`, #8302); the
  example's own board alone keeps the example's device.
  **SystemVerilog is one of them** (#8034's phase 5, the maintainer's D7): no example of its own, every FPGA example
  opens in it as in any of the other three, its drawings' HDL a `.sv` each (SystemVerilog's idiom, `core/sv-writer.js`),
  its HDL written by hand the example's. The examples' tests run in it too (`test/examples-sv*.test.js`): each example in
  SystemVerilog reads with no warning and its testbench passes; built by the Silinx toolchain on every board of its lists,
  its bitstream is the same example's in Verilog byte for byte, with the same warnings; and Vivado builds the examples
  with drawings in SystemVerilog on its boards (`VIVADO_TARGETS`, `test/vivado/examples.test.js`). Xilinx ISE reads no
  SystemVerilog: an example in it is not built by ISE (phase 3's refusal), the exception to the examples' rule that each
  builds with ISE.
* The project's **bench** (#6834, `core/project-bench.js`): every project has one, `bench.circ.json`, the circuit
  that stands for the bench where the circuit is assembled, tested and experimented with. The project is its bench: the Design
  pane's top row is the project's, named after it, its bench's `[Circuit]` badge opening it. A Circuit project's (a full
  breadboard and its 5 V supply wired to its rails when it is made, the Breadboards template's board, opened by New Project,
  #7745; of Circuit Type Analog, a function generator and an oscilloscope too, not wired, #12125; one made from an example, New Project's Start with Circuit, or the MCP's
  `new_project_from_example` start circuit: its top module as a chip of its own on a full breadboard, a clock on clk (50 Hz), a
  slower one (1 Hz) on a tick or a step, through a 7474 that makes each of its periods a pulse of one cycle of clk, so the
  design counts each second once (a design with no clock input: the slower clock itself, #9276), a button on a reset or a command, a switch on each other input bit, a 7447 and a display
  on a 4-bit BCD output, an LED on each other output bit, each labelled with its port, #7044: `core/circuit-module-bench.js`)
  has the project's modules under it, no Design device; a lone FPGA's on
  its board holds the board's part, the board's device row under it (named by the board's short name, its maker left
  out, the device its meta, `Basys2 (xc3s250e-4-cp132)`, #6895, #6903: `core/devices.js` boardShortName, in the task
  trees and `project_info` too; with a device and no board, its own chip, drawn by
  its package: an XC3S250E PQ208 as its QFP, a CP132 as its ball grid, #6840; every device and package of the database
  has one, #6901: `core/circuit-parts.js` packageForm; a package whose balls Silinx knows drawn with its own, its grid,
  its rows' letters and its places with no ball (the 7-series' and Zynq's, by Xilinx's package files,
  `core/package-balls.js`, #8123: the CPG236 a 19 by 19 grid, rows A–W, its 238 balls; the GateMate's FBGA324 by
  Cologne Chip's pin lists, its I/O balls named by their function, IO_SB_A8 at N14, #8124; the ECP5's BGAs by Lattice's
  pinout files, `core/package-balls-pinouts.js`, #8153, generated by `scripts/gen-package-balls-pinouts.mjs`, each file
  checked by its SHA-256: the CSFBGA285 an 18 by 18 grid, the CABGA381's Y2, the CABGA554's rows G and Y with no ball;
  the iCE40's by Lattice's pinout files too, #8159: the CB132 a 14 by 14 grid, its inner ring with no ball, the UWG30 6
  rows of 5, the QN84 its two rows of pads, A1…A48 round its four sides and B1…B36 a step inside, each counter-clockwise
  from its left side's top; the LIFCL-17's UWG72 by Lattice's pinout file, 8 rows of 9, #11573; a Cyclone V SE's U23 by Intel's pin-out file, 28 by 28, #8159; a package those files give
  that its count draws right, a full grid or its corners empty, not written again, #8159), the others' by their count; an FPGA example made with no board, None
  Specified in New Project, the MCP's `new_project_from_example` board `none`, gets around its chip the parts its top needs,
  a clock, switches, buttons, LEDs, 7-segment displays (digit 0 the rightmost, as on a board, #11256), each wired to the pin the example's constraints give it when its
  package is the example's, its top's levels active high, #6898: `core/chip-bench.js`; its clock source at the frequency
  the design is written for (its generic `CLK_HZ`, else its constraints' period, else 50 MHz) and run as the chip's own
  clock (docs/SPECIFICATION.md, #11163), one of a bench made before, at 50 Hz, set to it when the project opens, its version
  before kept, unless the user set it to 50 Hz or wired another part to it (`core/chip-bench-clock.js`); on another package, another
  family's too, the example's pins (its board's device's) are not its own: on a package whose pins Silinx knows
  (`core/package-pins.js`, #8049: every bonded user I/O of a package it ships a device description of, XC3S100E/250E
  CP132, XC3S500E/1200E FG320, XC6SLX9/16/45 CSG324, XC6SLX9 TQG144; else every Spartan-3's, -3E's, -3A's, -3AN's and
  -3A DSP's package's (its 70) user I/O, its input-only pins (IP) apart, and global clock pins (GCLK) by Xilinx's pinout
  tables, `core/package-io-s3.js`, #8212, generated by `scripts/gen-package-io-xc7.mjs` from the Web Archive's copies of
  Xilinx's zips (s3_pin.zip, s3e_pin.zip, s3a_pin.zip, s3adsp_pin.zip, which xilinx.com no longer serves), each checked
  by its SHA-256: a -3AN's pins its -3A's (the same die, its package Pb-free), a Spartan-3L's its Spartan-3's, the
  XC3S500E VQ100's the XC3S250E's (the tables have no column of it); the same pins as the device descriptions' where
  both know them, every board's pins among them; an FG320's and an FG456's balls in `core/package-balls.js`; else every
  Spartan-6 package's user I/O and global
  clock pins by Xilinx's package files, `core/package-io-s6.js`, #8120: the XC6SLX4 CPG196's 106, not its Cmod S6's six;
  else every 7-series' and Zynq-7000's package's (Artix-7, Spartan-7, Kintex-7, Zynq: its 49 packages) user I/O, its
  HR and HP banks' pins, not a Zynq's processor's, and clock-capable pins by Xilinx's package files,
  `core/package-io-xc7.js`, #8057, generated by `scripts/gen-package-io-xc7.mjs`, each file checked by its SHA-256;
  else every Virtex-4's, Virtex-5's and Virtex-6's package's (its 21) user I/O, its IO_ pins, and global clock pins (GC) by Xilinx's package files,
  `core/package-io-virtex.js`, #8212, generated by the same script, its balls in `core/package-balls.js` (an SF363's
  centre empty), the XC4VLX15 FF676, of which Xilinx publishes no package file, by its Virtex-4 pinout guide, UG075,
  `core/package-io-ug075.js`, #11180, generated by `scripts/gen-package-io-ug075.mjs`, which checks the guide against the
  SF363's and the FF668's package files first;
  else the GateMate's (CCGM1A1, CCGM1A2 FBGA324) by Cologne Chip's pin lists, `core/package-io-gatemate.js`, #8124: its
  162 user I/O named by function, IO_SB_A8, as its tools and constraints name them, its configuration bank's, WA, last,
  its clock on CLK0's pin;
  else every Gowin package's (its 6) by Apicula's chip databases, which YoWASP's nextpnr-himbaechel-gowin ships,
  `core/package-io-gowin.js`, #8057, generated by `scripts/gen-package-io-gowin.mjs`: its user I/O, a ball bonded to two
  I/Os once, and its global clocks' true pins (GCLKT);
  else every ECP5 package's (its 40) by Project Trellis's databases, which YoWASP's nextpnr-ecp5 ships,
  `core/package-io-ecp5.js`, #8057, generated by `scripts/gen-package-io-trellis.mjs`: its user I/O and its primary
  clocks' true inputs (PCLKT), each one a ball its package draws (#8153);
  else every MachXO2 and MachXO3 package's (its 20) by the same databases, which
  YoWASP's nextpnr-machxo2 ships, `core/package-io-machxo.js`, #8057: its user I/O, the pins with a configuration
  function (JTAG, SPI, PROGRAMN, DONE…) last, so that the defaults take the others first, and its PCLKT pins; the
  LCMXO3-4300's CABGA400, which Trellis has not, read the same way from Lattice's pinout file (#8212, its SHA-256
  checked, the reader checked against Trellis on the LCMXO3-6900's);
  else every CrossLink-NX and Certus-NX package's (its 12) by Project Oxide's database (gatecat/prjoxide-db at a pinned
  commit, each file's SHA-256 checked; YoWASP's nextpnr-nexus ships nextpnr's chip database, not it), `core/package-io-nexus.js`,
  #9212, generated by `scripts/gen-package-io-oxide.mjs`: its pads with a PIO but those nextpnr-nexus refuses (the data
  sheet's I/O count less its ADC's six dedicated inputs; JTAG_EN, the SerDes's and the D-PHYs' hard pads none), the pins
  with a configuration function last, and its PCLKT pins;
  else every iCE40 package's (its 33) by nextpnr's iCE40 chip databases, which YoWASP's nextpnr-ice40 ships,
  `core/package-io-ice40.js`, #8057, generated by `scripts/gen-package-io-ice40.mjs`: its user I/O and the pads of its
  global buffers (GBIN), each one a pin its package draws (#8159);
  else every Intel package's (the Cyclone IV's, the Cyclone V's, the MAX 10's: its 6) by Intel's pin-out files,
  `core/package-io-intel.js`, #8057, generated by `scripts/gen-package-io-intel.mjs`, each file checked by its SHA-256:
  its user I/O named as Quartus names them, PIN_A8, the pins with a configuration function (a MAX 10's JTAG, DATA0…)
  last, its input-only pins (a Cyclone IV's dedicated clock inputs, CLK1…CLK15) apart, and its clock inputs, their P
  pins first, each one a ball its package draws (#8159);
  else the pins a board of that device wires, its resources', for every board's device; the others, #8057) Silinx
  chooses its pins: a clock on a board's oscillator pin, else on the package's first global clock's P pin (a
  Spartan-3's first GCLK P pin, a Virtex's first GC P pin, a 7-series' first MRCC P pin, a Gowin's first GCLKT pin, an ECP5's or a MachXO's first PCLKT pin, an iCE40's first GBIN pad), the other
  inputs on input-only pins first, the outputs on I/O pins, each in the pins' natural order and only pins the chip is
  drawn with; they are written to its constraints file, in the device's format with the example's I/O standards (but one the
  chip's family does not have, a Virtex-6's LVCMOS33, #10539) and clocks kept, its header saying so, its parts wired to them, and the console says so, to change them in I/O Pin
  Planning (a port given none, a clock with no clock pin known or the pins Silinx knows all taken, stays unwired, and the
  console says which pins it knows, how many and whence, all taken, #8120); on a package it knows not,
  its parts are placed, the LEDs' cathodes on GND, none wired to the chip, and the console's warning says why and what to
  do, its pins placed in I/O Pin Planning, then wired, #8049; the MCP's `new_project_from_example` takes the chip with
  board `none` and its `part`, `package` and `speed`, a plain speed grade by default; Change… a device to its own chip
  of another package chooses its pins the same way, #8078, and Change… from its own chip to a board gives its
  ports the board's pins by Auto-assign from Board, #11829, [SPECIFICATION.md](SPECIFICATION.md));
  a bench of several devices' and a processor board's are theirs (#6477, #6788). It is made with the project (an example's copy
  too: New Project from an example opens its bench first, a processor board's over its program, else its top's circuit,
  else a Circuit project's first, else its Design Summary, #6786, `core/first-document.js`; the MCP's
  `new_project_from_example` says which, `opens`), written when a project of before opens (its version `before-migrate` kept first; not an imported one, untrusted: its files are its own), and it decides what the
  project is (#6906, `core/bench-shape.js`: what it holds, a board placed on a circuit's bench one device, a second
  device a bench of several devices; a device taken off leaves it what its bench then holds, format 6's, nothing deleted: its folder's sources out of the project, asked first, one Undo, #7570, #7588); another board in Design Properties puts the new board's part where the old one was, #6838). It is neither a module nor made into HDL.
* `topSourceType`: none since #5786 (a project of before saved its Top-Level Source Type there: it is dropped when the
  project is read and when it is saved). ISE's `.xise` export says the Top-Level Source Type from the top's file
  (Schematic for a schematic's, HDL otherwise).
* `impl.optMode` and `impl.optLevel`: ISE's Optimization Goal and Effort, and the project's Optimization (#2470):
  `Speed` and 1 **Fast** (the default of a new project, `core/project-defaults.js` `NEW_IMPL`: one mapping, its critical LUTs made shallower, one placement; a project with none is Fast too), `Area` and 2 **Area** (the
  smaller of the usual mapping's netlist and Speed's, one placement), `Speed` and 2 **Speed** (every mapping for speed, the state machines of 8 states or more one-hot, the
  fastest kept; several placements, the fastest kept; on the iCE40, the ECP5 and the Gowin, whose synthesis is the same at
  every Optimization, Place & Route with 10 seeds, 4 over 2000 cells, 2 over 8000, the fastest routed design kept, #9536). `impl.maximum` `true` with `Speed` and 2 is **Maximum** (#9522), offered on the iCE40, the
  ECP5 and the Gowin alone: Speed's synthesis, Place & Route with up to 40 seeds, another one started only while a run as long as
  the longest so far ends within five minutes, never fewer seeds than Speed's; on another device, in ISE's and Vivado's it is Speed. `Area` at 1, of a project made before, is Area.
* `emulator` (#6812, `core/emulator-view.js`): Try it's Watch and oscilloscope for each FPGA's top module, as a board's
  side panel in Try it leaves them, on any bench (#8051: the key keeps its name, no format change): `{ "<module>": { "watch": ["led", "u_u1.q"], "scope": { "ch1": "tick", "ch2": "led(0)",
  "tdiv": 1e-7, "vdiv": 1, "source": 1, "level": 1.6, "edge": "rise", "mode": "auto" } } }` (each signal by its name
  from the top; absent: none). The MCP's `set_process_properties` sets it (`emulator`).
* **Documents' formats** (#4756, #5906, `core/doc-envelope.js`): silinx.json and each of Silinx's own documents (the
  drawings `.sch`, `.fsm`, `.asm`, `.tt` / `.bool`, `.pn`, `.circ`, `.regs`, and `.sym`, `.sys`, `.stim` `.json`, the
  versions' index) carry a version, and some a `format`. One a newer Silinx saved opens read-only, said in the console,
  and is never written back in the older format (the server's and the browser's stores refuse it: a 409). A project
  whose silinx.json a newer Silinx saved opens read-only as a whole (#7190): its editors read-only, nothing of it
  written (its description, its files: a 409; but `build/`'s outputs), not migrated when it opens. One in an
  older format is read through its migrations (`migrate[n]`: version n to n + 1; the schematic's in its own reader) and
  said in the console's information; it is written in the new format on its next save, never on open, a version of
  the project (`before-migrate`) kept first, or a warning that it could not be (#10853). The MCP's `project_info` says the same (`documents`).
* The project's **versions** (#5740) are kept in its hidden folder `.silinx/versions/`: `texts/<sha-256>` (each text
  once), `v/<id>.json` (each version's own record) and `index.json`, written after them, atomically. A change of the
  versions runs under the project's lock (the local server's processes, a lock file with a stale timeout; the browser's
  tabs, a Web Lock; IndexedDB, one transaction). An index read back is checked (#5908): an entry that cannot be read is
  left out and the others kept; a damaged index is set aside (`index.json.damaged-<time>`), never written over, and
  rebuilt from the records, said in the console and by the MCP's version tools; a version's number is never given again.
  In the browser edition the versions are a key's, not the project's name's (#10557: `silinx.versionKeys` in localStorage;
  the name itself until a rename or a delete): Rename Project gives the key to the new name, and the old name, as a deleted
  project's, a new one, so a new project never has the versions of one before it. What the storage refuses to move or
  delete is said in the console.
  The project is read for a version, as for a merge, with none of its files changed meanwhile (#9931,
  `core/file-bytes.js` readWhole): its files (their sizes and dates) and its description the same after the read as
  before it, else it is read again, a few times, then refused (a 409), saying what changed; a build's outputs never hold
  it back. A file that is there and cannot be read is said by its name, never left out. A version saved on its own that
  is refused so is tried again later, with nothing said, and a project of before is then migrated at its next opening.
  What this does not see: a write that leaves a file's size and date as they were (a disk whose dates are coarse), and a
  command's several writes with a pause between them.
  A project exported (Export Project (.zip)…), put in a link or shared by the MCP's `share_project` is read the same way
  (#9937, `server/whole-read.js`, `web/js/whole-local.js`), in both editions: the zip holds the project as it is at one
  moment, each file byte for byte (#10084; the bench without its boards' serial numbers, #8232). A shared project's file that cannot
  be read is left out, with a warning.
  The project row's menu has Save Version… and Versions…, and a module's row (a drawn module's: its drawing's) and a
  file's have Versions… (#6529, `core/versions.js` fileVersions): the versions that changed that file, newest first,
  each with what it did to it (added, changed, removed), Open (read only), Compare (with now) and Restore (that file
  alone, the project kept as a version first); the MCP's `versions` with a file.
  A file that is not UTF-8 text (a picture, a source in Latin-1) is kept as its bytes, in the record's `bytes` beside
  its `files`, and restored byte for byte (#9292): the versions' dialog names it with Restore alone, no Open nor Compare.
  One of more than 8 MB, or past 16 MB of them in a version, is not kept: the record names it (`left`), and Save
  Version…, the list and the MCP say so. A restore neither writes nor removes a file that the version, or the one kept
  before the restore, does not hold, and says which. A restore reads the project, keeps it and writes under the project's lock (#9324): another
  writer's write is in the version kept before it, or comes after it and stays; the browser, with no lock, reads it again
  before writing, and begins again when it changed (after five times, refused). A record with no `bytes` is an older Silinx's: what it left out (a
  file that is not text, one its `silinx.json` lists and its `files` lack) is taken as not held.
* Generated implementation output lives in `<project>/build/` (ISE work dir), bitstream `build/<top>.bit`; no source is
  made there (#6271: Add Source, Duplicate and the MCP's `new_source` share one check, `core/ident.js`
  newSourceRefusal, "build/ is written by Silinx itself.").
* **A simulation's coverage is not stored** (#8661, the maintainer's decision taken with the phase): it is kept with its
  run, in memory, as the waveforms are, and made again at each Simulate (`docs/SPECIFICATION.md`, Coverage of a test
  bench's simulation); nothing in silinx.json nor in the project's files. Its cover points are comments of the sources
  (`-- @cover <name>`). Merging several runs' coverage (test benches, seeds) is the regression's, the roadmap's phase 3.
* **Import Project…** (File menu, #3703, #3965, #8837): no Software: row; one **Project:** row, a **Choose…** button
  whose menu opens the folder's picker (**Folder…**) or the files' (**.zip / .xise file(s)…**: a .zip, or an ISE
  project's .xise with its sources), each its own since a browser's picker takes a folder or a file, never both; the row
  is a drop target for either (a folder dropped read through its entries, its files given the paths the folder picker
  gives). Beside the button, what was chosen: the folder's name and its file count, or the file's name; the Project name,
  when empty, made from it (`core/project-software.js`'s project file for an ISE folder, else the folder's or the file's
  name: `core/project-name.js` projectNameFrom).
  **The format is found in the files** (the maintainer's decision, #8837; `core/project-software.js` detectProject, the
  dialog's and the MCP's `import_project`'s, with the same messages): `silinx.json` → Silinx; a `.xise` → Xilinx ISE; a
  `.xpr` → AMD Vivado; a `.qpf` or `.qsf` → Intel Quartus. The dialog says what it found ("Xilinx ISE project:
  traffic.xise"). Several kinds, three shapes, told by the `silinx.json`'s text (#8849, `core/project-software.js`
  describesFiles; the dialog reads the folder's `silinx.json`, or inflates the zip's alone):
  A. a `silinx.json` that describes its own files (a `files` list: a Silinx project) with a `.xise` beside it: the Silinx
     project, taken over the others, and the dialog says so ("Silinx project: silinx.json (silinx.json taken over
     traffic.xise)"); the `.xise` is not imported, unless the project's `files` list it, then imported as any file of it;
  B. a `.xise` with a `silinx.json` of Silinx's settings only (no `files` list, or no JSON): the ISE project, the
     settings (board, stimuli, language, VHDL standard, implementation options) merged into it, as an ISE project
     exported by Silinx brings them ("Xilinx ISE project: traffic.xise (silinx.json's settings with it)");
  C. a `silinx.json` alone (whatever its text) a Silinx project, a `.xise` alone an ISE one; then a `.xise` over a `.xpr`
     or a `.qpf` / `.qsf`.
  The import itself takes the same (`server/project-zip.js` importProjectEntries, `web/js/project-store.js`
  projectFromZip: `core/project-software.js` projectFile), and an ISE import takes a `silinx.json`'s settings whatever
  chose it (the MCP's `format: 'xilinx'` on shape A too). An ISE schematic with an element that has lost its name (a
  port, a signal, a wire…) is left out and said to be damaged, by what has none (#11423); the others are read. ISE's own outputs are never imported, whichever the format: an
  ISE import leaves out `core/project-software.js` ISE_OUTPUT (the browser edition's, its binary files); a Silinx project's import only ISE's own (`.ngc`, `.ncd`,
  `_xmsgs/`, `xst/`, `_ngo/`, reports…: `core/project-software.js` ISE_ONLY_OUTPUT), not ISE_OUTPUT's other files a
  Silinx project may hold (an iCE40's `.pcf`, a `.xml`, a `.html`, a `.bin`, a `.log`); both silently. A zip one of whose
  files is not the one it was made with (its CRC-32: a bad download, a failing disk) is refused whole, the file named, and
  nothing is made of it (#11404). Every other file
  keeps its bytes, a picture or a source in another encoding than UTF-8 too; in the browser's own storage, which keeps
  text only, a binary file is left out and the console says so ("docs/logo.png: not imported: the browser's storage keeps
  text files only", #9322). The description keeps `capture` (a project of before's: a device's is on its bench's part, #11281) and the fields this Silinx does not know (#9331); its paths
  stay checked and it never makes the project trusted. The shallowest project file is the
  project's; two of one kind side by side (two `.xise` in one folder) are refused, which one not guessed: "2 Xilinx ISE
  projects side by side (a.xise, b.xise): choose one, its .xise with its sources, or a folder that holds only it." An AMD
  Vivado or Intel Quartus project is refused, not yet ("Silinx does not read or write an AMD Vivado project (.xpr)
  yet."); no project file is refused with what is looked for ("No project found: Silinx looks for silinx.json (Silinx),
  a .xise (Xilinx ISE), a .xpr (AMD Vivado), a .qpf or .qsf (Intel Quartus)."). A refusal is said in the dialog and in
  the console (`ERROR: Import Project: …`), and Import stays disabled until a project Silinx reads is chosen. An import that
  replaces a project backs it up first, to put it back if the import fails; with no backup and no `.trash` folder (the
  browser's storage) it stops before anything is deleted, its error saying why (#9298).
  The import itself is the same for a pick and a drop: a folder made the zip of its export (`web/js/wizards.js`
  zipFolderSelection: a Silinx project's build folder and hidden files, an ISE project's outputs left out), then the
  server's import, its lines in the console. The MCP's `import_project` takes the same (a .zip, a .xise in a folder of
  its own, a project folder of the exchange folder), its format found the same way, its optional `format` (silinx,
  xilinx) winning when given; a `.xise` given is that ISE project's.
* **Merge Contribution…** (Project menu, #4206, #8841): its first window has Import Project…'s chooser
  (`web/js/project-chooser.js`): one **Contribution:** row, a **Choose…** button whose menu opens the folder's picker
  (**Folder…**) or the file's (**.zip file…**, one .zip), the row a drop target for either; beside the button, what was
  chosen (the folder's name and its file count, or the file's name). The contribution must be a Silinx project, found as
  Import Project… finds a project (`core/project-merge.js` contributionProject, on `core/project-software.js`
  detectProject), the same for the window and the merge (contributionOf: the MCP's `contribution`, the server's and the
  browser's merge): its shallowest `silinx.json` is the project's, taken over a `.xise` beside it and said ("Silinx
  project: silinx.json (silinx.json taken over traffic.xise)"); refused, in the window and in the console
  (`ERROR: Merge Contribution: …`), with **Compare** disabled until a Silinx project is chosen: another software's
  project ("the contribution is a Xilinx ISE project: only a Silinx project (its .zip or its folder) is merged"; an AMD
  Vivado's, an Intel Quartus's), none ("the contribution has no silinx.json: it is no Silinx project"), two Silinx
  projects side by side (Import Project…'s message), a file dropped that is no .zip ("notes.txt: not a .zip (choose the
  contribution's folder or its .zip)"). Then the merge as before: a folder made the zip of its export
  (`web/js/wizards.js` zipFolderSelection), its comparison's window, the conflicts, Undo Merge. The MCP's
  `contribution` takes the same: a .zip or a folder of the exchange folder.

**A register map both changed** (#10555) is merged by its registers, as a drawing by its objects, in Merge Contribution…, a
pull and Merge Branch…; a register added there at an address used here moves to the next free one, with a warning in the
console and in the MCP's result (`moved`). The rules: SPECIFICATION.md, "Two versions of a map merged".

**Undo Merge after a merge that stopped halfway** (#9323, `core/merge-undo.js`; a file that cannot be written, a crash):
a finished merge is undone whole, and refused when the project changed since. One that did not finish, or an undo that did
not, is undone file by file: what is still as the merge left it is put back, and a file made, changed or deleted since
stays as it is, the console naming it ("WARNING: Undo Merge: changed since the merge stopped, kept as now: …"); the same
for `silinx.json`, field by field, a file added since still in the project. The MCP's `undo_merge` does and says the same.

**A file renamed only in case by what comes from elsewhere** (#9290, `core/case-renames.js`): a contribution merged, a
merge undone, a version restored and a pull through GitHub's API compare the files by the project's own spelling, so that
`Counter.vhd` here and `counter.vhd` there are one file, whose content is merged, taken or kept as any other's. A name
(a file's or a folder's) that only the other side changed is then taken, as a rename: said as one ("renamed", in Merge
Contribution's window and line, the MCP's `renamed`), a folder's with all it holds. With no common ancestor the project's
name is kept. A pulled file that would be written over one of the project's own, its name in another case, is a conflict:
nothing is pulled. A file that a merge, its undo or a restore removes goes to the `.trash`.
A file that is not UTF-8 text, in the project or in the contribution (a source in Latin-1), is not merged (#9316): the
project's stays as it is, byte for byte, and the merge says so.

**A source that is not UTF-8** (`core/file-bytes.js`; Latin-1, as ISE and older editors on Windows write it) is read with
its accents, one character for each byte, and written back in the encoding it has (#9321, #9326): by an editor's save, by
the commands that rewrite or copy a source (Rename Module, a signal's rename, Duplicate, Make Local Copy, another board's
values in the top's generics) and by the MCP's tools (`write_file` and those of these commands), so that only what was
changed changes. A character that its encoding does not have makes the whole file UTF-8, every accent kept, and the
console (the MCP's result) says so, with the character. A new file is UTF-8, and so is one whose text has no accent left, or whose bytes would be read as another text in UTF-8.
What Undo, a restore, a merge or a pull puts back is written as it was, byte for byte.
A text file that comes in through the import gate (a project imported, Add Source, a clone, #9361: `core/import-gate.js`) is
read the same way, with a warning ("…: not valid UTF-8: read as Latin-1, its accents kept"); where only its text is kept (Add
Source, the browser's own storage) it is UTF-8 from then on. An XML that is not UTF-8 is refused still. The browser's own storage keeps
text only, which has no encoding.

**A rename that fails halfway** in the browser edition (its storage or the disk full) is taken back, and its error said: a
file renamed in its case alone, which goes through another name, has its name again (#9798), and a project whose old entry
cannot be removed from the browser's storage is there under its old name only (#9799). When it cannot be taken back, the
error says which name holds the complete file or project.

**A change that a stop leaves halfway** (#11406, #11407, #11517; the local server ended by a crash or by hand, `server/change-note.js`): a
rename, a move or a deletion moves the file or the folder first, and a new source is written first, the description saved after, so it is noted before its first step
and the note removed after its last. A note that is still there is settled the next time, and the console says so ("Project "A": the
rename of src/a.vhd to src/b.vhd, stopped halfway, was finished."):

* a file's or a folder's: `.silinx/change.json` in the project, `{ "version": 1, "op": "rename", "from", "to" }` or `{ "version": 1,
  "op": "delete", "path" }` or `{ "version": 1, "op": "add", "path" }` (a new HDL source; no other file is listed in the description), settled when the project opens (the MCP's tools too) or before its next such change. The file under its
  new name only, or gone: the description is made to say so; a new source that is there, whole, is listed, and one that is not was not written; the file of a rename or a deletion still at its place: nothing was done, and the description (its
  bench's device too) names it as before. When the description cannot be saved, a rename is moved back, with a WARNING; when it cannot be moved back either, or a deletion or a new source
  cannot be said, the note stays for the next opening and a WARNING says why and what to do: the file to close, to give its rights back or to free space for (#10853). A note deletes
  no file, and touches none out of the project nor a hidden one; a deleted file is in the workspace's `.trash`.
* a project's: `project-renames.json` in Silinx's configuration folder, never in the workspace, `{ "version": 1, "renames": [{ "ws",
  "from", "to", "via", "ino", "id", "key", "trusted" }] }`: the workspace, the two names, the hidden folder a change of case goes through, the
  folder's number on the disk, the project's id, the key of its trust record and whether it had one. It is settled when the projects are listed, one opens,
  or before another is made, imported, cloned or renamed: what is not done yet (the folder's name, `silinx.json`'s, the trust record, the back-ups', GitHub's) is
  done, and when a step fails all of it is taken back, with a WARNING; GitHub's record alone, when it cannot be moved, takes nothing
  back, its WARNING said as the project opens (#10853). When taking it back fails too, the note stays, to be tried again, and a WARNING
  says so each time the project opens, under the name its folder has (any project, when the folder has the hidden name), with what
  could not be put back and what to do with it (#10853). **A note gives no trust**: it moves the record that
  the project's old folder has, if it has one, and only to that very folder (its number and its project's id); another folder at the new name ends
  the note with nothing done. With another folder at the old name, the project's own at the new one gets its record, if it had one, and the
  note ends; the folder at the old name gets none. Taken back, the project has its trust record under its old name again, and none is left under the new one; when its folder cannot be put back, the record stays with it, under the new name.

**Rename Module** (#11544, `core/whole-change.js`), which changes several files, is one change with one note, in the local server, in the
browser edition and for the MCP's `rename_module`. It is worked out first, with nothing written; then the whole of it (the files moved, each
file's text before and after, the description's fields) is noted, written, and the note removed. The page asks for it in one request, so a tab
closed meanwhile stops nothing. The note is `.silinx/command.json` in the project, `{ "version": 1, "change": { "op": "module", "from", "to",
"moves", "writes", "removes", "settings" } }`; the browser edition's is in the browser's storage, out of the project. A note still there when the
project opens, or before its next change noted so, is settled, and the console says so once:

* **finished**, when no other program changed its files since, or those changed have the module's new name, or no longer name it;
* **taken back**, with a WARNING naming them, when a file changed since has the old name, or when a step fails;
* **left as it is**, with a WARNING naming them, when files changed since are on both sides, or a file was made at a path the rename moved from or to,
  or taking it back fails too (its note then stays, for the next opening).

**A module's move or copy from one place to another** (#11608, #11619, `core/library-moves.js` `asMove`) is one noted change in the same way, asked for in
one request: Move to Library, Move to ▸ a device, the bench or the Library, Make Local Copy, a row dragged with Option / Ctrl, and the MCP's
`move_to_library`, `move_module`, `make_local_copy` and `copy_module`. Its note is `{ "op": "move", "from": <the module>, "to": <a device's name, "bench" or
"lib">, … }`; one that moves no file is a copy, named `<module>_<place>`. A test bench that a drawing moved to the bench leaves out of the project, its file
kept, is in the note's `left` (its path, language and role: 1000 at most, the project's own files), not the project's whole list. It is settled as above,
and the console says "Project "A": the move of the module debounce to the Library, stopped halfway, was finished.", or "the copy of the module debounce to
basys2". A module moved keeps its name, so a file that another program changed since is told by the paths it has: a drawing that names its HDL file where
it was, or not yet where it goes, has the move taken back; any other is left as it is and the move finished. A copy is told as a rename is, by the name
that its place's files instantiate. A Library module only given to a device or the bench by reference is one file's write, not noted.

**Implement in…** (#11672, `core/implement-in-apply.js`), a chip of the bench into a device of it, and the MCP's `implement_in`, is one noted change in the
same way: the bench without the chip, the module's files moved, copied or listed, its code made in the device's language and the constraints file with its
pins, asked for in one request. Its note is `{ "op": "implement", "from": <the module>, "to": <the device's name>, … }`. It is settled as above, and the
console says "Project "A": the implementation of the module inv in basys2, stopped halfway, was finished." A bench that another program changed since is
told by the chip: on it still, the change is taken back; gone, it is finished. A constraints file changed since is told by the pins' lines: one without
them has the change taken back. Neither is written over. In a project shared live it is made step by step, not noted.
In the interface it is one command, **Implement in** (#11718): one Undo of the project puts the chip and its wires back on the bench, the module's files where they were and the constraints file
as it was, and Redo makes the same files again. A module still used is asked about before the command, so that a question cancelled leaves no step. An Undo that would write over a file
changed since asks first, as every command's.

**Remove of used Library modules with Make Local Copies** (#8231, #11672, `core/remove-copied.js`), and the MCP's `remove_from_project` and `delete_file` with
`in_use` `copy`, is one noted change in the same way: the copies, the uses in each place, the bench, the sources out of the project and, when asked, their files
deleted. When a step cannot be made, a file that cannot be deleted too, nothing is changed. Its note is `{ "op": "remove", "from": <the modules, "a, b">, "to":
"lib", … }`, with the files put out of the project (a drawing's, its file kept) in `aside`, 1000 at most, the project's own. It is settled as above, and the console says "Project
"A": the removal of debounce, with local copies, stopped halfway, was finished." A module's file changed since by another program stays, and the removal is
taken back.

**Convert to Schematic** of a module (#225, #11711, `core/hdl-to-sch.js` `writeConversion`), and the MCP's `convert_module` to `schematic`, is one noted change in
the same way: the schematic, the module's HDL file generated from it, and the file of several design units without the module, so that a module's code is
never in no file. Its note is `{ "op": "convert", "from": <the module>, "to": <the schematic's path>, … }`, with in `roles` the roles its new files take from
the file they come from. It is settled as above, and the console says "Project "A": the conversion of the module g1 to a schematic, stopped halfway, was
finished." An HDL file that another program changed since and that still has the module as it was written, or a schematic of that name made meanwhile, has
the conversion taken back; a file that has the module no more has it finished. Neither is written over.

**A device renamed** (#7529, #6683, #11712, `core/device-rename.js`), alone or beside others, in its Properties, by Rename Folder on a lone device's folder, and by the MCP's
`edit_circuit` and `rename_file`, is one noted change in the same way: its folder moved whole, the drawings' links to its HDL files, what the project keeps by its name (its
ticks, its model, the stimulus files) and the bench, so that its folder never has one name and the bench another. Its note is `{ "op": "device", "from": <the device's name>, "to":
<its new name>, "folders": [[from, to]], … }`, several devices renamed in one save as "a, b" to "c, d". It is settled as above, and the console says "Project "A": the rename of the
device basys2 to main, stopped halfway, was finished." A bench or a drawing that another program changed since and that still has the device's old name or its old
paths has the rename taken back; with the new ones, it is finished. Neither is written over. Two renames in one save where a device takes a name another had just before, and an
`edit_circuit` that also places, copies or removes a part or changes a device's language, are made step by step, all or nothing, and not noted.

**Change… of a device** (#7604, #11713, `core/device-change-apply.js` `changeNoted`), an FPGA or a processor board, alone on its bench or beside other devices, and the MCP's `change_device`, is
one noted change in the same way: the bench with the new board, its folder with its new name, its constraints file, its top's generics, its drawings' HDL in its new language, and the
firmware built for the old chip deleted. Its lines are said only once it is written. Its note is `{ "op": "change", "from": <the device's name>, "to": <its name now>, … }`. It is
settled as above, and the console says "Project "A": the change of the device basys2, stopped halfway, was finished." A bench, a drawing, a source or a constraints file that
another program changed since and that still has what the change takes out of it has the change taken back; it is not written over. Of an FPGA alone on its bench the change also sets
what Design Properties does (`core/design-target.js` `setTarget`): the project's board, device, toolchain and language, its device's folder, gates-fpga's inverters and stimuli, vga-fpga's
pixels' clock, and an example's bench made again. The documents open in the project's folders are saved and closed before, and opened again after. Design Properties itself (the dialog, and the MCP's
`set_design_properties`) is made step by step, and not noted; so is a change in a project shared live. There too, one that fails halfway is taken back
whole and leaves no Undo step: while it is shared, or a command
of the page's runs, the project is read again as it is on the disk, never as an opening, which would write its bench (#11854).

**A device's language** (#7192, #11714, `core/device-language.js`), changed in its Properties on the project's bench, is a command of the project, **Change Language**, and one noted
change in the same way, `{ "op": "change", "from": <the device's name>, "to": <the same>, … }`: the bench with the new language and its drawings' files made again in it. The bench's
edits not saved yet are saved first, and are not part of it. One Undo of the project puts the bench and the drawings' files back, and Redo makes the same files again; a source written by hand is
never touched by the change, its Undo or its Redo. The bench stays open meanwhile and keeps its own Undo: after the language's, the next Undo takes back the bench's edit made before
it. The MCP's `edit_circuit` makes the same noted change when a device's language is all it sets; beside other operations it is all or nothing, and not noted. In a project shared live the
language is an edit of the bench, as any other, and the drawings' files are made again after it: neither one step nor noted.

**The bench's own Undo and the project's** (#11787, `web/js/kept-steps.js`). An edit of the bench (a part turned, a wire drawn) is a step of the bench's own Undo; a command (a device changed, deleted
or placed, a lone device renamed, its top set, a module moved or removed) is a step of the project's. With the bench in front, Undo takes back the latest of the two and Redo makes again the earliest, by
when each was first made, one at a time: after an edit, a command, an edit and a command, four Undos go back through each state, the files too, and four Redos come back. The bench keeps its own steps
over a command that closes its editor and opens it again, over that command's Undo and Redo, and when its tab is closed and opened again: they are given back when the file opens on the very circuit they
left. After a command the circuit is another one, and they come back with the command's Undo. A command cancelled, refused or failed with nothing changed drops none. A command that changed the bench drops the edits undone before it. A new edit drops them too, and with
the bench in front Redo no longer makes again a command undone before that edit, even once the edit is undone. An
edit undone back to a text the file had writes that very text. Undo with no step left on the bench goes on to the project's older commands. The steps are dropped when another program, the MCP or another
tab changes the file, and when the project is closed; a project followed or shared live keeps none, its Undo the shared one. They are in the page's memory alone: the last 20 closings, 16 million
characters in all. Every digital circuit (`.circ.json`) is the same; the other drawings start with no steps when a command opens them again.

**A file renamed** (#11753, #11754, `core/file-rename.js` `renamePath`), by Rename in the Files view and the Design pane and by the MCP's `rename_file`, takes with it what names
it: the drawings' links to an HDL file, and the paths the bench's devices hold (`core/bench-paths.js`): a device's constraints file, alone or beside others, a Zynq's PS program and
register map, and the program a microcontroller runs, whose firmware is named after it (`uno/build/other.hex` is `other.asm`), a Python board's by its path. A program renamed to a
file of another kind, moved out of its device's folder, or of whose name the folder has two sources, leaves the firmware as it was; so is a `.hex` kept outside `build/`, the user's own. A file that nothing names is renamed alone; else it is
one noted change in the same way, `{ "op": "file", "from": <the path>, "to": <the new one>, … }`, and the console says "Project "A": the rename of uno/src/other.asm to
uno/src/prog.asm, stopped halfway, was finished." A bench or a drawing that another program changed since and that still has the old path has the rename taken back. A folder's rename
(Rename Folder…, the MCP's `rename_file`) takes the same with it and is one noted change too (#11715), `{ "op": "folder", "from", "to", "folders": [[from, to]], … }`: that folder alone moved, and
the drawings and the bench that name its files written. In a project shared live the owner's page does it for an editor's rename (`core/collab-files.js`).

**A program deleted** (#11753, `core/file-delete.js` `deletingFiles`): when the program set as a microcontroller's top is deleted in Silinx, the device has none set from then on (its part's `firmware`
taken out of the bench), and its build finds its program as for a device that never had one set. So does every way of deleting it: the Files view's Delete File… and Delete Folder…, Remove with
its files deleted (alone, or with a Library module's local copies made), the MCP's `delete_file` and `remove_from_project`; the console and the tools say "uno: its program uno/blink.asm is deleted: no
program is set as its top now." It is one command: one Undo puts back the file and the top. The file goes first, then the bench: a stop between the two leaves a program that its build says is not there.
A program with another source of its name in the folder, and a `.hex` kept outside `build/`, leave the bench as it was. Removed from the project with its file kept, the program is still the top, and
is built. In a project shared live the owner's page does it for an editor's deletion. A program gone outside Silinx stays set, and is refused by its name (docs/SPECIFICATION.md).

**A device deleted from the bench** (#7570, #11717, `core/device-remove-apply.js`) is one noted change too, `{ "op": "off", "from": <the devices' names>, "to": "bench", … }`: the bench without
them and their folders' sources out of the project. With the MCP's `delete_folders`, `"drops": [<their folders>]` go to the workspace's trash last, once the rest is written: a stop before it leaves
them whole. One left halfway is finished at the project's next opening; when another program changed the bench since and it still has the device, it is taken back, or, when the folder is in the trash already,
left as it is, and the console says so. A device deleted beside other operations of `edit_circuit` is all or none, not noted.

When a change's bench no longer holds one device alone, the settings which that device leaves to the project (its language, its standard) are finished with it (#11716).

A file that another program changed is never written over: not at the settling, nor by a rename or a move whose files change while it is worked out, which is
refused with nothing done. In a project shared live the rename, the move or the copy is made step by step, into the shared document, and is not noted; nor is one of
more than 8 million characters, its texts of before and after together.

In a project shared live a device that has files is renamed by the owner alone (#11641): its folder is its name, and the owner's rename moves both.
An editor's is not written, the bench put back at everyone and the owner told: `bench.circ.json: an editor's change not written: the device d2 is renamed
by the project's owner, its folder with it` (`core/collab-shared.js`, the page's and the MCP's). The editor is told the same reason as it renames
it (#11688), in its own console and by `follow_project`'s write: `bench.circ.json: your change is not written, and is put back: the device d2 is
renamed by the project's owner, its folder with it`. An editor adds, moves and removes devices, and
renames one that has no file yet.

A note is settled only on the computer that wrote it, in the folder it wrote it for: it is signed with a key of the configuration folder
(`note-key.json`), for the project's folder by its number on the disk. One that came with a folder copied into the workspace, a pull or
a branch does nothing, and is removed.

A note that cannot be written (a full disk) does not stop the change.

**A power cut** (#4758, #11552; `server/flushed.js`) loses what was written and not flushed to the disk yet. So a project's file, its
versions and its notes are flushed before they are renamed into place; so are the configuration folder's records (the trust, the
renames), the settings, the parts library and the GitHub clones' records; and every file of a new, imported or cloned project before its
folder is moved into place. The folder a file or a project is renamed in is flushed after it, but on Windows, which flushes no folder. What git itself writes in a project that is there already (a pull, a change of branch) is not flushed by Silinx: git has it still.

**The settings or a record that cannot be read** (`server/damaged-files.js`): what it held is taken as none (the settings at their defaults,
no project trusted). The file is kept beside, as `<file>.damaged-<time>`, before the next change writes a new one, and the console says it as a
project opens; one that cannot be kept is not written over, and the change is refused.

**Undo and Redo of the project's commands** (`web/js/history.js`): a command that changes the project is one step. A
file or a folder it renamed is renamed back by Undo, and again by Redo (#9289), never written again from its text, so
that its bytes stay as they are; a folder that has got other files since leaves them where they are, and its own go
back one by one. Paths are compared as the project spells them: a change of case alone (`rtl` to `RTL`) is a rename as
any other, though a case-insensitive disk (macOS, Windows) and the browser edition take both names for one; on a
case-sensitive disk that holds both they are two folders. A file is never removed by a name that another file answers
to, and one that Undo or Redo removes goes to the workspace's `.trash` (the browser's own storage has none). A file that
the command deleted or wrote over comes back byte for byte (#9291): one whose text would not give its bytes back (a
picture, a source in Latin-1: `core/file-bytes.js`) is kept as its bytes, and written as them; in a project shared live
it comes back whole or, changed since, is a conflict, never merged as text. The browser's own storage keeps text only.
`silinx.json` that another writer changed since the command (the MCP server, another tab) keeps those changes (#9325):
Undo takes back what its command changed in it, and Redo makes it again, field by field, the files by their paths, as a
page's save merges its own (#4726); a field that both changed is the step's. A file that Undo or Redo should remove and cannot (another
program holds it, a folder not writable) stays, the rest done, and the console says so (#10854): "WARNING: New Source: src/new.vhd could
not be removed (…): it stays in the project's folder." A source that another writer adds or removes
while the command still runs is not the command's either (#10532): Undo and Redo leave it in the list, or out of it, as that
writer did. Two limits: what a command has the server do (a KiCad import, a pull, a merge, a version restored) is
the command's whole, and a property that another writer changes while it runs is taken as the command's. An Undo or a Redo closes and opens again the
open documents of the files it wrote, its own project's only: another project opened meanwhile has none of the first
one's documents, and its own stay open (#9391); so with a version restored, a merge, a pull, Rename Signal and the
files changed on the disk. A schematic or a symbol still opening when its project
is left is not opened, the next project being another one or the same one opened again (#10310).

A project's files are read by the same rules wherever it is kept (#9761, `core/project-read.js`): on the local server's disk,
in the browser's storage and in the folder the user picks. The path is a file's of the project (no `..`, no backslash),
its folders and its name spelled as the project spells them, each folder's names listed once in a call; a file that is not
there is said by the path asked for, and a source that is not there is missing, its text empty. The sources read together, for
a check or a simulation, are found by the same spelling: one that `silinx.json` spells in another case than its file is that
file. Where two files' names differ only in case, the exact name wins, and neither is written over nor deleted through the
other. A project is read, and listed, with what its bench holds, so Open Project's list says its board, or that it has no
device; a project of format 3 not opened yet, whose bench is still in `bench/`, with that bench's. A hidden file or folder (`.git`, `.env`; a
short Windows name that may be one's, `GIT~1`) is no part of the project: never read, written, renamed nor deleted as one.
One that a project of before has in the browser's storage may be deleted there, where nothing else could remove it.
A text is read without its byte order mark, which the file keeps when it is written again.
A file of `build/`, a run's output, is never among the project's files, and is read back by its path.
What is refused is refused in the same words and with the same status wherever the project is kept: 400, what is asked for is
wrong (a path, a name, a top module or a simulation top that is no identifier); 404, not there (a file the user deletes too,
but not one a command's own step removes); 409, a name taken, or a document or a project of a newer Silinx; 412, changed
meanwhile; 422, a damaged project. A project of before kept in the browser or in a picked folder whose top is no identifier
still opens and is changed, that top left as it is. Each place adds its own checks: the server refuses a link out of the
project, or to a hidden file. What still differs between the three is listed in
`test/stores-table.test.js`.

Its files and its description are written by the same rules too (`core/project-write.js`). A file is refused before anything is
written: by its name, at a folder's name or inside a file (`notes.txt/a.vhd`; one a project of before has is still read, written and
moved), over a text its writer had not read, or over a drawing saved by a newer Silinx. A version of the project
is kept before a document's, or the project's own, first save in a newer format; one that cannot be kept (no room, a folder that cannot be
written) does not stop the save, and a WARNING line of the console, or of the MCP tool's result, says why (#10853). A source written gets its entry in
`silinx.json`. What a page saves never changes the project's trust, who made it, its id nor its origin.

What a new project is made of is written once too (`core/project-create.js`): its description, its files, its bench and its
folders, for an empty project, an example's copy on any board and a circuit's, whichever place it is made in. Each place reads
the example, records the project's trust and writes it, its `silinx.json` last: until then its folder is no project and no list
has it. The local server makes the project's folder itself: one of its name that another program made meanwhile is refused as a
name taken, and left as it is. The board's pins are written as the project is made by the local server, and when it opens by the
browser edition.

Its files are renamed, moved and deleted by the same rules too (`core/project-move.js`). A rename is refused before anything is moved:
to a name another file or folder has, in another case too, to a folder inside itself, or to a name a file may not have. The
file is moved first, then `silinx.json` is written: its entries, the constraints file, the files taken out of the project and
the sources' languages follow. A folder that holds a hidden file or folder (a clone's `.git`; a Mac's `.DS_Store` apart) is neither
renamed nor deleted: the error names it; in the browser's storage it is deleted, with what it holds. A file deleted leaves `silinx.json` with it; the bench that holds the project's device is not
deleted.

A build's folder (`build/`, `build/nodes/<device>/`) is a folder of the project itself: when a part of its path is a link, the build is
refused, its message naming the link to remove (`server/build-folder.js`).

A change of which a step fails (a full disk, a file another program holds) is taken back (#9761, `core/take-back.js`): the
project is as it was before it, or as it is after it, never in between, and no file is lost. A new project not made whole
leaves no folder, nor does an import; a file whose entry could not be saved has its bytes of before again, or is not there when it was new; a
bench is as it was when `silinx.json` could not be written; what was renamed or deleted is back at its place. The error says
that nothing was changed, or names what could not be taken back. In the folder the user picks a move is a copy and a removal:
the original is removed only when its copy was written and read back the same; one half removed is made whole again from its
copy; when that fails too, the copy is kept and the error says where. What is in the
`.trash`, `<project>-<time>`, is kept 30 days by that last number, whatever numbers the project's own name ends in (#11431). A file deleted for good is held in the `.trash` until
`silinx.json` is written; one that cannot be removed from there goes with the trash's old ones. In the folder the user picks,
where holding it is a copy, a file that cannot be copied (a full disk) is deleted all the same, its bytes held in memory
until then; a folder, or a file deleted to the `.trash`, is refused and stays.

**A server stopped while it makes a project** (#11405; the local server ended by a crash or by hand, `server/new-project-dir.js`):
New Project, the imports (a zip's, a folder's, an ISE project's) and Open from GitHub Repository write the project in a hidden
folder of the workspace, `.new-<name>-<time>` (a clone's `.silinx-clone-…`), moved into its place by one rename once it is
whole. After a stop the project is there whole or not at all, its name free; the hidden folder left goes to the workspace's
`.trash` when it is an hour old, at the server's next start or the next deletion. The user's own project is recorded as
trusted just before the move, so it is never there without its trust; the record of one whose move did not come goes when the
projects are next listed.

## Autosave

A document with changes is saved on its own (`web/js/documents.js`): there is no Save command, and *Ctrl+S* only saves the
document in front at once.

- **When:** 0.8 seconds after its last edit, each edit starting the wait again. Its tab is marked until it is saved.
- **One save at a time per document:** a save asked for while one is on its way waits for it, and an edit made meanwhile is
  saved next, so the file ends with the last text.
- **A save that fails** (a full disk, a server that does not answer) keeps the changes in the editor and is tried again every
  3 seconds, or at the next edit's save. It is said once, not at every try, `ERROR: cannot save <file>: <why>. Your changes are
  kept and saved as soon as it is possible again.`, and so is its end, `<file> saved.`
- **A save that is refused** because another program or another tab changed the file is not tried again by itself: the
  question *File Changed on Disk* is asked ([SPECIFICATION.md](SPECIFICATION.md#file-changed-on-disk)).
- **What uses the project's files saves every open document first** (a process, a commit, a pull, an export, a rename): when one cannot be
  saved it stops, naming it, `ERROR: <file> could not be saved: stopped, so as not to use the older file on disk`.
- **Closing a tab** saves its document first. One that cannot be saved is asked about, *Close it and lose the unsaved
  changes?*, and No keeps it open. Leaving a project does the same for each of its documents.
- **A page that stops being seen** (another tab or app in front, a tablet's screen off) saves its documents with changes at once,
  since the system may end it there with nothing asked (#11575).
- **Closing or reloading the page** while a document has changes not saved yet shows the browser's own question; Silinx
  does not promise a save as the page goes (but in a project shared live, whose others have the change already: below, #12008).
- **Never into another project:** a document writes in the project it was opened in only. A project followed live saves nothing. An editor of one
  changes its drawings and the text sources of every device (HDL, constraints, C and C++, sketches, assembly, linker scripts, Python and its data files, #11642) and
  its notes, written on the owner's computer through the import gate, the project untrusted from then on, a drawing's change that comes as
  the owner draws or saves it too (never written before it is checked; one not written is put back, what the owner drew kept; an Undo or
  Redo of the owner's in a drawing an editor changed is checked as an editor's change, since it may bring one back; Stop Sharing
  waits for the last ones, 5 s at most, and puts back what is not checked by then), and an
  editor's in the owner's version of a deleted file they keep; not a `.hex` nor a `.mem`.

## Files changed outside Silinx

The open project's files changed on the disk by another program (an editor, a Git command outside Silinx, a
sync client, the MCP server), in both editions: the local server (#2843) and the browser edition with its projects in a workspace folder (#9301; its own
storage, which no other program writes, tells nothing). The folder is looked at twice a second, a big project's less often:

- one made while Silinx answers a request that starts a run (Implement, Build, Program…) or keeps a version is told as any (#10113);
- the project is listened to before its files are read, and what changes while it opens is shown once it is open; listened to
  late, or again (the server restarted, the connection broken), the project is read again and what another program changed
  meanwhile is told as any change (#10113); an opening waits 100 ms at most to be listened to, a big folder's looked back at;
- the server started again has another token, and refuses the page left open (#11445): once its new address is open in the same
  browser (the launcher opens it), that page goes on by itself with the token kept there, its unsaved changes saved ("… saved.") and
  the project listened to again. Till then its save's ERROR says that the server was started again, and what to open;
- what the page itself saves while it starts to listen, or while it looks back, is its own, never told to it (#10226); the
  project's other tabs are told it as another tab's;
- a document whose file changes while it is being opened shows the disk's version once it is open (#10113);
- a drawing another program is still writing keeps its document as it was: its file is read again until it is whole, for one
  second, then each time it changes; one still not whole after that second is said, `ERROR: cannot open <file>: …` (#10113);
- the change is said in the console ("Changed outside Silinx: …"), the Design pane read again, an open document with no
  changes of its own reloaded, one whose file was deleted closed;
- a document with changes not saved yet asks *File Changed on Disk*: *Keep the Editor's* or *Load from Disk*; it is not
  saved from the moment the change is told until it is answered; *Load from Disk* loads the file as it is at the answer
  (#11393; the whole question: [SPECIFICATION.md](SPECIFICATION.md#file-changed-on-disk));
- *Keep the Editor's* writes over the version of the file it was asked about only (#9497): written again by the other
  program since, even while that save is on its way, the file is left as it is and the question comes again, for the new
  version;
- a text editor's save is written over the text its editor had only (#9328, `core/text-tag.js` saveOver, an `If-Match`):
  a change the page was not told of yet is not written over, the same question comes, once; a page's own writes (a
  command's, a rename's, a live shared project's, the bench's with the project's own save, #9474), CRLF line ends and a
  byte order mark are no such change; the file is read again when a write of the page's own ended while it was read, which
  would pass for one (#11393, #11392);
- the save of a drawing (schematic, ASM chart, state diagram, truth table and Boolean algebra, Petri net, register map, a
  circuit), a symbol, an exercise and I/O Pin Planning's constraints file the same way (#9329): its editor's version or
  the disk's, whole, never merged; a bench of devices' save is refused and said instead (#5915, #9296);
- a command that rewrites a drawing's file or the bench itself (a rename, Set as Top Module, Delete and Change… of a
  device, I/O Pin Planning's file recorded, a Build's firmware set) works on it as it is on the disk then, not on the
  page's copy (#9394): another program's change just before stays. Delete and Change… of a device that is gone from the
  bench, or another one, since they were asked are refused, saying so. What Silinx puts right itself as it reads a
  project leaves a drawing changed since it was read for the next reading;
- the same project in two tabs saving one text file at once: the first save is written, the second, refused, asks the
  same question ("in another tab") when the two texts differ (#9328; before, the later save won, unasked, #4859); none
  when they are the same, or when the tab had already taken the other's text in;
- `silinx.json` changed by the page and outside is merged, the page's change winning where both changed the same thing
  (#4726); in the browser edition, one left not valid JSON outside is not written over, an ERROR saying so;
- Silinx's own writes are never told as such, a version's restore among them (#9255): the page that restores says its own
  line alone, its open documents read again and those of the files it removed closed; the project's other tabs are told
  "Changed in another tab: …", and another program's change made meanwhile is told as any.
- what a Git command of the page's changes (Pull from GitHub, Switch Branch… and Merge Branch…, #9468) is said with the
  command's name (#9544): "Changed by Pull from GitHub: …", "Changed by Switch Branch: …", "Changed by Merge Branch: …", and
  so are a document reloaded or closed and the question *File Changed on Disk*. Another program's change made at the same
  moment is still "Changed outside Silinx: …", said once the command ends (on the local server, the command's are the files
  Git tracks that are as the last commit has them); the project's other tabs and a shared project's editors keep their own
  lines. So it is when the project is opened while the command starts or runs, as Open and Pull does (#9901). A Git command
  given outside Silinx, or by the MCP server, is another program's.
- after such a command, an open document with no changes of its own shows the branch's file, with no question, and one of a
  file the branch does not have, or the pull deletes, is closed. In the browser edition, a file the command changes or
  deletes that is edited and saved while GitHub's files come is a conflict: nothing is pulled, and the edit stays (#9524).
- Pull from GitHub, Switch Branch… and Merge Branch… refused because they would write over files not committed name those
  files (#11357): the first five and how many more there are, in the console and in the MCP's answer. The hint says to
  commit them, then to give the same command again; for new files, moving or deleting them serves too. Nothing is changed.
- Git through GitHub's API in the browser edition (`core/git-rest.js`) carries a workspace folder's files byte for byte
  (#10085): a file that is no UTF-8 text (a picture, a source in Latin-1) is compared, committed, cloned and pulled as
  its bytes. A Latin-1 source changed on both sides is merged by its lines and written in Latin-1; a picture changed on
  both sides is a conflict that pulls nothing. A merge that brings a character Latin-1 does not have writes the file in
  UTF-8 and says so. The local server with `SILINX_GIT=github` does the same (#10088); there, a file that cannot be read
  is never taken as deleted: the status and a commit name it in a warning and leave GitHub's version as it is, and a
  pull changes nothing. The browser's own storage keeps text only: a repository's binary files stay on GitHub, never
  changed nor deleted there.

The browser edition also compares the disk with the text the writer knew at every write of a file of the project (not of
`build/`): another one there is told and the write refused, as with an `If-Match` below; the next one, the change known, is
made. A rename onto a file made outside meanwhile is refused.

In both editions the operations that change a project (a file written, renamed or deleted, the project saved, trusted,
renamed or deleted, its opening's migration) run one at a time, each whole: in the local server under the project's lock,
every process's; in the browser edition one after another in the page and, by the browser's Web Locks where it has them,
in its other tabs (#9795). So two at once keep each its entry in `silinx.json`, and of two saves over one revision the
second is refused (412, #9796). Two New Projects of one name at once: the second is refused, the name taken (#9797).
An operation refused is refused to its caller alone: its error leaves the Web Lock's callback as an answer, and is thrown
once the lock is let go (Firefox says a callback that fails as an uncaught error, #9897).

A project whose `silinx.json` is no description (no JSON, a merge's marks in it, JSON that is no object, or, in a
folder, one whose `files` or `excluded` is no list, #11410) is damaged, in both editions: listed as such, its name
taken, never opened, written nor renamed; it opens again once corrected in a text editor, and it can be deleted (#4755,
#9800). In the browser's storage its entry is what is damaged; it is not copied into a workspace folder. A part of the
bench that is none (`null`) is passed over: the project opens. One project that cannot be read never keeps the others
from being listed (#11410). A folder of the workspace with no `silinx.json` is no project: not listed, and never deleted
as one (#9801). A new project whose files cannot all be written in a workspace folder of the browser edition leaves no
folder.

While a project opens, the page's commands wait until its files are read (#9934, `web/js/project-gate.js`): the menus',
the toolbar's, the palette's, the panes' menus, keys, tags and drops, and the processes run from their rows. In a
project just made from an example they wait until its board's constraints are written too (#10309). One chosen in the
project before is not done on the new one, and is said; so is one whose module was still being loaded (Check Bench,
#10173). From the moment the new project is the open one nothing of the one before is left in the Design and Files
panes. The commands that choose, make or leave a project, and those of the view alone, do not wait. A project that
cannot be read leaves the one before open; one that fails once it has taken its place is said, and no project is open
then: the Start page is shown. That one is still the last project, which a reload of the page opens (#11241): a page
reloaded while a project opens opens it again, and a project that still cannot be opened is said again. Only Close
Project leaves no last project.

Leaving a project saves its open documents without asking, each in its own project; one that cannot be saved is asked about,
No keeping the project open. What a save leaves to do is waited for too, in the project it belongs to: a device just placed on
the bench (its bench written, what the placing does to the project, its sources back in it), the project's settings being
saved. None of these waits for the next project's opening. What follows a save and is not done in 30 seconds is said
("Project … is still being saved: it stays open. Try again in a moment."), and the project stays open.

A command that still changes the project (its question not answered yet, its files being written), those chosen after it,
and an Undo or a Redo end before the project is left, by opening another or by Close Project (#9938): what they write goes to
the project they were given in. The console names the one waited for ("Project … is left once this has ended."). One not ended
in 30 seconds is named again, and the project stays open ("Not finished: project … stays open. Finish it, or wait for it, then
try again; if it never ends, reload the page: what is saved is kept."). Projects asked for during the wait open one after the
other, the last one staying open. A process (Implement, a simulation) is no such command: while one runs the project is not
left, and it is said. The commands that choose, make or leave a project themselves are not
waited for; a command chosen while one of them runs is not done once another project is open, and is said.

Closing or reloading the page cannot wait: the browser asks first (its own question) while a document is not saved, a command,
an Undo or a Redo has begun to write the project and has not ended, or a save of the project's settings waits for the one before it
(#11446). A command whose question is not answered yet has written nothing, and does not ask.

## A file an assistant writes whole

A tool of the MCP that writes a whole file the assistant gives (`write_file`, `import_source`'s `replace`, a PNML net
imported in place of a net) writes it only over the text this MCP session last read (`read_file`) or wrote (#9426,
`server/mcp-known.js`). Of a file changed since, by the user or another program, or one there already that it never read,
nothing is written: the answer names the file and says to read it again. A new file, and a text that is already the
file's, pass. A file longer than `read_file` gives at once (20,000 characters) is known once all its parts were read (`start`),
in any order, of the same text: until then the answer says from which character to read on, and a file that changes between two
parts is read from its start again. A report of `build/`, its text redacted, is never known. What the assistant's own other tools write (a diagram edited, its HDL made again, a file or the project
renamed) stays known, unless someone else had changed the file before; what git, a merged contribution, a version put back
or a live share brings in is not known until it is read. The tools that change a part of a file read it as they change it:
they have no such check.

## A project's texts found, formatted, renamed and opened elsewhere

What these commands of the interface do and refuse, and what their MCP tool does differently:

- **Find in Project** searches the project's HDL, C, C++, assembly and Python sources, its constraints, its memory and text
  files, and its drawings' texts (names, labels, expressions, notes). Replace changes the text files only: an HDL file
  generated from a drawing is found, not replaced, since its drawing is what is corrected. In the interface it is undone by
  Edit ▸ Undo. The MCP's `find_in_project` lists 500 results at most, stops a search that takes over 5 s, and with `replace`
  replaces them all, with no Undo.
- **Format Document** sets the indentation and the spaces right, never the code: C, C++ and a sketch by their braces, an
  assembly's labels at the margin, Python's tabs made spaces, JSON written again. Any other source has the spaces at its lines'
  ends removed and its leading tabs made spaces (a Makefile's stay). In the editor it is one edit, one Undo. The MCP's `format_file` writes the
  file, when it changed; it refuses a drawing, the project's own file and a build's output.
- **Rename Symbol…** (F2) renames a signal, port, constant, type or label of an HDL source wherever it is the same object, never in
  a comment or as another object of that name. A port or generic is renamed in its module's instances in the other files, a
  package's declaration in the files that use it. A name taken or reserved is refused, and nothing is written. A drawing that
  instances the module is not changed, said. The MCP's `rename_symbol` keeps a version of the project first, and changes the one
  file with `this_file`. It refuses a module (`rename_module`'s) and a drawing's generated HDL (`rename_signal`'s).
- **Rename Project…** takes a name as New Project does, no other project's in any letter case. The whole folder moves, `.git`
  with it, and `silinx.json`'s name and `<name>.xise` follow; a rename that fails midway is undone. It is refused while a process
  of the project runs or the project is shared live. The MCP's `rename_project` is the same.
- **Open in VS Code** opens a file at its line, or the project's folder, in the editor that `config.json`'s `editor` names (VS Code
  when it names none; `off`: no editor), on the server's own computer only, and for a project the user trusts. When the editor is
  not found, the page opens the file by the editor's link; the MCP's `open_in_editor`, with no page, refuses.

## A project edited live

In a project shared live (Share Project…'s Live), the owner's files are the project; the editors' changes are merged into
the shared document as they are made, and the owner's side writes them on its disk. Nothing of the owner's or an
editor's goes unsaid: what cannot be merged is refused, or both are kept, and it is said.

What a build makes is not shared (the project's `build/`, a device's `<device>/build/<name>.uf2`), but a device's firmware, `<device>/build/<name>.hex`
(#11643): a follower builds nothing, and their own Try it runs that `.hex`, the owner's last build.

- **An assistant's write** (`follow_project`'s `write`, #9374, `core/collab-write.js`): the file's whole text, made from
  the last reading of it (`path`). What the assistant changed since that reading is its change; what the others changed
  meanwhile is kept, and the answer says so: a text merged by its lines, a drawing by its objects' fields. Both changed
  the same line or field, an object that one deleted and the other changed or connected, or a file it did not read:
  refused, with what clashes, and nothing is written. A drawing merged with the others' changes is read again before
  its next write.
- **The owner's save** (#9489): of a file an editor changed while the save was on its way, the shared text, with both
  changes, stays and is written. The folder read again meanwhile (told that it changed), or while an editor's change of a
  drawing is written, puts nothing older over it: it is read once more after the save.
- **The owner's typing not saved yet** (#9491): the folder read again (another program wrote in it) leaves the shared
  text of that file as it is, and puts the other files in. When it is that same file that the other program wrote, the
  owner is asked which version to keep, as in a project not shared. What an editor writes while the owner is asked is
  in the version kept, and merged into the one loaded from the disk; where both changed the same lines, the disk's is
  loaded and the console says so. An editor who deletes or renames that file meanwhile has the owner asked about that too: whatever
  the answers, the editors' changes go on being written, and a tab left open goes on saving (#12295).
  An editor's change that is refused is undone all the same, with what the owner had not saved in that file.
- **An editor's change of the project's description** (a source added, removed or renamed, the top, a setting: #4418, #5064,
  #11495): the editor's side has its own change at once, and its next one is made on it, until the owner's side answers by
  publishing the project from its disk, with the change or, refused, without it. What the owner published at the same time,
  older than the change, neither hides it nor is taken for the answer: a source taken off and added again at once is in the project.
- **An editor's change and another program's of the same file** (#9516, `core/collab-disk.js`): the owner's side reads the
  file before it writes an editor's change of a text, while no save of it by the owner is on its way, and again when one
  began or ended during the read (#11389): an older text, or a save's own not yet merged with the shared one, is no other
  program's change. When a save of the owner's began since that read, the file is read once more after the change is written, whichever
  is answered first: the text it has is the one the next change is compared with (#11391), a drawing's too, whose shared one is
  then written over the save's. What another program (a Git pull) wrote there that the shared
  text does not have yet is merged with it by its lines, on the disk and for everyone. Where both changed the same lines, the disk's
  text stays and the editors' is kept whole in `<name>.late.<ext>`, as below, and it is said; an editor's rename of such a file is
  refused, and said. While the owner is asked which version to keep, or has text not saved in the same lines, nothing is written: the answer decides. The owner is not asked when the merge left nothing to choose. After the owner's answer to which version to keep, the disk and the documents have the same text.
  A drawing the same way (#9532), merged by its objects' fields: of two changes of one field, an object one deleted and the
  other changed, or two new parts of one id, the disk's drawing stays and the editors' is kept whole in `<name>.late.<ext>`, said.
- **An edit of a text** replaces each part that differs on its own (`core/text-spans.js`): what another participant is
  typing between two of them stays.
- **What is typed or drawn before its editor is live** (#11983): an editor of a document just opened joins the shared text or drawing a
  moment later. What was typed or drawn in it by then is put into the shared one, and what the others changed there since comes into the
  editor: both stay. A save of the owner's, or a command that writes a text, changes in the shared one what it changed in the file, never
  the rest.
- **The owner's save of a drawing** (#11984) made before an editor's change arrived takes nothing off the shared drawing: the two together are
  written after it.
- **Another program's change of a file the owner is opening or saving** (#11985): an editor of the owner's joins the shared file once that
  has what the disk had when it was opened; the write that follows a save, with the editors' changes, is made over that save only, else merged
  with the disk's as above; and a drawing the owner has open takes the change in place, what they are drawing kept.
  *Keep the Editor's* writes the editor's text over the disk's also when it was taken back meanwhile to what it was.
- **Load from Disk of a drawing** (#11986): the disk's drawing is everyone's, in the shared project and in every editor.
- **A change that arrives before the one it builds on** (#11996), a connection lost between them: the owner's side keeps it, for at most two
  minutes, asks the editors for what is missing, and applies it once that has come; every participant then has both. Not that of an editor
  made a viewer meanwhile. What is missing not come by then: refused, and it is said.
- **A name used again** (#12153): a file an editor makes, or renames, to a name the owner deleted or renamed before is a file created, or
  renamed, as any other.
- **A page loaded again after its network went with no word** (#11997) waits for the relay to let its old connection go (a minute at most), says
  so, and comes back in.
- **The owner's page loaded again** (#12008) loses nothing that is in the shared project: what the editors changed and was not on the owner's
  disk yet (a text, a drawing, a file created, renamed or deleted, the project's description) is taken up when it is back, before the disk
  is read, through the same checks. What the owner typed or drew in a shared document and had not saved is everyone's already: it is saved
  then, and the owner's console says so; once an editor changed anything in the shared project it is written as an editor's change is, the
  project untrusted, since it may be theirs. A file another program changed while the page was away keeps that change: both are in it, and
  where the same lines were changed the disk's text stays and the shared one's is kept in `<name>.late.<ext>`, said. What is typed in a document just opened is kept too when a page, the owner's or an editor's, is
  loaded again at once (#12009).
  A page loaded again before it is back, the owner's, an editor's or a follower's, comes back all the same.
- **An editor's *Versions…*, *Save Version…* and *Restore*** (#5742, `core/collab-versions.js`) are the owner's: its page keeps or
  restores the version and says so in everyone's console, the list of versions published just before, so that a *Versions…*
  opened then has it (#11426).
- **One value changed by two at the same moment** (#9379, `core/collab-both.js`): a drawing's lists (a bench's cables;
  a state diagram's, an ASM chart's and a Petri net's inputs, outputs and registers) keep what each one added, changed and
  deleted; two new parts, wires or cables of a circuit that took one id are both kept, one of them under the next free id,
  its author's cables following it. A single field that both set (a name, a position) keeps one of the two values, the
  same for everyone, and so do a truth table's inputs, whose order makes its rows. The owner's side does it, for every editor.
- **A character is never cut** (#9378): an emoji replaced by another is replaced whole.
- **Joining** (#9350): a follower takes only frames the owner signed. A signature that comes first on a connection, its
  frame sent before the follower was in the room, is left; another's signature is refused and said. A frame whose signature never
  came is never taken; a single one is the owner's connection lost between the two, and nothing is said (#12011), two in a row are refused and said.
- **A change that comes after its file is gone** (#9376, `core/collab-late.js`): an editor offline, or its change still on
  its way, while the owner, another editor or a program on the owner's disk renames or deletes the file. It goes into the
  renamed file, merged as above. Of a file deleted, or where both changed the same part, the editor's version is kept
  whole in a file of its own next to it, `<name>.late.<ext>` (not one of the project's sources; a drawing's with no HDL
  file), and it is said. The owner keeps what it needs for 10 minutes after each removal (the last 16; its page loaded
  again too), longer than an editor's reconnection lasts; a text that comes later cannot be kept, and it is said. What two editors changed of one
  drawing before they learnt that it was gone is both kept, as above (#9379).
- **An editor's rename** (#9377) is made on the owner's disk as the owner's own: the file keeps its encoding, and a
  drawing whose generated HDL is renamed is linked to its new path. Only a file the owner shares is renamed.
  One to another spelling of the same name (`m` to `M`, one file on many disks, #6240) is not made: the file stays as it was, a
  drawing with what was drawn in it (#12092).
- **Only a shared file is changed, renamed or deleted by an editor** (#9515, `core/collab-shared.js`): the owner's side
  checks it before each write, for a text and a drawing alike. Another file of the owner's folder (one too large to be
  shared) stays as it is, the editor's change undone, and the owner is told, in the console or `share_project`'s status. A
  drawing's link to its HDL or its code is taken the same way: a new link to such a file, in any language, is refused, and the
  drawing is as the owner's disk has it again for everyone. A drawing's new HDL or code is never made over a file already
  there, its name in another case included (`big.vhd` for `BIG.vhd`).
- **A file's encoding** (#9375): a source in Latin-1 is shared with its accents, and an editor's change is written in the
  encoding the file has, as every write of a file is; a character Latin-1 does not have makes it UTF-8, its accents kept,
  said in the console or `share_project`'s status.

### A Cloudflare relay of one's own

A project may be shared through a relay the user deploys on Cloudflare ([how](user/en/live-relay.md)). It is checked before it is
kept: it answers as a Silinx relay, and its key opens it. The interface also checks that it lets the page's site in, and keeps it
in the browser. The MCP's `live_relay` keeps its own in `config.json`, and sets only a Cloudflare Worker's address that the user's
`relay.relays` names there. It makes a key (`new_key`), checks the relay again and forgets it; the key is in no other answer.
Deploying the relay is the user's.

## A run followed

While a process runs in a project shared live, its followers have its marks, its console and the Design Summary, once a second
(#4002, `core/collab-runs.js`): the console's last 1000 lines, 256 KB at most.

- **Only what is new is sent** (#10139, `core/collab-added.js`): the lines added since the last second, and the Design
  Summary when it changed. Another run is sent whole.
- **Who joins, or comes back** after a connection was lost, theirs or the owner's, gets the whole console.
- **A line lost is never hidden:** a follower adds lines only where its own end. When some are missing it adds nothing, its
  console staying as it was, and asks the owner for the whole one.
- **Untrusted, as before:** a follower checks what is added as it checks a whole console, and to the same limits.
- **With an earlier Silinx:** an owner sends whole consoles to everyone while a follower of an earlier version is in. A follower takes
  whole ones from an owner of an earlier version. Nobody has to update.

A class's page and `follow_project` read the same.

## A class followed

A teacher follows several students' shared projects at once (#9238, `core/collab-class.js`), each a follower's session of
its own, in the class's page (`web/js/collab-class-page.js`) or by the MCP's `follow_project` with `links`.

- **The page:** Silinx opened at `…/#class`, in a browser tab of its own, by *Follow a Class…* in the Collaboration tab's
  Sharing box (the maintainer's decision, 2026-12-23). It has no project, so none of the menus, panels and documents of one:
  its toolbar (*Add Links…*, *Open List…*, *Save List…*, *Sort*), a row a student, its status line (how many are connected,
  connecting, away, not shared, failed) and the console. `#class` given to a running Silinx says where to open it, that
  one's project kept.
- **Its rows:** the student, the project, the file open and its line, the last activity and what it was, the last run (the
  process running, else the one that failed, else the furthest of the flow: when each ran is not known), and who is in it, or
  why it is not followed. *Needs a look*, the default order, puts first a failed run, then a student not followed, then the
  longest without a change; the others are by name and by last activity. The rows keep their places for 5 seconds after the
  pointer or the keyboard was on them. On a phone a row is a card.
- **A row opened** (a click, or *Open Project* of its ⋮ menu) is the student's project in the ordinary follow page, read
  only, in another tab. The link goes to that tab through its session storage, taken once, never in its address. The menu
  has *Try Again*, *New Link…* and *Remove* too.

- **The list** (`core/collab-class-list.js`): a line a student, their link to follow and, before or after it, their name
  (none: the project's owner's). A line with no such link, a broken one, a project twice or past 32 students is said with
  its number, the others taken; so is a line with two links. An editors' link is taken as the viewers' of the same room, its signing key dropped.
  The links are pasted or read from a text file; one link for a whole class is not there yet. A page takes 32 students.
- **Agreed to once:** before the first are followed, the user gives the name the students see; a relay that is not known is
  confirmed (#4742) and the public servers a hosted room's follower reaches are named (#3361), each once. A room on another
  Silinx server is not followed from here: the class is opened on that one.
- **Read only, and seen:** each student always has the teacher among their followers, by name, as any viewer: there is no
  hidden mode, and no editing from here. A room is told that name and nothing else: not what the teacher looks at, nor who else is followed.
- **The links are secrets:** they hold the projects' keys. A row, a reason or a problem of the list never shows one, nor a
  room's id, and none is written in the console, a log, an address or a project. Only the list the user saves has them, and,
  from a reload of the page to its return, that tab's session storage: a page closed keeps nothing.
- **Joining:** 8 rooms at a time, since a relay lets 16 connections of one address wait for their first message.
- **A row's state:** waiting, joining, following, reconnecting (the session's own reconnection, #3835, for 5 minutes), away (the
  student's connection lost, their room kept), lost (joined again every minute), ended (not shared any more) or failed (a
  wrong key, a project too large). An ended or a failed one is joined again only when asked. A row keeps what it showed
  last, and one row's failure leaves the others as they are.
- **By an assistant** (`follow_project`'s `links`, `server/mcp-collab-class.js`): the list's lines, an item each, and the
  answer is a line a student, in *Needs a look*'s order. The class is followed between the calls, one at a time: `links: []`
  says how it is now, more links add students (32 in all), one given again is tried again, and `stop` leaves those given or,
  with `[]`, all. A call waits 30 seconds for the students joining, then says who still is. It goes through the addresses
  `follow_project` may reach only, another one a problem of its line. The students see its `name`; it is always read only,
  and one student's files are read with `link`. No answer nor error has a link, a key or a room's id.
  `links_file` reads the list from a `.txt` or `.csv` of the exchange folder instead, and `save_list` writes the class's to
  a new one (never over a file there), as *Open List…* and *Save List…*: the links then need not pass through the
  assistant. What a student wrote
  is untrusted text, kept on that student's line.
- **A row's last activity:** a change of the project's files, drawings or settings, another document or line in front of
  the student, their open documents, selection or runs. What a join brings is none, since when it changed is not known;
  neither is a simulation or Try it, which run on with nobody there.

## Git and GitHub

A project can live in a GitHub repository. Its commands are in the File menu, under *Git* in the menu of the project's row in
the Design pane, and in the Collaboration tab; the MCP's `git` does the same by the same functions. All but the first two below
are disabled until the project is in a repository. Three back ends, the same commands and messages:

- **the local server**, through the system's git (`server/git.js`), which signs in with its own credentials (GitHub's command
  line, Git Credential Manager, an SSH key): Silinx never asks for, keeps or logs a password or a token;
- **the local server with `SILINX_GIT=github`**, through GitHub's API with the token of `GH_TOKEN` (or `GITHUB_TOKEN`), for a computer with no git;
- **the browser edition**, through GitHub's API with the user's sign-in.

`SILINX_GIT=off` turns git off: no command in the interface, every route and tool refused.

The repository is the project's folder, or the workspace's when that is a clone holding several projects, never one above it. Its
address is on github.com only, by https or ssh. The system's git runs with no prompt, no hook, no submodule
and no filter of git-lfs; a repository whose own configuration has a setting that a plain clone would not have is refused, and the
setting named. Only the project's own files are committed: never the tools' outputs (`build/`, `*.bit`…) nor `.silinx/`,
whatever `.gitignore` says. A hidden file of the repository (`.github`, `.vscode`) stays in it, out of the project's folder.

What each command changes, asks and refuses:

- **Open from GitHub Repository…** clones a repository as a new project, untrusted, and opens it. The user's repositories are
  listed, the last pushed first, and any address can be typed. The root must hold `silinx.json`, and the files pass the
  import gate; else nothing is made. A project of that name already there is asked about: *Open* (*Open and Pull* for a clone
  of the same repository), *Replace*, *Keep Both* under another name, or *Cancel*. Replace names what would be lost
  (changes not committed, commits not pushed, a project in no repository) and asks again. The old project is removed
  only once the clone is made and checked: it goes to the workspace's `.trash`, but from the browser's own storage it is deleted.
- **Store Project in a GitHub Repository…** makes a repository, on the branch `main`, and writes a `.gitignore` when there is none. The
  GitHub address is optional, and can be given later; one already there is not replaced. Through GitHub's API it is required and
  the repository must be empty: the first commit is the project's.
- **Commit…** lists the changes and asks for a message (required, 10,000 characters at most); every change is committed. With
  nothing changed there is nothing to commit. Through GitHub's API it is **Commit and Push…**: one step, and a commit
  that GitHub rejects, its branch having moved, changes nothing here: Pull first.
- **Push to GitHub** sends the branch's commits, never forced. Rejected when GitHub has commits that the project does not: Pull
  first. The browser edition has none.
- **Pull from GitHub** merges GitHub's commits, never a rebase. A file changed on both sides is merged by itself where the changes are apart: a drawing by
  its objects, its HDL made again, any other text by its lines. For the same object or lines the user chooses (*Mine* or *Theirs*; for
  lines also *Both*, or the text written) and the pull is made again with the choices. A drawing that the choices leave invalid is refused.
  A file deleted on one side and changed on the other, or one that is not text, cannot be chosen. Until every conflict is
  resolved nothing is pulled: the files stay as they were, with no conflict marks. With the system's git, changes not committed
  stay when the pull does not touch their files, else it is refused, those files named (*Files changed outside Silinx*): Commit first.
  Through GitHub's API they are merged as any change.
- **New Branch…** makes a branch from the last commit; the project goes on it, its changes kept. Through GitHub's API the branch is
  made on GitHub at once; with the system's git, Push sends it.
- **Switch Branch…** makes the project's files the branch's. **Merge Branch…** merges another branch into the project's, its
  conflicts as Pull's. Both are refused with changes not committed, in the project (how many is said) or in another of the same
  repository (the files are named). Through GitHub's API a merge is pushed at once.
- **Changes…** lists the files changed since the last commit, and **History…** the commits, the newest first. A file opens as it was
  in a commit, read only. *Compare* shows a file against the last commit, a commit against its first parent, or two ticked commits, the older on the
  left: a drawing by its objects, any other text by its lines; a binary file is neither shown nor compared.
- **Submit as Pull Request…** hands the branch in to the repository the project's was forked from, or with no fork to its default branch.
  Everything must be committed and pushed first, and the dialog says who can read it. A branch has one pull request open: a push
  updates it, and none is made twice. When the sign-in cannot make it, the console gives GitHub's own page, filled in.
  Silinx never merges, closes or edits one.
- **GitHub Checks** says what GitHub's workflows said of the last commit pushed. A fine-grained token cannot read the checks: their jobs'
  results are given instead, without the tests' verdicts, and it is said.

An untrusted project stays untrusted, whatever a pull, a switch or a merge brings, and what they bring passes the import gate: a refused
file undoes the command. What they do to the open documents is in *Files changed outside Silinx*.

**A command cut short** (the local server's, `server/gate-mark.js`): a pull, a merge and a switch leave `silinx-gate.json` in the
repository's git folder from before their first file until the gate has passed what they brought; one that cannot write it does nothing.
Silinx stopped in between leaves it, and every project of that repository is untrusted while it is there. The next opening
of one of them, a git command or its Rename Project… runs the gate: what stays out of a project is taken out, the projects whose files pass are
trusted as before, and one with a refused file, or whose files cannot be told from the user's own, stays untrusted until
Trust Project, no commit or file undone; the console says each. A command that another process has under way changes nothing. One that another computer began, on a shared folder, is not known to have ended: its
mark is never settled nor removed by an opening, the projects are untrusted until it ends, and no git command starts there unless the
user trusts the project first. Trust Project trusts that project alone, with that mark. A project renamed keeps all of it under
its new name, its rename cut short too.

**The sign-in of the browser edition** (*Sign in with GitHub…*): a public repository opens without it. GitHub's code to enter on its page where the site
has a sign-in relay, else a fine-grained token pasted, checked with GitHub before it is kept. The code asks for the public
repositories and the gists, the private ones only when ticked. It is sent to GitHub only, and kept in this browser, or in this tab
until it closes when *Remember me* is unticked; a `Silinx.html` opened from the disk always keeps it in its tab only. *Sign out of
GitHub* asks first, forgets it here, and says where to revoke it on GitHub.

**The MCP's `git`** differs in this: `init` sets only a remote that the user's settings name (`mcp.remotes`), and a project that the MCP cloned is pushed
only to one of them, under a new name too: a rename that cannot keep that record is refused, and a record that cannot be read refuses the push. A project of the clone's name is an error unless `if_exists` says what to do, and one with changes nowhere else is replaced only
with `discard_changes`. Conflicts are named with their ids and chosen with `resolve`. It never signs in or out.

## Check for Updates

*Help ▸ Check for Updates…* says whether a newer Silinx is out; it installs nothing. The MCP has no such tool.

- **On the published site** (the release's and `dev/`) the page is compared with the one the site now serves, its
  `version.json`: GitHub is not asked. When they differ, *Reload* gets the new one.
- **In the application and a downloaded `Silinx.html`** GitHub's latest release of Silinx is asked for; the repository's other
  releases (its packages'), drafts and prereleases do not count. A newer one is shown with what changed since the version
  running, its page and its downloads, linked only when their addresses are GitHub's.
- **What is sent:** the requests alone, for the latest release (`api.github.com`) and, when it is newer, its changelog
  (`raw.githubusercontent.com`). Nothing of the user or their projects.
- **At start-up** it is checked too, unless *Help ▸ Check for Updates at Start-up* is off (on by default, remembered by the
  browser). The dialog opens only for a newer version, else one line in the console says it is up to date. GitHub's answer
  is kept for an hour, and a failure for 10 minutes; a failure at start-up shows nothing.
- **By hand** GitHub is asked each time, and *Refresh* asks again. A failure is said in the dialog, with the address of the releases.

## HTTP API (server/)

All under `/api`. JSON in/out. Errors: `{ error: "message" }` with 4xx/5xx.
A page sends its version (`X-Silinx-Version`); a server of another version answers with its own, and the page offers a
reload (#4754). With a token (`serve` makes one at every start, #2564), every request carries it (`X-Silinx-Token`), but
`POST /token` and `GET /proof`; a request another site's page made is refused (#4739).

| Method | Path | Description |
|---|---|---|
| GET | /projects | list `[{ name, device, top, board, constraints?, onBench?, modified, stored: 'folder', github: 'owner/repo' or null }]`; a project whose silinx.json cannot be read: `{ name, damaged, modified, stored, github }` (#4755, #4314, #7925) |
| POST | /projects | `{ name, template?: 'empty' or an example (GET /templates: the examples' folders, gates-fpga … selftest-fpga, the Circuit, processor board and multi-device ones; the bare names of before, gates…, still taken, `core/examples.js` exampleName), device?, board?, start?, circuitType? }` create (`circuitType`: with `start` circuit, `digital` or `analog`, #12125; `start`: what it begins with, `circuit`, `single` or `multi`, as New Project's Start with and the MCP's `start`; `kind`, its older name, no longer taken (#7892): a 400, `kind: no longer taken: give start (circuit, single, multi)`, `core/project-start.js` requestStart; a start that is none, `no start 'x' (the starts: circuit, single, multi)`) |
| GET | /projects/:p | project json + `fileTree` (+ `moved`, the files a single device's folder took as it opened, #7013); its `ETag` |
| PUT | /projects/:p | replace project json (the page's saves one at a time; its reload reads after the saves asked before it, and again when one was asked while it read, #2281, #7982); with `If-Match: <etag>` written over that revision only, else a 412 `{ error, project, etag }` (#4726) |
| DELETE | /projects/:p | move project to `.trash` inside workspace (Open Project's Delete, one or several selected, asked first; the open one closed first; one whose process runs or shared live refused, #5785; the MCP's `delete_project` `projects`, each checked before any is deleted) -> `{ ok }` |
| POST | /projects/:p/rename-project | `{ to }` -> `{ name, message, warning? }`: Rename Project… (#4641; refused while a process of it runs or it is shared live); with `warning` when its record of its GitHub repository (`SILINX_GIT=github`) could not be moved (#10855): the project is renamed, no clone any more |
| POST | /projects/:p/trust | Trust Project: the project from outside trusted (#2830; no MCP tool) -> the project json |
| GET | /projects/:p/file?path=... | raw file text (`&bytes=1`: its bytes, a firmware's .elf, #5198) |
| PUT | /projects/:p/file?path=... | write raw text body (or JSON `{ text }`; with `&bytes=1`, an `application/octet-stream` body's bytes as they are, #9291) -> `{ ok, tag }`, and `converted`, the character that made a file in Latin-1 UTF-8 (#9321); with `If-Match: <tag>` (`core/text-tag.js`, #5915) written over the text read only, else a 412 `{ error, tag }` (the bench's save in the Circuit editor uses it, #6655, its two writers, a board's node saved as it is placed and the editor's Save, one at a time, so neither takes the other's write for a change by another window, #7961; the System editor and `edit_system` that used it are gone, #6678, #6697) |
| POST | /projects/:p/rename | `{ from, to }` a file or folder renamed, its entries in the project -> the project json |
| DELETE | /projects/:p/file?path=... | delete file (and remove from files list) -> `{ ok, trashed? }` (`&trash=1`: Delete File / Delete Folder, into the workspace's `.trash`, #3364) |
| GET | /projects/:p/sources | `[{ path, lang, role, text }]` all HDL sources (for the in-browser compiler) |
| GET | /projects/:p/events | server-sent events: what another process changes in the project's folder, `{ project, changes: [{ path, kind }] }` each (#2843), a comment `: watching` first, once the project is listened to (#10113); the browser edition tells its page the same of a project in a workspace folder (Files changed outside Silinx, above) |
| GET | /templates | the examples' names, in the interface's order (`core/examples.js`) |
| GET | /templates/:name/files | `{ project, files }`: an example's silinx.json and its files' texts (#2826) |
| GET | /workspace | `{ folder, source, changeable }`: where the projects are kept (#1297; the Start page's Where Projects Are Kept); `source` `environment` (`SILINX_WORKSPACE`: `changeable` false), `chosen` (config.json's) or `default` (#8876) |
| PUT | /workspace | `{ folder }` -> `{ folder, source, changeable, was }`: the Start page's Change Folder… (#8876), the folder checked and kept in config.json; from this computer only; 409 when `SILINX_WORKSPACE` sets it |
| GET | /workspace/folders?path=... | `{ path, parent, home, folders }`: the folder browser's (#8876), a folder's folders (no file, hidden folder or link), its real path; default the workspace folder; from this computer only |
| GET | /devices | the parts of every ISE 14.7 WebPACK family (Spartan-3, -3E, -3A / 3AN, -3A DSP, Spartan-6, Virtex-4, -5, -6), the 7-series families AMD Vivado builds (Artix-7, Spartan-7, Kintex-7, Zynq-7000), the iCE40, ECP5, CrossLink-NX, Certus-NX, Gowin, GateMate, MachXO2 and MachXO3 families and Intel's MAX 10, Cyclone IV E and Cyclone V + boards database (`core/devices.js` getDeviceDb: `families`, `allParts`, `allBoards`, `parts`, `boards`, `packages`…; server/devices.js) |
| GET | /toolchain | detected toolchains (`?project=`: also `open`, whether the Silinx toolchain implements its device): `{ platform, config, configPath, ise, silinx, iseRun, vivado, quartus, deviceBuilder, programmers, helpers, dockerImage, redact }` |
| PUT | /toolchain | save toolchain settings (`~/.silinx/config.json`) -> as GET |
| POST | /toolchain/build-device | `{ part }` or `{ project }` -> `{ job, part }`: a device's description built from the user's own ISE (developers only, #8) |
| GET | /projects/:p/open-status | the Silinx toolchain for the project's device: `{ available, reason, part, device, graph, shipped, bitDb, canBuild, steps? }` |
| POST | /projects/:p/implement | `{ steps?: ['synth','translate','map','par','trce','bitgen','prombit'], toolchain?: 'silinx' or 'vivado' or 'quartus', synthUpToDate?, generateOnly?, node? }` -> `{ job }` (`node`: a bench's FPGA device, or `'*'`, #5446; the body checked as `run_process` takes it, #4753) |
| POST | /projects/:p/firmware | `{ node }` -> `{ job }`: a microcontroller's Build: its C, C++ or assembly by its compiler (an Arduino's Silinx's avr-gcc, or arduino-cli), a Python program checked (`'*'` every one Build All builds, #5503) |
| POST | /projects/:p/try-c | `{ file, fn, args?, text? }` -> the result `{ …, lines }` or `{ error }`: a PIC24 or a dsPIC33 device's C function tried, built by XC16 (#6652, #11044) |
| POST | /projects/:p/ps | `{ node? }` -> `{ job }`: a Zynq board's PS program compiled by arm-none-eabi-gcc (#4687) |
| POST | /projects/:p/ps-run | `{ node? }` -> `{ job }`: the PS program loaded over JTAG and started by OpenOCD (#4687) |
| POST | /projects/:p/pynq | `{ node? }` -> `{ job }`: a Zynq device's bitstream and PS–PL register map written as a PYNQ overlay (#9247) |
| GET | /projects/:p/build-plan | the bench's build plan, the FPGA devices first (#5489) |
| POST | /projects/:p/build | `{ node }` (a device, or `'*'`) -> `{ job }`: the bench built by its plan (#5489) |
| GET | /projects/:p/reports | parsed utilization / timing summaries of last run (`?node=`: a bench's device's) |
| GET | /projects/:p/bitinfo | the bitstream's header: `{ available, path, … , warning? }` |
| GET | /projects/:p/fpga-view | the implemented design inside the FPGA (ISE's or the Silinx toolchain's routing, cached in build/), or `{ available: false, reason }` |
| POST | /projects/:p/capture | `{ arm?, timeoutS?, device?, node? }` -> `{ job }`: the logic analyzer's capture on the board, its result `{ capture, file }` (#3176); `node`: a bench's FPGA's, on its own board (#11281) |
| POST | /projects/:p/program | `{ bitfile?, tool?, cable?, board?, position? }` -> `{ job }` (`POST /program` with `project` in the body: its older form, kept, #4754) |
| POST | /projects/:p/prom | `{ op, board?, bitfile?, verify?, reconfigure? }` -> `{ job }` (`POST /prom` with `project`: kept) |
| GET | /projects/:p/boards | `{ devices, nodes, lines }`: the connected boards matched to the bench's devices by their USB ids (#5489) |
| GET | /projects/:p/program-plan?node= | `{ steps, devices }`: the programming steps of a device or `'*'`, the boards to pick (#5447) |
| POST | /projects/:p/program-system | `{ node, chosen? }` -> `{ job }`: the bench's devices programmed on their boards, the FPGAs first (`chosen`: `{ id: serial or port }`, #5489) |
| GET | /projects/:p/identify?node= | `{ node, board, serial, how, refused, candidates: [{ number, device, text, of, sign, signal }] }`: Identify's candidate boards (#8232) |
| POST | /projects/:p/identify | `{ node, serial?, number? }` -> `{ job }`: a candidate made to signal (#8232) |
| GET | /projects/:p/board-serials | `{ serials: { node: serial or null }, ask: [node] }`: this computer's boards of the devices (#8232), and the devices whose board is asked for again (#11362) |
| PUT | /projects/:p/board-serial | `{ node, serial or null }` -> `{ node, serial }`: Remember / Forget a device's board (#8232) |
| POST | /jtag/scan | `{ tool?, cable? }` -> `{ job }` |
| POST | /projects/:p/editor/open | `{ path?, line? }`: Open in VS Code -> `{ opened, editor, path }` or `{ url, editor, path }` (`POST /editor/open` with `project`: kept) |
| GET | /editor | `{ available, label?, reason?, warning? }`: the editor Open in VS Code starts (#4017) |
| GET | /projects/:p/export.zip | the project as a zip (`?kind=xilinx`, the default, a Xilinx ISE project, without the files only Silinx reads: `silinx.json`, the drawings, the bench, stimuli, labs and exercises, #10553; `?kind=silinx` the Silinx project, `&copy=1` a copy given out, #4205, `&backup=1` its back-up, #4971), of one moment, else a 409 (#9937); `X-Silinx-Warnings` |
| GET | /projects/:p/export.xise | the project's ISE `.xise`, nothing written (#1432) |
| POST | /projects/:p/sync-xise | `{ direction?: 'auto' or 'import' or 'export' }` -> `{ direction, file, project, skipped?, warnings? }`: the `.xise` beside the project written or read back |
| POST | /import-zip?name= | a project's zip (the body) imported as the project `name` (`/projects/import-zip`: kept) |
| POST | /import-xise | `{ name, xise, files }` (`/projects/import-xise`: kept) |
| POST | /projects/:p/merge-preview | the contribution's zip (the body, or `{ zip (base64) }`) -> each file's state, the conflicts, the texts (#4206) |
| POST | /projects/:p/merge | `{ zip (base64), resolve?, label? }` -> `{ written, removed, renamed, regenerated, taken, untrusted, lines }`: Merge Contribution… (the zip as the body with `?label=` and `X-Silinx-Resolve`: kept) |
| POST | /projects/:p/undo-merge | the last merge undone |
| GET | /projects/:p/versions | `{ versions, warning? }`: the project's versions, newest first (#5740); `?path=`: those that changed that file, each with its state (#6529); `warning`: a damaged index's repair (#5908) |
| POST | /projects/:p/versions | `{ label?, author?, reason?, editor? }` -> `{ version, saved }`: Save Version… (`reason`: `manual`, or `before-…` before one of the page's risky commands) |
| GET | /projects/:p/versions/:id | `{ version, json, files, binary?, left? }`: a version's project (`binary`: the paths of its files that are not text; `left`: those it does not hold, #9292) |
| GET | /projects/:p/versions/:id/diff | `{ version, files: [{ path, state }], json }`: what differs between a version and the project now (#5741) |
| POST | /projects/:p/versions/:id/restore | `{ path?, author? }` -> `{ written, removed, changes, left?, json, version, before }`: the whole project or one file restored, the project before it kept as a version |
| GET | /git | `{ enabled }`: whether git is on (`SILINX_GIT=off`: the git routes refused, 403) |
| GET | /git/repositories | `{ source, repositories: [{ repository, url, private, description, pushedAt }] }`: the user's GitHub repositories (#4653) |
| POST | /git/clone | `{ url, name?, ifExists?: 'error' or 'open' or 'replace' or 'rename', discardChanges? }`: a GitHub repository cloned as a project (a project of the name: a 409 with what to ask, #4618) |
| GET | /projects/:p/git/status | `{ repository, root, remote, branch, upstream, ahead, behind, files: [{ path, state }] }` (#3195); the page makes a request that failed again by itself, a failure that lasts said once in the console; a project followed (`?f=1`), which has no Git here, is not asked for it (#9863) |
| POST | /projects/:p/git/init | `{ remote? }`: a repository made of the project |
| POST | /projects/:p/git/commit | `{ message }` -> `{ commit, branch, files }` |
| POST | /projects/:p/git/push | -> `{ branch, remote, pushed }` (the project's back-up on GitHub, #4971) |
| POST | /projects/:p/git/pull | `{ resolve? }`: GitHub's changes, a conflict resolved by its choices (#3195) |
| GET | /projects/:p/git/branches | `{ project, branch, github, branches: [{ name, current, local, remote }], warnings }` (#4213) |
| POST | /projects/:p/git/branch | `{ branch }` -> `{ project, branch, from, commit }`: New Branch… |
| POST | /projects/:p/git/switch | `{ branch }`: Switch Branch… |
| POST | /projects/:p/git/merge | `{ branch, resolve? }`: Merge Branch… |
| GET | /projects/:p/git/checks | the checks GitHub ran on the last pushed commit (#3194), a fork's with those of its open pull request (#9241) |
| GET | /projects/:p/git/pull-request | the project's pull request: the repository and branch it goes to, the one open, what is missing to submit it (#9241) |
| POST | /projects/:p/git/pull-request | {title, body}: the project's branch submitted as a pull request, once: the one open is answered, or GitHub's own page where the token cannot make it (#9241) |
| GET | /projects/:p/git/log?limit= | `[{ commit, parent, author, date, message, files }]`, newest first; `parent`: its first parent, null for the first commit, what History…'s Compare of a commit compares it with (#9812) |
| GET | /projects/:p/git/show?commit=&path= | a file's text as it was in a commit (a binary one: a 415) |
| GET | /projects/:p/git/between?from=&to= | `{ project, from, to, files: [{ path, state: 'new' or 'deleted' or 'modified' or 'renamed', from? }] }`: the project's files that differ between two commits, in either order; a renamed one with its path before (#9240) |
| GET | /gist | `{ available }`: whether short links can be made (the server's GitHub token, #3223) |
| POST | /gist | `{ design, expiresDays? }` -> `{ id, key, expires, deleted }`: a short link's secret gist (`expires_days`: kept, #4754) |
| GET | /gist/account?project= | where the short links are made: the token's account, the project's repository, whether private (#3995) |
| GET | /gists | the token's short links (#3635) |
| POST | /gists/delete | `{ ids?, expired? }` -> `{ deleted }` |
| GET | /kicad/libraries | `{ libraries, fetched, note }`: Browse KiCad Libraries…'s libraries (`?refresh=1`: the index fetched again, #4285) |
| GET | /kicad/libraries/:id | `{ library, cached, contents, footprints }`: what a library holds |
| POST | /projects/:p/kicad/import | `{ library, libraries?, replace? }` -> `{ written, lines, parts }`: a library's parts into the project's parts/ |
| POST | /projects/:p/kicad/catalogue | `{ part, replace? }` -> `{ type, written, lines, parts }`: a part of the KiCad catalogue (#4305) |
| POST | /ngspice | `{ netlist }` -> the run's result and `said`: a circuit's own netlist run by ngspice (#5386, #6243) |
| POST | /projects/:name/grade/synthesis | `{ exercise, test }` -> `{ result }`: an exercise's synthesis test graded (#3216) |
| GET | /jobs | `[{ id, kind, status, startedAt, endedAt, meta }]` |
| GET | /jobs/:id?since=N | `{ id, kind, meta, status:'running'|'ok'|'error', cancelled, startedAt, endedAt, lines:[...since N], next, result, error }` |
| POST | /jobs/:id/cancel | the job cancelled (its processes killed) -> as GET |
| GET | /collab/relays | `{ relays }`: the other relays this server's pages share and follow through (config.json's `relay.relays`, #3227) |
| WS | /collab/share, /collab/follow, /collab/meet/host, /collab/meet/peer | the relay of shared projects (WebSockets, `server/collab-relay.js`, #3181, #4542) |
| POST | /token | `{ code }` -> `{ token }`: a launcher's one-time code exchanged for the token (no token needed, its Origin required, #2955) |
| POST | /open-code | -> `{ code }`: a one-time code for the address a second launch opens |
| GET | /proof?nonce= | `{ proof }`: an HMAC of the launcher's nonce, that this server holds the token (no token needed, #2955) |

Jobs are implemented in `server/jobs.js`.
