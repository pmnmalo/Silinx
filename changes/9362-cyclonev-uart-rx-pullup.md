In detail:

- **Cyclone V, uart-fpga's warning (#9362):** its `rx`, on a header pin, asks for a weak pull-up nextpnr-mistral does not set,
  so its builds on the DE0-CV, the DE1-SoC and the DE10-Nano give that one warning, which the examples' tests now expect (the
  other examples none); the docs say that an unconnected `rx` floats.
