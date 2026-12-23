In short:

- **View C Model:** a design that computes on more than 64 bits at once no longer gets a wrong C model. It is right where
  the low 64 bits are enough; where a bit above them is read (`{a, b} >> 60`, a wide product shifted down), the model is
  refused, with the line. A design accepted before may now show this message: its model could give wrong values.

In detail:

- **The C model's values of more than 64 bits (#9888):** only the signals' widths were checked, not the expressions'. A part of a
  concatenation or repetition from bit 64 on was shifted by more than its 64 bits (undefined in C), and a bit from 64 on
  read back (`>>`, a reduction, a comparison, a division, a VHDL signed `resize`) gave a wrong value, with no message. Now
  the parts from bit 64 on are left out when no such bit is read, and the model is refused when one is (`a value of 100
  bits: a C model's values have at most 64`). Shifts of 64 or more, constants and groups of targets of more than 64 bits are
  corrected too. Found by the random comparison of #9760. `core/hdl-c-wide.js`; tests: `test/hdl-c.test.js`.
