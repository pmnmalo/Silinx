In detail:

- **VHDL's drivers in the simulator (`sim-vhdl-drivers.js`):** a process's driver counted from the start, at the signal's initial value (#11148). A register put at 0 before the run, as an FPGA powers up, starts there in its drivers too; `Simulator.deposit(sig, val)` gives a register a value during the run, its driver's included.
