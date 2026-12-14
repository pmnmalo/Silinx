In short:
- On the bench's Try it, an FPGA board's button clicked while paused is taken when it runs again, and a quick click lasts long enough for a debouncer.

In detail:
- The bench's Try it holds an FPGA board's button let go until the design has run with it (100 ms at the set rate, as the Board Emulator did), drawn pressed until then (#8457).
