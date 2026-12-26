In short:

- **Analog examples:** two Circuit examples of the analog parts, with an oscilloscope: **rc-circuit** (a capacitor
  charged and discharged through a resistor) and **oscillator-circuit** (a 7414 as an oscillator, its LED blinking).

In detail:

- **Two analog Circuit examples (#10947):** rc-circuit, a function generator, 10 kΩ and 100 nF, its time constant a
  division of the oscilloscope; oscillator-circuit, a 7414 with 330 Ω and 1000 µF, its hysteresis and its period of
  0.436 s, an LED sunk by a second inverter (6 mA, within a 74LS14's 8 mA). Their figures by formula are checked against
  Silinx's solver and ngspice. The MCP server's `new_project_from_example` says "a circuit alone", not "a circuit of ICs alone".
