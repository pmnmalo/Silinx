# The interface: rules for its editors and viewers

Every document of Silinx (a text editor, a drawing editor, a read-only view) is laid out the same way, so that a
student who knows one knows them all. These are the rules a change to the interface follows, whoever makes it, a
person or an AI agent; [CLAUDE.md](../CLAUDE.md) points here. When a rule does not fit a new case, ask, and add the
answer here.

## A document

- **Its name is its tab's**, and its path the tab's tip. Nothing inside the document repeats them: no title, no
  path, no "file.vhd" label (#2514, #2710), a read-only view's neither (a file as a version or a commit had it, a
  translation, a compare: their toolbar the read-only notice alone, #8603). When another open tab has the same title, both say
  whose they are (#11303, `core/tab-names.js`): their device, `gate.v (aa)` and `gate.v (bb)` (`bench`, `lib` for the bench's and the
  Library's), or, two of one device, their folder; one of them closed, the other has its title alone again.
- **Its tab is the user's to place** (#2887): dragged in its row or to the other side's (a finger or a pen too),
  Alt+Shift+← / → when focused, the tip's second line saying so; the order is kept with the open documents.
- **Its toolbar is its first line** and its **status line its last** (#2763). No bar above the toolbar, below the
  tabs: no title bar, no notice bar, no second toolbar (#2710). The toolbar holds its tools, and the two notices of
  what the document is (the read-only notice, "Not in sync with …"); what it is now (its counts, its encoding, the
  cursor's place, what is under the mouse) is in its status line; its messages go to the console.
- **The toolbar's layout**, as the Schematic editor's (#2505): flat buttons with the shared icons; the tools that
  change the document on the left (add, delete), then zoom, then the document's settings; a spacer; the
  Properties toggle; the toolbar's ⋮ menu (`web/js/toolbar-menu.js`) at the right end of its first line for the
  commands used now and then (layout, conversion, export, analysis), its place kept free whatever wraps (#2208,
  #2331). Every document's toolbar has this look, a guided lab's, an exercise's and a class's results' too (#8348: their
  pages are styled as the editors', `asm-editor`). No ⋮ menu has a drawing's HDL language: its Source Properties choose it, as an HDL file's; #4063 had put it in the drawings' ⋮ menus, taken out since (#4159, #4168, #4240).
- **A source's language is one of five, everywhere** (#6801, #8034): Project Preferred Language, VHDL-93, VHDL-2008,
  Verilog, SystemVerilog, in that order, from `SOURCE_LANGUAGES` of `core/preferred-language.js` (Source Properties, New
  Source, every wizard, the MCP's tools); never a list of a dialog's own, a drawing's the same five (#8034's phase 4: its
  HDL SystemVerilog too). A VHDL file written by hand shows
  Verilog and SystemVerilog disabled (its standard alone). New Project and Design Properties choose the project's own: the four after the first,
  VHDL-93 by default (#6416, `core/preferred-language.js` DEFAULT_LANGUAGE: New Project preselects it, the MCP's
  `new_project` writes it when none is given).
- **New Project marks an example, it hides none for what the board lacks** (#9792, the maintainer's decision): with an FPGA board
  chosen, one that shows nothing on it alone has `(shows nothing on this board alone)` after its name in the *Example:* list
  (vga-fpga on a clock too slow, with none made for its pixels, `(no picture: its 12 MHz clock is slower than a pixel's)`), offered as any; the mark follows the board, and no hint or dialog repeats it (`web/js/project-start-ui.js` markExamples).
- **A drawing editor's tools** (#3971): its select arrow is the toolbar's first tool and the default one; an add tool
  stays on (pressed, a crosshair) and adds at each click until another tool, the arrow or Esc (`web/js/editor-tools.js`,
  the state diagram's, the ASM chart's and the Petri net's). A box dragged on the empty canvas with the arrow selects the
  items within it, Shift / Ctrl-click adds or removes one, and the group moves, deletes, copies and pastes together, one
  Undo each, in the Schematic, Circuit, state diagram, ASM chart and Petri net editors alike (#7707,
  `web/js/drawing-select.js`; the MCP's `edit_fsm` `delete_items`, `move_items`).
- **One view, one kind of connection** (#8552): an editor with two views of one document edits each kind of connection
  in one view only, the bench's cables in its component view and its wires in its parts view. The other view's add tool
  is not in the toolbar, and the add tool of the view takes its place, so the toolbar does not move. The other view's
  connections are drawn and can be selected (their Properties, read-only), but not added, deleted or dragged; Del says in
  the console where they are edited.
- **A schematic laid out automatically** (Convert to Schematic, View RTL Schematic, Rearrange Schematic) has a bus join turned
  upside down when more of its inputs come from one symbol in the other order than in its own, so that their wires do not
  cross (#9847). **A bus's name** is written over its wire, near the start of its longest run, or at the first place along
  it that no other wire goes through; with no such place, not at all on the wire at the bus's own marker, which has the
  name. Only the text is placed so: no symbol or wire of a drawing moves for it.
- **Turned and mirrored the same way in every drawing editor** (#8554): Rotate (the schematic's Ctrl+R; the circuit's R and
  Ctrl+R, Shift+R the other way), Mirror Horizontal (Ctrl+M) and Mirror Vertical, with the same icons in the toolbar, in the
  item's menu on the canvas and its Properties (the circuit's Rotation and Mirrored). On the bench only what a real bench
  allows: a board, a shield and a breadboard turn but are never mirrored (their mirror buttons disabled, their menu
  without them, a refusal said in the console).
- **A datasheet is a dialog over its editor** (#8289): a schematic symbol's Symbol Info, a circuit part's Part Info, each
  opened from the item's menu on the canvas and from its row of the palette (a right-click), loaded only when opened.
- **A ⋮ menu holds menu items, never form fields** (#2846): no `<select>`, input or check box in it. A choice is a
  section title and its options, checkable items with a ✓ on the current one (`menuChoice`); a setting on or off is one
  checkable item (`menuCheck`); an option that can't be chosen is disabled, its reason its tip. They are
  `toolbar-menu.js`'s, styled in one place for every viewer, with the hover and the keys (↑ ↓ Home End Esc) of every ⋮
  menu: no menu styles of a viewer's own.
- **How a document is drawn or encoded is a choice of its ⋮ menu** (`menuChoice`), never a select of its toolbar: the
  ASM chart's Encoding (#4055), the schematic's Wires: Direct, Orthogonal or Curved (#4081), Wire crossings: Hop-overs
  or Plain crossings in the schematic's, the RTL's and the circuit's menus (`web/js/wire-crossings.js`, #4101), the FPGA
  View's Colour by (its sites by the modules of a hierarchy level, #8601).
- **What a toolbar says is at its right end**, never between its tools (#2725): the read-only notice and "Not in
  sync with …", after the spacer and the ☰ panels' buttons, before the ⋮ menu (`test/ui/toolbar-info-right.test.js`);
  the FPGA View's "Not in sync with the sources" when the sources changed since its implementation (#8601).
  Nothing else the toolbar says: the rest is the status line's (#2763).
- **An editor that looks like another says what it is at its toolbar's start** (#3943), the one exception: the
  Symbol Editor's toolbar starts with "Edit Symbol:", plain text in the toolbar's colour (no badge, no dot, #3991), as
  Try it's bar starts with "Try it", not to be taken for the Schematic editor; and an **Exit** button after its zoom
  closes it, as its tab's × (`closeDoc`: its changes saved first, the Close prompt if they cannot be). Not the
  document's name (the tab's): what kind of editor it is.
- **The main toolbar's project buttons** (#8840, the maintainer's decision, 2026-12-17; `web/js/menus.js` `setupToolbar`): New
  Project, Open Project, Import Project, Export Project and Close Project, in that order, then Print, each as its File
  menu's item; Export Project and Close Project off with no project open. Share Project has no button (#3716's, removed):
  it is the File menu's Share Project… and the project's menu's.
- **No Undo, Redo or Print in a document's toolbar**: the main toolbar's, the Edit and File menus' and Ctrl+Z,
  Ctrl+Y, Ctrl+P act on the document in front (#2505, #2514). Nor in a document's page: Find in Project's Replace All
  (and a result's Replace) is a command of the project's history, put back by Edit ▸ Undo, as by its toast's Undo
  (#8602); its page has no title, its counts are in its status line and an invalid regular expression is said in the
  console.
- **One command the user chooses, one Undo step** (#8390): a command chosen from a menu, a row's menu, the toolbar, the
  command palette, a row's Delete key or a row dropped, while another command still runs (New Source's editor still
  opening), waits for it to end, its question shown then, and is an Undo step of its own; a command run from inside
  another (a menu of the dialog it opened) is part of it.
- **The side panels** are all alike (see below).
- **Its view is its own** (#3074): what a document shows and how is kept in its editor, one per open document: a
  check box of its options (the Karnaugh map's 3D), a choice (the variables' order), Show K-map, a turn, a zoom,
  a scroll. Never in a module's variable shared by every open document: one document's change would reach the others
  only when they are drawn again (a click on a cell), their check box then saying the opposite of what they show. A
  setting remembered for every document (the schematic's options, a panel folded) is read when an editor opens; the
  editor's box and what it shows always agree. A UI test opens two documents, changes one, and checks the other
  unchanged, also after an edit in it.
- **What a result shows more of is a Show … / Hide … button** (#4057, `showButton` of `web/js/tt-qm.js`: Show K-map,
  Show Steps), never a check box: a check box in a result list says one thing, the output's HDL logic.
- **No hint line** under the document (#2735): what the mouse does is in the tools' tips and the Help (the Schematic
  editor's tool tip at the left of its status line, as it was, the tool's alone: a read-only schematic's none, the
  notice the toolbar's; and the Symbol Editor's, at the same place, the maintainer's exception of 2026-12-19, #8964, #9040; no
  other editor's; and the Design Summary page's last line, its tip on running a process, #8556); the zoom is the zoom tools'; a status message is
  the console's. While a schematic is tried out, its status line has no tip.
- **No hint in a side panel or a box** (#8955, #10766): a field may have a note on its format, under it (what is typed there:
  `e.g. go, !done, cnt == 9`, `18 bits, hexadecimal`, `empty: the width of its net`), and nothing else is written there: no
  paragraph, no explanation of what a thing is or of what the mouse does. What a field is for is its tip; how a drawing works
  is the user guide's. The sheet's Properties say nothing more when nothing is selected, and Try it's bus value box says what
  it takes in its field's tip.
- **Try it** (#3924, #4067, #5194, #8138): a drawing is tried out by its toolbar's **Try it** (not Simulate: Simulate is
  the project's test bench, the Design pane's), in every drawing editor; a processor's program by its editor's Try it; an HDL module by the code editor's too, which
  opens its RTL schematic with Try it on (#9243), the panel that schematic's, none under the code.
  Its panel has one shape and one behaviour in every editor and viewer that has it (the schematic, the circuit and the
  bench, the state diagram, the ASM chart, the Petri net, the part, a register map (#8654), a Boolean algebra (#9243), a processor's program: `web/js/try-panel.js`,
  `web/css/try-panel.css`; `test/ui/try-panel.test.js`), the maintainer's rules (2026-12-12):
  1. Starting Try it collapses the editor's side panels (parts, symbols, properties…). A panel of use while it runs (the
     schematic's and the circuit's Properties; the ASM chart's and the Petri net's, which edit them while they run)
     stays enabled: a click on its strip expands it, its button collapses it. One of no use (the Symbols, the Parts, the
     state diagram's Properties, its diagram locked then, the part's) stays there, collapsed and disabled.
  2. Starting Try it does not move the design: no centring; the view (its pan and its zoom, the code's scroll) stays as
     it was. One exception (#8459): the first time the bench's Try it panel opens, its drawing is fitted once more to the room
     the panel leaves it, so that its boards are still whole (under the panel otherwise), unless its view was panned or
     zoomed by hand; then it is left as it is.
  3. Ending Try it (its ✕, Esc, the toolbar's Try it again) puts each side panel back as it was before, collapsed or
     expanded.
  4. The panel is at the bottom of the editor, below what it tries out, never above it nor anywhere else; ⇆ moves it to
     the left for that Try it only (its size is remembered, its place not: every Try it starts at the bottom; the
     maintainer's decision, 2026-12-12).
  5. Its bar is the light green one (`--try-it-bar`): a green dot and "Try it", then its own buttons (the Petri net's
     Clock step, Random, Run and Reset; the schematic's Reset, its clocks and its buses' format; the bench's Run / Pause,
     Step, Power cycle and Rate, and its processor's steps while it is stopped, #8372; a program's routine and Call…), and at its right always ⇆ and ✕ (the bench's ⋮ before them, its When hidden: Pause or
     Keep running, #8476). Below the bar its body (`--try-it-body`, a lighter green): what the
     source's Try it shows, its inputs, its outputs, its marking, its time. The Petri net's panel is the reference. No
     hint line in it (the maintainer's decision, 2026-12-12): what a click does is a tip (the Petri net's transitions',
     the schematic's input and inout markers') and the Help's; nor a hint paragraph in its Properties panel (#8604).
  6. Only Try it's own panel is green (#8213, the maintainer's decision, 2026-12-12): the side panels (Properties, Parts,
     Symbols…) keep their own look while it runs, the schematic's and the circuit's Properties too.
  7. The inputs are changed in its body too, not only on the drawing (#8214, the maintainer's decision, 2026-12-12), by one
     control in every editor (`simInputControls` of `web/js/sim-panel.js`), each doing what the drawing's control does:
     a bit is a button `name = 1`, green while 1, a click toggling it (as its switch, its marker or its pin); a push
     button's is pressed while it is held; a clock source is no input: its name and
     its frequency are said on a row of their own, "Clocks: clk 50 MHz", with no level (#11163); the
     schematic's clock marker's button gives one clock cycle; a bus is `name =` and a field with its value (in the
     schematic, in its Buses' format), a value typed (hex `0x1F`, binary `0b101` or decimal) set by Enter or by leaving
     the field, ↑ / ↓ adding / subtracting 1, one that does not fit refused (the field red, the input as it was); a
     bidirectional bus released by `Z` or an empty field. A processor's program's routine takes its arguments by Call…,
     not here.

  A Boolean algebra's (a truth table's, #9243) shows its inputs, its outputs and the row they come from, marked in the
  table; the outputs the table leaves free in that row (X) are named under **Don't cares**, their value the one their
  expression gives. The table stays editable while it runs, its outputs following each change.

  The state diagram's Tables and the Petri net's Analysis share that panel, plain (not green), titled with their name.
  The console's messages and the MCP tool keep the process's name (Try it).

## The steps of the development flow

Every device goes through the same steps, each answering one question, so that the process reads the same on an
FPGA, a processor and a bench of several devices (#6541). A step's name means the same everywhere; a new tool goes under the step
whose question it answers, never under a name of its own.

| Step | The question | FPGA | Processor (Arduino, PIC24, Pico, ESP32) |
|---|---|---|---|
| **Try it** | Does this piece do what I think, and what does it look like on the real board? (instant, interactive, real time) | a component: its inputs set by hand, its outputs shown; on a circuit (the bench), everything on it emulated: the boards drawn, their LEDs, buttons, displays and terminals | a function or routine called with its arguments: its result, the registers and the pins it changed; on the bench, its board run with its program |
| **Simulate** | How does it behave over time, reproducibly, under a stimulus I wrote? | a test bench, its waves | the whole program on the emulated CPU under a written stimulus, the pins' waves; breakpoints |
| **Implement** | Put it on the hardware | Synthesize, Implement Design, Generate Programming File, then program; its reports | **Build** (compile or assemble to its .hex; a Python program checked), then **Program** (flash, upload); its reports: the **Memory Report** (flash and RAM, as the FPGA's utilisation) |

- A processor's Implement has the FPGA's shape (#6542): its **Build** and its **Program** rows, its reports under the step
  that makes them (**View Memory Report** under Build, as View Synthesis Report under Synthesize), the build's messages
  in the console, its warnings by file and line. A step a device does not have is not shown; one Silinx cannot do there
  yet is disabled, its tip why.
- **Try it is the only way to run a design on its board or its bench; there is no Emulate** (#7927, #8051, the
  maintainer's decisions): Try it on the bench runs everything on it, its boards drawn and run in real time; a device's
  Try it runs that device alone on its board. Every Try it of an FPGA is the same, from the Design pane, the bench, its
  toolbar and the MCP's `try_it`, on one engine ([SPECIFICATION.md](SPECIFICATION.md), Emulation): a device alone is one device on its bench.
  Its properties are **Try it Properties…** (which devices run, each FPGA's model, engine and rate). It has no keyboard
  shortcut of its own. The main toolbar's Try it (its button, and its design flow's step "Try it: the design on its
  board") is the project's: its device's, a bench of several devices' whole bench's; a device's row's menu and the bench's
  row's menu have Try it, but no process tree has a Try it row (#8444, the maintainer's: a lone FPGA's after Generate
  Programming File, a bench's and its devices', an FPGA device's models under it, before; the Processes hold the
  implementation's processes, an FPGA device's model is Try it Properties'). Design is the only task (#8051: no Emulate task; #8388: Implement a tab of the side panel; #8545: Simulate one too), and Try it's board opens in
  the document area, beside the design, its console's filter showing the design's checks and Try it's lines. The console's tabs are All, Design, Simulation
  and Implementation (#8386): Try it's lines (a run's, its warnings and errors, its board's messages) are Design's, shown
  under Design and All, with no tab of their own; on a
  narrow screen Design's side panel folds while a board is open (its room, #5299; the bench's drawing while its Try it
  runs, #8511) and shows again once it closes (stops).
- **One side panel** (#8545, the maintainer's decision, 2026-12-15): the window has one main side panel, its tabs, in
  this order, **Start, Design, Simulation, Implementation, Files, Collaboration** (then Teaching, in the development build alone, #10119).
  In a panel too narrow for them the tabs narrow, their icons whole and the open page's name cut: none is out of the row. No task,
  editor or viewer has a main side panel of its own beside it (a document's own side panel, below, is the document's).
- **The Start tab only with no project open** (#8874, #8936, the maintainer's decision, 2026-12-19, after #8918 had undone
  it): with no project open the side panel shows the Start tab (and Collaboration's), its page in front; once a project
  opens the Start tab and its page are not shown (the Design page in front, or the tab last chosen), and a command asking
  for the Start page with a project open gets the Design page; closing the project (File ▸ Close Project, the toolbar's,
  or a change of where the projects are kept, which closes it) brings them back. Its Project Commands are New Project…,
  Open Project… and Import Project… (no Export Project nor Close Project, which need an open project: the main toolbar's
  and the File menu's; see below), then its box **Where Projects Are Kept** (below), then Recent Projects.
- **Where the projects are kept is the Start page's** (#8918, the maintainer's decision, 2026-12-18, undoing #8874's and
  #8897's choice in Open Project and New Project): its box **Where Projects Are Kept**, between Project Commands and
  Recent Projects (#1297, #2029), shown with no project open as the whole Start page (#8936). Open Project and New Project choose no place: Open Project's table lists the projects of the
  place in use, New Project's *Location:* is a disabled field (the place and the name) with a hint under the name's
  fields saying where the project goes. In the browser edition the box says *In this browser's storage.* (in red: clearing
  the browser's data loses them, #4957) or *In the folder <folder> on the disk.*, then *Reopen <folder>* (when the browser
  asks for its permission again), *Open Workspace Folder…* (off, its reason the tip, where the browser cannot give a folder,
  *A folder on the disk needs Chrome or Edge.* under it), *Copy Browser Projects to the Folder* (a folder in use and
  projects in the browser's storage) and *Use Browser Storage* (a folder in use), as the File menu has them. In the
  application (a server) it says *In the workspace folder on the disk:* and its path, then *Change Folder…* (#8876): a
  folder of the server's disk picked in its folder browser, *Change Workspace Folder* (`web/js/server-folder-picker.js`):
  the folder's path in a field (a path typed and Enter goes to it, Enter again chooses it), *Up* and *Home*, its folders
  listed, Enter on one going to it (#9295) (no file, no hidden folder, no link; *No folders in it.* with none), *Choose This Folder* and *Cancel*. A change of
  the storage leaves no project of the old place open (the Start page's commands are there with none open; the File
  menu's Open Workspace Folder… and Use Browser Storage close the open project first), the folder checked by the
  server (an existing folder of the user's, never a system folder, the home folder itself, Silinx's configuration folder or
  a project's folder: a refusal said in the console), kept across restarts, and the page then shows it. When
  `SILINX_WORKSPACE` sets the folder, no *Change Folder…*: *Set by SILINX_WORKSPACE where Silinx is started.* under it.
- **The task bar: Design | Simulate | Implement | Collaborate** (#8388, #8545, the maintainer's decisions). Design is the
  only task; Simulate, Implement and Collaborate are not tasks: they bring the side panel forward on its **Simulation**,
  **Implementation** and **Collaboration** tabs, and Design brings it forward on its Design tab; each shows the side panel
  if it was folded (the maintainer's answers on #8388's open points, 2026-12-14), and on a phone shows the side panel's pane
  (Design's keeps the pane). The button pressed is the tab's in front: Simulate's on the Simulation tab, Implement's on the
  Implementation tab, Collaborate's on the Collaboration tab, Design's on any other (Start, Design, Files, Teaching).
  Simulate's button carries the simulation's checks' state dot and Implement's the implementation's, their tips the dot's
  meaning. The bar always has its four buttons: Collaborate is off when there is no Collaboration tab (no git and no live
  sharing). **With no project open** every button of the task bar is off, and the document area shows **Start**, with
  the Start page's icon (the side panel's home) and "Open or create a project.". In the browser edition, **while this tab's
  project waits for its workspace folder's permission** after a refresh (#9997, `web/js/storage-waiting.js`), that line gives
  way to which project was open and in which folder, that it is not lost, and why it is not open: the browser asks for the
  permission again (and may offer to allow the folder on every visit), its answer is awaited, or it has not answered, with the
  remedy; under it one button, *Reopen <project>*, asks for the permission within the click and reopens the project where it
  was (its documents, the one in front, its task). Refused, it stays; it goes once a project opens or the storage changes.
  **With a project and no document open**
  the document area shows the landing page of the task bar's button pressed (#8872, the maintainer's request): its icon,
  its name and what to do there, in its side panel's tab. Design's (the pen): "Open a source from the Design panel.";
  Simulate's (the wave): its test benches' line (none yet: the wizard or SSim's stimuli; a bench of several devices: Simulate
  Bench and Simulate Device); Implement's (the lightning bolt): "Run the implementation's processes from the Implementation
  panel."; Collaborate's (the branch): "Share the project, live or as a copy, or keep it in a Git repository, from the
  Collaboration panel.". A project's landing page has no button: the actions are its side panel's.
- **Simulate is a tab of the side panel, not a task** (#8545, `web/js/tasks-sim-tab.js`): the **Simulation** tab, between
  Design and Implementation, holds what Simulate's own side panel held (#800, #1376): with no simulation open, the
  **project's tree** (#9129, #11282, the maintainer's decisions): the project's row, its top row as the Design pane's and
  the Implementation tab's, its `[Add]` tag the New Test Bench wizard (with several devices
  too, the bench's own test bench there), its menu the empty space's (with several devices, its two test bench items the
  bench's own, then Simulate Bench and Simulation Properties…); the device's row under
  it; and the **test benches** by whose they are, one under the other: a device's under its row, the bench's own directly
  under the project's row at the devices' step, the Library's under a Library row, there when it has some; with no device,
  the bench's directly under the project's. Each
  test bench's row (one clicked is simulated, as its menu's first item, **Simulate**, does, #9164; the lines that tell the
  user to simulate it, the Test Bench Wizard's and Save as Test Bench's, name that click and that item, never a step the
  tasks layout does not show) **names the module it tests** after its own name, as an instance's row its
  module, `tb_clock : clock` (#9131; its name alone when it tests none), so that which module a test bench relates to is
  seen at once; its unit under test always under it (`uut : <module tested>`, the instance named `uut` / `dut`, else the
  highest design module it instantiates), with its other instances and their instances down the hierarchy; the module and
  model prompts in the test benches' place when there is none; its commands (New Test Bench…, Import Test
  Bench…) the test benches' menus and the empty space's. **Every test bench's row has its badges** (#11737, the maintainer's), selected
  or not, simulated or not, whatever its place: `[Waveform]`, which does what the row's run does (its simulation brought to the
  front, else simulated), then its HDL's, which opens the file of its own place; its instances' rows have none. A bench of several devices' tree has the bench's runs too
  (Simulation Properties… and Simulate Bench), and its test benches are simulated by a double-click. With a simulation open
  the tree stays as it is with nothing simulated (#11282), a simulation's **Objects** (SSim's, taken out of its document)
  under it: the simulation in front's, else, a source in front, the last one's while it is open (#1343); the simulated one's
  row, in its place, opens into its instances and processes, with no `(module)` after its name (#9130); drawn again (a wave
  row selected, a state changed) the simulated test bench's row is scrolled to the tree's top, the most of its instances
  shown (#11872, #11888), and the hierarchy takes 65% of the height, the Objects the rest (#11888); a
  design module simulated is the first row under its device's or the Library's, the bench's own the last before the Library's. It has no tabs of its own (Simulate's Files
  page, #1395, is the side panel's Files tab). The simulations (the waves) are documents of the document area as any
  other, beside the sources, their tabs among theirs; a simulation brought to the front brings the Simulation tab forward
  from any tab, and a test bench's source from Design or Implementation (below, the document in front chooses the
  tab); the tab chosen (or Simulate) brings the simulation it shows to the front, as the Implementation tab its Design
  Summary. The console's filter, when the viewer has not picked one, is Simulation's while the tab is in front. A tool
  with no simulation has no Simulation tab, nor has a closed project. A layout kept or a design link's view that had the
  Simulate task in front opens with the Simulation tab in front.
- **Implement is a tab of the side panel, not a task** (#8388): the **Implementation** tab, between Simulation and Files. Its page is the project's implementation
  processes: the tree of the project, its device and its top module (the top's whatever the Design page has selected),
  Synthesize, Implement Design and Generate Programming File with their reports, timing, power, the pins, Configure Target
  Device and the rest, each with its state; a bench of several devices' Implement tree (Build Plan, Build All, Program
  All, then each device's row and under it its processes: **a device has the same list, in the same order and with the same
  names, alone on the bench or beside others**, #11281, the maintainer's); with no top module, under its device's row, why and Set Top Module…; with no device on the bench (a Circuit project's), the
  reason alone, "Place an FPGA on the bench to implement or program it", with no Set Top Module… (#9162). Nothing else (#8444, the maintainer's): no list of the
  flow's files above them (the constraints and the memory images, under the top, #4609: the Files view's), no Try it
  row, and no state dot on the tab, its tip its name (the implementation's state is the task bar's Implement button's
  dot, its tip the dot's meaning); a tool with no implementation flow (an experimental family) has no Implementation tab, nor
  has a closed project. The documents it opens (the Design Summary, the reports, the RTL and Technology schematics,
  iMPACT, the FPGA View, the capture) are Design's, in Design's document area. The Design Summary is never opened on its own
  (#8927, the maintainer's): not with the project (#8388), not when the Implementation tab is brought forward (its tab, the
  Implement button, Set Top Module… from it), not when an implementation ends, Generate Post-Place & Route Static
  Timing's included (#8929); it opens when asked for (Design
  Summary/Reports in the Processes, the Design Summary command, a link to it), and while open it follows the runs. The console's filter, when the viewer has not picked one, follows the tab: Implementation's while it is in
  front, Design's otherwise; programming the board (iMPACT's, an open family's Program) shows its lines whatever the filter, as a
  command the viewer runs does (#2262). A layout kept or a design link's view that had the Implement task in front opens Design with
  the Implementation tab in front; the tab in front is kept as any page of the side panel (a reload, a link's view).
- On the bench the steps are the bench's: Try it the whole bench (its emulation) or a device alone, Simulate every
  device and cable on one time scale, Implement building every device (Build), and Program asking which device (#7925).
- **The document in front chooses the hierarchy tab** (#8840, the maintainer's decision, 2026-12-17; `web/js/tasks.js`
  `pageOfDoc` and `followPage`): a document brought to the front (its tab chosen) brings forward the side
  panel's tab it belongs to: a test bench's source (VHDL, Verilog: a file whose role is simulation) or a simulation, its
  coverage, the **Simulation** tab; a drawing (schematic, FSM, ASM, truth table, Petri net, circuit) or a design source
  (VHDL, Verilog, C…) the **Design** tab; the Design Summary and iMPACT the **Implementation** tab; any other document
  leaves the tab as it is: I/O Pin Planning (the design's, opened from the Design pane and the Implementation tab alike,
  #8085), the RTL and Technology schematics, the FPGA View, the flow's reports, a constraints file, a merge, a diff, a lab. It switches from those three tabs (the Start
  tab's #8871 is moot: with a project open there is no Start tab, #8874, #8936, the Start page asked for being the Design page);
  on the Files, Collaboration or Teaching tab the tab stays (the viewer is there for it), but a simulation brought to the front
  brings the Simulation tab forward from any tab (#8545). A tool with no such tab (no simulation, no implementation) stays,
  a project's documents reopened as it opens bring no tab forward (below: A project opens in Design), nor does the bench
  opened again by a command that wrote it (Build All, a processor's Build, Set as Top Module…: the tab in front stays, #9591), and on a follower's page (a shared project
  followed) only a simulation switches it (#8545): its tab is the owner's (#4002), the owner's documents in front there.
- **Nothing is limited by how a project was started** (#8129, the maintainer's decision: a project is what its bench
  holds, #6906, #7892): the main toolbar shows every step, its menus every item, whatever the bench holds. Simulate and
  Try it are always there: with no module selected on a bench with no device, Simulate and Try it run the bench's
  circuit on its drawing. A step or an item that needs a device the bench does not hold (Implement, Program, Design
  Summary, I/O Pin Planning, iMPACT, the FPGA View on a bench with no FPGA) is disabled, its tip the reason ("Place an
  FPGA on the bench to implement or program it"), and enabled as soon as one is placed; it is never hidden.
- **I/O Pin Planning is the design's, on the Design page** (#8085, the maintainer's decision): it opens there from every
  way in, its Table, Board and Text views with it: a device's top module's `[I/O Pins]` tag in the Design pane (#8302,
  its constraints files no rows of it), a device's menu, the Processes, the Implementation tab's tree (its I/O Pin Planning row kept, ISE's User Constraints, a way in that
  brings the Design page forward), the pins asked for before Try it or before
  programming, the toolbar's, a constraints file opened as text. A document's page is its kind's
  (`web/js/tasks.js` `taskOfDoc`), never the page it was opened from.
- **A project opens in Design** (#1171, #8359): its documents reopened as it opens (`data-restoring`) bring no tab
  forward, and its last document is in front, with no extra document (no Design Summary, #8388). Every kind of drawing's
  tab comes back, a circuit's and a register map's too, and is in a copied link's view (#10705). A tab of the side panel
  clicked while it is still opening stays in front, its documents reopened all the same (#9915), a
  project opened by a design's link too (#10131); one clicked before that, while the project before is left, changes
  none of the documents kept for it (#11270). So does a
  document the user opens meanwhile: a new project's first document (its bench, its program) opens behind it, in front
  only when none was opened (#9965). The side panel's tabs take their places in one step as the project begins to open,
  Design in front, and none moves until it is open (#10093); the Simulation and Implementation tabs, empty until the
  project is read, then show its processes, whatever its bench holds (#10174). A reload is the
  exception (#1337): the page comes back with the side panel's tab that was in front when it was left.

## The status line

Every editor and viewer has one status line, its last line, the Schematic editor's (`statusLine()` of
`web/js/status-line.js`, `.doc-status` of `web/css/status-line.css`, the same look in every document) (#2763):

- **What it says:** what the document is now, in short fields at its right: a drawing's counts ("7 state(s), 8
  transition(s)", "2 places · 2 transitions · 4 arcs", "3 states"), its kind and encoding ("Moore", "Encoding:
  Binary"), its tokens (a Petri net), a table's inputs, outputs and rows, the schematic's cursor and zoom; a text
  editor's line and column and its language; a viewer's selection or what is under the mouse (I/O Pin Planning's I/Os
  assigned, top, device and board; the FPGA view's selection and the slices used; Try it's time,
  cycles and rate, #3920; the waveform viewer's simulated time, cursor and marker, #2785; SSim's state while not idle,
  `Running...` and how far a run for a time is, `Stopped at <file>:<line>`, `Finished`, `Stopped with an error`, its
  marker's delta and its simulated time, never `Ready`, #8953; the Design Summary's
  implementation state and target device, iMPACT's device selected in the chain and its board, an open family's Program
  page's family, target and board, #8954: pages with no title, as every document; a text report's lines, the power report's
  and a C source's synthesis report's, the latter's clock too, #10568).
- **What it never says:** errors, warnings or information (the console's, #2718: the Schematic's check, I/O Pin
  Planning's pins assigned more than once, #2784), that the document was saved (the tab's mark), the read-only notice
  and "Not in sync with …" (the toolbar's), a title or a path (the tab's).
- A read-only view has it too, the same fields; printed, it is left out (`print-doc.js`).
- **Never cut, never covered** (#8509, the old Try it view's #918): where the line leaves a field no room, its fields go
  on another row, each one whole (the circuit editor's: a bench's run's time and load beside its counts); nothing of
  the document is drawn over it (Try it's panel is never shorter than its bar, wrapped on a narrow window).

## A side panel

Every document's side panel (the editors' Properties, the schematic's Symbols, I/O Pin Planning's Board Resources, a
board's in Try it, the implemented design's) behaves as the Schematic editor's Properties, with the same code; a new
panel uses it rather than its own:

- **Where:** on the right of the canvas (the schematic's Symbols and the circuit editor's Parts on the left, #4062),
  the same width in every editor; its caption (`.asm-cap`) first, its name ("Properties", "Board Resources"), then
  its fields as the Properties' (titles, labels, inputs).
- **Foldable:** a button at the right of its caption folds it to a thin strip with its name down the side; a click
  on the strip expands it again. Folded or not is remembered per editor (`mountSideFold` of `web/js/side-fold.js`, its
  key `silinx.<editor>.props.folded`) (#2505).
- **Resizable:** its inner edge is dragged (the mouse, a pen, a finger; ← → when focused) to make it wider or
  narrower, between 160 and 720 px, the canvas keeping 200 px; the width remembered per panel, a double-click on the
  edge giving the default width back; folded, no handle; on a narrow screen it works too, at most 90 % of the editor
  (`mountSideResize` of `web/js/side-resize.js`, mounted by `mountSideFold`, #4316).
- **Its sections do not fold:** the panel folds as a whole, never a section of it (no `<details>`): the selection's,
  the Machine's (ASM, FSM), the Net's (Petri net) are plain sections with their heading (#2735, #2739). Nothing
  selected, the selection's section says nothing (no "Nothing selected: click …").
- **On a narrow screen** (under 1024 px, `NARROW_QUERY` of `web/js/narrow.js`): the panel goes over the canvas, closed
  at first, and it is shown and hidden by a `☰ <its name>` button in the toolbar (`panelToggle`: a flat button of the
  toolbar, before its ⋮ menu, shown only there); open or closed is remembered per viewer. No folding there, and the
  panel never moves below or above the canvas (#266).
- **Read-only:** shown, its text fields read only (their text still selected and copied, #5736: `web/js/lock-fields.js`),
  its other fields disabled, its buttons hidden.
- **Drawn again, it leaves the user's hands alone** (#11009, `keepPanel` of `web/js/panel-keep.js`; the circuit editor's
  so far): showing the same, it is left as it is. Changed while a button or a field is held down, it is drawn at the
  release, or when the press is given up (the window left, another item selected). Changed while a field is being edited,
  that field's row stays, its text as typed, and the rest is drawn at once; the row follows when the field is left. A
  text typed is set on its own item, whatever is selected next, and dropped only when that item is gone or locked.
- **Tests:** a UI test folds and expands it, reloads (the fold kept), and opens and closes it on a narrow window;
  `test/ui/side-resize.test.js` drags its edge.

## A movable divider

A divider between two parts of a document (a truth table and its expressions, #4099; SSim's names and values,
#8953) is ui.js's `splitter`, as the main window's panels: dragged by the mouse or a finger, ← → from the keyboard when
focused (its tip says so), its width remembered for the next document opened (`web/js/tt-divider.js`; SSim's,
`step` 10 px, its values column's width applied by the simulator, `apply`, `web/js/isim-input.js`).

The main window's two (#9398), the side panel's (← →) and the messages' (↑ ↓), are the same: a `step` of 10 px, a tip that
says the keys, a separator to a screen reader, its width or height said (`aria-valuenow`, between its limits).

## The Split Editor

The editor may be split in two sides (`web/js/split-view.js`), each with its own tabs and its own document in front, a divider
between them:

- **Split Editor** (the header's Split button, or View ▸ Split Editor) puts every open document on the left. The right side is
  empty and worked in: it says how to bring a document there, and offers up to six open ones, one click each.
- **A document opened** goes to the side worked in, the one of the document in front; a click in a side, or on one of its tabs,
  makes it that one. Any document may be on either side; none is on both.
- **To the other side:** a tab dragged to its tabs or its pane, or *Move to the Other Side* in the tab's menu.
- **Show … Beside** (the tab's menu, and View) opens on the other side what belongs with the document, splitting the editor if it
  was not, the document staying in front: a drawing's HDL and what it converts to, a C source's HDL, ASM chart and synthesis
  report, an HDL source's translation, a test bench's unit under test, a waveform's module; from each of these, its source. Only
  what can be made now is offered. A drawing's HDL and a C source's follow their source as it is saved. One that cannot be made
  leaves the editor as it was.
- **It closes** with *Close Split*, with Split Editor again, or when a side's last document closes. The documents left are on one
  side, the one in front kept.
- **A reload, or the project opened again**, brings back the split: each side's documents in their order and the document in
  front. A document that cannot be opened again is left out. An empty right side is empty again. This is kept in the browser for each
  project; the divider's place is one for all of them. Double-clicked, the divider goes back to halves.
- **Narrower than 720 px**, the workspace stacks the sides, each with its tabs above it.

It is the view alone: the MCP has no tool for it ([ai-mcp.md](user/en/ai-mcp.md)); a related view's content is
`related_view`'s.

## From the keyboard

Whatever the mouse does in a pane, the keyboard does too, and what has the focus is seen (an outline):

- **A tree** (the Design pane's, #4761; the Implementation's processes and Simulate's, #9398) is one tab stop: ↑ ↓ select
  a row, → ← expand and collapse it (← on a row with nothing to collapse: its parent), Enter does what a double-click does,
  the context-menu key or Shift+F10 opens its menu, Tab goes on to the selected row's badges. The keys are one module's,
  `treeMove` of `web/js/tree-keys.js`; its roles `tree`, `treeitem`, `group`, with `aria-expanded`, `aria-selected` and
  `aria-activedescendant`. An icon that says a state (a process done, failed, out of date) has its name (`aria-label`).
- **The Errors and the Warnings** (#9398) are one tab stop each: ↑ ↓, Home and End go from message to message, Enter opens
  its place as a click does, Tab goes on to that message's explanation, fixes and button, then out of the list
  (`web/js/message-list.js`). The Console, Errors and Warnings tabs: Tab to each, Enter or Space.
- **Every field has its name for a screen reader** (#9861): its label tied to it, or, in a table or a row of fields, an
  `aria-label` that says which ("Width of enter", "Sheet width"), in Portuguese too.
- **What it opens takes the keyboard** (`openFocused` of `web/js/doc-focus.js`, #5300), but for what ends minutes later
  (a flow's run), which leaves the focus where it is.
- **Drawn again, a pane keeps the focus** and the row or the message it was on.

## A read-only view

A view made from something else (the HDL generated from a drawing, a C source's HDL and state machine, a module's C
model, a Petri net's state machine, the RTL schematic) is the document's own editor in its read-only mode, not a
viewer of its own:

- **The notice** ("Read-only, generated from x", "Read-only, the state space of the Petri net x (N states)") is a
  `.gen-banner.read-only` at the **right end of the toolbar**, before its ⋮ menu, its link opening the source,
  ellipsized when the window is narrow (#2697, #2710). The editors take it as an option (`banner` of
  `mountAsmEditor` and `mountFsmEditor`, `setBanner` of the schematic editor). Out of sync, it is also
  `.out-of-sync` (red).
- **The tools that change it are hidden**, not disabled: add, delete, arrange, validate, the language and the
  encoding, the Problems panel (which goes to the console, #2718). Zoom, pan, select, Tables and Try it stay. Its properties are shown, their text
  fields read only, the others disabled.
- **Copy stays** (#5732, #5733, #5736): its selection copied by Edit ▸ Copy, the toolbar's Copy, Ctrl+C and its context
  menu, through the app's clipboard (`web/js/clipboard.js`), so that it pastes into another document; Cut, Paste and
  Delete are disabled.
- Nothing in it is validated or reported: it is right by construction, or its source's problems (in the console) say
  why not.

## The Design pane

- One row per module: its drawing's badge first (the base, which opens it), the views made from it next (`[FSM]` of a
  Petri net, `[ASM]` of a C source), its HDL last (`[VHDL-93]` or `[VHDL-2008]`, the project's VHDL standard, #6147;
  `[Verilog]`). A badge's right-click opens the module's commands, which also hold every view its badges open (in
  any tree a badge's right-click opens its row's menu, #11775). The views
  a row shows depend on its device (#6157, `core/source-types.js` deviceViews): an FPGA's drawing its gate-level
  schematic and its HDL, a design project's its schematic, a microcontroller's and a part that is no device's neither (a
  shield's circuit: `[Circuit]` alone, no Set as Top Module, View RTL Schematic, Verify nor Test Bench). A Library
  drawing's row under a device follows that device, not its file's place (#11279): `[FSM] [C]` under a microcontroller,
  `[FSM] [Schematic] [VHDL-93]` under an FPGA; its menu too.
- A module's row names no file (#7576, the maintainer's): its badges say what it is drawn as, its path is the row's tip
  (a device's top, an instance, a Library module, a chip of one on the bench, a processor's drawn module). A row a
  meta describes keeps it: a device's (its board or part), the Library's (`lib/`). A file's row and its tab have its
  kind's icon (VHD, V, UCF, C, C++, H, INO, ASM, LD, PY, HEX, MEM, DAT…), its tip its kind in Add Source's words (#6126).
- A row's **tags** are set apart from the modules' badges (#6155), in capitals (`web/js/design.js` treeItem,
  `web/css/theme.css` `.tree .row-tag`). Most are commands: bold, the theme's text colour their background, where badges
  are outlined. The project's row, each device's and the Library's have one `[Add]` (its tip Add Source…; #6417, #7593:
  Add Source at that place). A device's top module's row has `[I/O Pins]` (#8302: I/O Pin Planning for that device and
  module); a module that is not a top has none. Two are notes, not commands (#7429, #7516): `[Library]` on a Library
  module's row and `[Virtual]` on a virtual chip of the bench, outlined in the text colour, not bold, and nothing happens
  on a click (`.row-tag.row-note`), their tip saying what they mean.
- **No button bars in the side panel** (#5939): each command is in the menu of the row it acts on (Check Design in the
  project's row, Check Syntax in an FPGA's, #11304; the Start page's Project Commands: New Project…, Open Project… and Import Project…,
  no Export Project nor Close Project, #8874, #8936, the maintainer's decision of 2026-12-19 replacing #8840's Close
  Project last and #8918's return of both: the Start page is shown with no project open only, both are the main
  toolbar's and the File menu's). A device's row has one menu
  in the Design pane, the Simulation tab and the Implementation tab (#5878), each one's own items first.
- A bench (#6314, roadmap #6313: a circuit holding boards, a processor board's shield or a bench of several devices) is never
  Assembly (#6466, which is assembly language's). The tree shows what is built, not the folders it is kept in. Every
  project is its bench (#6834, #7642): the top row is the project's, named after it, its bench's `[Circuit]` badge opening
  the bench (no file named, #7593: `bench.circ.json` its tip) and its menu the project's; a project's modules with
  no device under it (no Design device), a lone FPGA's device row under it, a bench of several devices' boards
  under it. The Implementation and Simulation tabs' top row is the bench too (#7660, #11282), a device's row its
  name then its board or part as meta, the same in the three trees (a chip with no board: its part and package,
  `c (XC3S250E CP132)`, #11689; `web/js/design-bench.js` nodeMeta).
- **A tree's row is the same in every tree** (#11282, the maintainer's decision, 2026-12-27: this is always how it is shown):
  the Design pane's, the Simulation tab's and the Implementation tab's rows are drawn by one function
  (`web/js/tree-badges.js` `treeRow`) with one style.
  - **The order of its parts**: its arrow, its icon, its name, **the mark of its state right after the name** (done, done
    with warnings, out of date, running, failed: `rowState`), its badges, what is in brackets (with it a
    Library module's uses, ×N), its tags. The mark is there
    only when the row has a state (a test bench's, Simulate Device's and Simulate Bench's: their last run's, #11307,
    the mark's own tip saying more); no place is kept for it, and none comes before an icon or a name, in a tree or in a list
    (a guided lab's steps, a class's students and their last runs). Git's mark alone stays at the row's end.
  - **The indentation**: each level is one step to the right of its parent's, the same step whatever the row's kind, and a
    project's, a device's and a module's row have their arrow, icon and name at the same place in the three tabs, with one
    device, several or none. One row height, icon size, font, arrow, selected look and pointer.
  - **In a narrow panel** what is in brackets gives way first, then the name, cut with "…", its tip the whole name; the
    mark, the badges and the tags are never cut.
- A project with no device on its bench (its bench's devices asked, #7892: `core/project-devices.js`, not its profile;
  the last one taken off turns the flow off at once) shows its HDL as any project does (#7892, which retired #3891's rule): its drawings' HDL
  badges, Show VHDL / Verilog Beside, the HDL files in Files, Check Syntax by its name, a Language field in the wizards.
  The flow's steps and menu items stay, disabled with the reason (#8129: The steps of the development flow); only the
  device primitives and their Xilinx equivalents are left out of its palette, a Xilinx device's.

## Messages

- **Every message goes to the console, never into the document's window**: the information, warnings and errors of an
  editor, a viewer, the emulator or a process (a check, a validation, an engine's note, a log) are lines of the console
  (`web/js/messages.js`: `log(…)`, `WARNING: …`, `ERROR: …`), its Errors and Warnings tabs listing them, a click on
  one going to its place in the document. No problems panel, message box, log or warning line inside an editor or a
  viewer, and no `alert()` (#2718). An editor's refusal (a short of two named nets, a name that cannot be one) is an
  `ERROR` line, its Errors tab in front; an edit that did what it could but not all (a move that changed the
  connections) a `WARNING` line, its Warnings tab in front; a note (Rearrange's result) a line of its own; each names
  its document's file (the Schematic editor's: `web/js/sch-messages.js`, #8599: no box over its canvas; SSim's: the
  waves' recording limit and Previous / Next Transition's refusals `WARNING` lines, never in its status line alone, #8941). iMPACT's
  bitstream built for another part is a `WARNING: iMPACT: …` line when its page reads the bitstream, once for a bitstream,
  never a mark beside its file (#8954).
- **A copy the browser refuses says so** (#10853): a copy command (a link, a path, an HDL, a report) says a text is copied only
  once it is; refused, it is a `WARNING: Not copied: …` line, the text left at hand, selected in the element that shows it or in
  the line itself, a shared project's link or a key never in the line (`copyText` of `web/js/clipboard.js`). An editor's
  Copy and Cut, which Paste in Silinx has all the same, say it once a session.
- **The console follows its end**, and stays where it is when the user has scrolled up; it keeps its last 5000 lines. It is
  moved, and its oldest lines dropped, once a frame for all the lines that came, never at each line: a full console laid
  out at every line slows what writes to it (#11484).
- **A command done again replaces its own refusal** where it is of one object: Implement in… of a chip drops that chip's
  earlier errors from the Errors tab (their console lines stay), so a chip implemented leaves none; another chip's stay
  (`commandError`'s `run`, `dropRun` of `web/js/console.js`, #9277).
- **What is run again replaces its own messages** in the Errors and Warnings tabs, their console lines kept (#9332,
  #9342): a process, each Git command (a pull or a merge made again with its conflicts' choices too; another command's
  stay), a lab step's Check Step, and an exercise's tests, Run Visible Tests and Run All Tests replacing each other's (a
  run of their own: `run`, `dropRun` of `web/js/console.js`).
- **Each message shows when it was written** (#5035): a muted `14:03:27` before each line of the console and each entry
  of its Errors and Warnings tabs (the day too, `20/11 23:58:01`, for one of another day; a shared project's owner's
  lines their owner's time), drawn from its `data-time` by the CSS, never part of its text.
- **A check ends with its tab in front** (#2803): its Errors tab if it found errors, else its Warnings tab if it found
  warnings (`showProblems` of `web/js/console.js`), run again too; a drawing's check is a `Check` (`Validate` for the
  ASM chart) of its toolbar, the shared check icon, after its settings, hidden in a read-only view. Two checks of one
  file (the bench editor's own and Check Bench, #9260) each keep their entries in the tabs, neither emptying the other's;
  what both say is listed once.
- What the document shows of itself is not a message and stays in it: the read-only notice and "Not in sync with …"
  in the toolbar, its counts in its status line, a selected item's properties, a highlight on the item a message
  points to.
- **An implementation whose vendor's toolchain is not there names it** (#9339): after why it is not available, its last line is
  the warning `Scripts generated in <project>/build (AMD Vivado not run).`, or `(Intel Quartus Prime not run).`, never
  another toolchain's name.
- A dialog says what is wrong with its own fields beside them, as long as it is open; a wizard, there too, why a page could
  not be checked (the server not running, the browser's storage refused), and stays on it (#11465).
- **Enter in a dialog** (#9295) presses the button or the link that has the focus (Cancel, No, ✕ too); anywhere else but in a
  text of several lines or a list of choices, a text field included, it presses the primary button.
- **A document whose save is refused is not saved** (#9296): it stays marked, closing it asks, and what saves the documents
  first (a process, a commit, an export) stops. A bench changed on disk by another writer since the editor read it is
  written over only when the user says so: *Keep the Editor's* in File Changed on Disk, or Ctrl+S once the console has said
  the refusal; an autosave, a process's save or closing never does. Any other document's save so refused (#9328, #9329)
  asks at once, File Changed on Disk.
- A toast only says an action was done, carrying its Undo when it can be undone.

## Git's commands and marks

What the commands do is in [PROJECT.md](PROJECT.md#git-and-github); how they show:

- The same items, in the same words, in the File menu, under *Git* in the project's menu and in the Collaboration tab
  (`gitMenuItems` of `web/js/git.js`): a new command is added there, once.
- A row of the Design pane with a changed file has one mark, the strongest of its files': `C` in conflict, `N` new, `M` changed. A
  deleted file (`D`) has no row: it is in *Changes…*, which lists the conflicts first and follows the changes while it is open.
- A status that cannot be read is read again by itself, its failure said once, and only when it lasts; the commands are disabled until it is read.
- A failure is an `ERROR` line with git's own words, then a `Hint:` line saying what to do. What is wrong in a dialog's field is
  said beside it.
- A question whose answer loses something (Replace Project, Sign out of GitHub) has *Cancel* as its primary button.

## The class's page

A class followed (#9238, the maintainer's decision, 2026-12-23) is not a document: it is Silinx at `#class`, in a browser tab
of its own, with no project's menus, side panel nor documents. It keeps the rules of a viewer: its toolbar first, its status
line last, every message in the console under it, no hint line ([PROJECT.md](PROJECT.md#a-class-followed)).

## A board drawn

The boards (`web/js/emulator-<board>.js`, each its art and its parts' places, registered in `web/js/circuit-draw-board.js`;
the bench's SVG drawing, which Try it and I/O Pin Planning's Board view draw too, #8372, #8540) are **as faithful to the real board as they can be** (#5636):

- its PCB's colour (and its shade), its shape, its corners and its mounting holes, as on the board's photos;
- every part where it is on the board, as it is turned, in proportion (the LEDs, the switches, the buttons, the displays,
  the connectors on their edges, the chips, the jumpers), with the silkscreen's names;
- the parts' own look: a slide switch, a push button, an LED's colour, a seven-segment display as the board's;
- our own drawing, after the board's photos and its reference manual: never a photo or the maker's artwork, no maker's
  logo nor its name (#8956: the board's own name stays, ARTY A7, UNO, MachXO3LF Starter Kit; a chip's markings are the
  chip's);
- what the board lacks and an example needs (a display, LEDs, switches) on the connectors the board's data puts them
  on, drawn beside the board (a Pmod's module, a breadboard on its header), not on it.
- the design's signals always shown (#8070), wherever the board is drawn (I/O Pin Planning, the bench in design and
  in Try it): under each part, the port its constraints put on its pin, in
  yellow (`led<1>`), a dimmed dash where none is; a chip's at its pins; beside the silkscreen, never over it.
  Its connectors' pins too (#8074, its Pmods' and headers'): at each pin a port is on, that port, outlined, by the pin
  toward the board's nearest edge (a second row's toward the board, else along its row), over the connector, never over
  the silkscreen, the board's parts nor another label; cut where room lacks, a pin with no room its port in its tip.
- its own chip under the Circuit editor's Show inside (#8225, the maintainer's rule, 2026-12-13; every FPGA board, a family at a time): the
  real chip in its real package over the drawing's, its pins drawn, turned (and mirrored) exactly as the drawing turns
  its chip (#8553: the STEP MXO2's, the Arty A7's and the iCEBreaker's 45 degrees, the UPduino's a quarter turn back),
  its balls where the turned chip has them, its wires out of the box the turned chip covers; a connection point on each of the board's I/O (its
  LEDs, switches, buttons, display's segments and anodes, clocks, connectors' pins), filled where a port is, hollow where
  none is; a wire from each pin a port is on to its point, by the constraints, horizontal and vertical; read only (only I/O
  Pin Planning changes them, which a double click on the chip opens); Show inside off, the board as before but its I/O's
  pins (#8931, the maintainer's rule, 2026-12-18): each of the board's I/O a pin always drawn, exactly on its part's own
  pin (#9079, the maintainer's rule, 2026-12-19: its place, Show inside's gold point; no second pin, no lead), smaller
  where its part's pins are closer than a pin (an RGB LED's three legs), so that any wire (an oscilloscope's, an LED's)
  ends on the part's pin itself. A
  microcontroller board's (#8225, the maintainer's go-ahead, 2026-12-13; the Arduinos, the ESP32s, the Picos, the STM32s, the MSP430s and the
  Explorer 16/32 first, a family at a time): its
  microcontroller in its real package over the drawing's, and the board's fixed wiring, a wire from each pin to each of its
  header pins and parts (its LED, its reset button, its crystal, its USB serial chip, its supply: red), out of the chip by
  the pin's side, never across it; drawn whatever the program does; a double click on the chip opens the program.

Every board has its drawing (`test/registries-agree.test.js`); a new board's drawing comes with a UI test of its size, its parts
and their places (`test/ui/emu-boards.test.js`).

## Everywhere

- **What is hidden is not drawn** (#11648): an element set `hidden` is never drawn, whatever display its class gives it (one
  rule of `web/css/app.css` for the whole interface); a row with nothing to say (Try it's Clocks with no clock source) is hidden, its heading too.
- **Every interface** (the Silinx one: the ISE style one was retired, #6331), **light and dark themes**, **narrow screens** (a tablet in portrait)
  and **touch** (a long press is the right click).
- **A skin** (View ▸ Skin, #6347: `web/css/skins.css`, `core/skins.js`) changes the frame only: the accent of the top
  bar, the side panel and the documents' tabs, the bar's colour, the logo, and drawings in its three places (the bar's
  empty space, the strip under it, the logo's badge and cap). It never touches a document, the console, a menu or a
  dialog, so a new part of the window reads the plain tokens (`--m-accent`…) and needs nothing for skins. The UI tests
  run with no skin (the harness stores "No Skin").
- **A phone** (under 600 px, `PHONE_QUERY` of `web/js/narrow.js`, #5121): one pane at a time, the whole screen: the side
  panel, the document or the console, switched by the bar of panes at the bottom (`web/js/phone.js`). A new part of
  the main window is placed in one of the three panes, never beside them. The main toolbar keeps Open Project, Undo,
  Redo and Find in Project, the others in its More tools (⋯) menu (`web/js/phone-toolbar.js`); a menu is the whole
  width, a dialog the whole screen. An editor opened there is read only, with "Read-only on a phone" at the right end of
  its toolbar (`phoneOnly` / `phoneNotice` of `web/js/phone-readonly.js`): a new editor takes it as it takes a followed
  project's read-only mode. The Simulation tab is in the Panels pane, as every page of the side panel; its waves are in the
  Document pane (#8545). Try it's board is fitted to the width there, and each FPGA board's switches and buttons are repeated,
  large for a finger, in its box of the Try it panel (#8520, `web/js/circuit-try-touch.js`): a tap there sets the input a
  tap on the drawing sets, and both show the same state. The Try it panel takes at least 55% of the drawing's height
  there, its bar wrapping. A desktop's or a tablet's Try it has no such strip.
- **A drawing's view gestures are the Schematic editor's** (`web/js/view-gestures.js`, #4291): the wheel's and the
  pinch's smooth zoom about the pointer (Safari's pinch too: its gesture events, #4296), a trackpad's scroll pans, two fingers on a touch screen, the middle button and
  Space drag the view; none of them starts a tool. A new editor or viewer of a drawing wires them and joins
  `test/ui/view-gestures.test.js`.
- **A drawing's names read clear of its lines** (#9171): a name is placed where the lines that meet its item leave it clear,
  and drawn with a halo of the canvas's colour where a line still passes; a Petri net transition's name (and its guard)
  on its right as before, else its left, above or below its bar, the first that the fewest of its arcs cross
  (`core/petri-geometry.js` transitionLabelSide).
- **A wave window's guide lines are under everything** (#11736, SSim's, and its print's): the time grid and the cycles' dashed
  lines of Edit Stimuli are drawn before the rows, so under the selected row's shading, the waves, the buses' outlines and
  their values, and no line is seen through a bus's value; the expected values and the wrong ones' marks are over the waves.
  Cycles less than 4 pixels apart have no lines, which would fill the row.
- **A tree with folder rows** (the side panel's Files page, #8383): an item under a folder row shows its own name
  (`debounce.v`), never its path (`nexys2/src/debounce.v`), the indent saying where it is; its full path is its row's
  tooltip (`title`) and its data (`data-file`), which its actions, selection and tests use. An item at the root shows its name.
- **A command with nothing to do in an edition is not in it** (#8556): the browser edition has no Toolchain Settings (not in
  the Settings menu, the Tools menu, the toolbar nor the command palette), the Silinx toolchain its only toolchain and no
  programmer tool to choose; its About says what it has instead (a Toolchain row: the families the Silinx toolchain
  implements, and that AMD Vivado and Intel Quartus Prime run in the Silinx application), and the Design Summary's tip
  points at no gear. The local application keeps Toolchain Settings, where ISE, Vivado and Quartus are set up.
- **Device, not node** (#10567, #10939): a label or a message says *device* for a board or a chip of the bench, or its kind (an
  FPGA, a microcontroller, a terminal, a circuit), never *node*, the word of the code, of the files' formats and of the MCP's
  argument `node`. An analog circuit's nodes are nodes.
- **Portuguese**: every label has its translation (`web/js/i18n.js` and its modules, anchored patterns), one translation per label: two dictionaries never translate one English label two ways (the earlier one's would win everywhere); a label whose meaning differs by place (an agreement in gender: 'none' is nenhum) gets a distinct English label there (Try it's No inputs / No outputs, #8280). An HDL port is a **porto** (os portos), a logic gate a **porta**; one exception, the serial port, is **a porta série** (#8291). `test/web-i18n.test.js` checks the labels written as literals (an element's `text:` and its `aria-label` among them, but those marked `data-no-i18n`), and `test/web-i18n-templates.test.js` every message or label built as a template literal (`${…}`), its holes given sample values; a template with no translation is on its reviewed list with its reason (a board's silkscreen, a tool's own diagnostic, the same in Portuguese) (#8959). A reason the server gives that the console shows inside a translated line is translated too. The console draws the interface's own lines in its language, a process's header and result among them (`Started : "Check Syntax".` is `Iniciado : "Verificar Sintaxe".`, `Process "Check Syntax" completed successfully` is `Processo "Verificar Sintaxe" concluído com sucesso`, whichever process and tool wrote them, #9178), and what Build All, Program, Connected Boards and a bench's Implement say themselves (`uno: programmed.` is `uno: programado.`, #9265, #10298), and the Collaboration tab's (what a commit, a push, a pull, a branch, a clone, a pull request, GitHub's checks or a merge did, `Pushed main to ana/lab.` is `Enviado (push) main para ana/lab.`, #10710; a git error stays in English whole, with its hint, #10714); a tool's own lines between them (`Parsing VHDL file …`, a compiler's diagnostics, a simulator's output) stay as the tool wrote them.
- **Portuguese, the texts made from pieces** (a template, a joined string, a choice of two): translated too, by an anchored pattern, no English word left in the result. `test/web-i18n-made.test.js` reads them in every `web/js` file;
  a template whose holes take only some values has a real example in `test/i18n-made-examples.js`. A `<pre>` is not translated (a program, a report), but a wizard's summary, marked `data-i18n-lines`: line by line (#9399), and the C synthesis report's line on local arrays of vectors, there and in the console (#2454).
- **Portuguese, why a tool cannot be used** (#9542): the reason given when a tool is missing or not set up (Toolchain
  Settings, a process's line, its entry of the Errors tab, a build that fails) is Silinx's own text, translated wherever it is
  shown (`web/js/i18n-tools.js`), with what needs the tool and how to set it up; what the tool itself says stays as it wrote it. The
  server and the MCP give it in English. `test/tool-reasons.test.js` reads these messages from the code: a new one with no
  Portuguese fails.
- **Portuguese, a drawing's check** (#11553): every error and warning of Check Schematic, of an ASM chart's Validate, of a state
  diagram's, a Petri net's and a circuit's Check and of a truth table's names is drawn in Portuguese, in the console and in
  its Errors and Warnings tabs, what is wrong with a condition's operands and widths included, and again when the language
  changes; a schematic's message itself stays English. `test/check-messages-pt.test.js` and `test/web-i18n.test.js` (the
  Petri nets' and the circuits') read these messages from the code: a new one with no Portuguese fails.
- **Portuguese, the errors and checks of the HDL** (#9788, #9995): an error or a warning of Silinx's own VHDL and Verilog
  parsers (a syntax error), elaboration, design checks (a latch inferred, an incomplete sensitivity list…; Check Syntax, the
  editor as one types, a simulation's start) or simulator is drawn in Portuguese in the console, the Errors / Warnings tabs, the editor's tooltip and SSim's console, its **English original in the
  message's help** (*Em inglês*, after *Explicação* and *Como corrigir*, or alone when the message has neither), in
  the Errors / Warnings tabs and in the tooltip. Its names, numbers and language keywords stay as they are, and so do
  a design's own messages (an assertion's, `$error`'s) and a tool's lines (XST's, Yosys's, Vivado's, a compiler's). A line of
  the interface that says such an error (the Test Bench Wizard's, an exercise's) has it in Portuguese too. The message itself stays English: the MCP, a shared project's followers, the help and the
  quick fixes read it. The translations (`web/js/i18n-hdl.js`, with `i18n-hdl-sv.js`, `i18n-hdl-syntax.js` and
  `i18n-hdl-checks.js`) are a dictionary of their own, loaded only when the interface is in Portuguese;
  `test/i18n-hdl.test.js`, `test/i18n-hdl-syntax.test.js` and `test/i18n-hdl-checks.test.js` read the messages from the
  code: a new one with no Portuguese fails.
- **Portuguese, a PIC24's assembly** (#10421): the errors and warnings of silinx-pic24's assembler are drawn the same way, in the
  editor as one types, Check Syntax, Build, a refused Try it and the Errors / Warnings tabs; the source statement an error starts
  with, its mnemonics and its names stay as written, and the message itself stays English. The translations are
  `web/js/i18n-pic24-asm.js`; `test/i18n-pic24-asm.test.js` reads the messages from the code: a new one with no Portuguese fails.
- **Tests**: a UI test in every interface (the Silinx one) for anything visible. `test/ui/editor-toolbars.test.js` (the status line too),
  `test/ui/text-editor-bar.test.js` and `test/ui/readonly-notice.test.js` check the rules above on every editor; a
  new editor or view joins them.
