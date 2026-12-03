In short:

- **Try it a micro:bit's MicroPython function:** the code editor's Try it of a micro:bit's .py calls one of its
  functions, as a Pico's and an ESP32's: its result, what it printed, the globals, the pins and the display's LEDs it
  changed.

In detail:

- **Try it a MicroPython function on a micro:bit (#6576):** core/try-python.js runs it on the micro:bit's node alone (the
  ESP32's engine with its `microbit` module), the editor's Try it and the MCP's try_routine as for a Pico or an ESP32;
  its display's LEDs among the pins changed. The user guide's Try it names a PIC24's C too. The STM32 and the MSP430
  join when their boards are nodes of a System (#7081, #7082).
