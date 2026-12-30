In short:

- **VHDL**: an input that an instance of a component leaves open takes the component's default, not the entity's.

In detail:

- **VHDL: an input that an instance of a component leaves open takes the component's default (#11698):** `u : s port map (q => y);`, where the component gives its input m the default "0101" and the entity "1111", had "1111" in the simulation and in the synthesis, with nothing said. It has "0101", as in the standard and in GHDL, with the instance's generics in it, for a component of the architecture or of a package. An input that the component gives no default is said to be not connected, whatever the entity gives. Test: vhdl-component-inputs.
