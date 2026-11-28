In short:

- The Explorer 16/32's 25LC256 EEPROM answers on its chip select RG0, as on the board with the PIM's jumpers as they
  come; it answered on RD12, which the PIM's 16-bit EPMP jumpers give.
- The board's pins read from its schematic and the PIM's information sheet: `EXPLORER_1632.mikrobus` (the mikroBUS
  sockets A and B) and `PIM_PINS` (the device's pin on each of the PIM's 100).

In detail:

- **The Explorer 16/32 from its schematic (part of #5484):** every part's pins checked against the board's schematic
  (revision 6.3), which names each net by the PIM's pin it reaches, and the PIM's information sheet (DS50002423A), which
  puts a device's pin on each of the PIM's. The LEDs, buttons, potentiometer, temperature sensor, USB-UART and LCD were
  right. The EEPROM's CS, the PIM's pin 79, is RG0 with the PIM's jumpers J1-J4 on 1-2, as they come (the USB position);
  RD12 only with them on 2-3. The model listened on RD12. The comments now give each part's values (the buttons' 20 kΩ
  pull-ups and 470 Ω, the LEDs' 2 kΩ through JP2, the jumpers on the way) and the document and sheet each was read on.
  New: the mikroBUS sockets' pins (`EXPLORER_1632.mikrobus`) and the PIM's header (`PIM_PINS`: every port pin but RC13
  and RC14, the PIM's own 32.768 kHz crystal's). A test resolves the schematic's nets through `PIM_PINS` to the board's
  pins; the 25LC256 program's test selects it on RG0.
