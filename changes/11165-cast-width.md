In short:

- **SystemVerilog: a cast keeps the carry of its expression** (`4'(a + b)`, `my_t'(a + b)`, `int'(a + b)` of 3-bit `a` and `b`). The simulation and the hardware had a wrong value, with no message.

In detail:

- **The expression in a cast is computed as wide as the cast when that is wider (#11165, IEEE 1800-2017 6.24.1),** as one assigned to a variable of its type: an enumeration's, a structure's, a size, an integer type's. `signed'` and `unsigned'` keep the expression's width.
