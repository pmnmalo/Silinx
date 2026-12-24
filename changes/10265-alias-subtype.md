In short:

- **VHDL:** an alias with a range of its own (`alias z : std_logic_vector(3 downto 0) is x;`) is indexed by it.

In detail:

- **A VHDL alias with a subtype of its own (#10265)** was indexed with the bounds of the object it names ("index 3 out of range for 'x'", and the
  simulation stopped): it has its own bounds and direction, simulated and synthesized. One of another length is refused, and so is an array
  of vectors under other bounds, which was read wrong.
