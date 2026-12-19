In short:

- A Library drawing used by devices of different languages is built by each in its own: a VHDL-93 Basys2 in VHDL-93, a
  VHDL-2008 board in VHDL-2008, a Verilog board in Verilog.

In detail:

- **A Library drawing in each device's language (#7837):** a Library drawing's HDL file (`lib/`) is written once, in one
  language; a device that lists the drawing and whose language or VHDL standard is another now has its HDL made in its
  own for its build (`core/library-hdl.js`, Implement on the local server and in the browser edition alike): VHDL-93 and
  VHDL-2008 at the file's path, Verilog's `.v` in place of the `.vhd`, in memory, `lib/` never written. The console names
  the device, the drawing and the language (`receiver: det1011 (lib/det1011.fsm.json) made in VHDL-2008, its language:
  lib/det1011.vhd`); a drawing with a language of its own (Source Properties) is kept in it; one with errors is built from
  its file as it is, with a warning. Tests: library-hdl (the three languages compiled, elaborated and simulated, the same
  detections; the uart-two-fpga example with a Library state diagram on a VHDL-93 and a VHDL-2008 then Verilog board, no
  warning), api-local-node (the browser edition's build the same).
