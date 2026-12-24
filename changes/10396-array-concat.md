In short:

- **VHDL: a shift register of vectors** written `q <= d & q(0 to 2)`, with `q` an array of vectors, is simulated and synthesized.
- **The Silinx toolchain** built `v(1 to 3) := v(0 to 2)`, on a variable that is an array of vectors, wrong, since version 15.10.1: it is right now.

In detail:

- **VHDL's `&` of arrays that are not of bits (#10396)**, arrays and elements of one type, was taken as a concatenation of bits: the simulation ended in an internal
  error ("Cannot mix BigInt and other types") and the synthesis refused it. It gives the array now, its elements left to right; the synthesis takes it where it is assigned to
  an array or to a slice of one. An operand that is neither an array of the type nor an element of it is an error at its line.
- **A slice of an array copied to a higher slice of the same variable (#10456)** was synthesized with its first word in all of them, with no message (since version 15.10.2;
  15.10.1 left the copy out): each word was read after it had been written. They are all read first now.
