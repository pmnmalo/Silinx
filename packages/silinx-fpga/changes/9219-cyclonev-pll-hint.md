In detail:

- **A PLL nextpnr-mistral refuses (#9219):** the Cyclone V's Place & Route stops with nextpnr-mistral's message (the part, or
  the frequencies, whose settings were not measured against Quartus) and a hint: the Clocking Wizard's PLL on the 5CSEBA6, or
  Intel Quartus Prime. `test/pll-cyclone5.test.js` builds the wizard's PLL on the DE10-Nano to its `.rbf`, no warnings.
