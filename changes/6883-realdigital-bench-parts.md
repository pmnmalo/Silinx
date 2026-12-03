In short:

- **The Boolean Board and the Urbana on the bench:** RealDigital's two boards are parts of the Circuit editor, drawn as the
  Board Emulator draws them with their real pins; a project's bench on either board now shows the board, not its chip.

In detail:

- **RealDigital's Boolean Board and Urbana as Circuit editor parts (#6883):** `fpga-boolean` (its Pmod+ headers' Pmods JA, JB
  on its left edge and JC, JD on its right, JA1…JD12) and `fpga-urbana` (its Pmod+ header's JA and JB, JA1…JB12, and the 6
  pins between them, JAB_0…JAB_5), core/circuit-boards.js `RD_PMODS`: each Pmod's pins 1–4 and 7–10 its FPGA's balls, 5 and
  11 GND, 6 and 12 3V3 (the breadboard's power) at the header's end. Drawn as the Board Emulator draws them
  (web/js/emulator-boolean.js, emulator-urbana.js), the Boolean's right header now on its left one's 0.1 inch grid and its
  3V3 and GND names by their rows. The parts' info in English and Portuguese. set_design_properties onto either board now
  names it on the bench. Tests: circuit-boards, circuit-coverage, mcp-circuit, mcp-xc7, UI realdigital-bench (each board
  placed, every pin on a pad, its info in Portuguese), UI circuit-boards.
