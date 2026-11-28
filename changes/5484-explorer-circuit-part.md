In short:

- The Explorer 16/32 is a circuit's part (the Circuit editor's Boards). Its I/O pin access headers J46 and J48 are its
  pins, each hole a PIC24 pin (P17 is RA0). In a System's circuit node, its program reads the circuit's switches and
  lights its LEDs.

In detail:

- **The Explorer 16/32 as a circuit's part (part of #5484):** `core/circuit-boards.js` gives it J46's and J48's 100
  holes, as the board's schematic draws them (revision 6.3, sheet 2), each named as its silkscreen names it (P1…P100)
  and joined to its device pin through silinx-pic24's `PIM_PINS` (P25 is RB10). Its supplies are its +3.3V, +5V and GND
  holes, and RB10's two holes (P25, P34) are joined. Not connected: what the PIM leaves (MCLR, VDDCORE, ENVREG), the holes
  whose net reaches the PIM through a resistor not fitted (P26 and P27, P73 and P74), +9V, VDD_PIM and X2OSC.
- **Its drawing:** the System Emulator's (`web/js/emulator-explorer.js`), with J48 now 0.8 inch to the right of J46,
  on the circuit's grid (the figure's about 0.75). Its part's text has its Portuguese.
- **Pulled pins are weak:** a PIC24 node's pin that its board pulls up (its buttons' 20 kΩ, its EEPROM's CS) or that
  its port pulls (IOCPU, IOCPD) is a weak level in the circuit, as an AVR's pull-up is (#5215). A switch on it wins,
  with no short.
- **No shield:** the Explorer still has none; its buttons and display are its own.
- **Tests:** circuit-boards (its pins against the schematic's header tables, through `PIM_PINS`, its supplies, its
  holes not connected, RB10's bridge, its grid against its drawing; the library's boards), system-circuit (a circuit
  node's switch on P80, RD13, read by the PIC24's program, which lights its LED on P38, RA1; no short, no warnings),
  circuit-coverage, mcp-circuit.
