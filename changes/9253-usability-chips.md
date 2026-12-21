In detail:

- **Usability: a comparator, a module as a chip, Implement in… and an FPGA's oscilloscope (#9253, area D):**
  - `test/usability/circuit-analog.test.js` draws two potentiometers into an LM393, its output pulled up into a 7404 that
    lights an LED: the parts placed, their values set in the Properties, fifteen wires, Check Circuit, then Try it, the
    LED followed as each potentiometer is turned past the other. Check Circuit's false "no pull-up" warning is left out
    by name (#9274), and no step makes the comparator's inputs equal (#9275).
  - `test/usability/circuit-chips.test.js`, a new session:
    - a Circuit project made from traffic-circuit, its crossing a chip on the breadboard: in Try it the lamps are always
      the truth table's for the phase shown, with a request and at night (the phases' length is left out: #9276);
    - Implement in… of a bench module's chip into a Basys2: refused while two pins are unwired, then done, its ports in
      the constraints file (the refusal stays in the Errors tab: #9277);
    - the oscilloscope of the FPGA's box in blinky-fpga's Try it: the display's anode at 250 Hz, 75 % high.
  - Every step checks the project's state, the Errors and Warnings tabs and the console's lines, in English and in
    Portuguese.
