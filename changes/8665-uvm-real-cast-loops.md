In detail:

- **SystemVerilog for Accellera's UVM (#8665 part 2j):** `real'(e)` casts; associative arrays keyed by `int unsigned`
  and other signed or unsigned types; a for loop's variable of any type (`for (int unsigned i = 0; …)`) and its steps
  separated by commas (`i++, n--`); `C::m[k] = v` at a block's start, a class's static array's element written, not a
  declaration. UVM's library now compiles but for one item, `foreach` in a constraint. Tests: lang-verilog-sv-uvm-2j.
