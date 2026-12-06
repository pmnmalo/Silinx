In short:
- On the Spartan-6 boards, the uart and pong examples' counters count right: a carry's constant input was left unconnected.

In detail:
- Spartan-6 packing: a carry stage whose DI is a constant and whose position's O5 is taken (a LUT, or a 5FF's input passed through it) takes the constant on its bypass input, routed from the power net; it read that input with nothing routed there (`<p>CY0::<p>X`), so one of its constants was wrong whatever an unrouted input reads (uart-fpga, pong-fpga). Found by the routed design's simulation (#7512) (#7515).
