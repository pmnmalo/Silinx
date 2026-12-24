In detail:

- **The 7-series' timing on nextpnr's routed design: Vivado is given nextpnr's own cells (#9216):** the scheduled run's
  Vivado refused nextpnr's routes. `scripts/xc7-timing-vivado.mjs --routed` gave it the synthesis's netlist, which nextpnr's
  placement and routes do not fit: nextpnr cuts a carry chain and packs it again at other bits, adds LUTs that pass a signal
  to it, and permutes the LUTs' inputs. It now gives nextpnr's cells (as its Post-Place & Route model has them), each LUT's
  input pins locked where its routes end; a carry chain's nets from slice to slice and a LUT RAM's are left to Vivado and
  counted, a net is fixed only when it is its driver's and all its cells are in place, and one with an antenna or a conflict
  is given back to Vivado. The run prints what Vivado says of the cells not placed and, when `route_design` fails, its errors.
