In short:

- **Silinx HLS, `ALLOCATION` of a `float` operation:** an operation of a double (`fabs(a) * f`) is no longer made in a shared `float`
  unit, which lost its low bits.

In detail:

- **`ALLOCATION` of a floating-point operation, by its operands' real types (#9673):** the type of every `math.h` function, `a++`,
  `(b, a)`, a member function and a shared unit's result is known; an operation with an operand whose type is not known (a name
  declared a `double` in one block and a `float` in another) is not given to a `float` unit: it is inlined, as without the pragma.
