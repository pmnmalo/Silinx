In short:

- Try it runs a board with LEDs and displays wired to it on the bench several times faster (blinky on the Tang Nano 20K: about seven times).
- A multiplexed 7-segment display on the bench shows all its digits, steady, as a board's own does; its LEDs show how long they are lit.

In detail:

- A bench's circuit reads its lamps and its shorts again only when one of its levels changed, not at every window of the run: blinky-fpga on the Tang Nano 20K, its display and switches on the bench, ran at about 0.09 of real time, now at about 0.6 (#10482).
- The bench's LEDs, bars and 7-segment displays are shown by the time they were lit since the last frame, a display's digit for 25 ms after it was last lit, drawn and in the MCP's `try_it`: only the digit lit at the end of the frame was shown (#10483).
