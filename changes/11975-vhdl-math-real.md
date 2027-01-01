In short:

- **VHDL: `sin`, `cos`, `arctan` and the other trigonometric functions of `ieee.math_real`.**

In detail:

- **VHDL: `ieee.math_real`'s trigonometric and hyperbolic functions, and `cbrt` (#11975)**: `sin`, `cos`, `tan`, `arcsin`, `arccos`, `arctan` (of one
  real, or of y and x), `sinh`, `cosh`, `tanh`, `arcsinh`, `arccosh`, `arctanh`, which were "not declared", and `mod` of two reals. A table of a sine for a ROM is worked out with
  them. Outside its domain a function is an error. Test: vhdl-math-real-trig.
