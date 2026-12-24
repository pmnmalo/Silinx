In short:

- **SystemVerilog simulation:** a bit written past the end of a packed struct's member no longer changes the next member.

In detail:

- **A bit or a part-select written past its packed member (#10400)**, a struct's or a packed array's element, landed in the next member in the simulation. Its bits out of the member's
  range now change nothing, and those in range are written (IEEE 1800-2017), as a vector's own were; `$sformat`'s and `$swrite`'s variable too. The synthesis does the same, a part-select at a variable position partly past its
  member included.
