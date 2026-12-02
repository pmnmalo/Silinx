In short:
- A Board project with a device and no board has its device on its bench as its own chip, drawn by its package: an XC3S250E PQ208 as a QFP with its 208 leads and its marking, a CP132 as its ball grid seen from above.

In detail:
- The chip part, `chip:<part>-<package>` (core/circuit-parts.js chipPart), is made from the package's name: a QFP's or a QFN's pins on its four sides, pin 1 at its left side's top, counter-clockwise (P1… on a Xilinx package); a BGA's ball grid, its rows lettered without I, O, Q, S, X, Z, a CP132's centre and an FG320's corners empty (#6840).
- A new Board project with no board (and one of before when it opens) gets the chip on its bench; Change Mode takes it off going down to Circuit and places it going up with a device and no board; the mode rules treat it as a board; the Check says nothing of its pins (#6840).
- The Circuit editor draws it (web/js/circuit-draw-chip.js): its black body, its leads or its balls, its pin 1's dot, its marking, a BGA's rows and columns; Part info says what it is, in Portuguese too; the MCP's `circuit_parts` gives it by its type (#6840).
