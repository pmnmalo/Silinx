In detail:

- **Gowin: the inputs' PCI clamp is on (#11835)** on the GW1N and GW2A, as Gowin's tools write it; Apicula 0.32, which this port follows, has it
  off. `PCI_CLAMP=OFF` on a port's `IO_PORT` line turns it off. The reset of the serialisers and deserialisers follows `LSREN`, and the 16-bit
  ones' is connected, as a later Apicula has them. Checked against Apicula 2b32dffb's own bitstreams; no board was tried. Test:
  gowin-input-clamp.
