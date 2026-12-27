In short:

- **Verilog**: several `always` blocks can use the same `integer i` for their loops; the synthesis no longer refuses them as "Multi-source".

In detail:

- **Verilog: one `integer i` for the loops of several blocks (#11183):** the design checks and the synthesis take it, as XST does: where every block that uses the variable (an `integer` or a `reg`) gives it a value first, each has one of its own in the hardware, with no warning. Read anywhere else, the "Multi-source" error stays.
