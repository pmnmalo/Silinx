In detail:

- **VHDL to Verilog: a slice, or an element, of a function's result (#11720):** `f(a)(7 downto 4)` was `f(a)[7:4]`, and `resize(a, 12)(7 downto 4)` a part-select of a concatenation, which Verilog does not have: the translated file did not compile, and nothing was said. The value is shifted and its low bits cut, `low_4($unsigned(f(a) >> 4))`, by the bounds that the result has in VHDL, a constant index or not; a slice of a slice of a name is one part-select of the name. One whose width or bounds are not known is refused with its line. Test: translate-slices.
