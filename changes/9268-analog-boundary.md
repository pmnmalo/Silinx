In short:

- **A circuit's voltage on every board's ADC:** on the bench, a potentiometer, a divider or an RC wired to a board's
  analog input is read by that board's ADC at its voltage. This works for an Arduino's `analogRead()`, a Pico's,
  an ESP32's or a Pico 2's `ADC.read_u16()`, a micro:bit's `read_analog()`, an STM32's, an MSP430's and a PIC24's ADCs, and
  the Basys 3's XADC through its JXADC header. Before, each of them read only 0 V or its supply.

In detail:

- **The analog/digital boundary (#9268, part of #5385, roadmap #5387):** `core/bench-analog.js` lists each board's ADC pins.
  A circuit's pin on one also has a voltage pin, `~<pin>`: an output of the circuit's node and an analog port of the
  device's, wired by the plan beside the pin's digital wires.
  - The circuit's node (`core/bench-sim-circuit.js`) sends the net's voltage, to the millivolt, when it moves by 1 mV or
    more, at most once a microsecond.
  - Each family converts it. The AVR uses AVCC in 10 bits (a Nano's A6 and A7 too). The RP2040's rp2040js and the
    RP2350's silinx-cortexm use 3.3 V in 12 bits. The STM32 uses `setAnalog` and the MSP430 its ADC's input. The PIC24
    uses AN0…AN15. The ESP32's, the micro:bit's and the behavioural Pico 2's MicroPython use their full scale.
  - The FPGA's XADC, on either engine, reads VAUXP − VAUXN from 0 to 1 V (`XadcHeader`, `core/emulate-xadc.js`). A VAUX
    input that a cable sets is the circuit's: the Analog inputs box and `try_it`'s `xadc` control are refused on it.
  - With no voltage given, an ADC reads its pin's level as before.
  - Tests: `test/bench-analog.test.js`, `test/bench-analog-fpga.test.js`, and each family's own test file.
