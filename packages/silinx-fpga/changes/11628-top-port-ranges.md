In detail:

- **The front end's input may say the ranges that the top's ports are declared of (#11628):** `ranges`, `{ port: { left, right } }`, beside the
  flat Verilog, whose vectors are all `[n-1:0]`. The netlist's ports have them (Yosys's `offset` and `upto`), so the constraints name
  the bits by the design's own indexes. Without it nothing changes.
- **A port that the Verilog itself declares `[0:n]` or `[7:4]` has its own pins too (#11628)**, and one bit of another index than 0,
  `[3:3]`; the pad readers' and the Cyclone V PLLs' messages name it so.
- **`routedPortsAs(routedJson, netlistText, top)` (#11628):** nextpnr's routed design with its ascending ports as the netlist declares them;
  nextpnr writes them turned round.
