# Designing

[User's guide](README.md)

A Silinx project is made of modules, and each module is written or drawn the way that suits it best. A drawing is
the module's source: Silinx generates its VHDL or Verilog from it, always up to date.

**Add Source**: the **[Add]** button on a row of the Design pane, the bench's (the project's row), a device's or the
Library's, or *Add Source…* in that row's menu (or *Project ▸ Add Source…*). It is one panel, its steps listed on the left as
a wizard's (*New or Imported Source*, the same on both its tabs, then a module's or a test bench's own page; the wizard it opens lists that step first,
then its own): its *New Source* tab lists the kinds of source the place takes; pick one, type its **File name**, and **Finish**. The source goes where its
[Add] was clicked (else in the selected row's place), in that place's language (its device's, else the project's
Preferred Language). A **Module (HDL)** and a **Test Bench** go on to a page of their own (**Next >**: a module's ports,
the test bench's unit under test), and **Wizard >** opens the kind's wizard (a module's ports, a state machine's
states…). Its *Import Files* tab copies files in, only those the place takes: an FPGA's HDL, drawings, wizards
and C / C++ for Silinx HLS; an Arduino's sketch, C, C++ and assembly; a Pico's or an ESP32's Python; a PIC24's .hex. A
constraints file is not a new source: I/O Pin Planning makes it. Each device keeps one per top module
(`basys2/constraints/counter.ucf`), and Set as Top Module switches to the new top's; renaming a module renames its file
with it. In the Design pane, the top
module's row has an **[I/O Pins]** tag: click it to open I/O Pin Planning for that device and module (its Table, Board
and Text views; the Board view is the board as the bench draws it, the ports dragged from its Ports panel onto its LEDs,
switches, buttons and digits). The first time a module is the top, its pins start from the board's, matched by its ports' names
(clk, led, sw, btn…); saving writes the file. Each pin gets the board's I/O standard. A UCF whose pins have none stays so,
and a pin added to it gets none either: a bank of the FPGA cannot mix 2.5 V, the tools' default, and 3.3 V. *Clear All*, then
*Auto-assign from Board*, gives such a file the board's. A pin the board does not describe gets
no standard: beside 3.3 V pins, write its own (`NET "x" IOSTANDARD = LVCMOS33;`), or Implement Design refuses the bank and
says so. The Files view lists the constraints files. I/O Pin Planning always opens
on the Design page, also from the Implementation tab's processes and when Try it asks for the pins.

## VHDL and Verilog

![The HDL editor: the stopwatch-fpga example](../../images/hdl.webp)

- Both languages, mixed in one project; and [SystemVerilog](systemverilog.md), a project's or a source's language too.
- A VHDL entity may have several architectures (behavioural and structural): an instance takes the one it names,
  `entity work.adder(structural)`, or the last one when it names none.
- Live errors and warnings, with an **explanation and how to fix it** for the common ones, and quick fixes.
- Auto-complete, language templates, go to definition, rename a signal everywhere it is used.
- Design checks as you type: a latch inferred, an incomplete sensitivity list, a signal never used…

## Schematics

![The schematic editor: the gates-fpga example](../../images/schematic.webp)

Gates, multiplexers, adders, counters, flip-flops and your own modules as symbols, wired as in ISE's Schematic Editor.
*Try it* in the editor runs it live: click an input, see the wires change. Every symbol has its datasheet
(*Symbol Info*). The adders, subtractors, comparators, counters, multiplexers, decoders, demultiplexers and encoders can be pushed into (*Push
into*, or a double-click in a simulation): how they are built, level by level down to the gates (ADD8 of two ADD4,
ADD4 of four FA1; M8_1 of two M4_1 and an M2_1), each level simulated, with the symbol's values when it is pushed into
from a simulation.

## State machines and ASM charts

![An ASM chart: the blinky-fpga example's speed control](../../images/asm.webp)

- **State diagrams (FSM)**: states and transitions, Moore or Mealy, drawn or made by the FSM Wizard.
- **ASM charts**: state, decision and conditional output boxes, as the textbooks draw them.
  - A combinational output takes its default unless a box assigns it. A registered output (*Reg*) holds its value, is reset to
    its default and can be read in conditions, e.g. `cnt = cnt + 1`.
  - A register is internal: it is assigned as a registered output (its next value, at the clock edge) and read anywhere.
    A generic (a parameter in Verilog) is an integer, for expressions (`cnt == N - 1`) and the registers' widths (`clog2(N)`).
  - An *every-cycle block* is evaluated on every clock cycle, in parallel with the states: its exit goes to decision and
    conditional output boxes. The last exits stay unconnected, the end of the block; its paths may join again, but not loop
    nor reach a state. An assignment of the current state to the same target takes priority.
- A state diagram becomes an ASM chart and back; *Try it* runs either, step by step.
- **Several items** in a state diagram, an ASM chart or a Petri net, as in the Schematic and Circuit editors: a box dragged
  on the empty canvas selects every item within it, Shift (or Ctrl / Cmd) + click adds or removes one; the selection
  moves, is deleted, copied and pasted together, each with one Undo. Space, the middle button, two fingers or the
  trackpad pan the view.

## Boolean algebra and Karnaugh maps

![Boolean algebra: the traffic-fpga example's lamps](../../images/algebra.webp)

A truth table, or expressions, become a circuit: the Karnaugh map, Quine-McCluskey with its steps, the canonical
forms, and the circuit each gives (its gates and delay). An expression can even be written by hand, with a pen.
**Try it**, in its toolbar, sets the inputs by hand and shows the outputs, the row they come from marked in the table.

## Circuits, Petri nets and C

- **Digital circuits on a breadboard**: real 74xx and 4000 chips, see [Circuits on a breadboard](circuits.md).
- **Petri nets**: places, transitions and tokens, simulated, and their hardware generated. In *Try it*, click an enabled
  transition (green: its guard is true) to fire it; Clock step fires every enabled one, as the hardware does.
- **C and C++**: a function made into a VHDL or Verilog module, as AMD's Vitis HLS does: see
  [Silinx HLS](hls.md).

## The Design pane

The Design pane shows the project as its bench holds it:

- **the project's row**, on top, is its **bench** (`bench.circ.json`: hover the row to see its file). A double-click
  opens it in the Circuit editor; its menu has a bench of several devices' processes (**Implement Bench**, **Check
  Bench**, **Try it**: on this row alone), Add Source…, the project's properties, versions, git and Rename
  Project…;
- **a row per device** under it (its name, its language, its board, or a bare chip's part and package; a device inside a
  circuit the bench holds says where it is, `U1_uno (Arduino Uno, in U1)`): a double-click opens the bench with that device
  selected, in the middle of the view, its Properties shown. Its menu: **Open** (the bench; not on a processor board alone), **Try it**, an FPGA's **Try it Properties…** (the model it runs on), **Add
  Source…**, **Properties…**, **Change…** (another board, see [A bench of several devices](bench-devices.md)), **Delete**, then
  an FPGA's **Check Syntax** (its top module and everything under it) and **View RTL Schematic**, a processor board's reports and
  **Add Bench**. An FPGA alone has **Design Properties…** too: its toolchain is the project's.
  Under it come its modules: its top's tree, then the modules no top instantiates, greyed;
- **the Library** (`lib/`), last, when the project has one: the modules the devices share.

One row per module: its drawing is the base and its HDL is generated from it; the badges say what it is drawn as and its
language. A module's row names no file: hover it to see its file. A project with no device (no FPGA, no board) shows
its drawings and their HDL as any project does; it has no flow, for a course that does not reach the board. Selecting a module's row marks its instances in
the tree; opening one used several times says in the console how many instances the change affects.

A module's menu (right-click its row):

- **Set as Top Module** makes it its device's top; on the top itself, **Unset as Top Module** leaves that device with
  none, the other devices keeping theirs.
- **Move to ▸** another device or the bench moves its files into that place's folder: its HDL file, its drawing, its
  symbol and its `tb_` test benches, open tabs following them. **Move to Library** moves it into `lib/`, its device
  listing it; a module that instantiates others of its place asks whether they go too (**Move All to Library**) or
  only it (**Only This Module**). Dragging its row onto a device's or the Library's row does the same; onto the bench's row, it places a
  virtual chip of it on the bench instead, its files where they are. When its place still
  uses it (another of its files instantiates it, or it is the top), Silinx asks first, naming the users: leave a copy
  there (`<module>_<place>`), or move it to the Library so that both use it (its sub-modules asked about as Move to
  Library's, the other device listing those that go too). One Undo puts it all back.
  A microcontroller's drawing (a state diagram, an ASM chart, a Petri net, a truth table) moves the same way, by its
  menu or dragged: its C, C++ or MicroPython is removed and the drawing's own code is made where it goes (an FPGA's, the
  bench's or the Library's HDL, another microcontroller's code).
- **Remove** takes it out of the project, asking whether to keep its files or delete them (below).
- **Rename…**, **Duplicate…**, **Versions…**, **Source Properties…**, and its checks and conversions.

A drawing's HDL is made from the drawing and is not edited by hand. **Eject**, in its HDL file's menu, makes a copy of
it a source of its own, `<module>_copy` (`_copy2`… when taken), beside it: a variant you edit, no longer tied to the
drawing, while the drawing and its own HDL stay as they were.

The project's **Library**, `lib/` at its root (its test benches in `lib/sim/`), holds the modules its devices and its bench
share: one file, changed for all. Its row's **[Add]** makes a Library module, and each of its modules says how many
times it is used: `debounce ×4`. Hovering the count says where (`db1 in pong, db2 in pong…`); a Library module no top
instantiates shows `×0`. A Library module's rows, and its uses under the devices, are tagged **Library**. The bench's
own rows follow the devices': each virtual chip on the bench, `U1 : helper`, tagged **Virtual**, then the bench's own
modules (its `src/`) no chip uses; they show no device's language, as the bench builds none. Drag a
module's row onto the project's (the bench's) row to place a chip of it on the bench (a double-click on that chip in the
Circuit editor opens its module, its drawing or else its HDL file, its row selected in the Design pane), or a Library module's onto a
device's row to add it to that device's modules. An FPGA builds a listed module's HDL as it is, a Library drawing's
in its own language and VHDL standard (a VHDL-93 Basys2 in VHDL-93, a VHDL-2008 board in VHDL-2008, a Verilog one in
Verilog, the console saying so; the file in `lib/` stays as it is); a microcontroller lists drawn modules, each drawing's code made for that device's pins in its build, beside its own
sources, nothing written beside the drawing, its row there showing the drawing and the device's language, `[FSM] [C]` (an Arduino's, a PIC24's and a dsPIC33's in C, an ESP32's and a Pico's in MicroPython; an
STM32's, a micro:bit's and CircuitPython's are not made yet, said by the build). A device's or the bench's module cannot
take a Library module's name. **Make Local Copy**, on a Library module's row under a device, gives that device a copy
of its own, `<module>_<device>` in its folder, its instances there renamed and its listing dropped, and, when it was
the device's top, the copy its top; the other devices keep the Library's. Each is one command:
one Undo takes it back. A project of before whose devices listed modules from elsewhere has them moved into `lib/` as it
opens. The MCP's `project_info` reports the same modules and uses, and `move_module`, `move_to_library` and
`make_local_copy` move them.

The task bar at the top has **Design**, **Simulate**, **Implement** and **Collaborate**. There is one side panel: each
button shows it on its **Design**, **Simulation**, **Implementation** or **Collaboration** tab.
With no project open the four are off and the empty document area shows **Start**: open or create a project.
The side panel has the tabs **Start**, **Design**, **Simulation**, **Implementation**, **Files** and **Collaboration**. The
**Simulation** tab lists the test benches under whose they are, each device's, the bench's own, the Library's (a click
simulates one, a double-click on a bench of several devices), and, while a simulation is open, its instances and objects; the waveforms open in the document area beside the sources. The **Implementation** tab holds
the project's implementation processes (Synthesize, Implement Design, Generate Programming File, their reports, the
pins, the timing, Configure Target Device…), each with its state, and nothing else: the dot on the **Implement** button
of the task bar says how the last run went; the constraints file and the memory images are in the Files view, and Try it is in the device's menu and
on the toolbar. Its
documents open beside the design. Opening a project opens no Design Summary, nor does bringing the Implementation tab forward
(its tab or the Implement button) or an implementation that ends (Generate Post-Place & Route Static Timing's too): double-click **Design Summary/Reports** in the
Processes to open it; once open, it follows each run. The Implementation tab
starts with the same hierarchy as the Design pane, its rows drawn as its rows: the bench (the project's name and its
[Circuit] badge, which opens the bench; a bench of several devices' runs and menu on it), its devices named as in the Design
pane (`Basys2 (xc3s250e-4-cp132)`, `uno (Arduino Uno)`), then its top module with its processes under it. The Simulation
tab has the same rows down to the devices, then the test benches, one under the other: each names the module it tests after
its own name (`tb_counter : counter`), its unit under test always under it (`uut : counter`) and the instances under that;
on a bench of several devices each FPGA device's test benches are under that device's row. Sources are
added in the Design pane; the Simulation tab's one [Add], on the project's row, makes a test bench.

The tab follows the document you bring to the front: a test bench's source or a simulation brings the **Simulation** tab
forward, a drawing or a design source (VHDL, Verilog, C) the **Design** tab, the Design Summary or iMPACT the
**Implementation** tab; the other documents (I/O Pin Planning, a report…) leave the tab as it is. On the Start, Files or Collaboration tab it stays where you are (a simulation still brings the
Simulation tab forward).

The main toolbar's first buttons are the project's: **New Project**, **Open Project**, **Import Project**, **Export
Project** and **Close Project** (the last two need an open project), as the File menu's items; sharing is File ▸ **Share
Project…**. The Start page, shown only while no project is open, has New Project…, Open Project… and Import Project….

A module's **Remove** asks whether to keep its files in the project folder (**Remove from Project**: the Files view adds them
back) or to delete them too (**Remove and Delete Files**: into the workspace's `.trash`); one Undo takes either back. On a
Library module's row where it is used, Remove takes it out of that place only, asking nothing: under a device, the device no
longer lists it (or, its top, the device has none); on the bench, its chip is deleted. On the Library's own row, Remove takes it
out of the project and out of every place that uses it, naming each use first (`bool is used 3 times: as xc3s250e's top, as
F2's top, as U2 on the bench.`) and asking first whether to **Remove** it (an instance of it in another module stays
there, shown missing) or to **Make Local Copies**: each place that uses it gets a copy of its own, as Make Local Copy
does, before it leaves. The MCP's `remove_from_project` and `delete_file` do the same (`place`, `files`, `in_use`).

## The steps: Try it, Simulate, Implement

Every device, an FPGA board, a processor board or a bench of several devices, goes through the same steps, and each answers
one question:

- **Try it**: does this piece do what I think, and what does it look like on the real board? A drawing's component
  tried at once, its inputs set by hand, on the drawing or in Try it's panel below it (a bit's button toggles it, a bus's
  field takes a value in hex `0x1F`, binary `0b101` or decimal, ↑ / ↓ add or subtract 1); a device tried on its board, from its row's menu, the board drawn, running,
  its buttons and switches clicked; the whole bench, every board on it, from the bench. Try it is the only way to run a
  design on its board: there is no Emulate. Its board opens in the Design task, beside the design.
- **Simulate**: how does it behave over time, under a stimulus I wrote? An FPGA's test bench and its waves.
- **Implement**, on the Design side panel's **Implementation** tab: put it on the hardware. An FPGA's Synthesize, Implement Design and Generate Programming File, then the
  board programmed, with their reports. A processor's (an Arduino's, the Explorer 16/32's PIC24, a Pico's, an ESP32's)
  **Build**, its program compiled or assembled to its `.hex` (a MicroPython or CircuitPython program is not compiled:
  Build checks it with MicroPython's own compiler), then **Program**, written on the board. Its **View Memory Report**,
  under Build, says what the program takes of the device: the flash (an Arduino's bytes, a PIC24's program words) and
  the RAM its build knows (a sketch's global variables), or, for a Python program, its files against the board's file
  system; a program too big for its device is warned. The build's console says the same lines.

Next: [Simulating](simulating.md). Every editor in detail: [the features](features.md).
