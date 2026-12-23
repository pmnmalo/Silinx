In short:

- A Zynq board alone on the bench, with a C program and EMIO lines, needs no HDL module either.

In detail:

- **A Zynq alone with no module of its own (#9657):** Implement, Try it, its Design Summary, its reports and programming its board
  work from the top Silinx writes, `<device>_zynq`, in the interface, in the browser edition and by the MCP; they asked for a
  top module. A device named `cpu_` or `a__b`, on any bench, has a top VHDL accepts: `cpu_zynq`, `a_b_zynq`.
