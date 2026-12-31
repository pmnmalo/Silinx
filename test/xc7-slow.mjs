/** micro80's warning on the boards whose 100 MHz clock it does not meet (#12095): the paths from its ROM's upper half (#12094). */
export const SLOW_100 = { 'micro80-fpga': [/^WARNING:Timing - the clock clk reaches 9\d\.\d+ MHz, not the 100 MHz of its constraint \(nextpnr's estimate\)\.$/] };
