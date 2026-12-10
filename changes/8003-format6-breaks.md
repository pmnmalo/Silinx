In short:

- **Format 6's breaks mended:** a project holding only Library modules, or files already in a device's folder, takes
  devices on its bench with nothing to move; the Design pane opens a project with no device in its description.

In detail:

- **What format 6 broke on main (Fixes #8003, #7925):** placing devices on a bench that held none was refused, as a
  circuit's drawings to move to an FPGA, when the project held only the Library's modules (lib/) or files already in a
  device's folder (basys2/src/…, a device taken off or a System of before's): those stay where they are, nothing to
  move (core/bench-shape.js); the Design pane threw opening a project whose description names no device (format 6: none
  written, its bench holding none), its device row nameless then (web/js/design.js). The tests written for profiles
  mended: a multi-device project of before made by writing its silinx.json in format 5 (test/ui/old-system.js, its
  System migrated onto its bench when it opens, as a real one's), not by a profile the API's PUT no longer keeps
  (ui/system-emu, system-emu-circuit, system-emu-explorer, system-esp32, system-pico, system-pic24, system-gpio,
  system-mqtt, system-serial, system-sim, system-cpu-code, system-doc-file, system-node-folders, system-release,
  system-cables-sim, circuit-lm75, circuit-oled, circuit-servo, design-system-nodes, zynq-ps, zynq-ps-compile); a bench
  with no device yet waited for as a bench (its Cable tool once its devices are placed); ui/bench-fpga-browser's lone
  Basys2 given a Terminal on its bench, not a profile; mcp-project-start's empty multi start read as holding no device. mcp-short-name-paths reads blinky's state diagram in its
  device's folder, basys2/src/, where it is since #7925's A2b.
  Tests: bench-shape (lib/ alone; files in a device's folder; the root's src/ still moved), ui/module-uses-tops.
