In short:

- HLS: a state of several cycles holds fewer values in registers: its operations with slack placed next to their
  readers, the latency kept.

In detail:

- **Operations placed late for fewer registers (#6996):** a state split over several cycles (core/c-schedule.js) had
  every operation in its earliest cycle, so a value computed early waited in a register for a later reader or for the
  state's last cycle. Now, after that pass (which sets the state's cycles), each operation is moved, from the last one
  back, to the latest cycle its readers allow (a cycle before a multiplication that holds its operands, #2273), its
  cycle's path within the clock and its multiplications within the device's blocks, when no more bits are then held
  (core/c-schedule-late.js). Against #6625's exact scheduler over the kernels, the examples' and test designs' C and the
  HLS corpus, the bits held over the optimum fall from 26–69 % to 2–12 % (10 ns with no limit of blocks: 8577 to 5864
  bits, the optimum 5232; 5 ns: 18892 to 11774, the optimum 11425); latency, II and depth unchanged but the 8-tap FIR's
  with one block at 10 ns, 34 cycles where 35 were (its path through the shared block's multiplexers then within the
  clock, its operands not held). Research review §2.7 updated. Tests: c-schedule-late (a hand-made state; the kernels
  and test designs at 10 and 5 ns with no limit, one and two blocks: solutions of the exact model, their latency kept,
  their bits no more; bits against the optimum; the kernels co-simulated in VHDL and Verilog with no warning), c-ilp.
