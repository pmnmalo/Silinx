In short:

- **Try it on a Raspberry Pi Pico in MicroPython is about 1.6 times faster**, and on the Arduino, STM32 and MSP430 boards with parts on
  the bench a little faster.

In detail:

- **The bench's windows with nothing changed cost less (#10560):** a circuit's pins are driven again only when a processor's pull of them
  changes; a Pico's UART TX pin is looked for only when a bit is due, each pin's name read once; an Arduino's output is known not to
  be pulled up without its level worked out. The runs are the same, change by change.
