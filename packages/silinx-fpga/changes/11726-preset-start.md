In short:

- **A flip-flop with a preset or a set and no `INIT` powers up at 1 on the Spartan-3E**, as with ISE; the bitstream had 0.

In detail:

- **`INIT` not written, on the Spartan-3E (#11726):** the netlist given to nextpnr has the 1 of each set or preset flip-flop and
  latch whose `INIT` is missing or unknown (`writeHighStarts`), and the packer reads the same (`startValue`, exported).
