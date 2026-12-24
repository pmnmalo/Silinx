In short:

- **VHDL procedures with a signal parameter** are synthesized by the Silinx toolchain, and read a parameter whose range is not its signal's right.

In detail:

- **A signal parameter has the bounds its declaration gives (#10272)**: in `procedure p(signal s : out std_logic_vector(0 to 3))` called with a signal of `3 downto 0`, `s(0)` was the signal's bit
  0; it is its leftmost element, as in XST. An array of vectors against its signal's direction, and one of another length, are refused by a message.
- **The synthesis of a procedure with a signal parameter** ended with "Cannot read properties of null (reading 't')". It is built now, the procedure's statements written on the signal itself.
