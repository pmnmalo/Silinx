In detail:

- **Usability: analog circuits (#9253, area D):** a new session, `test/usability/circuit-analog.test.js`.
  - On a Circuit project's bench, a function generator, a resistor, a capacitor and an oscilloscope are placed and wired
    with the Wire tool, each part's "joins nothing" warning gone with its first wire; the generator is set to 100 Hz in
    its Properties; Check Circuit; Try it.
  - The capacitor's trace is read off the scope's screen, and its time constant is the RC's within 3 %: (1 kΩ + the
    generator's 50 Ω) × 1 µF. The scope's measurements are checked too.
  - The run is simulated again by ngspice, and the capacitor's range is the built-in solver's within 0.1 V.
  - The adc-pmod example's Try it: its potentiometer read by the Pmod AD1 on the Basys2's displays and LEDs, 0x800 at
    50 %, then 0x666 after its + (⌊VIN × 4096 / VCC⌋). A second + is a to-do, for a known bug (#9270).
  - Every step checks the project's state, the Errors and Warnings tabs and the console's lines, in English and in
    Portuguese (`test/usability/lib/analog-actions.js`).
