In short:

- The Board Emulator draws the Digilent Arty S7 and the EDGE Spartan 6 as the real boards, and both are boards of the
  Circuit editor's Parts panel: a System's FPGA boards on its bench.

In detail:

- **The Arty S7 and the EDGE Spartan 6 drawn, and their bench parts (#6750, part of #6590):** the Board Emulator's
  drawings of the Arty S7 (`web/js/emulator-arty-s7.js`: its white PCB, the Pmods JA..JD along its top edge, PROG,
  RESET, the micro-USB, the jack, the shield headers, the Spartan-7 turned 45°, LD5..LD2 and the RGB LEDs LD1 and LD0,
  SW3..SW0 and BTN3..BTN0 along its bottom edge, the emulator's power switch by the jack; SW3, on bank 34, drawn, not
  wired; the modules on its Pmods under it) and of the EDGE Spartan 6 (`web/js/emulator-edge-spartan6.js`: its green
  PCB, its power switch SW3 lying in its corner, the USB, Bluetooth, VGA, Wi-Fi and PS/2 along its top edge, the
  4-digit display, D9..D2 over the right half of its 16 slide switches, its five blue buttons in a cross, J5 on its
  right edge; D10..D17, the segments' pins, drawn, not wired), after the boards' photos and the makers' documents,
  their silkscreen names and FPGA pins on them. Both are bench parts (`core/circuit-boards.js`): the Arty S7's
  Pmods' pins, the EDGE's J5 (2 x 10: 5V, GND, 3V3, GND and GPIO0..15, each its FPGA pin, `EDGE_J5`), drawn as the
  emulator draws them (loaded when first drawn), their Part info in Portuguese too. Placed on a System's bench, each
  is an FPGA node of its board (`edit_circuit` too), and an old System project on either now moves onto a bench.
