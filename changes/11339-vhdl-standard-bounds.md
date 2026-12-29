In short:

- **VHDL**: a parameter, a port, a generic or a constant with no range (`x : std_logic_vector`) numbers the bits of an expression as the VHDL standard says: a literal, `a & b` and an aggregate from 0 up. **A design that relied on the numbering from n - 1 down to 0 gets another circuit**, or an error at a slice such as `x(3 downto 0)`: give the bits a range of their own first (`alias a : std_logic_vector(x'length - 1 downto 0) is x;`).

In detail:

- **VHDL: the bounds of an expression's value (#11339):** a function or a procedure with a parameter `x : std_logic_vector`, given `s & "1"`, a literal or an aggregate, saw it as `n - 1 downto 0`: `x'left`, `x(0)` and `x'range` were not those of the standard, nor of GHDL. The same for a port, a generic, a constant and a function's result with no range. The simulation, the synthesis and the translation to Verilog now agree on the standard's, on every device; XST on the Spartan-3E numbers them from n - 1 down, on the Spartan-6 as the standard.
- **VHDL: a logic operator's bounds (#11339):** `not z` and `z and s`, given to a parameter with no range, have z's bounds (`1 to 4`), as in XST; they were `n - 1 downto 0`. With a literal or an `&` on the left they still are.
- **VHDL: a generic with no range that keeps its default** (`x : std_logic_vector := "1101"`) was of one bit.
- **VHDL: a slice of a parameter against its direction** (`x(3 downto 0)` of one given `0 to 3`) gave its bits turned or shifted; it is an error where it is reached, "slice 3 downto 0 of 'x' against its direction (0 to 3)", in the simulation and in the synthesis.
- **VHDL to Verilog:** a function whose parameter has no range is written with the bounds of what it is given, where it reads them; one that is given different bounds from call to call is refused with its name.
