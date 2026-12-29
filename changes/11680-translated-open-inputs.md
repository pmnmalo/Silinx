In short:

- **VHDL to Verilog**: an input that an instance leaves open keeps its default.

In detail:

- **VHDL to Verilog: an input left open has its default (#11680):** `u : entity work.s port map (d => d, q => q);`, s with `en : in std_logic := '1'`, was translated with nothing for `en`, which floats in Verilog: the circuit was another, and nothing was said. The default is written in the port map, `.en(1'b1)`: a component's where the instance is of one, the entity's otherwise, with the instance's generics in it. One that reads a constant of another file is refused. Test: translate-open-inputs.
