In short:

- SystemVerilog: a UVM test bench as a course writes it runs: its package importing `uvm_pkg`, its interface given
  through `uvm_config_db`, a sequence, a driver, a monitor, a scoreboard, an agent and an environment.

In detail:

- **Accellera's UVM library, part 4a (#9087, #8665):** a test bench with an adder behind an interface given through
  `uvm_config_db#(virtual bus_if)`, a sequence item with field macros, a sequence and its sequencer, a driver, a monitor
  and its analysis port, a scoreboard and its analysis imp, an agent, an environment and a test, each made by the
  factory, runs with no error and no warning of Silinx's; the adder made wrong, its scoreboard's errors are UVM's
  report's. `class C extends p::base`. Tests: uvm-lib, lang-verilog-sv-uvm-4a.
- **A package's class extending a class another package exports (#9088):** it was "not a class" when the packages'
  scopes were made in the other order.
- **A virtual interface as a class's type parameter (#9089):** `C #(virtual bus_if)` was a syntax error.
- **An interface port connected by its position (#9090):** it was refused; it is connected as by its name.
- **A string with an interface instance's name (#9091):** `"vif"` was read as the instance, an error.
- **`C #(T)` with `T` a virtual interface (#9092):** it was another specialization than `C #(virtual bus_if)`, with
  static members of its own.
- **A static variable of a class's method (#9093):** it was reset at each call; it keeps its value, as IEEE 1800 says.
  `<=` to it, or to a class's static property, writes it in the NBA region; it was written at once.
- **A process's `kill()` from a function (#9094):** it stopped the simulation ("wait/delay statement not allowed inside a
  function"); it ends the other thread at once.
