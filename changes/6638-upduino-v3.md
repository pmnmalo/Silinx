In short:

- A new board: the tinyVision.ai UPduino v3 (v3.0 and v3.1), an iCE40UP5K on a DIP-48 module for a breadboard. New
  Project lists it, the Silinx toolchain builds for it, Silinx programs its SPI flash (from the browser too), the Board
  Emulator draws it, and the Circuit editor places it across a breadboard's channel.

In detail:

- **The UPduino v3 (#6638):** the iCEBreaker's device, an iCE40UP5K-SG48, on a DIP-48 module 0.7 inch wide. Its pins come
  from its repository (tinyvision-ai-inc/UPduino-v3.0): the PCF and the PCB's headers J2 and J3, with J3's 12M (pin 7)
  and GND (pin 8) as the boards' silkscreen has them (the last KiCad file swaps them). Its own resources: the RGB
  LED (`rgb_n`, red, green, blue, active low, on the SB_RGBA_DRV's pins used as plain outputs), the 12 MHz oscillator (pin
  20, once the OSC jumper is shorted), the FT232H's UART (`rx` 15, `tx` 14, the flash's SCK and MOSI, J3's SCK and SO). The examples' LEDs,
  switches and buttons are on its headers, a breadboard: LD0..LD7 on J2, SW0..SW7 and BTN0..BTN3 on J3, none verified on a
  board. Its 31 free pins leave no room for the four-digit display beside them, so gates-fpga and breadboard-fpga run on it.
  The examples with a display (traffic, blinky, pong, stopwatch, clock, isqrt, uart, micro80, lock) and vga (a VGA
  connector) do not (`ICE40_TARGETS`, with an `examples` list of its own). New Project's board list has it, and its
  constraints are a PCF made from the board.
- **Its programming:** its SPI flash is written over its FT232H with iceprog's protocol, as the iCEBreaker's FT2232H. In the
  browser, WebUSB asks for the FT232H (0403:6014) by the board's chip (`core/ftdi-ice40.js` `ice40Filters`), and the
  messages name it. The local server uses `openFPGALoader -b ice40_generic -c ft232`.
- **Its drawing:** the Board Emulator draws it after its PCB (`web/js/emulator-upduino.js`): a black PCB with its parts where
  they are and its silkscreen's names. Its RGB LED is emulated. J2's breadboard holds LD0..LD7 over their pins, and J3's
  holds SW0..SW7 and BTN0..BTN3 under theirs. In the Circuit editor it is a board part (`fpga-upduino`) that straddles a
  breadboard's channel, as the Pico does: its pins are its headers' (J2_1…, J3_1…, numbered 1–48 as its pinout numbers
  them), and its 5V, 3V3 and GND power the breadboard. Its Part info is in English and Portuguese.
- **MCP:** `list_devices` lists it, `new_project` makes a project on it, and `set_design_properties` writes its PCF.
