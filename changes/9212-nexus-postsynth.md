In short:

- **The CrossLink-NX's and the Certus-NX's Post-Synthesis model:** Generate Post-Synthesis Simulation Model, and Simulate and
  Try it on it: Yosys's netlist of the Lattice Nexus's cells, simulated with Silinx's own models of them.

In detail:

- **The Lattice Nexus primitives' models, phase 4 (#9212):** `packages/silinx-hdl/src/nexus-prims.js`, `nexus-bram.js` and
  `nexus-dsp.js`, Silinx's own functional models of the cells `synth_lattice` maps the CrossLink-NX and the Certus-NX onto, written
  from the ports, defaults and behaviour of Yosys's cell library: LUT4, WIDEFN9, INV, VLO, VHI, CCU2, FD1P3BX / DX / IX / JX, DPR16X4,
  DP16K, PDP16K, PDPSC16K, DPSC512K, the multipliers MULT9X9 to MULT36X36, MULTPREADD9X9 / 18X18, MULTADDSUB18X18 / 36X36 / 9X9WIDE,
  IB, OB, OBZ, BB, DCC and OSCA; `native-nexus.js` evaluates the logic and the flip-flops natively. A design gets them by its
  cells (a LUT4 by its "0x…" INIT, a multiplier by its Z, the oscillator by its pins: names the ECP5, Gowin and UNISIM have too)
  or its VHDL library (`library lifcl;`, `library lfd2nx;`). The flow's `postsynth` step on both families and the MCP server's
  `post_synthesis_model`; no Post-Place & Route model. A cell with no model (PLL, DCS…) and an option not modelled (a block RAM's
  output register, its ECC) are errors that name them.
