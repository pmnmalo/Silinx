In detail:

- **A value given to a Verilog parameter wider than it (#11137)** is computed again at the parameter's width (`sized`), with a warning where the two widths give different values. A parameter in an instance's list has its place (`loc`).
