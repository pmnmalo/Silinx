In short:

- **Try it of a Raspberry Pi Pico and of the MSP430 LaunchPads runs about twice as fast.**

In detail:

- **A processor's pins on the bench (#10653):** a circuit asks at every window, a thousand times for each simulated ms, whether each pin is pulled
  or driven; a Pico's and an MSP430's answer is worked out from its pull resistor and its direction first, not from the pin's whole state. The
  same run, change by change: blinky-pico from 0.26 to 0.56 of the board's real speed, blinky-fr2433 from 0.52 to 1.05.
