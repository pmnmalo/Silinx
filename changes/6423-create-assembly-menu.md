In short:

- Every process of a row of the Design pane can be run in the Silinx interface: a processor board's Add Bench (#6466), a
  Zynq's Compile PS Program and Run PS Program, an FPGA node's Check Syntax and View RTL Schematic, a System's Implement
  System, and the Design Summary of a project without an FPGA are in the row's menu (a right-click on it).

In detail:

- **A row's processes in no task's tree in its menu (#6423):** the Processes pane, where a row's processes were run, is
  not shown in the Silinx interface (#6331); the processes a task's tree (Simulate, Emulate, Implement) does not show
  could not be run: a processor board's Create Assembly (#6322) on a new Board project, a Zynq's Compile PS Program and
  Run PS Program, a System FPGA node's Check Syntax and View RTL Schematic, the System's Implement System, a processor
  board's project's Design Summary. The rows' menus offer them first (web/js/processes.js `rowMenuProcesses`, the
  Processes pane's own descriptors, run as there; web/js/design-system.js: a node's, the PS's and the System's rows).
  UI tests: row-processes (every row of the examples and of a new Board project: each process in a task's tree, its
  row's menu or its double-click), processor-shield (an Arduino's new Board project's Create Assembly from its row's
  menu, Portuguese; a regression test).
