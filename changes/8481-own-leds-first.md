In short:
- The examples read the board's LED level (LED_LOW), so on the Tang Nano 20K, the Tang Primer 20K, the STEP-MXO2, the MachXO3LF Starter Kit, the GateMate Evaluation Board and the Colorlight i5 an example's LEDs now go to the board's own LEDs first, lit the right way.
- gates-fpga reads its switches and lights its LEDs right again on the Tang Primer 20K and the MachXO3LF Starter Kit.

In detail:
- The examples with LEDs (all but gates-fpga, a schematic, and vga-fpga) take an `LED_LOW` generic (a Verilog parameter), their LEDs inverted when it is true; New Project and Design Properties write it from the board's own LEDs, as BTN_LOW and SW_LOW, and the test benches set it in their instance (#8481).
- Generated constraints put a design's `led` on the board's own active-low LEDs first, then on the header's, at the same level; the Tang Nano 9K's LEDs stay on its header (its own share bank 3, at 1.8 V, with the display's pins at 3.3 V). Apicula's references follow the Gowin boards' new bitstreams (#8481).
- A board's own LEDs, buttons and switches come first only for a top that declares the matching level generic (LED_LOW, BTN_LOW, SW_LOW); a top without one, as gates-fpga's schematic, keeps the header's pins, active high, as before #8479, and the Board Emulator reads a bus's header bits at the level of the board's own parts it follows (#8542).
