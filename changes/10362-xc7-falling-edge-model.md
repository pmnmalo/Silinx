In short:

- **7-series, flip-flops on the falling edge:** the simulation model after place and route of a design with one is made; it
  stopped with an error.

In detail:

- **The 7-series' Post-Place & Route model of a flip-flop on the falling edge (#10362):** nextpnr makes an `FDRE_1`, `FDSE_1`,
  `FDCE_1` or `FDPE_1` a flip-flop with its clock inverted, which the model refused ("has its pin C inverted, which its model
  does not take"). The flip-flop's model is now the one of the edge the routed design has.
