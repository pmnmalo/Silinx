In short:

- **VHDL to Verilog**: a variable of a process in a `for generate` is one for each turn of the generate.

In detail:

- **VHDL to Verilog: a process's variable in a generate is of its block (#11693):** `g : for j in 0 to 3 generate process (s) variable v : std_logic; …` had one `reg v;` in the module, that all the turns wrote: each woke the others, and the simulation in Icarus Verilog never ended, with nothing said. The reg is declared in the generate's block, one for each turn, with its initial value. The initial value of an array declared in a generate, given by a block outside it that did not see the array, is given in it too. Test: translate-generate-variables.
