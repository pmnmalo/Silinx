In short:

- The Board Emulator draws Terasic's DE1-SoC, DE10-Nano and DE2-115 as the real boards (they had its generic panel), and
  they are boards of the Circuit editor's Parts panel, with their GPIO headers' pins.

In detail:

- **The DE1-SoC, the DE10-Nano and the DE2-115 drawn, and their bench parts (#6758, part of #6590):** the Board Emulator
  draws the Terasic DE1-SoC (`web/js/emulator-de1-soc.js`: its dark blue PCB, the audio jacks, VIDEO IN, VGA, Ethernet,
  USB and UART along its top edge, PS2, the USB-Blaster II, the jack and the red ON/OFF button on its left edge, the 2 x
  20 GPIO headers JP1 and JP2 upright on its right, HEX5..HEX0 over LEDR9..LEDR0 over SW9..SW0, KEY3..KEY0 right of
  them), the DE10-Nano (`emulator-de10-nano.js`, after its mechanical drawing: JP1 along its top edge, JP7 along its
  bottom edge turned round, the Arduino header inside them, HDMI, the USB-Blaster II, USB OTG, UART and Ethernet,
  SW3..SW0, KEY1, KEY0 and LED7..LED0; no power switch on the board: the emulator's by its jack) and the DE2-115
  (`emulator-de2-115.js`: its connectors along its top edge, the 16 x 2 LCD, HEX7..HEX0 and LEDG8, LEDR17..LEDR0 over
  SW17..SW0, LEDG7..LEDG0 over its blue KEY3..KEY0, JP5 upright by the HSMC connector), after their user manuals' top
  views and pin tables. Their LEDs, switches and KEYs are emulated; their 7-segment displays (one port each, not
  multiplexed) and the DE2-115's LCD are drawn, not emulated. Each is a bench part (`core/circuit-boards.js`): its GPIO
  headers' pins, each its FPGA pin from the manual's table (pin 1 GPIO[0] … 11 5V, 12 GND … 29 3V3, 30 GND … 40
  GPIO[35]), the DE10-Nano's Arduino header's IO0..IO15 and RESET too (`DE10_NANO_ARDUINO`), drawn as the emulator draws
  it (its red power button, `round`; blue caps), its Part info, in Portuguese. Placed on a System's bench, each is an FPGA
  node of its board (`edit_circuit` too), and an old System project on one of them now moves onto a bench.
