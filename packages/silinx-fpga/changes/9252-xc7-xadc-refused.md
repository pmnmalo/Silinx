In detail:

- **An XADC refused at Place & Route on the 7-series (#9252):** `xc7Unplaceable(netlist)` throws on a primitive with no site
  in Project X-Ray's bit database nor in nextpnr's chip databases, the XADC, naming its cell ("u_adc.adc (XADC): the XADC
  is implemented by Vivado only: …"); the step's error, before nextpnr is looked for.
