In short:

- **Dual-port memories on the Gowin:** a dual-port block RAM with the output registers of both ports on no longer stops Place & Route
  (on the Tang Nano 9K, the Tang Nano 20K and the Tang Primer 20K).

In detail:

- **A Gowin dual-port block RAM with both output registers on routes (Fixes #9864):** in words under 16 bits nextpnr stopped with "user
  port 'D' missing on cell 'ram_cache_dff$'", its packer giving both ports' flip-flops the same names; Silinx now makes port B's itself
  in the netlist it gives nextpnr (silinx-fpga's `gowin-dual-port.js`), the design's behaviour the same.
