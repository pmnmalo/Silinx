In short:

- **I/O Pin Planning keeps a constraints file as you wrote it:** in a UCF and an XDC, a change of a pin touches that pin's line only;
  the comments, the order and the lines for several pins stay.

In detail:

- **A UCF and an XDC are edited in place (#10805)** by I/O Pin Planning, by `pin_planning` and by a bench device's pins: the file was written
  again whole, without its comments. A change that cannot be made with certainty is refused with the line that stops it, and the
  file is read again before it is written. The other formats are still written again.
- **A property given to several pins stays theirs (#10804)**: a `NET "led<*>" SLEW = SLOW` was written after the pins' own
  lines, so it won over them, and an XDC's `[get_ports led]` lost its I/O standard to the board's.
- **An XDC's configuration stays (#10803)**: its `CFGBVS` and `CONFIG_VOLTAGE` became the board's, or were lost with no board.
- **A constraints file that cannot be read is not written over by the table either (#10806)**: the change is taken back, and the console gives the line.
