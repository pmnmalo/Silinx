In short:

- **A new System example, adc-xadc:** a Basys 3 reads a potentiometer with its own A/D converter, the XADC, on its JXADC
  header, and shows the code on its displays and as a bar on its LEDs; turn the potentiometer while it runs.

In detail:

- **The adc-xadc example (#9273, part of #5385):** `examples/adc-xadc`, listed after adc-pmod: `fpga/adc_xadc.vhd`
  instantiates the XADC (VAUX6 converted continuously, its code read on the DRP at each end of conversion), the code in
  hexadecimal on the four displays and a bar of its top 4 bits on LD0–LD14; its bench a 10 kΩ potentiometer under a 24 kΩ
  resistor from the header's 3V3 (its wiper under 0.97 V, inside the XADC's 0 to 1 V), its wiper on JXADC1 (VAUXP6),
  JXADC7 (VAUXN6) on GND, read through the analog/digital boundary (#9268) on either engine. It needs Vivado to be built (the Silinx
  toolchain refuses the XADC, #9252). Tests: `test/system-xadc-example.test.js` (checked with no warning, run on both
  engines from its own files, the displays decoded at three positions, the MCP's `list_examples`, `check_drawing` and
  `try_it` with the potentiometer turned), the examples' lists.
