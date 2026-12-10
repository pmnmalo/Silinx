In detail:
- `fpga/s6/pack.js`: in a CARRY4's slice whose storage element is a gate (AND2L) for a stage's sum beside its carry out,
  every other stage whose carry out leaves the slice and whose sum has a load, a flip-flop's D only too, a gate as well
  (the flip-flop cannot be in the slice); before, its sum and carry out took one multiplexed output, a packer's warning,
  and the physical design failed ("its pin CMUX carries … and …", #7985).
