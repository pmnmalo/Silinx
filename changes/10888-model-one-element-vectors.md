In short:

- **A VHDL simulation model keeps a port of one element, `std_logic_vector(0 downto 0)`:** it was a `std_logic` in the model,
  and another simulator refused the test bench with it.

In detail:

- **The VHDL simulation models' entity has the top's vectors of one element as vectors (#10888):** the Post-Synthesis,
  Post-Translate, Post-Map and Post-Place & Route models of the Silinx toolchain declared a port `std_logic_vector(0 downto 0)`
  as a `STD_LOGIC` (the `btn` of traffic-fpga, the `sw` of stopwatch-fpga), so the test bench's port map was wrong on them;
  the Technology Schematic, drawn from the same netlist, shows it as a bus of one too.
