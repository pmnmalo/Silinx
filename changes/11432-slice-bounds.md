In detail:

- **A VHDL slice whose run-time bounds are outside its vector or array stops the simulation with an error (#11432)**: `slice 5 downto 0 out of range 3 downto 0`, as an index outside it. It gave a wrong value with nothing said, and with a bound
  far outside the simulation did not answer.
