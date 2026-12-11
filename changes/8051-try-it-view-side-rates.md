In short:

- In the System Emulator, each FPGA board has a box in the side panel with its model, its engine (compiled or
  event-driven) and its timing generics; the rates now include Max speed, 1/2 of real time and, for a bench of one FPGA,
  its clock's rates (100 kHz … 1 Hz).

In detail:

- **The System Emulator's FPGA boxes and rates (#8051, phase 3b):** each FPGA's model, its engine chosen there (the
  bench run again on it; its timing generics divided and said) and its timing generics (`web/js/system-emu-side.js`); one
  list of rates, Real time, Max speed (unpaced), 1/2 … 1/1000 of real time, and a lone FPGA's clock's; a rate changed
  while a frame was in flight paced from where the run is. The event-driven engine's sources load the primitives'
  libraries first (the page's fallback of phase 1b stopped with "the primitives' libraries are not loaded yet"). The MCP's
  `try_it` takes `engines`.
