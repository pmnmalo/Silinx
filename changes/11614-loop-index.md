In short:

- **VHDL**: an index outside its vector, a constant one or a loop's, is an error in Check Syntax and in the synthesis, as in ISE; it was a warning, or nothing.

In detail:

- **VHDL: an index outside its vector is an error of Check Syntax and of the synthesis, as in ISE (#11614):** `y(0) <= z(9);`, z (3 downto 0), was a warning, and `for i in 3 downto 0 loop y(i) <= z(i); end loop;`, z numbered 1 to 4, stopped the simulation at `z(0)` with nothing said by Check Syntax and the synthesis: the circuit had a 0 there. Both are errors, `index 0 out of range for 'z'`: of a vector, of an array and of a slice, in a process, an assignment, a port map and the subprograms they call, once a line, where the index is reached. `if i > 0 then … z(i)` says nothing, and a constant one that a generic guards (`if W > 4 then … z(W + 3)`, W = 4) keeps its warning. A design that has one is no longer simulated nor built: it stopped there, or had a wrong circuit. Tests: lang-vhdl-loop-index, vhdl-slice-bounds.
