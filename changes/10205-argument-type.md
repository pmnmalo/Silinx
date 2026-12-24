In short:

- **Silinx HLS** says when an array or a pointer is given to a function whose parameter is of another type (`int a[]` to
  `float a[]`), as a C++ compiler does.

In detail:

- Silinx HLS: an array, a pointer, a reference or a stream given to a parameter whose elements are of another type is an error that
  names both types, in the C simulation and in the hardware: *'g': 'a' takes elements of type float, not int*. It was taken with no message,
  each value converted, and the hardware could differ from the C simulation. In a C source, integers that differ in their sign alone
  (`int *` to `unsigned *`) are a warning, as a compiler's (#10205).
