In short:

- **Show inside on the Pico and the Pico W:** the RP2040's regulator input (VREG_VIN) is now wired to 3V3, as on the
  boards, instead of VSYS.

In detail:

- **The Pico's VREG_VIN (#8292, part of #8225):** `core/board-chip-mcu.js` wires the Pico's and the Pico W's VREG_VIN to
  3V3, as the Pico 2s' already was. Regression test: `test/board-chip-mcu.test.js`.
