In short:

- **VHDL**: Check Syntax and the synthesis warn of an index that a loop takes outside its vector, where only the simulation said it.

In detail:

- **VHDL: an index outside its vector in a loop is said by the synthesis too (#11614):** `for i in 3 downto 0 loop y(i) <= z(i); end loop;`, z numbered 1 to 4, stopped the simulation at `z(0)`, and Check Syntax and the synthesis said nothing: the circuit had a 0 there. They warn, `index 0 out of range for 'z'`, as for an index that is a constant: of a vector, of an array and of a slice, in a process and in a function, once a line, and only for a turn that is reached (`if i > 0 then … z(i)` says nothing). Test: lang-vhdl-loop-index.
