# SystemVerilog

[User's guide](README.md)

SystemVerilog (IEEE 1800) is the fourth HDL of Silinx, beside VHDL-93, VHDL-2008 and Verilog. You can write a module
in it, make a project in it, and have your drawings generate it.

## Choosing it

- **For a project:** *Preferred Language* ▸ *SystemVerilog*, in New Project or Design Properties. The project's new
  sources are then `.sv` files: New Source's modules and test benches, and every wizard's module.
- **For one source:** its Source Properties (or its Properties) has five choices: *Project Preferred Language*,
  *VHDL-93*, *VHDL-2008*, *Verilog* and *SystemVerilog*. Choosing Verilog in a SystemVerilog project gives a `.v` file.
- **For a device:** Settings ▸ Device Languages, or the device's Properties on the bench.

A SystemVerilog source shows the badge **[SystemVerilog]** in the Design pane.

A file's extension says its language: a `.sv` file is read as SystemVerilog, a `.v` file as Verilog. If a `.v` file
uses SystemVerilog (`logic`, `always_ff`, `enum`, `typedef`, `'0`, `++`…), *Check Syntax* warns once for each construct
and asks you to rename the file to `.sv`.

## Drawings in SystemVerilog

Every kind of drawing generates SystemVerilog: schematics, state diagrams, ASM charts, Boolean algebra, Petri nets,
circuits and register maps. A drawing in a SystemVerilog project, or with SystemVerilog chosen as its own language,
writes its HDL to a `.sv` file from the moment it is created. Changing its language writes the HDL again as a `.v`,
`.sv` or `.vhd` file, and the old file is removed.

The generated SystemVerilog is the drawing's Verilog, written in SystemVerilog's style:

- `reg` becomes `logic`, and so does a `wire` with one driver;
- a clocked process becomes `always_ff`;
- a combinational process that sets every output on every path becomes `always_comb`;
- anything else stays an `always`, for example a latch or a circuit's timing model.

The design is the same either way. Silinx's tests check each example's drawings for this: in simulation, and with a
formal equivalence proof against the Verilog.

*Convert* (a module to a drawing, a drawing to another kind) and *Eject* (a drawing's HDL made a source of its own) keep
SystemVerilog: in a SystemVerilog project the new drawing generates SystemVerilog, and Eject gives a `.sv` file.

## The examples in SystemVerilog

There are no separate SystemVerilog examples: every FPGA example opens in SystemVerilog. Choose *SystemVerilog* as the
Preferred Language in New Project, then pick the example. Its drawings generate their HDL in SystemVerilog. The HDL
written by hand stays as the example has it, and the console says which files those are.

The tests build each example in SystemVerilog with the Silinx toolchain on every board it supports. Its bitstream is
byte for byte the one the same example gives in Verilog.

## Simulating and building

- **Simulation:** Silinx's simulator runs SystemVerilog sources, mixed with VHDL and Verilog in one project.
- **The Silinx toolchain** (Yosys, nextpnr) and **AMD Vivado** synthesize SystemVerilog.
- **Xilinx ISE** does not read SystemVerilog (neither XST nor ISim). It refuses a project with a `.sv` file and says
  which files those are. Use the Silinx toolchain for the Spartan-3E and Spartan-6 boards.

## Interfaces and modports

Interfaces and modports are simulated and synthesized. An interface instance `bus` is its signals, which the waveforms
show as `bus.data`, `bus.valid` and so on. A module's port `bus_if.master b` takes the modport's signals. Connect it by
name, `.b(bus)` or `.b(bus.slave)`.

## Not supported

SystemVerilog's verification features are not supported: classes, randomization, covergroups, program blocks,
mailboxes, semaphores and DPI. Check Syntax reports each one at its line. Write a test bench as a module with `initial`
blocks, tasks and `$display`.

See also: [Designing](designing.md), [Boards and toolchains](boards.md).
