In short:

- Spartan-6: Show Path's From and To list the registers by their signals' names, and every step of a slow path shows its source.

In detail:

- **Show Path on the Spartan-6 (#10584):** the registers were listed by names of the synthesis's own (`$auto$ff.cc:337:slice$2150`), and
  over a third of the steps of the slowest paths had no source line. A register at the end of a carry chain, too, is listed by its name.
