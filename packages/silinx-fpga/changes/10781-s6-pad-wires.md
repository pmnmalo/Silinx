In short:

- **Spartan-6:** at speed grade -2 (the Mimas V2, the EDGE) the delay of the wires to the output pins is ISE's: it was counted 0.3 to 0.6 ns too short.

In detail:

- **The Spartan-6's wires to and from the pads (#10781)** have their own delays by the device's edge, measured on designs timed by ISE. On designs
  kept out of the measurement the connections to a pad are 0.01 ns off on average at -2 (0.45 too short before), and those more than 0.1 ns under ISE's
  go from 100 % to none; at -3, from 27.7 to 0.9 %. From a pad at -2 they were 0.16 ns too short, up to 0.55 where both pads of a pair are inputs: now 0.01 off,
  1 % of them more than 0.1 ns under.
  Tests: s6-pads-ise.
