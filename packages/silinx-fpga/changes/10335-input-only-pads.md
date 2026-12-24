In detail:

- **An output on an input-only pin refused before the placement (#10335):** `outputsOnInputPads(ios, padFeats)` finds the Spartan-3E's
  outputs and driven inouts on pads with no output, an error of `par` by the port and the pin. Before, nextpnr placed and
  routed them, and the bitstream stopped on a feature not in the bit database.
