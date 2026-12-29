In short:

- **On a bench of several devices, each FPGA has the same processes in the Implementation tab as when it is alone**: its top
  module's row in bold and, under it, View RTL Schematic, View Technology Schematic, Check Syntax, View C Model, the timing and
  power reports and View Implemented Design (FPGA), each of that device, with its own state.

In detail:

- **One list for an FPGA, alone or beside others (#11281):** the same rows, order and names, made by one function; a bench's
  FPGA had six rows of its own. Two devices may each have a module of one name: each row opens its own device's build, in a
  document of its own. Synthesize is Synthesize - Yosys there too, and Program Device is Configure Target Device.
- **A state for each step (#11281):** a bench's FPGA's steps have their marks, right after their names, from this session's run
  or from the reports of the last build; a change to one device's sources leaves the other devices' marks as they are.
- **A device alone has View Synthesis Report and View Static Timing Report (#11281)**, under Synthesize and Implement Design, as a
  bench's had.
- **The static timing report's Paths panel for a bench's FPGA (#11281)**, its Show in FPGA View that device's.
- **The unsaved files are saved before a bench's FPGA is built from its rows (#11281)**, as a device alone's.
- **A bench's FPGA with no top module says so (#11281)**, with Set Top Module… for that device, as a device alone; it had two rows
  and no word of why.
- **MCP (#11281):** `run_process` runs `timing` and `power` with `node`; `timing_paths` takes `node`; `related_view`'s `c` is the
  file's own device's when two have a module of one name.
