In short:

- **ngspice:** it runs again on a circuit whose potentiometer was turned while trying it, its wiper on a comparator's input
  or a voltmeter alone.

In detail:

- **ngspice after a potentiometer turned (#10950):** a node with only the resistors that changed had no conductance at ngspice's
  first iteration ("singular matrix"). The netlist now has 1 TΩ from each node to the ground, as Silinx's own solver.
