In short:

- **Check Bench warns of every overvoltage:** 5 V on a 3.3 V input, as before, and now 3.3 V on a 1.8 V one, on a cable or
  on the bench's wires, from another board, an IC powered at 5 V or a supply; it says that the real board may be damaged.
  The simulation runs.
- **It warns of a high too low to be read:** a Basys2's 3.3 V output on an Arduino Uno's or a Mega 2560's
  5 V input, not on a Leonardo's, by their data sheets.
- **A cable may go through a level shifter:** ticked in its Properties, Check Bench compares no levels on it. The Arduino
  examples have it, and check with no warnings.
- **A processor's pin that takes 5 V has no warning:** a Blue Pill's PB6, a Pico 2's GP1, some of the PIC24's, by their data
  sheets; the pin's tip says on what condition.

In detail:

- An output on an input of a lower level is a warning for every pair of levels, not 5 V alone, an FPGA's and a processor's
  pins on either end; on the bench's circuit once a net, two processors' pins, an IC's output (at the level its VCC is on)
  and a supply's rail included; a processor's pin the way its interfaces say, the condition said where nothing does. It
  says that the real board may be damaged and to use a level shifter or a divider (part of #5498).
- An output of a lower supply than its input whose high is under what the input needs: a warning with the two voltages, on
  a cable and on the circuit's nets, an IC's inputs among them; the Spartan-3E's, the ATmega328P's, the
  ATmega2560's, the ATmega32U4's, the PIC16F877A's and the PIC16F628A's (pin by pin), the ESP32-C3's, the ESP32-S3's, the ESP8266's, the
  nRF52840's, the STM32F411CE's and the STM32F446RE's from their data sheets, one not known not compared; a processor's at its board's voltage, an ATmega328P's
  input 3 V at 5 V and 1.98 V at 3.3 V (part of #5498).
- A cable's `shifter` in the bench's circuit, its Properties' Level shifter and `edit_circuit`'s `set` (part of #5498).
