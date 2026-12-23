In short:

- **The lock examples' state diagram:** every transition's condition can be read: the labels no longer cover each other, and
  no arrow goes through a state that is not its own.

In detail:

- **The lock's state diagram laid out again (#9862):** in lock-fpga and lock-circuit, seven pairs of transitions' labels were
  drawn over each other and the arrows from D2 and D3 back to D0 went through the states between; the states and the
  arcs were moved, the machine and its HDL the same. A UI test checks every example's state diagram.
