In short:

- Sipeed Tang boards: the clock's highest frequency now counts the paths through every LUT. It was reported too high, often by half as
  much again or more: a lower figure for the same design is the paths now counted.

In detail:

- **The Gowin's paths through a LUT of one to three inputs timed (#12073):** nextpnr 0.11.825 has the delays of the LUT4 alone, so its
  placement, its routing and the period reported left those paths out; a design with no other path had no clock at all. `gowin-lut-timing.js`
  gives nextpnr each such LUT as the LUT4 it is on the chip, its added inputs unconnected: no LUT more. Every Gowin design is placed
  again; the examples' references were made again with Apicula 0.32. A path through a DSP block is still not timed. No real board was
  tried. Test: gowin-lut-timing.
