In short:
- A new System example, uart-two-fpga: a Basys2 sends a message to a Nexys2 over a UART cable; the UART receiver and the display are the project's Library modules (lib/), one file both boards use.

In detail:
- The example uart-two-fpga (#7431, phase F of the two scopes): its sender uart-avr's FPGA module on a Basys2 (sender/), its receiver show on a Nexys2 (receiver/show.vhd: each byte on its LEDs, the count and the byte on its display), a UART cable between them; lib/uart_rx.vhd and lib/sevenseg.vhd listed in both boards' Modules. Checked with no warning, Simulate Bench carrying the message, each board built by the Silinx toolchain with no warning. In docs/SYSTEMS.md's examples and the user guide's.
