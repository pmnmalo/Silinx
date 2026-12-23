In short:

- **Zynq programs simulated faster:** Simulate Bench runs a Zynq's C program in less than half the time, with the same result, unless
  it reads its switches or registers all the time.

In detail:

- **A Zynq's PS program run ahead of its bench (#10198):** the C interpreter runs up to 100 µs ahead of the bench and waits for
  it only where the program reads the PL (a register, an EMIO input), instead of stopping about 1800 times in each millisecond; and
  the interpreter's integers are cut to their widths faster. The pins, the serial output, the messages and their times are the
  same. A program that reads the PL in a tight loop gains little.
