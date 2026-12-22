In detail:

- **The Lattice Nexus primitives' simulation models (#9212):** src/nexus-prims.js, nexus-bram.js and nexus-dsp.js (LUT4,
  WIDEFN9, INV, VLO, VHI, CCU2, FD1P3BX / DX / IX / JX, DPR16X4, DP16K, PDP16K, PDPSC16K, DPSC512K, MULT9X9 to MULT36X36, the
  MULTPREADD and MULTADDSUB cells, IB, OB, OBZ, BB, DCC, OSCA), added by primitiveSources (lattice-libs.js) to a design that
  instantiates them or uses `library lifcl` / `library lfd2nx`; native-nexus.js runs the netlist's logic and flip-flops natively.
