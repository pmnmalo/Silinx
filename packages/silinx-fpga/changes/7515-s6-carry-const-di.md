In detail:
- `fpga/s6/phys.js`, `fpga/s6/xdl.js`: a carry stage's constant DI when its position's O5 is taken (a LUT, a 5FF's route-through) on the bypass input, a load of the power net, `<p>CY0::<p>X`; it was left with nothing routed to that input, and a LUT on O5 was read as the DI (#7515).
