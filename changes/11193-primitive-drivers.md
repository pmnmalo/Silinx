In detail:

- **Simulation of a netlist: a primitive on a net that something else drives too (#11193)**, two pins' buffers on one net or a buffer and an `assign`, drives its new value also when the net already shows it; the net could go on to a wrong 0 or 1 where the two drivers are in conflict. A flip-flop on such a net drives its INIT from the start.
